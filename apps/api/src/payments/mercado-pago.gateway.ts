import { BadGatewayException, Logger } from '@nestjs/common';
import type { Order } from 'mercadopago';
import type {
  PaymentGateway,
  PixCharge,
  PixChargeInput,
  ProviderPayment,
} from './payment-gateway.js';

const PIX_FAILED = 'Não foi possível gerar o Pix agora. Tente de novo.';
const LOOKUP_FAILED =
  'Não foi possível conferir o pagamento agora. Tente de novo.';
// Validade da cobrança no gateway (duração ISO 8601), não os 15 min do sistema (RN03).
const GATEWAY_PIX_VALIDITY = 'PT30M';
// Nome que faz o sandbox do Mercado Pago aprovar o Pix sozinho e mandar o aviso.
const SANDBOX_APPROVE_NAME = 'APRO';

/** Centavos inteiros em reais como texto, o formato da Orders API (1999 → "19.99"). */
function toReais(amountCents: number): string {
  return (amountCents / 100).toFixed(2);
}

/** Só os campos de diagnóstico do MercadoPagoError (Error com status e causes); nada da requisição. */
function describeFailure(error: unknown): string {
  const { message, status, causes } = (error ?? {}) as Record<string, unknown>;
  return JSON.stringify({ message, status, causes });
}

/**
 * Adapter do Mercado Pago (Checkout Transparente pela Orders API, só Pix). O SDK não
 * sai deste arquivo. A credencial de teste `APP_USR-` só é aceita pela Orders API
 * (Issue #35): a cobrança é uma order, e o `providerChargeId` é o id `ORD…`.
 */
export class MercadoPagoGateway implements PaymentGateway {
  readonly provider = 'mercadopago';
  private readonly logger = new Logger(MercadoPagoGateway.name);

  constructor(
    private readonly orders: Pick<Order, 'create' | 'get'>,
    /** `PAGAMENTO_APROVAR_TESTE`: só no sandbox, o pagador `APRO` é aprovado sozinho. */
    private readonly approveInSandbox: boolean,
  ) {}

  async createPixCharge(input: PixChargeInput): Promise<PixCharge> {
    const amount = toReais(input.amountCents);
    let response: Awaited<ReturnType<Order['create']>>;
    try {
      response = await this.orders.create({
        body: {
          type: 'online',
          processing_mode: 'automatic',
          total_amount: amount,
          external_reference: input.externalReference,
          payer: this.approveInSandbox
            ? { email: input.payerEmail, first_name: SANDBOX_APPROVE_NAME }
            : { email: input.payerEmail },
          transactions: {
            payments: [
              {
                amount,
                expiration_time: GATEWAY_PIX_VALIDITY,
                payment_method: { id: 'pix', type: 'bank_transfer' },
              },
            ],
          },
        },
        requestOptions: { idempotencyKey: input.idempotencyKey },
      });
    } catch (error) {
      // O detalhe fica no log; o cliente recebe só a mensagem genérica.
      this.logger.error(`Falha ao criar o Pix: ${describeFailure(error)}`);
      throw new BadGatewayException(PIX_FAILED);
    }

    const pix = response.transactions?.payments?.[0]?.payment_method;
    if (!response.id || !pix?.qr_code || !pix.qr_code_base64) {
      this.logger.error(
        `Resposta sem Pix: status=${response.status}, status_detail=${response.status_detail}`,
      );
      throw new BadGatewayException(PIX_FAILED);
    }

    return {
      providerChargeId: response.id,
      pixQrCode: pix.qr_code,
      pixQrCodeBase64: pix.qr_code_base64,
    };
  }

  async getPayment(providerChargeId: string): Promise<ProviderPayment | null> {
    let response: Awaited<ReturnType<Order['get']>>;
    try {
      response = await this.orders.get({ id: providerChargeId });
    } catch (error) {
      // O SDK lança erro com status 404 para order inexistente.
      if ((error as { status?: unknown } | null)?.status === 404) return null;
      this.logger.error(
        `Falha ao consultar o pagamento: ${describeFailure(error)}`,
      );
      throw new BadGatewayException(LOOKUP_FAILED);
    }

    // Pix caído na Orders API é a order processed/accredited: o `approved` da fronteira.
    const paid =
      response.status === 'processed' &&
      response.status_detail === 'accredited';
    return {
      id: String(response.id),
      status: paid ? 'approved' : (response.status ?? ''),
      externalReference: response.external_reference ?? null,
      // Reais em texto: arredonda para não perder 1 centavo (19.99 * 100 = 1998.999…).
      amountCents: Math.round(Number(response.total_amount ?? NaN) * 100),
    };
  }
}
