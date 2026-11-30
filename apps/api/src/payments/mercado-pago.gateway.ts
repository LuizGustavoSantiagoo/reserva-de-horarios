import { BadGatewayException, Logger } from '@nestjs/common';
import type { Payment } from 'mercadopago';
import type { Clock } from '../common/clock.js';
import type {
  PaymentGateway,
  PixCharge,
  PixChargeInput,
  ProviderPayment,
} from './payment-gateway.js';

const PIX_FAILED = 'Não foi possível gerar o Pix agora. Tente de novo.';
const LOOKUP_FAILED =
  'Não foi possível conferir o pagamento agora. Tente de novo.';
// Validade da cobrança no gateway, não os 15 min do sistema (RN03).
const GATEWAY_PIX_VALIDITY_MS = 30 * 60_000;

/** Só os campos de diagnóstico do MercadoPagoError (Error com status e causes); nada da requisição. */
function describeFailure(error: unknown): string {
  const { message, status, causes } = (error ?? {}) as Record<string, unknown>;
  return JSON.stringify({ message, status, causes });
}

/** Adapter do Mercado Pago (Checkout Transparente, só Pix). O SDK não sai deste arquivo. */
export class MercadoPagoGateway implements PaymentGateway {
  readonly provider = 'mercadopago';
  private readonly logger = new Logger(MercadoPagoGateway.name);

  constructor(
    private readonly payments: Pick<Payment, 'create' | 'get'>,
    private readonly clock: Clock,
  ) {}

  async createPixCharge(input: PixChargeInput): Promise<PixCharge> {
    const expiresAt = new Date(
      this.clock.now().getTime() + GATEWAY_PIX_VALIDITY_MS,
    );
    let response: Awaited<ReturnType<Payment['create']>>;
    try {
      response = await this.payments.create({
        body: {
          // Inteiro / 100 já dá o double mais próximo do decimal (1999 → 19.99).
          transaction_amount: input.amountCents / 100,
          payment_method_id: 'pix',
          payer: { email: input.payerEmail },
          external_reference: input.externalReference,
          date_of_expiration: expiresAt.toISOString(),
        },
        requestOptions: { idempotencyKey: input.idempotencyKey },
      });
    } catch (error) {
      // O detalhe fica no log; o cliente recebe só a mensagem genérica.
      this.logger.error(`Falha ao criar o Pix: ${describeFailure(error)}`);
      throw new BadGatewayException(PIX_FAILED);
    }

    const pix = response.point_of_interaction?.transaction_data;
    if (response.id === undefined || !pix?.qr_code || !pix.qr_code_base64) {
      this.logger.error(
        `Resposta sem Pix: status=${response.status}, status_detail=${response.status_detail}`,
      );
      throw new BadGatewayException(PIX_FAILED);
    }

    return {
      providerChargeId: String(response.id),
      pixQrCode: pix.qr_code,
      pixQrCodeBase64: pix.qr_code_base64,
    };
  }

  async getPayment(providerChargeId: string): Promise<ProviderPayment | null> {
    let response: Awaited<ReturnType<Payment['get']>>;
    try {
      response = await this.payments.get({ id: providerChargeId });
    } catch (error) {
      // O SDK lança MPNotFoundError (status 404) para pagamento inexistente.
      if ((error as { status?: unknown } | null)?.status === 404) return null;
      this.logger.error(
        `Falha ao consultar o pagamento: ${describeFailure(error)}`,
      );
      throw new BadGatewayException(LOOKUP_FAILED);
    }

    return {
      id: String(response.id),
      status: response.status ?? '',
      externalReference: response.external_reference ?? null,
      // Reais em double: arredonda para não perder 1 centavo (19.99 * 100 = 1998.999…).
      amountCents: Math.round((response.transaction_amount ?? NaN) * 100),
    };
  }
}
