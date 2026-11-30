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

/** O pagamento como o provedor o vê: é a verdade sobre o Pix ter caído (RN02). */
export interface ProviderPayment {
  /** O `Payment.providerChargeId`. */
  id: string;
  status: 'approved' | 'pending' | 'rejected' | 'cancelled' | (string & {});
  /** `Purchase.id`. */
  externalReference: string | null;
  amountCents: number;
}

export interface PaymentGateway {
  /** Gravado em `Payment.provider`. */
  readonly provider: string;
  createPixCharge(input: PixChargeInput): Promise<PixCharge>;
  /** `null` quando o provedor diz que o pagamento não existe. */
  getPayment(providerChargeId: string): Promise<ProviderPayment | null>;
}
