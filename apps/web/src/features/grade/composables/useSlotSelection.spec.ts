import { describe, expect, it } from 'vitest'
import type { SlotGrid } from '../services/grade.service'
import { useSlotSelection } from './useSlotSelection'

function grid(courtId: string): SlotGrid {
  return {
    courtId,
    date: '2026-11-22',
    today: '2026-11-22',
    slots: [
      { startsAt: '2026-11-22T11:00:00.000Z', endsAt: '2026-11-22T12:00:00.000Z', status: 'FREE' },
      { startsAt: '2026-11-22T12:00:00.000Z', endsAt: '2026-11-22T13:00:00.000Z', status: 'HELD' },
    ],
  }
}

const FREE = '2026-11-22T11:00:00.000Z'
const HELD = '2026-11-22T12:00:00.000Z'

describe('useSlotSelection (CA16)', () => {
  it('marca e desmarca um horário livre; o mesmo início em outra quadra é outro horário', () => {
    const selection = useSlotSelection()

    selection.toggle(grid('q1'), FREE)
    expect(selection.count.value).toBe(1)
    expect(selection.selectedIn(grid('q1'))).toEqual(new Set([FREE]))
    expect(selection.selectedIn(grid('q2'))).toEqual(new Set())

    selection.toggle(grid('q2'), FREE)
    expect(selection.slots()).toEqual([
      { courtId: 'q1', startsAt: FREE },
      { courtId: 'q2', startsAt: FREE },
    ])

    selection.toggle(grid('q1'), FREE)
    expect(selection.slots()).toEqual([{ courtId: 'q2', startsAt: FREE }])
  })

  it('horário que não está livre não entra', () => {
    const selection = useSlotSelection()

    selection.toggle(grid('q1'), HELD)

    expect(selection.count.value).toBe(0)
  })

  it('prune tira da seleção os horários da grade que deixaram de estar livres', () => {
    const selection = useSlotSelection()
    selection.toggle(grid('q1'), FREE)
    selection.toggle(grid('q2'), FREE)

    const changed = grid('q1')
    changed.slots[0]!.status = 'HELD'
    selection.prune(changed)

    expect(selection.slots()).toEqual([{ courtId: 'q2', startsAt: FREE }])
  })

  it('clear esvazia a seleção', () => {
    const selection = useSlotSelection()
    selection.toggle(grid('q1'), FREE)

    selection.clear()

    expect(selection.count.value).toBe(0)
  })
})
