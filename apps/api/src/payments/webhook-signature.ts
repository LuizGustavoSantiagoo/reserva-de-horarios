import { createHmac } from 'node:crypto';
import { Logger } from '@nestjs/common';
import {
  InvalidWebhookSignatureError,
  WebhookSignatureValidator,
} from 'mercadopago';

// Um aviso assinado há mais de 5 minutos é recusado: corta o reaproveitamento de assinatura.
const TOLERANCE_SECONDS = 300;

const logger = new Logger('WebhookSignature');

/**
 * O Mercado Pago manda o id alfanumérico da order (ORD…) em maiúsculas, mas o assina em
 * minúsculas; o validador do SDK não converte (#38). Id numérico não muda.
 */
function signedDataId(dataId: string): string {
  return dataId.toLowerCase();
}

export interface WebhookSignatureInput {
  /** O `data.id` da query string, como chegou. */
  dataId: string;
  requestId: string;
  /** Segundos desde a época, como o Mercado Pago manda. */
  ts: number;
  secret: string;
}

/** Monta o `x-signature` como o Mercado Pago: usado pelos e2e e pelo comando de simular pagamento. */
export function signWebhook({
  dataId,
  requestId,
  ts,
  secret,
}: WebhookSignatureInput): string {
  const manifest = `id:${signedDataId(dataId)};request-id:${requestId};ts:${ts};`;
  const v1 = createHmac('sha256', secret).update(manifest).digest('hex');
  return `ts=${ts},v1=${v1}`;
}

export interface WebhookToVerify {
  /** Valores crus do pedido, sem normalizar: quem normaliza é o validador do SDK. */
  xSignature: string | undefined;
  xRequestId: string | undefined;
  dataId: string | undefined;
  secret: string | undefined;
  now: Date;
}

/** Aviso autêntico (spec #4): HMAC do manifesto em tempo constante e `ts` a até 5 minutos do `now`. */
export function isAuthenticWebhook({
  xSignature,
  xRequestId,
  dataId,
  secret,
  now,
}: WebhookToVerify): boolean {
  // HMAC com chave vazia é calculável por qualquer um: sem segredo, nada é autêntico.
  if (!secret) return false;

  try {
    WebhookSignatureValidator.validate({
      xSignature,
      xRequestId,
      // A query pode repetir o parâmetro e virar array: o SDK normaliza, só a string é convertida.
      dataId: typeof dataId === 'string' ? signedDataId(dataId) : dataId,
      secret,
      toleranceSeconds: TOLERANCE_SECONDS,
      now: () => now.getTime(),
    });
    return true;
  } catch (error) {
    if (error instanceof InvalidWebhookSignatureError) {
      // Sem este registro, o 401 não aparece no log da plataforma (#38).
      logger.warn(
        `Aviso recusado: ${error.reason} (x-request-id ${error.requestId ?? '-'}).`,
      );
      return false;
    }
    throw error;
  }
}
