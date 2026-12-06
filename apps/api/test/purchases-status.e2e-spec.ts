import { BadGatewayException, INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { ThrottlerStorage } from '@nestjs/throttler';
import type { ThrottlerStorageService } from '@nestjs/throttler';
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
import { hashCancelCode } from '../src/purchases/cancel-code.js';
import { resetDatabase } from './helpers/db.js';
import { withoutTimestamp } from './helpers/error-body.js';

const NOW = new Date('2030-06-02T09:00:00.000Z');
// O mesmo do vitest.config.e2e.ts.
const SECRET = 'segredo-de-teste-e2e';
const CHARGE_ID = '123456';
const REQUEST_ID = 'req-e2e-1';
// 2030-06-02 é um domingo; 8h e 9h em São Paulo (UTC-3).
const SUNDAY_8AM = '2030-06-02T11:00:00.000Z';
const SUNDAY_9AM = '2030-06-02T12:00:00.000Z';
const MISSING_ID = '00000000-0000-4000-8000-000000000000';

describe('GET /purchases/:id, POST /purchases/:id/cancel-code e POST /purchases/:id/confirm (e2e)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  const clock: Clock = { now: () => NOW };
  const getPayment = vi.fn<PaymentGateway['getPayment']>();
  const createPixCharge = vi.fn<PaymentGateway['createPixCharge']>();
  const gateway: PaymentGateway = {
    provider: 'duble',
    createPixCharge,
    getPayment,
  };
  let purchaseId: string;
  let courtId: string;
  // Conta as confirmações gravadas (CA11): só o `confirmPaid` que passou da trava de PENDING o chama.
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
    markApproved.mockRestore();
    await app?.close();
  });

  beforeEach(async () => {
    // Todos os pedidos saem da mesma origem: zera o contador do limite do Conferir (CA14)
    // para nenhum teste herdar as conferências do anterior.
    app.get<ThrottlerStorageService>(ThrottlerStorage).onApplicationShutdown();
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
          { courtId, startsAt: SUNDAY_9AM },
          { courtId, startsAt: SUNDAY_8AM },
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

  /** O provedor dizendo: pagamento aprovado desta compra, da cobrança e do valor gravados. */
  function approved(): ProviderPayment {
    return {
      id: CHARGE_ID,
      status: 'approved',
      externalReference: purchaseId,
      amountCents: 16000,
    };
  }

  /** O aviso de pagamento assinado, como o Mercado Pago manda. */
  function notify() {
    return request(app.getHttpServer())
      .post(`/webhooks/mercadopago?data.id=${CHARGE_ID}&type=order`)
      .set(
        'x-signature',
        signWebhook({
          dataId: CHARGE_ID,
          requestId: REQUEST_ID,
          ts: NOW.getTime() / 1000,
          secret: SECRET,
        }),
      )
      .set('x-request-id', REQUEST_ID)
      .send({
        type: 'order',
        action: 'order.processed',
        data: { id: CHARGE_ID },
      });
  }

  /** Confirma a compra pelo caminho real: aviso assinado e o provedor dizendo aprovado. */
  async function confirmByNotice(): Promise<void> {
    getPayment.mockResolvedValue(approved());
    await notify().expect(200);
    expect((await snapshot()).status).toBe('CONFIRMED');
  }

  function confirm(id = purchaseId) {
    return request(app.getHttpServer()).post(`/purchases/${id}/confirm`);
  }

  function cancelCode(id = purchaseId) {
    return request(app.getHttpServer()).post(`/purchases/${id}/cancel-code`);
  }

  describe('CA7: GET /purchases/:id', () => {
    it.each([
      { status: 'PENDING', confirm: false },
      { status: 'CONFIRMED', confirm: true },
    ])(
      'compra $status → 200 só com status, total e horários, sem mudar o banco',
      async ({ status, confirm }) => {
        if (confirm) await confirmByNotice();
        const before = await snapshot();

        const response = await request(app.getHttpServer())
          .get(`/purchases/${purchaseId}`)
          .expect(200);

        // toEqual exato: nem e-mail, nem telefone, nem dado do pagamento (RN06).
        expect(response.body).toEqual({
          data: {
            status,
            totalCents: 16000,
            slots: [
              { courtId, startsAt: SUNDAY_8AM, priceCents: 8000 },
              { courtId, startsAt: SUNDAY_9AM, priceCents: 8000 },
            ],
          },
        });
        expect(await snapshot()).toEqual(before);
      },
    );
  });

  describe('CA7: POST /purchases/:id/cancel-code', () => {
    it('compra confirmada → 200 com o código do hash gravado, no-store, e a cópia apagada', async () => {
      await confirmByNotice();
      const { cancelCodeHash } = await snapshot();

      const response = await cancelCode().expect(200);

      const { data } = response.body as { data: { cancelCode: string } };
      expect(Object.keys(data)).toEqual(['cancelCode']);
      expect(hashCancelCode(data.cancelCode)).toBe(cancelCodeHash);
      expect(response.headers['cache-control']).toBe('no-store');
      const after = await snapshot();
      expect(after.cancelCodePending).toBeNull();
      expect(after.cancelCodeHash).toBe(cancelCodeHash);
    });

    it('segundo pedido → 410, sem mudar nada', async () => {
      await confirmByNotice();
      await cancelCode().expect(200);
      const before = await snapshot();

      const response = await cancelCode().expect(410);

      expect(
        withoutTimestamp(response.body as Record<string, unknown>),
      ).toEqual({
        statusCode: 410,
        error: 'Gone',
        message: 'O código de cancelamento já foi entregue.',
        path: `/purchases/${purchaseId}/cancel-code`,
      });
      expect(await snapshot()).toEqual(before);
    });

    it('dois pedidos simultâneos → um 200 com o código e um 410', async () => {
      await confirmByNotice();
      const { cancelCodeHash } = await snapshot();

      const responses = await Promise.all([cancelCode(), cancelCode()]);

      expect(responses.map((r) => r.status).sort((a, b) => a - b)).toEqual([
        200, 410,
      ]);
      const delivered = responses.find((r) => r.status === 200);
      const { data } = (delivered?.body ?? {}) as {
        data: { cancelCode: string };
      };
      expect(hashCancelCode(data.cancelCode)).toBe(cancelCodeHash);
      expect((await snapshot()).cancelCodePending).toBeNull();
    });

    it('compra PENDING → 409, sem mudar nada', async () => {
      const before = await snapshot();

      const response = await cancelCode().expect(409);

      expect(
        withoutTimestamp(response.body as Record<string, unknown>),
      ).toEqual({
        statusCode: 409,
        error: 'Conflict',
        message: 'Esta compra ainda não foi confirmada.',
        path: `/purchases/${purchaseId}/cancel-code`,
      });
      expect(await snapshot()).toEqual(before);
    });
  });

  describe('POST /purchases/:id/confirm', () => {
    const slots = () => [
      { courtId, startsAt: SUNDAY_8AM, priceCents: 8000 },
      { courtId, startsAt: SUNDAY_9AM, priceCents: 8000 },
    ];

    it('CA10: pago → 200 CONFIRMED com o código, no-store, compra confirmada e a cópia apagada', async () => {
      getPayment.mockResolvedValue(approved());

      const response = await confirm().expect(200);

      expect(getPayment).toHaveBeenCalledExactlyOnceWith(CHARGE_ID);
      const { data } = response.body as {
        data: { cancelCode: string };
      };
      expect(data).toEqual({
        status: 'CONFIRMED',
        totalCents: 16000,
        slots: slots(),
        cancelCode: expect.any(String) as string,
      });
      expect(response.headers['cache-control']).toBe('no-store');
      const after = await snapshot();
      expect(after.cancelCodeHash).toBe(hashCancelCode(data.cancelCode));
      expect(after.cancelCodePending).toBeNull();
      expect(after.reservations.map((r) => r.status)).toEqual([
        'CONFIRMED',
        'CONFIRMED',
      ]);
      expect(after.payment).toMatchObject({ status: 'APPROVED', paidAt: NOW });
      expect(markApproved).toHaveBeenCalledOnce();
      // O código já foi entregue pelo /confirm (CA7).
      await cancelCode().expect(410);
    });

    it.each([
      {
        caso: 'pendente',
        provided: (): ProviderPayment => ({ ...approved(), status: 'pending' }),
      },
      {
        caso: 'aprovado com outro valor',
        provided: (): ProviderPayment => ({ ...approved(), amountCents: 1 }),
      },
      { caso: 'inexistente no provedor', provided: () => null },
    ])(
      'CA10: provedor diz $caso → 200 PENDING sem código e nada muda',
      async ({ provided }) => {
        getPayment.mockResolvedValue(provided());
        const before = await snapshot();

        const response = await confirm().expect(200);

        expect(getPayment).toHaveBeenCalledExactlyOnceWith(CHARGE_ID);
        expect(response.body).toEqual({
          data: { status: 'PENDING', totalCents: 16000, slots: slots() },
        });
        expect(await snapshot()).toEqual(before);
      },
    );

    it.each(['HELD', 'EXPIRED', 'CANCELLED'] as const)(
      'CA12: compra %s → 409 sem consultar o provedor e nada muda',
      async (status) => {
        await prisma.purchase.update({
          where: { id: purchaseId },
          data: { status },
        });
        const before = await snapshot();

        const response = await confirm().expect(409);

        expect(
          withoutTimestamp(response.body as Record<string, unknown>),
        ).toEqual({
          statusCode: 409,
          error: 'Conflict',
          message: 'Esta compra não está aguardando pagamento.',
          path: `/purchases/${purchaseId}/confirm`,
        });
        expect(getPayment).not.toHaveBeenCalled();
        expect(await snapshot()).toEqual(before);
      },
    );

    it('CA11/CA12: compra já confirmada pelo aviso → 200 CONFIRMED sem código, sem consultar e sem gravar', async () => {
      await confirmByNotice();
      getPayment.mockClear();
      markApproved.mockClear();
      const before = await snapshot();

      const response = await confirm().expect(200);

      expect(response.body).toEqual({
        data: { status: 'CONFIRMED', totalCents: 16000, slots: slots() },
      });
      expect(getPayment).not.toHaveBeenCalled();
      expect(markApproved).not.toHaveBeenCalled();
      expect(await snapshot()).toEqual(before);
      // A tela busca o código pelo cancel-code (CA9).
      await cancelCode().expect(200);
    });

    it('CA13: provedor falhando → 502 com a mensagem e nada muda', async () => {
      getPayment.mockRejectedValue(
        new BadGatewayException(
          'Não foi possível conferir o pagamento agora. Tente de novo.',
        ),
      );
      const before = await snapshot();

      const response = await confirm().expect(502);

      expect(
        withoutTimestamp(response.body as Record<string, unknown>),
      ).toEqual({
        statusCode: 502,
        error: 'Bad Gateway',
        message: 'Não foi possível conferir o pagamento agora. Tente de novo.',
        path: `/purchases/${purchaseId}/confirm`,
      });
      expect(await snapshot()).toEqual(before);
    });

    it('CA11: aviso e botão em Promise.all → uma confirmação, um código, entregue uma vez só', async () => {
      // O dublê segura a primeira consulta até a segunda chegar: os dois
      // caminhos passam da leitura de PENDING antes de algum confirmar.
      let release!: () => void;
      const bothCalled = new Promise<void>((resolve) => (release = resolve));
      getPayment.mockImplementation(async () => {
        if (getPayment.mock.calls.length === 2) release();
        await bothCalled;
        return approved();
      });

      const [byNotice, byCheck] = await Promise.all([notify(), confirm()]);

      expect([byNotice.status, byCheck.status]).toEqual([200, 200]);
      expect(getPayment).toHaveBeenCalledTimes(2);
      expect(markApproved).toHaveBeenCalledOnce();
      const { data } = byCheck.body as {
        data: { status: string; cancelCode?: string };
      };
      expect(data.status).toBe('CONFIRMED');
      // Quem não recebeu o código no /confirm o busca no cancel-code; só um dos dois o recebe.
      const later = await cancelCode();
      const delivered = [
        data.cancelCode,
        later.status === 200
          ? (later.body as { data: { cancelCode: string } }).data.cancelCode
          : undefined,
      ].filter((code) => code !== undefined);
      expect(delivered).toHaveLength(1);
      const after = await snapshot();
      expect(after.cancelCodeHash).toBe(hashCancelCode(delivered[0]));
      expect(after.cancelCodePending).toBeNull();
      expect(after.payment?.paidAt).toEqual(NOW);
    });

    it('CA14: 6 conferências seguidas da mesma origem → a 6ª dá 429 sem consultar o provedor', async () => {
      getPayment.mockResolvedValue({ ...approved(), status: 'pending' });
      for (let i = 0; i < 5; i++) await confirm().expect(200);

      const response = await confirm().expect(429);

      expect(
        withoutTimestamp(response.body as Record<string, unknown>),
      ).toEqual({
        statusCode: 429,
        error: 'Too Many Requests',
        message: 'Muitas tentativas. Aguarde um minuto e tente de novo.',
        path: `/purchases/${purchaseId}/confirm`,
      });
      expect(getPayment).toHaveBeenCalledTimes(5);
    });
  });

  describe('CA7: id inexistente ou que não é UUID', () => {
    const routes = [
      {
        rota: 'GET /purchases/:id',
        send: (id: string) =>
          request(app.getHttpServer()).get(`/purchases/${id}`),
        path: (id: string) => `/purchases/${id}`,
      },
      {
        rota: 'POST /purchases/:id/cancel-code',
        send: (id: string) => cancelCode(id),
        path: (id: string) => `/purchases/${id}/cancel-code`,
      },
      {
        rota: 'POST /purchases/:id/confirm',
        send: (id: string) => confirm(id),
        path: (id: string) => `/purchases/${id}/confirm`,
      },
    ];

    it.each(routes)(
      '$rota com id inexistente → 404',
      async ({ send, path }) => {
        const response = await send(MISSING_ID).expect(404);

        expect(
          withoutTimestamp(response.body as Record<string, unknown>),
        ).toEqual({
          statusCode: 404,
          error: 'Not Found',
          message: 'compra não encontrada',
          path: path(MISSING_ID),
        });
      },
    );

    it.each(routes)(
      '$rota com id que não é UUID → 400 apontando o campo',
      async ({ send, path }) => {
        const response = await send('compra-1').expect(400);

        const error = response.body as {
          fields?: Record<string, string[]>;
        };
        expect(withoutTimestamp(error)).toMatchObject({
          statusCode: 400,
          error: 'Bad Request',
          message: 'Dados inválidos.',
          path: path('compra-1'),
        });
        expect(Object.keys(error.fields ?? {})).toEqual(['id']);
      },
    );
  });
});
