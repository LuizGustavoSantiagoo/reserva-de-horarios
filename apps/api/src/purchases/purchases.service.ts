import { Inject, Injectable } from '@nestjs/common';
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
   * horário, todas `HELD`, cada reserva com o preço da agenda (RN10).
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
    const totalCents = priced.reduce((sum, slot) => sum + slot.priceCents, 0);

    const purchase = await this.prisma.$transaction(async (tx) => {
      const created = await tx.purchase.create({
        data: { status: 'HELD', totalCents, holdExpiresAt },
        select: { id: true },
      });
      await tx.reservation.createMany({
        data: priced.map((slot) => ({
          ...slot,
          purchaseId: created.id,
          status: 'HELD' as const,
        })),
      });
      return created;
    });

    return {
      id: purchase.id,
      holdExpiresAt: holdExpiresAt.toISOString(),
      totalCents,
      slots: priced.map(({ courtId, startsAt, priceCents }) => ({
        courtId,
        startsAt: startsAt.toISOString(),
        priceCents,
      })),
      excluded: [],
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
