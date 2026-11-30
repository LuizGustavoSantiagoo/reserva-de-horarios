import { BadGatewayException, INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { AppModule } from '../src/app.module.js';
import { CLOCK } from '../src/common/clock.js';
import type { Clock } from '../src/common/clock.js';
import { PAYMENT_GATEWAY } from '../src/payments/payment-gateway.js';
import type {
  PaymentGateway,
  PixChargeInput,
} from '../src/payments/payment-gateway.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { createReservation, resetDatabase } from './helpers/db.js';
import { withoutTimestamp } from './helpers/error-body.js';

// 2030-06-02 é um domingo (weekday 0) e 2030-06-03, uma segunda (weekday 1).
// São Paulo está em UTC-3: 8h em São Paulo são 11h em UTC.
const SUNDAY = '2030-06-02';
// 6h de domingo em São Paulo: antes de qualquer horário da agenda.
const NOW = new Date('2030-06-02T09:00:00.000Z');
// 8h de domingo e 14h de segunda em São Paulo.
const SUNDAY_8AM = '2030-06-02T11:00:00.000Z';
const MONDAY_2PM = '2030-06-03T17:00:00.000Z';
// 9h de domingo em São Paulo.
const SUNDAY_9AM = '2030-06-02T12:00:00.000Z';
const HOLD_EXPIRED_MESSAGE =
  'O prazo da pré-reserva acabou. Escolha os horários de novo.';
const BUSY_MESSAGE =
  'Alguém está reservando estes horários agora. Eles podem voltar em instantes.';

describe('pré-reserva (e2e)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  const clock: Clock = { now: () => NOW };
  // Dublê do gateway: cada teste diz o que ele faz e confere com o que foi chamado.
  const createPixCharge = vi.fn<PaymentGateway['createPixCharge']>();
  const gateway: PaymentGateway = {
    provider: 'duble',
    createPixCharge,
    getPayment: vi.fn(),
  };
  let court1: string;
  let court2: string;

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
    createPixCharge.mockReset();
    await resetDatabase(prisma);
    const arena = await prisma.arena.create({
      data: { name: 'Arena de Teste', address: 'Rua de Teste, 1' },
    });
    court1 = (
      await prisma.court.create({
        data: { name: 'Quadra 1', arenaId: arena.id },
      })
    ).id;
    court2 = (
      await prisma.court.create({
        data: { name: 'Quadra 2', arenaId: arena.id },
      })
    ).id;
    // Preços diferentes por faixa, para provar que cada reserva leva o da sua.
    await prisma.scheduleRule.createMany({
      data: [
        {
          courtId: court1,
          weekday: 0,
          startHour: 8,
          endHour: 10,
          priceCents: 8000,
        },
        {
          courtId: court1,
          weekday: 0,
          startHour: 18,
          endHour: 22,
          priceCents: 12000,
        },
        {
          courtId: court2,
          weekday: 1,
          startHour: 14,
          endHour: 16,
          priceCents: 9500,
        },
      ],
    });
  });

  describe('POST /purchases', () => {
    it('CA1: pré-reserva horários livres de quadras e dias diferentes, sem token, com o preço da agenda e 3 minutos de prazo', async () => {
      const response = await request(app.getHttpServer())
        .post('/purchases')
        .send({
          slots: [
            { courtId: court1, startsAt: SUNDAY_8AM },
            { courtId: court2, startsAt: MONDAY_2PM },
          ],
        })
        .expect(201);

      const expiresAt = '2030-06-02T09:03:00.000Z';
      expect(response.body).toEqual({
        data: {
          id: expect.any(String) as string,
          holdExpiresAt: expiresAt,
          totalCents: 17500,
          slots: [
            { courtId: court1, startsAt: SUNDAY_8AM, priceCents: 8000 },
            { courtId: court2, startsAt: MONDAY_2PM, priceCents: 9500 },
          ],
          excluded: [],
        },
      });

      const purchase = await prisma.purchase.findUniqueOrThrow({
        where: { id: (response.body as { data: { id: string } }).data.id },
        include: { reservations: { orderBy: { startsAt: 'asc' } } },
      });
      expect(purchase).toMatchObject({
        status: 'HELD',
        totalCents: 17500,
        holdExpiresAt: new Date(expiresAt),
        customerEmail: null,
        customerPhone: null,
      });
      expect(
        purchase.reservations.map(
          ({ courtId, startsAt, priceCents, status }) => ({
            courtId,
            startsAt: startsAt.toISOString(),
            priceCents,
            status,
          }),
        ),
      ).toEqual([
        {
          courtId: court1,
          startsAt: SUNDAY_8AM,
          priceCents: 8000,
          status: 'HELD',
        },
        {
          courtId: court2,
          startsAt: MONDAY_2PM,
          priceCents: 9500,
          status: 'HELD',
        },
      ]);

      const grid = await request(app.getHttpServer())
        .get(`/courts/${court1}/slots`)
        .query({ date: SUNDAY })
        .expect(200);
      const slots = (
        grid.body as { data: { slots: { startsAt: string; status: string }[] } }
      ).data.slots;
      expect(slots.find((slot) => slot.startsAt === SUNDAY_8AM)?.status).toBe(
        'HELD',
      );
      expect(
        slots.find((slot) => slot.startsAt === '2030-06-02T12:00:00.000Z')
          ?.status,
      ).toBe('FREE');
    });

    it('CA1: o preço vem da faixa da agenda em que o horário cai', async () => {
      // 19h de domingo em São Paulo, na faixa das 18h às 22h.
      const response = await request(app.getHttpServer())
        .post('/purchases')
        .send({
          slots: [{ courtId: court1, startsAt: '2030-06-02T22:00:00.000Z' }],
        })
        .expect(201);

      expect(response.body).toMatchObject({
        data: {
          totalCents: 12000,
          slots: [{ priceCents: 12000 }],
        },
      });
    });

    it.each(['HELD', 'PENDING', 'CONFIRMED'] as const)(
      'CA2: horário com reserva %s de outra compra sai em excluded, e o total soma só os que ficaram',
      async (status) => {
        await createReservation(prisma, {
          courtId: court1,
          startsAt: new Date(SUNDAY_8AM),
          status,
          holdExpiresAt: new Date('2030-06-02T09:03:00.000Z'),
        });

        const response = await request(app.getHttpServer())
          .post('/purchases')
          .send({
            slots: [
              { courtId: court1, startsAt: SUNDAY_8AM },
              { courtId: court2, startsAt: MONDAY_2PM },
            ],
          })
          .expect(201);

        const { data } = response.body as {
          data: { id: string } & Record<string, unknown>;
        };
        expect(data).toMatchObject({
          totalCents: 9500,
          slots: [{ courtId: court2, startsAt: MONDAY_2PM, priceCents: 9500 }],
          excluded: [{ courtId: court1, startsAt: SUNDAY_8AM }],
        });
        const purchase = await prisma.purchase.findUniqueOrThrow({
          where: { id: data.id },
          include: { reservations: true },
        });
        expect(purchase.totalCents).toBe(9500);
        expect(
          purchase.reservations.map(({ courtId, startsAt }) => ({
            courtId,
            startsAt: startsAt.toISOString(),
          })),
        ).toEqual([{ courtId: court2, startsAt: MONDAY_2PM }]);
      },
    );

    it('CA3: todos os horários ocupados → 409 e nenhuma compra gravada', async () => {
      await createReservation(prisma, {
        courtId: court1,
        startsAt: new Date(SUNDAY_8AM),
        status: 'HELD',
        holdExpiresAt: new Date('2030-06-02T09:03:00.000Z'),
      });

      const response = await request(app.getHttpServer())
        .post('/purchases')
        .send({ slots: [{ courtId: court1, startsAt: SUNDAY_8AM }] })
        .expect(409);

      expect(withoutTimestamp(response.body)).toEqual({
        statusCode: 409,
        error: 'Conflict',
        message: BUSY_MESSAGE,
        path: '/purchases',
      });
      // Só a compra que já ocupava o horário.
      expect(await prisma.purchase.count()).toBe(1);
      expect(await prisma.reservation.count()).toBe(1);
    });

    it('CA4: dois pedidos simultâneos pelo mesmo horário → só uma compra fica com ele, a outra o recebe em excluded', async () => {
      const post = (slots: { courtId: string; startsAt: string }[]) =>
        request(app.getHttpServer()).post('/purchases').send({ slots });

      const responses = await Promise.all([
        post([
          { courtId: court1, startsAt: SUNDAY_8AM },
          { courtId: court2, startsAt: MONDAY_2PM },
        ]),
        post([
          { courtId: court1, startsAt: SUNDAY_8AM },
          { courtId: court1, startsAt: SUNDAY_9AM },
        ]),
      ]);

      expect(responses.map((r) => r.status)).toEqual([201, 201]);
      const bodies = responses.map(
        (r) =>
          (
            r.body as {
              data: { slots: { startsAt: string }[]; excluded: unknown[] };
            }
          ).data,
      );
      const winners = bodies.filter((b) =>
        b.slots.some((slot) => slot.startsAt === SUNDAY_8AM),
      );
      const losers = bodies.filter((b) =>
        b.excluded.some(
          (slot) =>
            JSON.stringify(slot) ===
            JSON.stringify({ courtId: court1, startsAt: SUNDAY_8AM }),
        ),
      );
      expect(winners).toHaveLength(1);
      expect(losers).toHaveLength(1);
      expect(
        await prisma.reservation.count({
          where: { courtId: court1, startsAt: new Date(SUNDAY_8AM) },
        }),
      ).toBe(1);
    });

    it('CA4: dois pedidos simultâneos pelo único horário → um 201 e um 409, com uma compra só', async () => {
      const post = () =>
        request(app.getHttpServer())
          .post('/purchases')
          .send({ slots: [{ courtId: court1, startsAt: SUNDAY_8AM }] });

      const responses = await Promise.all([post(), post()]);

      expect(responses.map((r) => r.status).sort((a, b) => a - b)).toEqual([
        201, 409,
      ]);
      expect(await prisma.purchase.count()).toBe(1);
      expect(await prisma.reservation.count()).toBe(1);
    });

    describe('CA5: horário que não pode ser reservado', () => {
      const unavailable = (when: string, court: string) =>
        `O horário ${when} da quadra ${court} não pode ser reservado.`;

      // Cada caso pede junto um horário válido: nem ele pode ser gravado.
      const post = (slot: { courtId: string; startsAt: string }) =>
        request(app.getHttpServer())
          .post('/purchases')
          .send({ slots: [{ courtId: court2, startsAt: MONDAY_2PM }, slot] });

      async function expectNothingSaved(
        response: request.Response,
        statusCode: number,
        message: string,
      ): Promise<void> {
        expect(response.status).toBe(statusCode);
        expect(withoutTimestamp(response.body)).toEqual({
          statusCode,
          error: statusCode === 404 ? 'Not Found' : 'Conflict',
          message,
          path: '/purchases',
        });
        expect(await prisma.purchase.count()).toBe(0);
        expect(await prisma.reservation.count()).toBe(0);
      }

      it('bloqueado → 409', async () => {
        await prisma.block.create({
          data: {
            courtId: court1,
            startsAt: new Date(SUNDAY_8AM),
            reason: 'Manutenção',
          },
        });

        const response = await post({ courtId: court1, startsAt: SUNDAY_8AM });

        await expectNothingSaved(
          response,
          409,
          unavailable('02/06/2030 08:00', 'Quadra 1'),
        );
      });

      it('já iniciado (começa agora, dentro da agenda) → 409', async () => {
        await prisma.scheduleRule.create({
          data: {
            courtId: court1,
            weekday: 0,
            startHour: 5,
            endHour: 7,
            priceCents: 5000,
          },
        });

        const response = await post({
          courtId: court1,
          startsAt: NOW.toISOString(),
        });

        await expectNothingSaved(
          response,
          409,
          unavailable('02/06/2030 06:00', 'Quadra 1'),
        );
      });

      it('quadra inativa → 409 com o nome dela', async () => {
        await prisma.court.update({
          where: { id: court1 },
          data: { isActive: false },
        });

        const response = await post({ courtId: court1, startsAt: SUNDAY_8AM });

        await expectNothingSaved(
          response,
          409,
          unavailable('02/06/2030 08:00', 'Quadra 1'),
        );
      });

      it('quadra inexistente → 404', async () => {
        const response = await post({
          courtId: '00000000-0000-4000-8000-000000000000',
          startsAt: SUNDAY_8AM,
        });

        await expectNothingSaved(response, 404, 'quadra não encontrada');
      });

      it('fora da agenda da quadra → 409', async () => {
        // 11h de domingo em São Paulo: entre as faixas das 8h–10h e das 18h–22h.
        const response = await post({
          courtId: court1,
          startsAt: '2030-06-02T14:00:00.000Z',
        });

        await expectNothingSaved(
          response,
          409,
          unavailable('02/06/2030 11:00', 'Quadra 1'),
        );
      });

      it('fora da hora cheia de São Paulo (08:30) → 409', async () => {
        const response = await post({
          courtId: court1,
          startsAt: '2030-06-02T11:30:00.000Z',
        });

        await expectNothingSaved(
          response,
          409,
          unavailable('02/06/2030 08:30', 'Quadra 1'),
        );
      });
    });

    const INVALID_BODIES: {
      caso: string;
      body: () => unknown;
      field: string;
    }[] = [
      { caso: 'sem slots', body: () => ({}), field: 'slots' },
      { caso: 'lista vazia', body: () => ({ slots: [] }), field: 'slots' },
      {
        caso: 'horário repetido na lista',
        body: () => ({
          slots: [
            { courtId: court1, startsAt: SUNDAY_8AM },
            { courtId: court1, startsAt: '2030-06-02T08:00:00-03:00' },
          ],
        }),
        field: 'slots',
      },
      {
        caso: 'courtId que não é UUID',
        body: () => ({
          slots: [{ courtId: 'quadra-1', startsAt: SUNDAY_8AM }],
        }),
        field: 'slots.0.courtId',
      },
      {
        caso: 'startsAt que não é data',
        body: () => ({ slots: [{ courtId: court1, startsAt: 'amanhã cedo' }] }),
        field: 'slots.0.startsAt',
      },
      {
        caso: 'totalCents no corpo',
        body: () => ({
          slots: [{ courtId: court1, startsAt: SUNDAY_8AM }],
          totalCents: 1,
        }),
        field: 'totalCents',
      },
      {
        caso: 'priceCents no horário',
        body: () => ({
          slots: [{ courtId: court1, startsAt: SUNDAY_8AM, priceCents: 1 }],
        }),
        field: 'slots.0.priceCents',
      },
    ];

    it.each(INVALID_BODIES)(
      'CA6: $caso → 400 com fields e nada gravado',
      async ({ body, field }) => {
        const response = await request(app.getHttpServer())
          .post('/purchases')
          .send(body() as object)
          .expect(400);

        const error = response.body as {
          fields?: Record<string, string[]>;
        } & Record<string, unknown>;
        expect(withoutTimestamp(error)).toMatchObject({
          statusCode: 400,
          error: 'Bad Request',
          message: 'Dados inválidos.',
          path: '/purchases',
        });
        expect(Object.keys(error.fields ?? {})).toEqual([field]);
        expect(await prisma.purchase.count()).toBe(0);
        expect(await prisma.reservation.count()).toBe(0);
      },
    );
  });

  describe('POST /purchases/:id/checkout', () => {
    const PIX = {
      providerChargeId: 'cobranca-123',
      pixQrCode: '00020126-copia-e-cola',
      pixQrCodeBase64: 'iVBORw0KGgo=',
    };
    const VALID_BODY = {
      email: '  Maria.Silva@Exemplo.COM ',
      phone: '+55 (11) 98888-7777',
    };

    /** Pré-reserva dois horários pela própria API: o total (17500) vem da agenda. */
    async function holdPurchase(): Promise<string> {
      const response = await request(app.getHttpServer())
        .post('/purchases')
        .send({
          slots: [
            { courtId: court1, startsAt: SUNDAY_8AM },
            { courtId: court2, startsAt: MONDAY_2PM },
          ],
        })
        .expect(201);
      return (response.body as { data: { id: string } }).data.id;
    }

    it('CA9: grava o contato e o Payment antes do gateway, gera o Pix e deixa a compra PENDING por 15 minutos', async () => {
      const purchaseId = await holdPurchase();
      // O que existia no banco no instante da chamada ao gateway.
      let paymentsAtCall: unknown[] = [];
      let purchaseAtCall: unknown;
      createPixCharge.mockImplementation(async () => {
        paymentsAtCall = await prisma.payment.findMany();
        purchaseAtCall = await prisma.purchase.findUnique({
          where: { id: purchaseId },
        });
        return PIX;
      });

      const response = await request(app.getHttpServer())
        .post(`/purchases/${purchaseId}/checkout`)
        .send(VALID_BODY)
        .expect(201);

      const expiresAt = '2030-06-02T09:15:00.000Z';
      expect(response.body).toEqual({
        data: {
          purchaseId,
          totalCents: 17500,
          expiresAt,
          pixQrCode: PIX.pixQrCode,
          pixQrCodeBase64: PIX.pixQrCodeBase64,
        },
      });

      // Item 2: o Payment CREATED, com o total do banco, já existia na chamada.
      expect(paymentsAtCall).toEqual([
        expect.objectContaining({
          purchaseId,
          provider: 'duble',
          amountCents: 17500,
          status: 'CREATED',
          providerChargeId: null,
        }),
      ]);
      expect(purchaseAtCall).toMatchObject({
        customerEmail: 'maria.silva@exemplo.com',
        customerPhone: '11988887777',
      });

      // Item 3: total do banco, e-mail informado, a compra e o Payment.id como chave.
      const payment = await prisma.payment.findUniqueOrThrow({
        where: { purchaseId },
      });
      expect(createPixCharge).toHaveBeenCalledTimes(1);
      expect(createPixCharge).toHaveBeenCalledWith({
        idempotencyKey: payment.id,
        amountCents: 17500,
        payerEmail: 'maria.silva@exemplo.com',
        externalReference: purchaseId,
      } satisfies PixChargeInput);

      // Item 4: o Payment guarda o Pix e vira PENDING; compra e reservas também.
      expect(payment).toMatchObject({
        provider: 'duble',
        providerChargeId: PIX.providerChargeId,
        amountCents: 17500,
        status: 'PENDING',
        pixQrCode: PIX.pixQrCode,
        pixQrCodeBase64: PIX.pixQrCodeBase64,
        expiresAt: new Date(expiresAt),
      });
      const purchase = await prisma.purchase.findUniqueOrThrow({
        where: { id: purchaseId },
        include: { reservations: true },
      });
      expect(purchase).toMatchObject({
        status: 'PENDING',
        customerEmail: 'maria.silva@exemplo.com',
        customerPhone: '11988887777',
      });
      expect(purchase.reservations.map((r) => r.status)).toEqual([
        'PENDING',
        'PENDING',
      ]);
    });

    it('CA9: telefone fixo de 10 dígitos, sem +55, é aceito e guardado só com os dígitos', async () => {
      const purchaseId = await holdPurchase();
      createPixCharge.mockResolvedValue(PIX);

      await request(app.getHttpServer())
        .post(`/purchases/${purchaseId}/checkout`)
        .send({ email: 'ana@exemplo.com', phone: '(11) 3333-4444' })
        .expect(201);

      const purchase = await prisma.purchase.findUniqueOrThrow({
        where: { id: purchaseId },
      });
      expect(purchase.customerPhone).toBe('1133334444');
    });

    const INVALID_CHECKOUTS: {
      caso: string;
      body: Record<string, unknown>;
      field: string;
    }[] = [
      { caso: 'sem e-mail', body: { phone: VALID_BODY.phone }, field: 'email' },
      {
        caso: 'e-mail em branco',
        body: { ...VALID_BODY, email: '   ' },
        field: 'email',
      },
      {
        caso: 'e-mail inválido',
        body: { ...VALID_BODY, email: 'maria@' },
        field: 'email',
      },
      {
        caso: 'e-mail com mais de 254 caracteres',
        body: {
          ...VALID_BODY,
          email: `${'a'.repeat(64)}@${'b'.repeat(186)}.com`,
        },
        field: 'email',
      },
      {
        caso: 'sem telefone',
        body: { email: VALID_BODY.email },
        field: 'phone',
      },
      {
        caso: 'telefone em branco',
        body: { ...VALID_BODY, phone: '' },
        field: 'phone',
      },
      {
        caso: 'telefone com 9 dígitos',
        body: { ...VALID_BODY, phone: '(11) 8888-777' },
        field: 'phone',
      },
      {
        caso: 'telefone com 12 dígitos',
        body: { ...VALID_BODY, phone: '119888877770' },
        field: 'phone',
      },
      {
        caso: 'telefone com letras',
        body: { ...VALID_BODY, phone: '11 9888-7777a' },
        field: 'phone',
      },
      {
        caso: 'amount no corpo',
        body: { ...VALID_BODY, amount: 1 },
        field: 'amount',
      },
      {
        caso: 'totalCents no corpo',
        body: { ...VALID_BODY, totalCents: 1 },
        field: 'totalCents',
      },
    ];

    it.each(INVALID_CHECKOUTS)(
      'CA10: $caso → 400 com fields, nada gravado e o gateway sem chamada',
      async ({ body, field }) => {
        const purchaseId = await holdPurchase();

        const response = await request(app.getHttpServer())
          .post(`/purchases/${purchaseId}/checkout`)
          .send(body)
          .expect(400);

        const error = response.body as {
          fields?: Record<string, string[]>;
        } & Record<string, unknown>;
        expect(withoutTimestamp(error)).toMatchObject({
          statusCode: 400,
          error: 'Bad Request',
          message: 'Dados inválidos.',
          path: `/purchases/${purchaseId}/checkout`,
        });
        expect(Object.keys(error.fields ?? {})).toEqual([field]);
        expect(createPixCharge).not.toHaveBeenCalled();
        expect(await prisma.payment.count()).toBe(0);
        expect(
          await prisma.purchase.findUniqueOrThrow({
            where: { id: purchaseId },
          }),
        ).toMatchObject({
          status: 'HELD',
          customerEmail: null,
          customerPhone: null,
        });
      },
    );

    it('CA13: compra inexistente → 404 "compra não encontrada" e o gateway sem chamada', async () => {
      const id = '00000000-0000-4000-8000-000000000000';

      const response = await request(app.getHttpServer())
        .post(`/purchases/${id}/checkout`)
        .send(VALID_BODY)
        .expect(404);

      expect(withoutTimestamp(response.body)).toEqual({
        statusCode: 404,
        error: 'Not Found',
        message: 'compra não encontrada',
        path: `/purchases/${id}/checkout`,
      });
      expect(createPixCharge).not.toHaveBeenCalled();
      expect(await prisma.payment.count()).toBe(0);
    });

    it('CA13: id que não é UUID → 400 apontando o campo id e o gateway sem chamada', async () => {
      const response = await request(app.getHttpServer())
        .post('/purchases/compra-1/checkout')
        .send(VALID_BODY)
        .expect(400);

      const error = response.body as {
        fields?: Record<string, string[]>;
      } & Record<string, unknown>;
      expect(withoutTimestamp(error)).toMatchObject({
        statusCode: 400,
        error: 'Bad Request',
        message: 'Dados inválidos.',
        path: '/purchases/compra-1/checkout',
      });
      expect(Object.keys(error.fields ?? {})).toEqual(['id']);
      expect(createPixCharge).not.toHaveBeenCalled();
    });

    /** O estado da compra, das reservas e do Payment, para provar que nada mudou. */
    async function snapshot(purchaseId: string): Promise<unknown> {
      return {
        purchase: await prisma.purchase.findUniqueOrThrow({
          where: { id: purchaseId },
          include: { reservations: { orderBy: { startsAt: 'asc' } } },
        }),
        payments: await prisma.payment.findMany(),
      };
    }

    it('CA11: reenvio de compra PENDING → 200 com o mesmo Pix, sem chamar o gateway de novo e sem mudar o banco', async () => {
      const purchaseId = await holdPurchase();
      createPixCharge.mockResolvedValue(PIX);
      const first = await request(app.getHttpServer())
        .post(`/purchases/${purchaseId}/checkout`)
        .send(VALID_BODY)
        .expect(201);
      const before = await snapshot(purchaseId);

      // Outro contato no reenvio: nem ele é gravado.
      const second = await request(app.getHttpServer())
        .post(`/purchases/${purchaseId}/checkout`)
        .send({ email: 'outro@exemplo.com', phone: '11 97777-6666' })
        .expect(200);

      expect(second.body).toEqual(first.body);
      expect(createPixCharge).toHaveBeenCalledTimes(1);
      expect(await snapshot(purchaseId)).toEqual(before);
    });

    it('CA11: dois checkouts simultâneos da mesma compra → 201 e 200 com o mesmo Pix, uma compra PENDING e um Payment só', async () => {
      const purchaseId = await holdPurchase();
      // O dublê segura a primeira chamada até a segunda chegar: as duas
      // requisições passam da guarda com a compra ainda HELD.
      let release!: () => void;
      const bothCalled = new Promise<void>((resolve) => (release = resolve));
      createPixCharge.mockImplementation(async () => {
        if (createPixCharge.mock.calls.length === 2) release();
        await bothCalled;
        return PIX;
      });
      const checkout = () =>
        request(app.getHttpServer())
          .post(`/purchases/${purchaseId}/checkout`)
          .send(VALID_BODY);

      const responses = await Promise.all([checkout(), checkout()]);

      expect(responses.map((r) => r.status).sort((a, b) => a - b)).toEqual([
        200, 201,
      ]);
      expect(responses[0].body).toEqual(responses[1].body);
      // A segunda chamada leva a mesma chave: o gateway não cobra duas vezes.
      const [[firstCall], [secondCall]] = createPixCharge.mock.calls;
      expect(secondCall).toEqual(firstCall);
      const purchase = await prisma.purchase.findUniqueOrThrow({
        where: { id: purchaseId },
        include: { reservations: true },
      });
      expect(purchase.status).toBe('PENDING');
      expect(purchase.reservations.map((r) => r.status)).toEqual([
        'PENDING',
        'PENDING',
      ]);
      expect(await prisma.payment.findMany()).toEqual([
        expect.objectContaining({
          status: 'PENDING',
          providerChargeId: PIX.providerChargeId,
        }),
      ]);
    });

    it('CA12: gateway falhando → 502, compra HELD e Payment CREATED; a nova tentativa leva a mesma chave e o contato da primeira', async () => {
      const purchaseId = await holdPurchase();
      const message = 'Não foi possível gerar o Pix agora. Tente de novo.';
      createPixCharge
        .mockRejectedValueOnce(new BadGatewayException(message))
        .mockResolvedValueOnce(PIX);

      const failed = await request(app.getHttpServer())
        .post(`/purchases/${purchaseId}/checkout`)
        .send(VALID_BODY)
        .expect(502);

      expect(withoutTimestamp(failed.body)).toEqual({
        statusCode: 502,
        error: 'Bad Gateway',
        message,
        path: `/purchases/${purchaseId}/checkout`,
      });
      const held = await prisma.purchase.findUniqueOrThrow({
        where: { id: purchaseId },
        include: { reservations: true },
      });
      // Os mesmos 3 minutos: o prazo não é renovado.
      expect(held).toMatchObject({
        status: 'HELD',
        holdExpiresAt: new Date('2030-06-02T09:03:00.000Z'),
      });
      expect(held.reservations.map((r) => r.status)).toEqual(['HELD', 'HELD']);
      const payments = await prisma.payment.findMany();
      expect(payments).toEqual([
        expect.objectContaining({ status: 'CREATED', providerChargeId: null }),
      ]);

      await request(app.getHttpServer())
        .post(`/purchases/${purchaseId}/checkout`)
        .send({ email: 'outro@exemplo.com', phone: '11 97777-6666' })
        .expect(201);

      const firstCall: PixChargeInput = {
        idempotencyKey: payments[0].id,
        amountCents: 17500,
        payerEmail: 'maria.silva@exemplo.com',
        externalReference: purchaseId,
      };
      expect(createPixCharge.mock.calls).toEqual([[firstCall], [firstCall]]);
      expect(await prisma.payment.count()).toBe(1);
      expect(
        await prisma.purchase.findUniqueOrThrow({ where: { id: purchaseId } }),
      ).toMatchObject({
        status: 'PENDING',
        customerEmail: 'maria.silva@exemplo.com',
        customerPhone: '11988887777',
      });
    });

    it.each([
      // O prazo vence no próprio instante de agora (<=), antes de o cron passar.
      { caso: 'HELD com o prazo vencido', status: 'HELD', holdExpiresAt: NOW },
      {
        caso: 'EXPIRED',
        status: 'EXPIRED',
        holdExpiresAt: new Date('2030-06-02T09:03:00.000Z'),
      },
      {
        caso: 'CANCELLED',
        status: 'CANCELLED',
        holdExpiresAt: new Date('2030-06-02T09:03:00.000Z'),
      },
    ] as const)(
      'CA8: compra $caso → 409 sem gravar nada e sem chamar o gateway',
      async ({ status, holdExpiresAt }) => {
        await createReservation(prisma, {
          courtId: court1,
          startsAt: new Date(SUNDAY_8AM),
          status,
          holdExpiresAt,
        });
        const { id } = await prisma.purchase.findFirstOrThrow();
        const before = await snapshot(id);

        const response = await request(app.getHttpServer())
          .post(`/purchases/${id}/checkout`)
          .send(VALID_BODY)
          .expect(409);

        expect(withoutTimestamp(response.body)).toEqual({
          statusCode: 409,
          error: 'Conflict',
          message: HOLD_EXPIRED_MESSAGE,
          path: `/purchases/${id}/checkout`,
        });
        expect(createPixCharge).not.toHaveBeenCalled();
        expect(await snapshot(id)).toEqual(before);
      },
    );

    it('CA21: compra expirada enquanto o gateway gerava o Pix → 409, compra EXPIRED e o providerChargeId guardado', async () => {
      const purchaseId = await holdPurchase();
      // O cron marca a expiração enquanto o gateway responde.
      createPixCharge.mockImplementation(async () => {
        await prisma.purchase.update({
          where: { id: purchaseId },
          data: { status: 'EXPIRED' },
        });
        await prisma.reservation.updateMany({
          where: { purchaseId },
          data: { status: 'EXPIRED' },
        });
        return PIX;
      });

      const response = await request(app.getHttpServer())
        .post(`/purchases/${purchaseId}/checkout`)
        .send(VALID_BODY)
        .expect(409);

      expect(withoutTimestamp(response.body)).toEqual({
        statusCode: 409,
        error: 'Conflict',
        message: HOLD_EXPIRED_MESSAGE,
        path: `/purchases/${purchaseId}/checkout`,
      });
      const purchase = await prisma.purchase.findUniqueOrThrow({
        where: { id: purchaseId },
        include: { reservations: true },
      });
      expect(purchase.status).toBe('EXPIRED');
      expect(purchase.reservations.map((r) => r.status)).toEqual([
        'EXPIRED',
        'EXPIRED',
      ]);
      expect(
        await prisma.payment.findUniqueOrThrow({ where: { purchaseId } }),
      ).toMatchObject({
        status: 'CREATED',
        providerChargeId: PIX.providerChargeId,
        expiresAt: null,
      });
    });
  });
});
