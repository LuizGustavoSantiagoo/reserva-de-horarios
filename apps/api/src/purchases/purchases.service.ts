import {
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { ReservationStatus } from '../../generated/prisma/enums.js';
import { BlocksService } from '../blocks/blocks.service.js';
import { CLOCK } from '../common/clock.js';
import type { Clock } from '../common/clock.js';
import { CourtsService } from '../courts/courts.service.js';
import { PaymentsService } from '../payments/payments.service.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { SchedulesService } from '../schedules/schedules.service.js';
import {
  saoPauloDate,
  saoPauloHour,
  saoPauloHourToInstant,
  weekdayOf,
} from '../slots/sao-paulo-time.js';
import type { CheckoutDto } from './dto/checkout.dto.js';
import type { SlotRefDto } from './dto/create-purchase.dto.js';
import type { PixDto } from './dto/pix.dto.js';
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

const COURT_NOT_FOUND = 'quadra não encontrada';

const PURCHASE_NOT_FOUND = 'compra não encontrada';

/** Data e hora da mensagem do CA5 no relógio de São Paulo, ex.: "29/11/2026 08:00". */
const slotDateTime = new Intl.DateTimeFormat('pt-BR', {
  timeZone: 'America/Sao_Paulo',
  dateStyle: 'short',
  timeStyle: 'short',
});

interface PricedSlot {
  courtId: string;
  startsAt: Date;
  priceCents: number;
}

/** Prazo da pré-reserva (RN16). */
const HOLD_MS = 3 * 60 * 1000;

/** Validade do Pix no sistema (RN03); a do gateway (30 min) é do adapter. */
const PIX_MS = 15 * 60 * 1000;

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
    private readonly courts: CourtsService,
    private readonly schedules: SchedulesService,
    private readonly blocks: BlocksService,
    @Inject(CLOCK) private readonly clock: Clock,
    private readonly payments: PaymentsService,
  ) {}

  /**
   * Pré-reserva os horários pedidos por 3 minutos: a compra e uma reserva por
   * horário, todas `HELD`, cada reserva com o preço da agenda (RN10). Horário já
   * ocupado sai em `excluded` (CA2); se nenhum sobra, 409 e nada gravado (CA3).
   * Um horário que não pode ser reservado recusa o pedido inteiro (CA5).
   */
  async create(slots: SlotRefDto[]): Promise<PurchaseDto> {
    const now = this.clock.now();
    const holdExpiresAt = new Date(now.getTime() + HOLD_MS);
    // Em sequência: a recusa aponta o primeiro horário inválido na ordem do pedido.
    const priced: PricedSlot[] = [];
    for (const slot of slots) priced.push(await this.priceSlot(slot, now));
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
   * Gera o Pix da compra pré-reservada (CA9): grava o contato e o `Payment`
   * `CREATED` antes de chamar o gateway (o `id` dele é a chave de idempotência),
   * e com a resposta passa `Payment`, compra e reservas a `PENDING`.
   */
  async checkout(id: string, { email, phone }: CheckoutDto): Promise<PixDto> {
    const found = await this.prisma.purchase.findUnique({
      where: { id },
      select: { id: true },
    });
    if (!found) throw new NotFoundException(PURCHASE_NOT_FOUND);

    const payment = await this.prisma.$transaction(async (tx) => {
      const { totalCents } = await tx.purchase.update({
        where: { id },
        data: { customerEmail: email, customerPhone: phone },
        select: { totalCents: true },
      });
      return this.payments.ensureCreated(tx, id, totalCents);
    });

    const charge = await this.payments.requestPixCharge(payment, email);
    const expiresAt = new Date(this.clock.now().getTime() + PIX_MS);
    // Compra antes das reservas: a mesma ordem de travas do ExpirationService.
    await this.prisma.$transaction(async (tx) => {
      await tx.purchase.updateMany({
        where: { id, status: 'HELD' },
        data: { status: 'PENDING' },
      });
      await tx.reservation.updateMany({
        where: { purchaseId: id, status: 'HELD' },
        data: { status: 'PENDING' },
      });
      await this.payments.markPending(tx, payment.id, charge, expiresAt);
    });
    // TODO #4: a confirmação do pagamento (webhook e Conferir pagamento) leva a compra de PENDING a CONFIRMED.

    return {
      purchaseId: id,
      totalCents: payment.amountCents,
      expiresAt: expiresAt.toISOString(),
      pixQrCode: charge.pixQrCode,
      pixQrCodeBase64: charge.pixQrCodeBase64,
    };
  }

  /**
   * O preço da agenda do horário (RN10), ou a recusa do CA5 antes de gravar
   * qualquer coisa: quadra inexistente (404), inativa, início fora da hora cheia
   * de São Paulo, já iniciado, fora da agenda ou bloqueado (409).
   */
  private async priceSlot(
    { courtId, startsAt }: SlotRefDto,
    now: Date,
  ): Promise<PricedSlot> {
    const court = await this.courts.findById(courtId);
    if (!court) throw new NotFoundException(COURT_NOT_FOUND);
    const instant = new Date(startsAt);
    const date = saoPauloDate(instant);
    const hour = saoPauloHour(instant);
    const bookable =
      court.isActive &&
      saoPauloHourToInstant(date, hour).getTime() === instant.getTime() &&
      instant.getTime() > now.getTime();
    const priceCents = bookable
      ? await this.schedules.findPriceCents(courtId, weekdayOf(date), hour)
      : null;
    if (
      priceCents === null ||
      (await this.blocks.listBlockedStarts(courtId, [instant])).length > 0
    ) {
      const when = slotDateTime.format(instant).replace(',', '');
      throw new ConflictException(
        `O horário ${when} da quadra ${court.name} não pode ser reservado.`,
      );
    }
    return { courtId, startsAt: instant, priceCents };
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
