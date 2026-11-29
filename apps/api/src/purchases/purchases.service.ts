import { ConflictException, Inject, Injectable } from '@nestjs/common';
import type { ReservationStatus } from '../../generated/prisma/enums.js';
import { CLOCK } from '../common/clock.js';
import type { Clock } from '../common/clock.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { SchedulesService } from '../schedules/schedules.service.js';
import {
  saoPauloDate,
  saoPauloHour,
  weekdayOf,
} from '../slots/sao-paulo-time.js';
import type { SlotRefDto } from './dto/create-purchase.dto.js';
import type { PurchaseDto } from './dto/purchase.dto.js';

/** Status que ocupam o horário: os mesmos do índice único parcial (architecture §2.1, item 4). */
const OCCUPYING_STATUSES: ReservationStatus[] = [
  'HELD',
  'PENDING',
  'CONFIRMED',
];

/** CA3: todos os horários pedidos já estavam ocupados. */
const SLOTS_TAKEN =
  'Alguém está reservando estes horários agora. Eles podem voltar em instantes.';

/** Prazo da pré-reserva (RN16). */
const HOLD_MS = 3 * 60 * 1000;

/** O que a grade pública precisa saber de uma reserva — nunca o telefone (RN06). */
export interface ActiveReservation {
  startsAt: Date;
  status: ReservationStatus;
  customerEmail: string | null;
}

@Injectable()
export class PurchasesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly schedules: SchedulesService,
    @Inject(CLOCK) private readonly clock: Clock,
  ) {}

  /**
   * Pré-reserva os horários pedidos por 3 minutos: a compra e uma reserva por
   * horário, todas `HELD`, cada reserva com o preço da agenda (RN10). Horário já
   * ocupado sai em `excluded` (CA2); se nenhum sobra, 409 e nada gravado (CA3).
   */
  async create(slots: SlotRefDto[]): Promise<PurchaseDto> {
    const holdExpiresAt = new Date(this.clock.now().getTime() + HOLD_MS);
    const priced = await Promise.all(
      slots.map(async ({ courtId, startsAt }) => {
        const instant = new Date(startsAt);
        const priceCents = await this.schedules.findPriceCents(
          courtId,
          weekdayOf(saoPauloDate(instant)),
          saoPauloHour(instant),
        );
        if (priceCents === null) {
          // TODO #3: a Tarefa 4 recusa o horário fora da agenda com 409 (CA5).
          throw new Error('Horário fora da agenda da quadra.');
        }
        return { courtId, startsAt: instant, priceCents };
      }),
    );
    const { id, kept, totalCents } = await this.prisma.$transaction(
      async (tx) => {
        const created = await tx.purchase.create({
          data: { status: 'HELD', totalCents: 0, holdExpiresAt },
          select: { id: true },
        });
        // ON CONFLICT DO NOTHING sem alvo: o índice único parcial (RN01) descarta
        // o horário ocupado sem abortar a transação, e o concorrente espera o commit.
        await tx.reservation.createMany({
          data: priced.map((slot) => ({
            ...slot,
            purchaseId: created.id,
            status: 'HELD' as const,
          })),
          skipDuplicates: true,
        });
        const inserted = await tx.reservation.findMany({
          where: { purchaseId: created.id },
          select: { courtId: true, startsAt: true },
        });
        const keys = new Set(
          inserted.map((r) => `${r.courtId}|${r.startsAt.getTime()}`),
        );
        const kept = priced.filter((slot) =>
          keys.has(`${slot.courtId}|${slot.startsAt.getTime()}`),
        );
        // Lançar aqui desfaz a compra no rollback (CA3).
        if (kept.length === 0) throw new ConflictException(SLOTS_TAKEN);
        const totalCents = kept.reduce((sum, slot) => sum + slot.priceCents, 0);
        await tx.purchase.update({
          where: { id: created.id },
          data: { totalCents },
        });
        return { id: created.id, kept, totalCents };
      },
    );

    return {
      id,
      holdExpiresAt: holdExpiresAt.toISOString(),
      totalCents,
      slots: kept.map(({ courtId, startsAt, priceCents }) => ({
        courtId,
        startsAt: startsAt.toISOString(),
        priceCents,
      })),
      excluded: priced
        .filter((slot) => !kept.includes(slot))
        .map(({ courtId, startsAt }) => ({
          courtId,
          startsAt: startsAt.toISOString(),
        })),
    };
  }

  /**
   * Entre os inícios pedidos, as reservas da quadra que ocupam o horário, pelo
   * status gravado e sem olhar prazo (architecture §2.1, item 9).
   */
  async listActiveReservations(
    courtId: string,
    startsAt: Date[],
  ): Promise<ActiveReservation[]> {
    const reservations = await this.prisma.reservation.findMany({
      where: {
        courtId,
        startsAt: { in: startsAt },
        status: { in: OCCUPYING_STATUSES },
      },
      // `select` explícito: o telefone não sai do banco nesta leitura.
      select: {
        startsAt: true,
        status: true,
        purchase: { select: { customerEmail: true } },
      },
    });
    return reservations.map(({ startsAt, status, purchase }) => ({
      startsAt,
      status,
      customerEmail: purchase.customerEmail,
    }));
  }
}
