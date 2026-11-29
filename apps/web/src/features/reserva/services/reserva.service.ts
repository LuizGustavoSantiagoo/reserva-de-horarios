// Acesso da tela de reserva à API, sobre o cliente único de `src/api/` (architecture §4).
// Os tipos espelham o `PixDto` e o `PurchaseStatusDto` do Swagger: o `schema.d.ts` gerado fica fora do Git.
import { ApiError, NetworkError, apiGet, apiPost, type ApiErrorFields } from '@/api/client'

/** O Pix da compra (`PixDto`): o valor é o que o servidor somou (RN10). */
export interface Pix {
  purchaseId: string
  totalCents: number
  /** Validade do Pix no sistema: 15 minutos depois de gerado (RN03). */
  expiresAt: string
  /** Pix copia e cola. */
  pixQrCode: string
  /** PNG do QR Code, em base64 sem o prefixo `data:`. */
  pixQrCodeBase64: string
}

/** Campos do formulário de reserva que podem receber uma mensagem. */
export type CheckoutField = 'email' | 'phone'

const CHECKOUT_FIELDS: CheckoutField[] = ['email', 'phone']

/**
 * O Pix não foi gerado. `fields` traz a mensagem de cada campo (o `fields` do `400`);
 * `expired` é o `409` do prazo da pré-reserva (CA8), que leva de volta à grade. Fora isso
 * (`502`, rede), a tela mostra a `message` e deixa tentar de novo.
 */
export class CheckoutError extends Error {
  readonly fields: Partial<Record<CheckoutField, string>>
  readonly expired: boolean

  constructor(
    message: string,
    { fields = {}, expired = false }: { fields?: CheckoutError['fields']; expired?: boolean } = {},
  ) {
    super(message)
    this.name = 'CheckoutError'
    this.fields = fields
    this.expired = expired
  }
}

/** Gera o Pix da compra pré-reservada (CA20). Nenhum valor vai no corpo (RN10). */
export async function checkout(purchaseId: string, email: string, phone: string): Promise<Pix> {
  try {
    return await apiPost<Pix>(`/purchases/${encodeURIComponent(purchaseId)}/checkout`, {
      email,
      phone,
    })
  } catch (error) {
    if (error instanceof ApiError) {
      throw new CheckoutError(error.message, {
        fields: messagesByField(error.fields),
        expired: error.statusCode === 409,
      })
    }
    if (error instanceof NetworkError) throw new CheckoutError(error.message)
    throw error
  }
}

/** Uma linha por campo do formulário, com as mensagens da API juntas. */
function messagesByField(fields: ApiErrorFields = {}): CheckoutError['fields'] {
  const messages: CheckoutError['fields'] = {}
  for (const field of CHECKOUT_FIELDS) {
    const fieldMessages = fields[field]
    if (fieldMessages?.length) messages[field] = fieldMessages.join(' ')
  }
  return messages
}

/** A situação da compra (`PurchaseStatusDto`), sem dado de quem pagou (RN06). */
export interface PurchaseStatus {
  status: 'HELD' | 'PENDING' | 'CONFIRMED' | 'EXPIRED' | 'CANCELLED'
  totalCents: number
  slots: Array<{ courtId: string; startsAt: string; priceCents: number }>
}

/** A consulta ou a conferência do pagamento falhou; `message` é a da API ou a de conexão. */
export class PaymentError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'PaymentError'
  }
}

function toPaymentError(error: unknown): never {
  if (error instanceof ApiError || error instanceof NetworkError) {
    throw new PaymentError(error.message)
  }
  throw error
}

function purchasePath(purchaseId: string): string {
  return `/purchases/${encodeURIComponent(purchaseId)}`
}

/** A situação da compra, para a espera consultar a cada 5 s (CA8). Só lê. */
export function getPurchaseStatus(purchaseId: string): Promise<PurchaseStatus> {
  return apiGet<PurchaseStatus>(purchasePath(purchaseId)).catch(toPaymentError)
}

/**
 * O **Conferir pagamento** (CA10): o servidor pergunta ao provedor. O `cancelCode` só vem
 * quando esta chamada confirmou; `409`, `429` e `502` viram `PaymentError` com a mensagem.
 */
export function confirmPayment(
  purchaseId: string,
): Promise<PurchaseStatus & { cancelCode?: string }> {
  return apiPost<PurchaseStatus & { cancelCode?: string }>(
    `${purchasePath(purchaseId)}/confirm`,
    {},
  ).catch(toPaymentError)
}

/**
 * O código de cancelamento da compra confirmada, entregue uma vez só (CA7). `undefined`
 * quando já foi entregue (`410`) a outro pedido: a tela mostra a confirmação sem ele.
 */
export async function getCancelCode(purchaseId: string): Promise<string | undefined> {
  try {
    const { cancelCode } = await apiPost<{ cancelCode: string }>(
      `${purchasePath(purchaseId)}/cancel-code`,
      {},
    )
    return cancelCode
  } catch (error) {
    if (error instanceof ApiError && error.statusCode === 410) return undefined
    return toPaymentError(error)
  }
}
