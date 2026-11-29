// Partes puras do comando `npm run pix:pagar` (CA15), sem banco nem rede: o spec e o e2e as importam.
import { signWebhook } from '../src/payments/webhook-signature.ts';

export interface SimulationInput {
  purchaseId: string;
  secret: string;
  port: string;
}

/** Recusa antes de tocar no banco. As mensagens nunca levam o segredo. */
export function readSimulationInput(raw: {
  purchaseId?: string;
  secret?: string;
  port?: string;
}): SimulationInput {
  if (!raw.purchaseId) {
    throw new Error(
      'Informe o id da compra: npm run pix:pagar -- <id da compra>',
    );
  }
  if (!raw.secret) {
    throw new Error(
      'PAGAMENTO_WEBHOOK_SECRET não definida: o aviso não tem como ser assinado.',
    );
  }
  // 3000: o padrão do main.ts.
  return {
    purchaseId: raw.purchaseId,
    secret: raw.secret,
    port: raw.port || '3000',
  };
}

/** O id da cobrança Pix da compra, ou a recusa. */
export function chargeToSimulate(
  purchaseId: string,
  purchase: { payment: { providerChargeId: string | null } | null } | null,
): string {
  if (!purchase) throw new Error(`Compra ${purchaseId} não encontrada.`);
  const chargeId = purchase.payment?.providerChargeId;
  if (!chargeId) {
    throw new Error(
      `Compra ${purchaseId} não tem Pix gerado: gere o Pix na tela antes de simular o pagamento.`,
    );
  }
  return chargeId;
}

/** O aviso `payment` como o Mercado Pago manda, assinado pelo mesmo `signWebhook` do webhook. */
export function buildSignedNotice({
  chargeId,
  secret,
  port,
  now,
  eventId,
}: {
  chargeId: string;
  secret: string;
  port: string;
  now: Date;
  /** Único por execução: aviso sem `id`, ou com `id` repetido, é ignorado. */
  eventId: string;
}) {
  const ts = Math.floor(now.getTime() / 1000);
  return {
    url: `http://localhost:${port}/webhooks/mercadopago?data.id=${encodeURIComponent(chargeId)}&type=payment`,
    headers: {
      'content-type': 'application/json',
      'x-request-id': eventId,
      'x-signature': signWebhook({
        dataId: chargeId,
        requestId: eventId,
        ts,
        secret,
      }),
    },
    body: JSON.stringify({
      id: eventId,
      type: 'payment',
      action: 'payment.updated',
      live_mode: false,
      data: { id: chargeId },
    }),
  };
}
