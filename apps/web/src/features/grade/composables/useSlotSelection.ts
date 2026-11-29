import { computed, ref } from 'vue'
import type { SlotRef } from '@/shared/composables/usePurchase'
import type { SlotGrid } from '../services/grade.service'

/**
 * Horários marcados na grade (CA16), com chave `courtId|startsAt`: valem para qualquer quadra
 * e dia, por isso a seleção sobrevive à troca de quadra ou de dia.
 */
export function useSlotSelection() {
  const selection = ref(new Map<string, SlotRef>())

  const key = (courtId: string, startsAt: string) => `${courtId}|${startsAt}`

  const count = computed(() => selection.value.size)

  /** Os inícios marcados da grade em exibição, para a lista. */
  function selectedIn(grid: SlotGrid): Set<string> {
    return new Set(
      grid.slots
        .map((slot) => slot.startsAt)
        .filter((startsAt) => selection.value.has(key(grid.courtId, startsAt))),
    )
  }

  /** Só o horário livre entra; tocar de novo tira. */
  function toggle(grid: SlotGrid, startsAt: string): void {
    const slot = grid.slots.find((candidate) => candidate.startsAt === startsAt)
    if (slot?.status !== 'FREE') return
    const slotKey = key(grid.courtId, startsAt)
    if (selection.value.has(slotKey)) selection.value.delete(slotKey)
    else selection.value.set(slotKey, { courtId: grid.courtId, startsAt })
  }

  /** Tira da seleção os horários desta grade que deixaram de estar livres (CA9 da US01). */
  function prune(grid: SlotGrid): void {
    for (const slot of grid.slots) {
      if (slot.status !== 'FREE') selection.value.delete(key(grid.courtId, slot.startsAt))
    }
  }

  const slots = (): SlotRef[] => [...selection.value.values()]

  function clear(): void {
    selection.value.clear()
  }

  return { count, selectedIn, toggle, prune, slots, clear }
}
