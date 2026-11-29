// Acesso da tela de reserva à API, sobre o cliente único de `src/api/` (architecture §4).
// O tipo espelha o `PixDto` do Swagger: o `schema.d.ts` gerado fica fora do Git.
import { ApiError, NetworkError, apiPost, type ApiErrorFields } from '@/api/client'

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
