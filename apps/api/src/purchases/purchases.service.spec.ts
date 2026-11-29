import { ConflictException, NotFoundException } from '@nestjs/common';
import type { BlocksService } from '../blocks/blocks.service.js';
import { systemClock } from '../common/clock.js';
import type { CourtsService } from '../courts/courts.service.js';
import type { PaymentsService } from '../payments/payments.service.js';
import type { PrismaService } from '../prisma/prisma.service.js';
import type { SchedulesService } from '../schedules/schedules.service.js';
import { PurchasesService } from './purchases.service.js';

// 2030-06-02 é um domingo; São Paulo em UTC-3. O relógio marca 6h em São Paulo.
const NOW = new Date('2030-06-02T09:00:00.000Z');
const COURT_ID = '11111111-1111-4111-8111-111111111111';
const OTHER_COURT_ID = '22222222-2222-4222-8222-222222222222';
// 8h e 9h de domingo em São Paulo.
const SUNDAY_8AM = '2030-06-02T11:00:00.000Z';
const SUNDAY_9AM = '2030-06-02T12:00:00.000Z';

describe('PurchasesService.create (CA5)', () => {
  function setup() {
    const findById = vi.fn().mockResolvedValue({
      id: COURT_ID,
      name: 'Quadra 1',
      isActive: true,
    });
    const findPriceCents = vi.fn().mockResolvedValue(8000);
    const listBlockedStarts = vi.fn().mockResolvedValue([]);
    const $transaction = vi
      .fn()
      .mockResolvedValue({ id: 'compra-1', kept: [], totalCents: 0 });
    const service = new PurchasesService(
      { $transaction } as unknown as PrismaService,
      { findById } as unknown as CourtsService,
      { findPriceCents } as unknown as SchedulesService,
      { listBlockedStarts } as unknown as BlocksService,
      { now: () => NOW },
      {} as PaymentsService,
    );
    return {
      service,
      findById,
      findPriceCents,
      listBlockedStarts,
      $transaction,
    };
  }

  // Um horário válido antes do recusado: nem ele pode ser gravado.
  const valid = { courtId: OTHER_COURT_ID, startsAt: SUNDAY_9AM };

  it('horário válido segue para a transação', async () => {
    const { service, findPriceCents, $transaction } = setup();

    await service.create([valid]);

    expect(findPriceCents).toHaveBeenCalledWith(OTHER_COURT_ID, 0, 9);
    expect($transaction).toHaveBeenCalledTimes(1);
  });

  it('horário bloqueado → 409 com data, hora e quadra, sem gravar nada', async () => {
    const { service, listBlockedStarts, $transaction } = setup();
    listBlockedStarts.mockImplementation((courtId: string, starts: Date[]) =>
      Promise.resolve(courtId === COURT_ID ? starts : []),
    );

    const result = service.create([
      valid,
      { courtId: COURT_ID, startsAt: SUNDAY_8AM },
    ]);

    await expect(result).rejects.toThrow(ConflictException);
    await expect(result).rejects.toThrow(
      'O horário 02/06/2030 08:00 da quadra Quadra 1 não pode ser reservado.',
    );
    expect(listBlockedStarts).toHaveBeenCalledWith(COURT_ID, [
      new Date(SUNDAY_8AM),
    ]);
    expect($transaction).not.toHaveBeenCalled();
  });

  it('horário já iniciado (início igual ao agora) → 409, mesmo dentro da agenda', async () => {
    const { service, $transaction } = setup();

    const result = service.create([
      valid,
      { courtId: COURT_ID, startsAt: NOW.toISOString() },
    ]);

    await expect(result).rejects.toThrow(
      new ConflictException(
        'O horário 02/06/2030 06:00 da quadra Quadra 1 não pode ser reservado.',
      ),
    );
    expect($transaction).not.toHaveBeenCalled();
  });

  it('quadra inativa → 409 com o nome dela', async () => {
    const { service, findById, $transaction } = setup();
    findById.mockImplementation((id: string) =>
      Promise.resolve({ id, name: 'Quadra 3', isActive: id !== COURT_ID }),
    );

    const result = service.create([
      valid,
      { courtId: COURT_ID, startsAt: SUNDAY_8AM },
    ]);

    await expect(result).rejects.toThrow(
      new ConflictException(
        'O horário 02/06/2030 08:00 da quadra Quadra 3 não pode ser reservado.',
      ),
    );
    expect($transaction).not.toHaveBeenCalled();
  });

  it('quadra inexistente → 404 "quadra não encontrada"', async () => {
    const { service, findById, $transaction } = setup();
    findById.mockImplementation((id: string) =>
      Promise.resolve(
        id === COURT_ID ? null : { id, name: 'Quadra 2', isActive: true },
      ),
    );

    const result = service.create([
      valid,
      { courtId: COURT_ID, startsAt: SUNDAY_8AM },
    ]);

    await expect(result).rejects.toThrow(
      new NotFoundException('quadra não encontrada'),
    );
    expect($transaction).not.toHaveBeenCalled();
  });

  it('horário fora da agenda da quadra → 409', async () => {
    const { service, findPriceCents, $transaction } = setup();
    findPriceCents.mockImplementation((courtId: string) =>
      Promise.resolve(courtId === COURT_ID ? null : 8000),
    );

    const result = service.create([
      valid,
      { courtId: COURT_ID, startsAt: SUNDAY_8AM },
    ]);

    await expect(result).rejects.toThrow(
      new ConflictException(
        'O horário 02/06/2030 08:00 da quadra Quadra 1 não pode ser reservado.',
      ),
    );
    expect($transaction).not.toHaveBeenCalled();
  });

  it('início fora da hora cheia de São Paulo (08:30) → 409, mesmo com a faixa das 8h na agenda', async () => {
    const { service, $transaction } = setup();

    const result = service.create([
      valid,
      { courtId: COURT_ID, startsAt: '2030-06-02T11:30:00.000Z' },
    ]);

    await expect(result).rejects.toThrow(
      new ConflictException(
        'O horário 02/06/2030 08:30 da quadra Quadra 1 não pode ser reservado.',
      ),
    );
    expect($transaction).not.toHaveBeenCalled();
  });
});

describe('PurchasesService', () => {
  it('lê só as reservas que ocupam o horário, com o e-mail de quem comprou e sem o telefone', async () => {
    const eight = new Date('2030-06-02T11:00:00.000Z');
    const nine = new Date('2030-06-02T12:00:00.000Z');
    const findMany = vi.fn().mockResolvedValue([
      {
        startsAt: nine,
        status: 'CONFIRMED',
        purchase: { customerEmail: 'maria.silva@x.com' },
      },
    ]);
    const prisma = { reservation: { findMany } } as unknown as PrismaService;

    const reservations = await new PurchasesService(
      prisma,
      {} as CourtsService,
      {} as SchedulesService,
      {} as BlocksService,
      systemClock,
      {} as PaymentsService,
    ).listActiveReservations('quadra-1', [eight, nine]);

    expect(reservations).toEqual([
      {
        startsAt: nine,
        status: 'CONFIRMED',
        customerEmail: 'maria.silva@x.com',
      },
    ]);
    // A grade confia só no status gravado: nenhum filtro por prazo, e o
    // telefone não sai do banco nesta leitura.
    expect(findMany).toHaveBeenCalledWith({
      where: {
        courtId: 'quadra-1',
        startsAt: { in: [eight, nine] },
        status: { in: ['HELD', 'PENDING', 'CONFIRMED'] },
      },
      select: {
        startsAt: true,
        status: true,
        purchase: { select: { customerEmail: true } },
      },
    });
  });
});
