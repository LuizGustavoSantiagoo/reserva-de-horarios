import { Inject, Injectable, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Prisma } from '../../generated/prisma/client.js';
import { CLOCK } from '../common/clock.js';
import type { Clock } from '../common/clock.js';
import type { Env } from '../config/env.validation.js';
import { PAYMENT_GATEWAY } from './payment-gateway.js';
import type {
  PaymentGateway,
  PixCharge,
  ProviderPayment,
} from './payment-gateway.js';
import { isAuthenticWebhook } from './webhook-signature.js';
import type { WebhookToVerify } from './webhook-signature.js';

/** O que o checkout precisa do `Payment` para pedir a cobrança. */
export interface ChargeablePayment {
  id: string;
  purchaseId: string;
  amountCents: number;
}

/** O Pix já gerado de um `Payment` `PENDING`, para o reenvio (CA11). */
export interface StoredPix {
  amountCents: number;
  expiresAt: Date;
  pixQrCode: string;
  pixQrCodeBase64: string;
}

/** O `Payment` gravado de uma cobrança, para conferir a resposta do provedor. */
export interface ChargedPayment {
  id: string;
  purchaseId: string;
  providerChargeId: string;
  amountCents: number;
}

/** Um aviso de pagamento recebido (`PaymentEvent`). */
export interface PaymentNoticeRecord {
  providerEventId: string;
  type: string;
  payload: Prisma.InputJsonValue;
}

/**
 * Dono das tabelas `Payment` e `PaymentEvent` e da fronteira com o gateway (architecture §2.1, item 10).
 * Os métodos que gravam recebem o client da transação de quem chama, para a
 * gravação entrar na mesma `$transaction` que muda a compra.
 */
@Injectable()
export class PaymentsService {
  constructor(
    @Inject(PAYMENT_GATEWAY) private readonly gateway: PaymentGateway,
    private readonly config: ConfigService<Env, true>,
    @Inject(CLOCK) private readonly clock: Clock,
  ) {}

  /** Aviso autêntico ou `401`: roda antes de qualquer outra coisa do webhook (CA2). */
  verifyWebhook(
    signature: Pick<WebhookToVerify, 'xSignature' | 'xRequestId' | 'dataId'>,
  ): void {
    const authentic = isAuthenticWebhook({
      ...signature,
      secret: this.config.get('PAGAMENTO_WEBHOOK_SECRET', { infer: true }),
      now: this.clock.now(),
    });
    if (!authentic) {
      throw new UnauthorizedException(
        'Aviso de pagamento sem assinatura válida.',
      );
    }
  }

  /** O `Payment` da compra, criado `CREATED` se ainda não existe: o `id` dele é a chave de idempotência. */
  ensureCreated(
    tx: Prisma.TransactionClient,
    purchaseId: string,
    amountCents: number,
  ): Promise<ChargeablePayment> {
    return tx.payment.upsert({
      where: { purchaseId },
      create: {
        purchaseId,
        amountCents,
        provider: this.gateway.provider,
        status: 'CREATED',
      },
      update: {},
      select: { id: true, purchaseId: true, amountCents: true },
    });
  }

  /** Pede o Pix ao gateway com o valor gravado no `Payment`, nunca um vindo da tela (RN10). */
  requestPixCharge(
    payment: ChargeablePayment,
    payerEmail: string,
  ): Promise<PixCharge> {
    return this.gateway.createPixCharge({
      idempotencyKey: payment.id,
      amountCents: payment.amountCents,
      payerEmail,
      externalReference: payment.purchaseId,
    });
  }

  /** Guarda o Pix e passa o `Payment` a `PENDING`, com a validade do sistema (RN03). */
  async markPending(
    tx: Prisma.TransactionClient,
    paymentId: string,
    charge: PixCharge,
    expiresAt: Date,
  ): Promise<void> {
    await tx.payment.update({
      where: { id: paymentId },
      data: {
        providerChargeId: charge.providerChargeId,
        pixQrCode: charge.pixQrCode,
        pixQrCodeBase64: charge.pixQrCodeBase64,
        status: 'PENDING',
        expiresAt,
      },
    });
  }

  /**
   * O Pix guardado da compra `PENDING`. `markPending` grava os quatro campos
   * juntos, então eles nunca faltam num `Payment` `PENDING`.
   */
  async findPendingPix(
    db: Prisma.TransactionClient,
    purchaseId: string,
  ): Promise<StoredPix> {
    const payment = await db.payment.findUniqueOrThrow({
      where: { purchaseId, status: 'PENDING' },
      select: {
        amountCents: true,
        expiresAt: true,
        pixQrCode: true,
        pixQrCodeBase64: true,
      },
    });
    return payment as StoredPix;
  }

  /**
   * Guarda só a prova de que a cobrança existe no gateway (CA21): a compra
   * venceu, então o `Payment` não vira `PENDING` e o Pix não é oferecido.
   */
  async saveProviderChargeId(
    tx: Prisma.TransactionClient,
    paymentId: string,
    providerChargeId: string,
  ): Promise<void> {
    await tx.payment.update({
      where: { id: paymentId },
      data: { providerChargeId },
    });
  }

  /** O `Payment` da cobrança, ou `null` se ela não foi gravada por este sistema. */
  async findByProviderCharge(
    db: Prisma.TransactionClient,
    providerChargeId: string,
  ): Promise<ChargedPayment | null> {
    const payment = await db.payment.findUnique({
      where: { providerChargeId },
      select: {
        id: true,
        purchaseId: true,
        providerChargeId: true,
        amountCents: true,
      },
    });
    // Achado pelo `providerChargeId`, ele não é nulo.
    return payment as ChargedPayment | null;
  }

  /** A cobrança gravada da compra `PENDING`: `markPending` grava o `providerChargeId` junto. */
  async findChargeOfPurchase(
    db: Prisma.TransactionClient,
    purchaseId: string,
  ): Promise<ChargedPayment> {
    const payment = await db.payment.findUniqueOrThrow({
      where: { purchaseId },
      select: {
        id: true,
        purchaseId: true,
        providerChargeId: true,
        amountCents: true,
      },
    });
    return payment as ChargedPayment;
  }

  /** O pagamento como o provedor o vê (RN02); `BadGatewayException` se ele falhar. */
  fetchPayment(providerChargeId: string): Promise<ProviderPayment | null> {
    return this.gateway.getPayment(providerChargeId);
  }

  /** Se o aviso com esta chave (`<data.id>:<action>`) já foi registrado: o repetido não muda nada (CA4). */
  async isEventRecorded(
    db: Prisma.TransactionClient,
    providerEventId: string,
  ): Promise<boolean> {
    const event = await db.paymentEvent.findUnique({
      where: { providerEventId },
      select: { id: true },
    });
    return event !== null;
  }

  /** Registra o aviso; o repetido em corrida cai no `ON CONFLICT DO NOTHING` em vez de dar 500. */
  async recordEvent(
    tx: Prisma.TransactionClient,
    paymentId: string,
    notice: PaymentNoticeRecord,
  ): Promise<void> {
    await tx.paymentEvent.createMany({
      data: { paymentId, ...notice, receivedAt: this.clock.now() },
      skipDuplicates: true,
    });
  }

  /** O `Payment` da compra passa a `APPROVED`, com a hora da confirmação. */
  async markApproved(
    tx: Prisma.TransactionClient,
    purchaseId: string,
    paidAt: Date,
  ): Promise<void> {
    await tx.payment.update({
      where: { purchaseId },
      data: { status: 'APPROVED', paidAt },
    });
  }
}
