import { BadGatewayException, INestApplication, Logger } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { AppModule } from '../src/app.module.js';
import { CLOCK } from '../src/common/clock.js';
import type { Clock } from '../src/common/clock.js';
import { PAYMENT_GATEWAY } from '../src/payments/payment-gateway.js';
import type {
  PaymentGateway,
  ProviderPayment,
} from '../src/payments/payment-gateway.js';
import { PaymentsService } from '../src/payments/payments.service.js';
import { signWebhook } from '../src/payments/webhook-signature.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { resetDatabase } from './helpers/db.js';
import { withoutTimestamp } from './helpers/error-body.js';
import { hashCancelCode } from '../src/purchases/cancel-code.js';
import { buildSignedNotice } from '../scripts/payment-simulation.js';

const NOW = new Date('2030-06-02T09:00:00.000Z');
// O `ts` do x-signature é em segundos.
const TS = NOW.getTime() / 1000;
// O mesmo do vitest.config.e2e.ts.
const SECRET = 'segredo-de-teste-e2e';
// Id de order da Orders API, alfanumérico como o real (#38).
const CHARGE_ID = 'ORDTST01M965AFSJ4AWFARCTXER76R5T';
const REQUEST_ID = 'req-e2e-1';
// 2030-06-02 é um domingo; 8h e 9h em São Paulo (UTC-3).
const SUNDAY = '2030-06-02';
const SUNDAY_8AM = '2030-06-02T11:00:00.000Z';
const SUNDAY_9AM = '2030-06-02T12:00:00.000Z';

function signed(
  overrides: Partial<Parameters<typeof signWebhook>[0]> = {},
): string {
  return signWebhook({
    dataId: CHARGE_ID,
    requestId: REQUEST_ID,
    ts: TS,
    secret: SECRET,
    ...overrides,
  });
}

// O corpo que o Mercado Pago manda, sem `id` (#38): o `data.id` + `action` é o `providerEventId`.
function body(type: string) {
  return {
    type,
    action: `${type}.processed`,
    live_mode: false,
    data: { id: CHARGE_ID },
  };
}

// O `providerEventId` do aviso `order.processed` da cobrança.
const EVENT_ID = `${CHARGE_ID}:order.processed`;

describe('POST /webhooks/mercadopago (e2e)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  // Mutável para o CA4 provar que o aviso repetido não regrava o `paidAt`.
  let now = NOW;
  const clock: Clock = { now: () => now };
  const getPayment = vi.fn<PaymentGateway['getPayment']>();
  const createPixCharge = vi.fn<PaymentGateway['createPixCharge']>();
  const gateway: PaymentGateway = {
    provider: 'duble',
    createPixCharge,
    getPayment,
  };
  let purchaseId: string;
  let courtId: string;
  // O motivo da não confirmação vai para o log (CA3): o `logger.warn` do serviço.
  const warn = vi.spyOn(Logger.prototype, 'warn').mockImplementation(() => {});
  // Conta as confirmações gravadas (CA4): só o `confirmPaid` que passou da trava de PENDING o chama.
  const markApproved = vi.spyOn(PaymentsService.prototype, 'markApproved');

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(CLOCK)
      .useValue(clock)
      .overrideProvider(PAYMENT_GATEWAY)
      .useValue(gateway)
      .compile();
    app = moduleRef.createNestApplication();
    await app.init();
    prisma = app.get(PrismaService);
  });

  afterAll(async () => {
    warn.mockRestore();
    markApproved.mockRestore();
    await app?.close();
  });

  beforeEach(async () => {
    now = NOW;
    warn.mockClear();
    markApproved.mockClear();
    getPayment.mockReset();
    createPixCharge.mockReset();
    await resetDatabase(prisma);
    const arena = await prisma.arena.create({
      data: { name: 'Arena de Teste', address: 'Rua de Teste, 1' },
    });
    courtId = (
      await prisma.court.create({
        data: { name: 'Quadra 1', arenaId: arena.id },
      })
    ).id;
    await prisma.scheduleRule.create({
      data: {
        courtId,
        weekday: 0,
        startHour: 8,
        endHour: 10,
        priceCents: 8000,
      },
    });
    // A compra PENDING sai do próprio fluxo: pré-reserva de dois horários e checkout.
    const held = await request(app.getHttpServer())
      .post('/purchases')
      .send({
        slots: [
          { courtId, startsAt: SUNDAY_8AM },
          { courtId, startsAt: SUNDAY_9AM },
        ],
      })
      .expect(201);
    purchaseId = (held.body as { data: { id: string } }).data.id;
    createPixCharge.mockResolvedValue({
      providerChargeId: CHARGE_ID,
      pixQrCode: 'copia-e-cola',
      pixQrCodeBase64: 'qr',
    });
    await request(app.getHttpServer())
      .post(`/purchases/${purchaseId}/checkout`)
      .send({ email: 'maria.silva@exemplo.com', phone: '11988887777' })
      .expect(201);
  });

  function snapshot() {
    return prisma.purchase.findUniqueOrThrow({
      where: { id: purchaseId },
      include: {
        reservations: { orderBy: { startsAt: 'asc' } },
        payment: { include: { events: true } },
      },
    });
  }

  /** O aviso autêntico de tipo `order` da cobrança, como o Mercado Pago manda. */
  function notify(dataId = CHARGE_ID, action = 'order.processed') {
    return request(app.getHttpServer())
      .post(`/webhooks/mercadopago?data.id=${dataId}&type=order`)
      .set('x-signature', signed({ dataId }))
      .set('x-request-id', REQUEST_ID)
      .send({ ...body('order'), action, data: { id: dataId } });
  }

  /** O que o provedor responde quando o Pix da compra caiu. */
  function approved(overrides: Partial<ProviderPayment> = {}): ProviderPayment {
    return {
      id: CHARGE_ID,
      status: 'approved',
      externalReference: purchaseId,
      amountCents: 16000,
      ...overrides,
    };
  }

  describe('CA2: aviso sem assinatura válida', () => {
    it.each([
      { caso: 'sem x-signature', xSignature: undefined, dataId: CHARGE_ID },
      {
        caso: 'assinatura errada',
        xSignature: `ts=${TS},v1=${'0'.repeat(64)}`,
        dataId: CHARGE_ID,
      },
      {
        caso: 'segredo errado',
        xSignature: signed({ secret: 'outro-segredo' }),
        dataId: CHARGE_ID,
      },
      {
        caso: 'ts a 6 minutos do relógio',
        xSignature: signed({ ts: TS - 360 }),
        dataId: CHARGE_ID,
      },
      {
        caso: 'data.id diferente do assinado',
        xSignature: signed(),
        dataId: '999999',
      },
    ])(
      '$caso → 401 no formato único, sem consultar o provedor e sem mudar nada',
      async ({ xSignature, dataId }) => {
        const before = await snapshot();
        const path = `/webhooks/mercadopago?data.id=${dataId}&type=order`;

        const req = request(app.getHttpServer())
          .post(path)
          .set('x-request-id', REQUEST_ID);
        if (xSignature) req.set('x-signature', xSignature);
        const response = await req.send(body('order')).expect(401);

        expect(
          withoutTimestamp(response.body as Record<string, unknown>),
        ).toEqual({
          statusCode: 401,
          error: 'Unauthorized',
          message: 'Aviso de pagamento sem assinatura válida.',
          path,
        });
        expect(getPayment).not.toHaveBeenCalled();
        expect(await snapshot()).toEqual(before);
        expect(await prisma.paymentEvent.count()).toBe(0);
        // O motivo da recusa vai para o log, senão o 401 some na plataforma (#38).
        expect(warn).toHaveBeenCalledExactlyOnceWith(
          expect.stringMatching(
            /^Aviso recusado: \w+ \(x-request-id req-e2e-1\)\.$/,
          ),
        );
      },
    );
  });

  // A cobrança é uma order (Orders API, Issue #35): o aviso de `payment` não é dela.
  it.each(['merchant_order', 'payment'])(
    'CA6: aviso autêntico de tipo %s → 200, sem consultar o provedor e sem mudar nada',
    async (type) => {
      const before = await snapshot();

      const response = await request(app.getHttpServer())
        .post(`/webhooks/mercadopago?data.id=${CHARGE_ID}&type=${type}`)
        .set('x-signature', signed())
        .set('x-request-id', REQUEST_ID)
        .send(body(type))
        .expect(200);

      expect(response.body).toEqual({ data: null });
      expect(getPayment).not.toHaveBeenCalled();
      expect(await snapshot()).toEqual(before);
      expect(await prisma.paymentEvent.count()).toBe(0);
    },
  );
  describe('CA1: aviso de pagamento aprovado', () => {
    it('confirma a compra, as reservas e o pagamento, registra o aviso e a grade mostra Reservado', async () => {
      getPayment.mockResolvedValue(approved());

      const response = await notify().expect(200);

      expect(response.body).toEqual({ data: null });
      expect(getPayment).toHaveBeenCalledExactlyOnceWith(CHARGE_ID);
      const purchase = await snapshot();
      expect(purchase.status).toBe('CONFIRMED');
      expect(purchase.reservations.map((r) => r.status)).toEqual([
        'CONFIRMED',
        'CONFIRMED',
      ]);
      expect(purchase.payment).toMatchObject({
        status: 'APPROVED',
        paidAt: NOW,
      });
      expect(purchase.cancelCodePending).toMatch(
        /^[A-HJ-NP-Z2-9]{5}(-[A-HJ-NP-Z2-9]{5}){5}$/,
      );
      expect(purchase.cancelCodeHash).toBe(
        hashCancelCode(purchase.cancelCodePending ?? ''),
      );
      expect(purchase.payment?.events).toEqual([
        expect.objectContaining({
          providerEventId: EVENT_ID,
          type: 'order',
          payload: { ...body('order'), data: { id: CHARGE_ID } },
          receivedAt: expect.any(Date) as Date,
        }),
      ]);

      const grid = await request(app.getHttpServer())
        .get(`/courts/${courtId}/slots`)
        .query({ date: SUNDAY })
        .expect(200);
      const slots = (
        grid.body as {
          data: {
            slots: { startsAt: string; status: string; reservedBy?: string }[];
          };
        }
      ).data.slots;
      for (const startsAt of [SUNDAY_8AM, SUNDAY_9AM]) {
        expect(slots.find((slot) => slot.startsAt === startsAt)).toMatchObject({
          status: 'RESERVED',
          reservedBy: 'maria.silva',
        });
      }
    });
    // O aviso como o Mercado Pago manda de verdade (#38): o id da order em maiúsculas
    // na URL, mas assinado em minúsculas, e o corpo sem `id`.
    it('o aviso real do Mercado Pago confirma a compra e fica registrado por data.id + action', async () => {
      getPayment.mockResolvedValue(approved());

      await request(app.getHttpServer())
        .post(`/webhooks/mercadopago?data.id=${CHARGE_ID}&type=order`)
        .set('x-signature', signed({ dataId: CHARGE_ID.toLowerCase() }))
        .set('x-request-id', REQUEST_ID)
        .send({
          action: 'order.processed',
          api_version: 'v1',
          data: {
            id: CHARGE_ID,
            status: 'processed',
            status_detail: 'accredited',
          },
          date_created: '2030-06-02T09:00:00.000Z',
          live_mode: false,
          type: 'order',
          user_id: '3910361836',
        })
        .expect(200);

      const purchase = await snapshot();
      expect(purchase.status).toBe('CONFIRMED');
      expect(purchase.payment?.events.map((e) => e.providerEventId)).toEqual([
        `${CHARGE_ID}:order.processed`,
      ]);
    });
  });

  describe('CA3: aviso autêntico que não confirma', () => {
    it.each([
      {
        caso: 'pendente',
        answer: () => approved({ status: 'pending' }),
        motivo: 'pagamento com status pending',
      },
      {
        caso: 'recusado',
        answer: () => approved({ status: 'rejected' }),
        motivo: 'pagamento com status rejected',
      },
      {
        caso: 'cancelado',
        answer: () => approved({ status: 'cancelled' }),
        motivo: 'pagamento com status cancelled',
      },
      {
        caso: 'pagamento que não existe',
        answer: () => null,
        motivo: 'o provedor não encontrou o pagamento',
      },
      {
        caso: 'valor diferente',
        answer: () => approved({ amountCents: 15999 }),
        motivo: 'valor diferente do gravado',
      },
      {
        caso: 'external_reference de outra compra',
        answer: () =>
          approved({
            externalReference: '00000000-0000-4000-8000-000000000000',
          }),
        motivo: 'external_reference de outra compra',
      },
      {
        caso: 'id do pagamento diferente da cobrança',
        answer: () => approved({ id: '654321' }),
        motivo: 'id do pagamento diferente da cobrança',
      },
    ])(
      '$caso → 200, compra e pagamento iguais, aviso registrado, motivo no log',
      async ({ answer, motivo }) => {
        getPayment.mockResolvedValue(answer());
        const before = await snapshot();

        const response = await notify().expect(200);

        expect(response.body).toEqual({ data: null });
        const after = await snapshot();
        // Antes não havia aviso registrado: fora o aviso, nada mudou.
        expect({ ...after, payment: { ...after.payment, events: [] } }).toEqual(
          before,
        );
        expect(after.payment?.events.map((e) => e.providerEventId)).toEqual([
          EVENT_ID,
        ]);
        expect(warn).toHaveBeenCalledExactlyOnceWith(
          `Aviso ${EVENT_ID} não confirmou a compra ${purchaseId}: ${motivo}.`,
        );
      },
    );

    // TODO #5: pagamento aprovado de compra já EXPIRED é a RN18; aqui não confirma.
    it.each(['EXPIRED', 'CANCELLED'] as const)(
      'aprovado para compra %s → 200, compra, reservas e pagamento iguais, motivo no log',
      async (status) => {
        await prisma.purchase.update({
          where: { id: purchaseId },
          data: {
            status,
            reservations: { updateMany: { where: {}, data: { status } } },
          },
        });
        getPayment.mockResolvedValue(approved());
        const before = await snapshot();

        await notify().expect(200);

        const after = await snapshot();
        expect({ ...after, payment: { ...after.payment, events: [] } }).toEqual(
          before,
        );
        expect(warn).toHaveBeenCalledExactlyOnceWith(
          `Aviso ${EVENT_ID} não confirmou a compra ${purchaseId}: compra não está PENDING.`,
        );
      },
    );

    it('cobrança desconhecida → 200 sem consultar o provedor, sem mudar nada, motivo no log', async () => {
      const before = await snapshot();

      await notify('999999').expect(200);

      expect(getPayment).not.toHaveBeenCalled();
      expect(await snapshot()).toEqual(before);
      expect(await prisma.paymentEvent.count()).toBe(0);
      expect(warn).toHaveBeenCalledExactlyOnceWith(
        'Aviso de cobrança desconhecida 999999: ignorado.',
      );
    });

    it('aviso sem action no corpo → 200 sem consultar o provedor, sem mudar nada, motivo no log', async () => {
      const before = await snapshot();

      await request(app.getHttpServer())
        .post(`/webhooks/mercadopago?data.id=${CHARGE_ID}&type=order`)
        .set('x-signature', signed())
        .set('x-request-id', REQUEST_ID)
        .send({ ...body('order'), action: undefined })
        .expect(200);

      expect(getPayment).not.toHaveBeenCalled();
      expect(await snapshot()).toEqual(before);
      expect(await prisma.paymentEvent.count()).toBe(0);
      expect(warn).toHaveBeenCalledExactlyOnceWith(
        `Aviso da cobrança ${CHARGE_ID} sem action: ignorado.`,
      );
    });
  });

  it('CA5: provedor falhando → 502, nada muda e nenhum aviso registrado', async () => {
    getPayment.mockRejectedValue(
      new BadGatewayException('Não foi possível consultar o pagamento.'),
    );
    const before = await snapshot();

    const response = await notify().expect(502);

    expect(response.body).toMatchObject({ statusCode: 502 });
    expect(await snapshot()).toEqual(before);
    expect(await prisma.paymentEvent.count()).toBe(0);
  });

  describe('CA4: o mesmo pagamento confirmado uma vez só', () => {
    /** Uma confirmação só: uma gravação, um código, o `paidAt` do relógio fixo e um `PaymentEvent` por `id`. */
    async function expectConfirmedOnce(eventIds: string[]) {
      // O hash e o paidAt sozinhos não pegam uma segunda gravação em corrida.
      expect(markApproved).toHaveBeenCalledOnce();
      const purchase = await snapshot();
      expect(purchase.status).toBe('CONFIRMED');
      expect(purchase.payment).toMatchObject({
        status: 'APPROVED',
        paidAt: NOW,
      });
      expect(purchase.cancelCodeHash).toBe(
        hashCancelCode(purchase.cancelCodePending ?? ''),
      );
      expect(
        purchase.payment?.events.map((e) => e.providerEventId).sort(),
      ).toEqual(eventIds);
      return purchase;
    }

    it('mesmo aviso duas vezes em sequência → 200 e 200, o segundo reconhecido como repetido sem consultar o provedor', async () => {
      getPayment.mockResolvedValue(approved());

      await notify().expect(200);
      const first = await snapshot();
      // Se o repetido regravasse, o paidAt seria outro.
      now = new Date(NOW.getTime() + 60_000);
      const response = await notify().expect(200);

      expect(response.body).toEqual({ data: null });
      expect(getPayment).toHaveBeenCalledOnce();
      expect(await expectConfirmedOnce([EVENT_ID])).toEqual(first);
      expect(warn).toHaveBeenCalledExactlyOnceWith(
        `Aviso ${EVENT_ID} repetido: ignorado.`,
      );
    });

    it('dois avisos de action diferente do mesmo pagamento em sequência → 200 e 200, uma confirmação e um evento por action', async () => {
      getPayment.mockResolvedValue(approved());

      await notify(CHARGE_ID, 'order.action_required').expect(200);
      const first = await snapshot();
      now = new Date(NOW.getTime() + 60_000);
      await notify(CHARGE_ID, 'order.processed').expect(200);

      const after = await expectConfirmedOnce([
        `${CHARGE_ID}:order.action_required`,
        EVENT_ID,
      ]);
      expect({ ...after, payment: { ...after.payment, events: [] } }).toEqual({
        ...first,
        payment: { ...first.payment, events: [] },
      });
    });

    it.each([
      {
        caso: 'mesmo aviso',
        actions: ['order.processed', 'order.processed'],
        ids: [EVENT_ID],
      },
      {
        caso: 'dois avisos de action diferente',
        actions: ['order.action_required', 'order.processed'],
        ids: [`${CHARGE_ID}:order.action_required`, EVENT_ID],
      },
    ])(
      '$caso em Promise.all → todos 200, uma confirmação e um evento por action',
      async ({ actions, ids }) => {
        // O dublê segura a primeira consulta até a segunda chegar: os dois
        // avisos passam da checagem do id antes de algum ser registrado.
        let release!: () => void;
        const bothCalled = new Promise<void>((resolve) => (release = resolve));
        getPayment.mockImplementation(async () => {
          if (getPayment.mock.calls.length === 2) release();
          await bothCalled;
          return approved();
        });

        const responses = await Promise.all(
          actions.map((action) => notify(CHARGE_ID, action)),
        );

        expect(responses.map((r) => r.status)).toEqual([200, 200]);
        expect(getPayment).toHaveBeenCalledTimes(2);
        await expectConfirmedOnce(ids);
      },
    );

    it('aviso que levou 502 não é tratado como repetido no reenvio', async () => {
      getPayment.mockRejectedValueOnce(
        new BadGatewayException('Não foi possível consultar o pagamento.'),
      );
      getPayment.mockResolvedValueOnce(approved());

      await notify().expect(502);
      await notify().expect(200);

      expect(getPayment).toHaveBeenCalledTimes(2);
      await expectConfirmedOnce([EVENT_ID]);
    });
  });
});

// CA15: o provedor local de verdade (sem dublê do PAYMENT_GATEWAY), com o aviso
// montado pela mesma função do comando `npm run pix:pagar`.
describe('Simular pagamento pelo provedor local (e2e)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  const clock: Clock = { now: () => NOW };
  let purchaseId: string;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(CLOCK)
      .useValue(clock)
      .compile();
    app = moduleRef.createNestApplication();
    await app.init();
    prisma = app.get(PrismaService);
  });

  afterAll(async () => {
    await app?.close();
  });

  beforeEach(async () => {
    await resetDatabase(prisma);
    const arena = await prisma.arena.create({
      data: { name: 'Arena de Teste', address: 'Rua de Teste, 1' },
    });
    const courtId = (
      await prisma.court.create({
        data: { name: 'Quadra 1', arenaId: arena.id },
      })
    ).id;
    await prisma.scheduleRule.create({
      data: {
        courtId,
        weekday: 0,
        startHour: 8,
        endHour: 10,
        priceCents: 8000,
      },
    });
    const held = await request(app.getHttpServer())
      .post('/purchases')
      .send({ slots: [{ courtId, startsAt: SUNDAY_8AM }] })
      .expect(201);
    purchaseId = (held.body as { data: { id: string } }).data.id;
    await request(app.getHttpServer())
      .post(`/purchases/${purchaseId}/checkout`)
      .send({ email: 'maria.silva@exemplo.com', phone: '11988887777' })
      .expect(201);
  });

  it('com a marca de pago, o aviso assinado do comando confirma a compra', async () => {
    const payment = await prisma.payment.update({
      where: { purchaseId },
      data: { simulatedPaidAt: NOW },
    });
    const notice = buildSignedNotice({
      chargeId: payment.providerChargeId ?? '',
      secret: SECRET,
      port: '3000',
      now: NOW,
      eventId: 'simulado-1',
    });
    const { pathname, search } = new URL(notice.url);

    await request(app.getHttpServer())
      .post(pathname + search)
      .set(notice.headers)
      .send(notice.body)
      .expect(200);

    const purchase = await prisma.purchase.findUniqueOrThrow({
      where: { id: purchaseId },
      include: { payment: { include: { events: true } } },
    });
    expect(purchase.status).toBe('CONFIRMED');
    expect(purchase.payment).toMatchObject({ status: 'APPROVED', paidAt: NOW });
    expect(purchase.payment?.events.map((e) => e.providerEventId)).toEqual([
      `${purchase.payment?.providerChargeId}:order.processed`,
    ]);
  });

  it('sem a marca, o Conferir pagamento responde PENDING', async () => {
    const response = await request(app.getHttpServer())
      .post(`/purchases/${purchaseId}/confirm`)
      .expect(200);

    expect(response.body).toMatchObject({ data: { status: 'PENDING' } });
    expect(
      (await prisma.purchase.findUniqueOrThrow({ where: { id: purchaseId } }))
        .status,
    ).toBe('PENDING');
  });
});
