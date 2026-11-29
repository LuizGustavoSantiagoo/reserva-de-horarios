import { INestApplication } from '@nestjs/common';
import { SchedulerRegistry } from '@nestjs/schedule';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { AppModule } from '../src/app.module.js';
import { CLOCK } from '../src/common/clock.js';
import type { Clock } from '../src/common/clock.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { ExpirationService } from '../src/purchases/expiration.service.js';
import { createReservation, resetDatabase } from './helpers/db.js';

// 6h de domingo, 2030-06-02, em São Paulo (UTC-3).
const NOW = new Date('2030-06-02T09:00:00.000Z');
// 8h, 9h e 10h de domingo em São Paulo.
const SUNDAY_8AM = new Date('2030-06-02T11:00:00.000Z');
const SUNDAY_9AM = new Date('2030-06-02T12:00:00.000Z');
const SUNDAY_10AM = new Date('2030-06-02T13:00:00.000Z');

describe('expiração da pré-reserva (e2e)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  let expiration: ExpirationService;
  const clock: Clock = { now: () => NOW };
  let courtId: string;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(CLOCK)
      .useValue(clock)
      .compile();
    app = moduleRef.createNestApplication();
    await app.init();
    prisma = app.get(PrismaService);
    expiration = app.get(ExpirationService);
  });

  afterAll(async () => {
    await app?.close();
  });

  beforeEach(async () => {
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
        endHour: 11,
        priceCents: 8000,
      },
    });
    // 8h: pré-reserva vencida exatamente agora (o limite conta como vencido).
    await createReservation(prisma, {
      courtId,
      startsAt: SUNDAY_8AM,
      status: 'HELD',
      holdExpiresAt: NOW,
    });
    // 9h: pré-reserva ainda no prazo.
    await createReservation(prisma, {
      courtId,
      startsAt: SUNDAY_9AM,
      status: 'HELD',
      holdExpiresAt: new Date('2030-06-02T09:03:00.000Z'),
    });
    // 10h: pendente com o prazo vencido — é da US04 (#5), não desta história.
    await createReservation(prisma, {
      courtId,
      startsAt: SUNDAY_10AM,
      status: 'PENDING',
      holdExpiresAt: new Date('2030-06-02T08:00:00.000Z'),
    });
  });

  const statuses = async () =>
    (
      await prisma.purchase.findMany({
        include: { reservations: true },
        orderBy: { holdExpiresAt: 'asc' },
      })
    ).map((purchase) => ({
      startsAt: purchase.reservations[0].startsAt.toISOString(),
      purchase: purchase.status,
      reservations: purchase.reservations.map((r) => r.status),
    }));

  it('o cron fica desligado nos e2e (EXPIRACAO_CRON_ATIVO=false): só a chamada direta expira', () => {
    expect(app.get(SchedulerRegistry).getCronJobs().size).toBe(0);
  });

  it('CA7: expira a compra HELD vencida com as reservas, libera o horário na grade, não toca a HELD no prazo nem a PENDING, e rodar de novo não muda nada', async () => {
    await expiration.expireDue();

    const expected = [
      {
        startsAt: SUNDAY_10AM.toISOString(),
        purchase: 'PENDING',
        reservations: ['PENDING'],
      },
      {
        startsAt: SUNDAY_8AM.toISOString(),
        purchase: 'EXPIRED',
        reservations: ['EXPIRED'],
      },
      {
        startsAt: SUNDAY_9AM.toISOString(),
        purchase: 'HELD',
        reservations: ['HELD'],
      },
    ];
    expect(await statuses()).toEqual(expected);

    const response = await request(app.getHttpServer())
      .get(`/courts/${courtId}/slots`)
      .query({ date: '2030-06-02' })
      .expect(200);
    expect(
      (
        response.body as {
          data: { slots: { startsAt: string; status: string }[] };
        }
      ).data.slots.map(({ startsAt, status }) => ({ startsAt, status })),
    ).toEqual([
      { startsAt: SUNDAY_8AM.toISOString(), status: 'FREE' },
      { startsAt: SUNDAY_9AM.toISOString(), status: 'HELD' },
      { startsAt: SUNDAY_10AM.toISOString(), status: 'HELD' },
    ]);

    await expiration.expireDue();
    expect(await statuses()).toEqual(expected);
  });
});
