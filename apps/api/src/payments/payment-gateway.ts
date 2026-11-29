/** Token de injeção da fronteira de pagamento; os testes o trocam com `overrideProvider`. */
export const PAYMENT_GATEWAY = Symbol('PAYMENT_GATEWAY');

export interface PixChargeInput {
  /** `Payment.id`: a mesma chave em toda tentativa, para o gateway não cobrar duas vezes. */
  idempotencyKey: string;
  amountCents: number;
  payerEmail: string;
  /** `Purchase.id`. */
  externalReference: string;
}

export interface PixCharge {
  providerChargeId: string;
  /** Copia e cola. */
  pixQrCode: string;
  pixQrCodeBase64: string;
}

// A consulta de pagamento chega com a US03 (#4).
export interface PaymentGateway {
  /** Gravado em `Payment.provider`. */
  readonly provider: string;
  createPixCharge(input: PixChargeInput): Promise<PixCharge>;
}
