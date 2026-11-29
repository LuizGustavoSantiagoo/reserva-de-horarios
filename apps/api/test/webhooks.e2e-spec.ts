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
import { resetDatabase } from './helpers/db.js';
import { withoutTimestamp } from './helpers/error-body.js';

const NOW = new Date('2030-06-02T09:00:00.000Z');
// O `ts` do x-signature é em segundos.
const TS = NOW.getTime() / 1000;
// O mesmo do vitest.config.e2e.ts.
const SECRET = 'segredo-de-teste-e2e';
const CHARGE_ID = '123456';
const REQUEST_ID = 'req-e2e-1';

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

// O corpo que o Mercado Pago manda: só o `id` dele é usado (a partir da Tarefa 4).
function body(type: string) {
  return {
    id: 98765,
    type,
    action: `${type}.updated`,
    live_mode: false,
    data: { id: CHARGE_ID },
  };
}

describe('POST /webhooks/mercadopago (e2e)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  const clock: Clock = { now: () => NOW };
  const getPayment = vi.fn<PaymentGateway['getPayment']>();
  const gateway: PaymentGateway = {
    provider: 'duble',
    createPixCharge: vi.fn(),
    getPayment,
  };
  let purchaseId: string;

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
    await resetDatabase(prisma);
    purchaseId = (
      await prisma.purchase.create({
        data: {
          customerEmail: 'cliente@example.com',
          customerPhone: '11999990000',
          status: 'PENDING',
          totalCents: 8000,
          holdExpiresAt: new Date('2030-06-02T09:03:00.000Z'),
          payment: {
            create: {
              provider: 'duble',
              providerChargeId: CHARGE_ID,
              amountCents: 8000,
              status: 'PENDING',
              pixQrCode: 'copia-e-cola',
              pixQrCodeBase64: 'qr',
              expiresAt: new Date('2030-06-02T09:15:00.000Z'),
            },
          },
        },
      })
    ).id;
  });

  function snapshot() {
    return prisma.purchase.findUniqueOrThrow({
      where: { id: purchaseId },
      include: { payment: { include: { events: true } } },
    });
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
        const path = `/webhooks/mercadopago?data.id=${dataId}&type=payment`;

        const req = request(app.getHttpServer())
          .post(path)
          .set('x-request-id', REQUEST_ID);
        if (xSignature) req.set('x-signature', xSignature);
        const response = await req.send(body('payment')).expect(401);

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
      },
    );
  });

  it('CA6: aviso autêntico de tipo merchant_order → 200, sem consultar o provedor e sem mudar nada', async () => {
    const before = await snapshot();

    const response = await request(app.getHttpServer())
      .post(`/webhooks/mercadopago?data.id=${CHARGE_ID}&type=merchant_order`)
      .set('x-signature', signed())
      .set('x-request-id', REQUEST_ID)
      .send(body('merchant_order'))
      .expect(200);

    expect(response.body).toEqual({ data: null });
    expect(getPayment).not.toHaveBeenCalled();
    expect(await snapshot()).toEqual(before);
    expect(await prisma.paymentEvent.count()).toBe(0);
  });
});
