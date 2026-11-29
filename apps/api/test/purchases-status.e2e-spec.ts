import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { AppModule } from '../src/app.module.js';
import { CLOCK } from '../src/common/clock.js';
import type { Clock } from '../src/common/clock.js';
import { PAYMENT_GATEWAY } from '../src/payments/payment-gateway.js';
import type { PaymentGateway } from '../src/payments/payment-gateway.js';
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

describe('GET /purchases/:id e POST /purchases/:id/cancel-code (e2e)', () => {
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
    await app?.close();
  });

  beforeEach(async () => {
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

  /** Confirma a compra pelo caminho real: aviso assinado e o provedor dizendo aprovado. */
  async function confirmByNotice(): Promise<void> {
    getPayment.mockResolvedValue({
      id: CHARGE_ID,
      status: 'approved',
      externalReference: purchaseId,
      amountCents: 16000,
    });
    await request(app.getHttpServer())
      .post(`/webhooks/mercadopago?data.id=${CHARGE_ID}&type=payment`)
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
      .send({ id: 98765, type: 'payment', data: { id: CHARGE_ID } })
      .expect(200);
    expect((await snapshot()).status).toBe('CONFIRMED');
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
