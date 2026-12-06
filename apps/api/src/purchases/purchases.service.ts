import {
  ConflictException,
  GoneException,
  Inject,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import type { Prisma } from '../../generated/prisma/client.js';
import type { ReservationStatus } from '../../generated/prisma/enums.js';
import { BlocksService } from '../blocks/blocks.service.js';
import { CLOCK } from '../common/clock.js';
import type { Clock } from '../common/clock.js';
import { CourtsService } from '../courts/courts.service.js';
import { PaymentsService } from '../payments/payments.service.js';
import type {
  ChargedPayment,
  StoredPix,
} from '../payments/payments.service.js';
import type { ProviderPayment } from '../payments/payment-gateway.js';
import type { WebhookToVerify } from '../payments/webhook-signature.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { SchedulesService } from '../schedules/schedules.service.js';
import {
  saoPauloDate,
  saoPauloHour,
  saoPauloHourToInstant,
  weekdayOf,
} from '../slots/sao-paulo-time.js';
import { generateCancelCode, hashCancelCode } from './cancel-code.js';
import type { CheckoutDto } from './dto/checkout.dto.js';
import type { SlotRefDto } from './dto/create-purchase.dto.js';
import type { CancelCodeDto } from './dto/cancel-code.dto.js';
import type { PixDto } from './dto/pix.dto.js';
import type { PurchaseDto } from './dto/purchase.dto.js';
import type { PurchaseCheckDto } from './dto/purchase-check.dto.js';
import type { PurchaseStatusDto } from './dto/purchase-status.dto.js';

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

/** CA8: a pré-reserva venceu (ou a compra já foi encerrada). */
const HOLD_EXPIRED =
  'O prazo da pré-reserva acabou. Escolha os horários de novo.';

/** CA7: o código só é entregue de compra confirmada, e uma vez só. */
const NOT_CONFIRMED = 'Esta compra ainda não foi confirmada.';
const CODE_DELIVERED = 'O código de cancelamento já foi entregue.';

/** CA12: só a compra PENDING é conferida no provedor. */
const NOT_AWAITING_PAYMENT = 'Esta compra não está aguardando pagamento.';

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

/** O aviso do Mercado Pago como chegou: cabeçalhos, query e corpo crus. */
export interface PaymentNotice extends Pick<
  WebhookToVerify,
  'xSignature' | 'xRequestId' | 'dataId'
> {
  type: string | undefined;
  body: Record<string, unknown>;
}

/**
 * Por que a resposta do provedor não confirma a compra (CA3), ou `null` se
 * confirma: aprovado, da compra, da cobrança e do valor gravados.
 */
function notConfirmedReason(
  payment: ChargedPayment,
  provided: ProviderPayment | null,
): string | null {
  if (!provided) return 'o provedor não encontrou o pagamento';
  if (provided.status !== 'approved')
    return `pagamento com status ${provided.status}`;
  if (provided.externalReference !== payment.purchaseId)
    return 'external_reference de outra compra';
  if (provided.id !== payment.providerChargeId)
    return 'id do pagamento diferente da cobrança';
  if (provided.amountCents !== payment.amountCents)
    return 'valor diferente do gravado';
  return null;
}

@Injectable()
export class PurchasesService {
  private readonly logger = new Logger(PurchasesService.name);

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
   * Gera o Pix da compra pré-reservada (CA9), uma vez só. Compra já `PENDING`
   * devolve o Pix guardado, sem gateway nem gravação (CA11, `created: false`);
   * a requisição simultânea que perde a corrida também devolve o guardado.
   * Prazo vencido ou compra encerrada → 409 antes de cobrar (CA8). O contato e o
   * `Payment` `CREATED` são gravados antes do gateway e só na primeira tentativa,
   * para a mesma chave de idempotência ir sempre com o mesmo corpo (CA12).
   */
  async checkout(
    id: string,
    { email, phone }: CheckoutDto,
  ): Promise<{ pix: PixDto; created: boolean }> {
    const found = await this.prisma.purchase.findUnique({
      where: { id },
      select: { status: true, holdExpiresAt: true },
    });
    if (!found) throw new NotFoundException(PURCHASE_NOT_FOUND);
    if (found.status === 'PENDING') {
      const stored = await this.payments.findPendingPix(this.prisma, id);
      return { pix: this.toPix(id, stored), created: false };
    }
    if (
      found.status !== 'HELD' ||
      found.holdExpiresAt.getTime() <= this.clock.now().getTime()
    ) {
      throw new ConflictException(HOLD_EXPIRED);
    }

    const { payment, customerEmail } = await this.prisma.$transaction(
      async (tx) => {
        // Só grava se ainda não gravado: o contato da primeira tentativa vale (CA12).
        await tx.purchase.updateMany({
          where: { id, customerEmail: null },
          data: { customerEmail: email, customerPhone: phone },
        });
        const { totalCents, customerEmail } =
          await tx.purchase.findUniqueOrThrow({
            where: { id },
            select: { totalCents: true, customerEmail: true },
          });
        const payment = await this.payments.ensureCreated(tx, id, totalCents);
        return { payment, customerEmail: customerEmail ?? email };
      },
    );

    const charge = await this.payments.requestPixCharge(payment, customerEmail);
    const expiresAt = new Date(this.clock.now().getTime() + PIX_MS);
    // Compra antes das reservas: a mesma ordem de travas do ExpirationService.
    const outcome = await this.prisma.$transaction(async (tx) => {
      const { count } = await tx.purchase.updateMany({
        where: { id, status: 'HELD' },
        data: { status: 'PENDING' },
      });
      if (count === 0) {
        const { status } = await tx.purchase.findUniqueOrThrow({
          where: { id },
          select: { status: true },
        });
        // Clique duplo: a outra requisição já gravou o Pix; vale o dela (CA11).
        if (status === 'PENDING') {
          const stored = await this.payments.findPendingPix(tx, id);
          return { stored, created: false };
        }
        // CA21: venceu durante a chamada. Lançar aqui desfaria o providerChargeId.
        await this.payments.saveProviderChargeId(
          tx,
          payment.id,
          charge.providerChargeId,
        );
        return null;
      }
      await tx.reservation.updateMany({
        where: { purchaseId: id, status: 'HELD' },
        data: { status: 'PENDING' },
      });
      await this.payments.markPending(tx, payment.id, charge, expiresAt);
      const stored = { ...charge, amountCents: payment.amountCents, expiresAt };
      return { stored, created: true };
    });
    // TODO #5: um pagamento tardio do Pix da compra vencida no CA21 é a RN18.
    if (!outcome) throw new ConflictException(HOLD_EXPIRED);

    return { pix: this.toPix(id, outcome.stored), created: outcome.created };
  }

  /**
   * O aviso de pagamento (US03), na ordem do plano: assinatura (401) antes de
   * tudo; tipo diferente de `order` (a cobrança é uma order da Orders API, Issue #35) e cobrança não gravada → nada; consulta ao
   * provedor (502 se falhar, sem registrar); e numa transação o registro do
   * aviso e, se o provedor confirma, a confirmação da compra (CA1, CA3, CA5).
   */
  async processPaymentNotice({
    type,
    body,
    ...signature
  }: PaymentNotice): Promise<void> {
    this.payments.verifyWebhook(signature);
    if (type !== 'order') return;
    const chargeId = signature.dataId as string; // a assinatura passou, então veio
    // O aviso `order` não traz `id` no corpo (#38): a order e a ação identificam o aviso.
    const action = body.action;
    if (typeof action !== 'string') {
      this.logger.warn(`Aviso da cobrança ${chargeId} sem action: ignorado.`);
      return;
    }
    const eventId = `${chargeId}:${action}`;
    // Só o aviso cuja consulta deu certo é registrado: o que levou 502 volta a ser processado.
    if (await this.payments.isEventRecorded(this.prisma, eventId)) {
      this.logger.warn(`Aviso ${eventId} repetido: ignorado.`);
      return;
    }

    const payment = await this.payments.findByProviderCharge(
      this.prisma,
      chargeId,
    );
    if (!payment) {
      this.logger.warn(`Aviso de cobrança desconhecida ${chargeId}: ignorado.`);
      return;
    }
    const provided = await this.payments.fetchPayment(chargeId);
    const reason = notConfirmedReason(payment, provided);

    const confirmed = await this.prisma.$transaction(async (tx) => {
      await this.payments.recordEvent(tx, payment.id, {
        providerEventId: eventId,
        type,
        payload: body as Prisma.InputJsonValue,
      });
      return reason === null
        ? this.confirmPaid(tx, payment.purchaseId, this.clock.now())
        : false;
    });
    if (!confirmed) {
      this.logger.warn(
        `Aviso ${eventId} não confirmou a compra ${payment.purchaseId}: ${reason ?? 'compra não está PENDING'}.`,
      );
    }
  }

  /**
   * Confirmar a compra (US03), o método único do aviso e do botão: compra e
   * reservas de `PENDING` a `CONFIRMED`, `Payment` `APPROVED` com `paidAt` e o
   * código de cancelamento, em hash e na cópia temporária. Só grava se a compra
   * ainda está `PENDING`; devolve se gravou.
   */
  async confirmPaid(
    tx: Prisma.TransactionClient,
    purchaseId: string,
    paidAt: Date,
  ): Promise<boolean> {
    const cancelCode = generateCancelCode();
    // Compra antes das reservas: a mesma ordem de travas do checkout e da expiração.
    const { count } = await tx.purchase.updateMany({
      where: { id: purchaseId, status: 'PENDING' },
      data: {
        status: 'CONFIRMED',
        cancelCodeHash: hashCancelCode(cancelCode),
        cancelCodePending: cancelCode,
      },
    });
    // TODO #5: pagamento aprovado de compra já EXPIRED é a RN18; aqui não confirma.
    if (count === 0) return false;
    await tx.reservation.updateMany({
      where: { purchaseId, status: 'PENDING' },
      data: { status: 'CONFIRMED' },
    });
    await this.payments.markApproved(tx, purchaseId, paidAt);
    return true;
  }

  /** A situação da compra para a tela de espera (CA7). Só lê. */
  async getStatus(id: string): Promise<PurchaseStatusDto> {
    const found = await this.prisma.purchase.findUnique({
      where: { id },
      // `select` explícito: e-mail, telefone e pagamento não saem do banco (RN06).
      select: {
        status: true,
        totalCents: true,
        reservations: {
          select: { courtId: true, startsAt: true, priceCents: true },
          orderBy: { startsAt: 'asc' },
        },
      },
    });
    if (!found) throw new NotFoundException(PURCHASE_NOT_FOUND);
    return {
      status: found.status,
      totalCents: found.totalCents,
      slots: found.reservations.map(({ startsAt, ...slot }) => ({
        ...slot,
        startsAt: startsAt.toISOString(),
      })),
    };
  }

  /**
   * O botão Conferir pagamento (CA10–CA13): consulta o provedor pela cobrança
   * gravada e, se ela foi paga, confirma pelo mesmo `confirmPaid` do aviso e
   * entrega o código na resposta. Compra `CONFIRMED` responde sem consultar;
   * outro status que não `PENDING` → 409. Falha do provedor → 502 do gateway.
   */
  async confirmByCheck(id: string): Promise<PurchaseCheckDto> {
    const found = await this.prisma.purchase.findUnique({
      where: { id },
      select: { status: true },
    });
    if (!found) throw new NotFoundException(PURCHASE_NOT_FOUND);
    if (found.status === 'CONFIRMED') return this.getStatus(id);
    if (found.status !== 'PENDING')
      throw new ConflictException(NOT_AWAITING_PAYMENT);

    const payment = await this.payments.findChargeOfPurchase(this.prisma, id);
    const provided = await this.payments.fetchPayment(payment.providerChargeId);
    if (notConfirmedReason(payment, provided) !== null)
      return this.getStatus(id);

    // Quem chega depois (o aviso venceu a corrida) não grava e não recebe o código (CA11).
    const cancelCode = await this.prisma.$transaction(async (tx) =>
      (await this.confirmPaid(tx, id, this.clock.now()))
        ? this.takeCancelCode(tx, id)
        : null,
    );
    const status: PurchaseCheckDto = await this.getStatus(id);
    if (cancelCode) status.cancelCode = cancelCode;
    return status;
  }

  /** Entrega o código de cancelamento uma vez só (CA7); a compra precisa estar `CONFIRMED`. */
  async deliverCancelCode(id: string): Promise<CancelCodeDto> {
    return this.prisma.$transaction(async (tx) => {
      const found = await tx.purchase.findUnique({
        where: { id },
        select: { status: true },
      });
      if (!found) throw new NotFoundException(PURCHASE_NOT_FOUND);
      if (found.status !== 'CONFIRMED')
        throw new ConflictException(NOT_CONFIRMED);
      const cancelCode = await this.takeCancelCode(tx, id);
      if (!cancelCode) throw new GoneException(CODE_DELIVERED);
      return { cancelCode };
    });
  }

  /**
   * Lê a cópia do código e a apaga num `updateMany` condicionado a ela ainda
   * existir. Entre pedidos simultâneos, só quem apagou a linha (`count === 1`)
   * recebe o código; os outros, `null`.
   */
  private async takeCancelCode(
    tx: Prisma.TransactionClient,
    id: string,
  ): Promise<string | null> {
    const { cancelCodePending } = await tx.purchase.findUniqueOrThrow({
      where: { id },
      select: { cancelCodePending: true },
    });
    const { count } = await tx.purchase.updateMany({
      where: { id, status: 'CONFIRMED', cancelCodePending: { not: null } },
      data: { cancelCodePending: null },
    });
    return count === 1 ? cancelCodePending : null;
  }

  private toPix(purchaseId: string, pix: StoredPix): PixDto {
    return {
      purchaseId,
      totalCents: pix.amountCents,
      expiresAt: pix.expiresAt.toISOString(),
      pixQrCode: pix.pixQrCode,
      pixQrCodeBase64: pix.pixQrCodeBase64,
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
