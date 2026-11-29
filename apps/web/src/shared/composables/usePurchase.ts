import { ref } from 'vue'

// Passagem da compra pré-reservada da grade para a tela de reserva (e do aviso de volta).
// Mora em `shared/` porque os dois domínios a usam e um domínio não importa de outro
// (architecture §4). Só na memória: recarregar a página a perde (fora de escopo retomar).

/** Um horário como a API o recebe: a quadra e o início em ISO 8601. */
export interface SlotRef {
  courtId: string
  startsAt: string
}

/** A compra `HELD` de `POST /purchases` (`PurchaseDto`). */
export interface HeldPurchase {
  id: string
  /** Fim da pré-reserva, no relógio do servidor (RN16). */
  holdExpiresAt: string
  totalCents: number
  slots: Array<SlotRef & { priceCents: number }>
  /** Horários pedidos que saíram por já estarem ocupados (CA2). */
  excluded: SlotRef[]
}

const purchase = ref<HeldPurchase>()
// A API devolve só o `courtId`; o nome vem das quadras que a grade já tinha.
const courtNames = ref<Record<string, string>>({})
// Aviso que a grade mostra uma vez ao voltar (ex.: fim dos 3 minutos, CA18).
const notice = ref<string>()

export function usePurchase() {
  return { purchase, courtNames, notice }
}
