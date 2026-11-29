import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { createMemoryHistory, createRouter } from 'vue-router'
import { usePurchase } from '@/shared/composables/usePurchase'
import type { HeldPurchase } from '@/shared/composables/usePurchase'
import ReservaPage from './ReservaPage.vue'

const NOW = '2026-11-22T10:00:00.000Z'

// Duas reservas e um horário que saiu (CA2); o prazo é o que a API devolveu.
const PURCHASE: HeldPurchase = {
  id: 'p1',
  holdExpiresAt: '2026-11-22T10:03:00.000Z',
  totalCents: 17500,
  slots: [
    { courtId: 'q1', startsAt: '2026-11-22T11:00:00.000Z', priceCents: 8000 },
    { courtId: 'q2', startsAt: '2026-11-23T22:00:00.000Z', priceCents: 9500 },
  ],
  excluded: [{ courtId: 'q2', startsAt: '2026-11-23T23:00:00.000Z' }],
}

async function mountReserva() {
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/', name: 'grade', component: { render: () => null } },
      { path: '/reserva', name: 'reserva', component: ReservaPage },
    ],
  })
  await router.push('/reserva')
  await router.isReady()
  const wrapper = mount(ReservaPage, { global: { plugins: [router] } })
  return { wrapper, router }
}

describe('ReservaPage', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date', 'setInterval', 'clearInterval'] })
    vi.setSystemTime(new Date(NOW))
    const handoff = usePurchase()
    handoff.purchase.value = PURCHASE
    handoff.courtNames.value = { q1: 'Quadra 1', q2: 'Quadra 2' }
  })

  afterEach(() => {
    vi.useRealTimers()
    const handoff = usePurchase()
    handoff.purchase.value = undefined
    handoff.courtNames.value = {}
    handoff.notice.value = undefined
  })

  describe('com a compra pré-reservada (CA17)', () => {
    it('mostra os horários pré-reservados com a quadra, o dia, a hora e o preço', async () => {
      const { wrapper } = await mountReserva()

      const items = wrapper.findAll('[data-test="held-slot"]')
      expect(items).toHaveLength(2)
      expect(items[0]?.text()).toContain('Quadra 1')
      expect(items[0]?.text()).toContain('22 de novembro')
      expect(items[0]?.text()).toContain('08:00')
      expect(items[0]?.text()).toMatch(/R\$\s80,00/)
      expect(items[1]?.text()).toContain('Quadra 2')
      expect(items[1]?.text()).toContain('23 de novembro')
      expect(items[1]?.text()).toContain('19:00')
      expect(items[1]?.text()).toMatch(/R\$\s95,00/)
    })

    it('mostra o total da compra', async () => {
      const { wrapper } = await mountReserva()

      expect(wrapper.get('[data-test="total"]').text()).toMatch(/R\$\s175,00/)
    })

    it('mostra quais horários saíram da compra por já estarem ocupados', async () => {
      const { wrapper } = await mountReserva()

      const excluded = wrapper.get('[data-test="excluded"]')
      expect(excluded.text()).toContain('Quadra 2')
      expect(excluded.text()).toContain('20:00')
    })

    it('sem horário excluído, não mostra a lista dos que saíram', async () => {
      usePurchase().purchase.value = { ...PURCHASE, excluded: [] }

      const { wrapper } = await mountReserva()

      expect(wrapper.find('[data-test="excluded"]').exists()).toBe(false)
    })

    it('mostra o formulário de e-mail e telefone com o botão Gerar Pix', async () => {
      const { wrapper } = await mountReserva()

      const form = wrapper.get('form')
      expect(form.find('input[type="email"]').exists()).toBe(true)
      expect(form.find('input[type="tel"]').exists()).toBe(true)
      expect(form.text()).toContain('E-mail')
      expect(form.text()).toContain('Telefone')
      expect(form.get('button[type="submit"]').text()).toBe('Gerar Pix')
    })
  })

  describe('contador dos 3 minutos', () => {
    it('conta a partir do holdExpiresAt da API, não de um 3:00 fixo', async () => {
      vi.setSystemTime(new Date('2026-11-22T10:01:15.000Z'))

      const { wrapper } = await mountReserva()

      expect(wrapper.get('[role="timer"]').text()).toContain('01:45')
    })

    it('desce a cada segundo', async () => {
      const { wrapper } = await mountReserva()
      expect(wrapper.get('[role="timer"]').text()).toContain('03:00')

      vi.advanceTimersByTime(1000)
      await flushPromises()

      expect(wrapper.get('[role="timer"]').text()).toContain('02:59')
    })

    it('em zero, volta à grade com o aviso e esquece a compra (CA18)', async () => {
      const { router } = await mountReserva()

      vi.advanceTimersByTime(179_000)
      await flushPromises()
      expect(router.currentRoute.value.name).toBe('reserva')

      vi.advanceTimersByTime(1000)
      await flushPromises()

      expect(router.currentRoute.value.name).toBe('grade')
      expect(usePurchase().notice.value).toBe(
        'O prazo de 3 minutos acabou e os horários foram liberados.',
      )
      expect(usePurchase().purchase.value).toBeUndefined()
    })

    it('com o prazo já vencido ao abrir, volta à grade com o aviso', async () => {
      vi.setSystemTime(new Date('2026-11-22T10:05:00.000Z'))

      const { router } = await mountReserva()
      await flushPromises()

      expect(router.currentRoute.value.name).toBe('grade')
      expect(usePurchase().notice.value).toBe(
        'O prazo de 3 minutos acabou e os horários foram liberados.',
      )
    })
  })

  it('aberta sem compra na memória (recarregou ou URL direta), volta à grade sem aviso', async () => {
    usePurchase().purchase.value = undefined

    const { router } = await mountReserva()
    await flushPromises()

    expect(router.currentRoute.value.name).toBe('grade')
    expect(usePurchase().notice.value).toBeUndefined()
  })
})
