import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { AppModule } from '../src/app.module.js';
import { CLOCK } from '../src/common/clock.js';
import type { Clock } from '../src/common/clock.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { resetDatabase } from './helpers/db.js';
import { withoutTimestamp } from './helpers/error-body.js';

// 2030-06-02 é um domingo (weekday 0) e 2030-06-03, uma segunda (weekday 1).
// São Paulo está em UTC-3: 8h em São Paulo são 11h em UTC.
const SUNDAY = '2030-06-02';
// 6h de domingo em São Paulo: antes de qualquer horário da agenda.
const NOW = new Date('2030-06-02T09:00:00.000Z');
// 8h de domingo e 14h de segunda em São Paulo.
const SUNDAY_8AM = '2030-06-02T11:00:00.000Z';
const MONDAY_2PM = '2030-06-03T17:00:00.000Z';

describe('pré-reserva (e2e)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  const clock: Clock = { now: () => NOW };
  let court1: string;
  let court2: string;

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
});
