import { Inject, Injectable } from '@nestjs/common';
import type { Prisma } from '../../generated/prisma/client.js';
import { PAYMENT_GATEWAY } from './payment-gateway.js';
import type { PaymentGateway, PixCharge } from './payment-gateway.js';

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

/**
 * Dono da tabela `Payment` e da fronteira com o gateway (architecture §2.1, item 10).
 * Os métodos que gravam recebem o client da transação de quem chama, para a
 * gravação entrar na mesma `$transaction` que muda a compra.
 */
@Injectable()
export class PaymentsService {
  constructor(
    @Inject(PAYMENT_GATEWAY) private readonly gateway: PaymentGateway,
  ) {}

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
}
