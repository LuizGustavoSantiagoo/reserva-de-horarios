import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import { createMemoryHistory, createRouter } from 'vue-router'
import { usePurchase } from '@/shared/composables/usePurchase'
import type { HeldPurchase } from '@/shared/composables/usePurchase'
import {
  CheckoutError,
  checkout,
  confirmPayment,
  getCancelCode,
  getPurchaseStatus,
} from '../services/reserva.service'
import type { Pix, PurchaseStatus } from '../services/reserva.service'
import ReservaPage from './ReservaPage.vue'

vi.mock('../services/reserva.service', async (importOriginal) => {
  // O client exige `VITE_API_URL` ao ser carregado; nada sai daqui. O `CheckoutError` é o real.
  vi.stubEnv('VITE_API_URL', 'http://api.test')
  const actual = await importOriginal<typeof import('../services/reserva.service')>()
  return {
    ...actual,
    checkout: vi.fn<typeof checkout>(),
    getPurchaseStatus: vi.fn<typeof getPurchaseStatus>(),
    confirmPayment: vi.fn<typeof confirmPayment>(),
    getCancelCode: vi.fn<typeof getCancelCode>(),
  }
})

const checkoutMock = vi.mocked(checkout)
const statusMock = vi.mocked(getPurchaseStatus)
const confirmMock = vi.mocked(confirmPayment)
const cancelCodeMock = vi.mocked(getCancelCode)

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

const PIX: Pix = {
  purchaseId: 'p1',
  totalCents: 17500,
  expiresAt: '2026-11-22T10:15:00.000Z',
  pixQrCode: '00020126-pix-fake-p1',
  pixQrCodeBase64: 'iVBORw0KGgo=',
}

const EXPIRED_HOLD = 'O prazo da pré-reserva acabou. Escolha os horários de novo.'
const PIX_FAILED = 'Não foi possível gerar o Pix agora. Tente de novo.'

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
    vi.useFakeTimers({
      toFake: ['Date', 'setInterval', 'clearInterval', 'setTimeout', 'clearTimeout'],
    })
    vi.setSystemTime(new Date(NOW))
    const handoff = usePurchase()
    handoff.purchase.value = PURCHASE
    handoff.courtNames.value = { q1: 'Quadra 1', q2: 'Quadra 2' }
    // Com o Pix na tela, a espera consulta a compra; por padrão ela segue aguardando.
    statusMock.mockResolvedValue({ status: 'PENDING', totalCents: 17500, slots: PURCHASE.slots })
  })

  afterEach(() => {
    checkoutMock.mockReset()
    statusMock.mockReset()
    confirmMock.mockReset()
    cancelCodeMock.mockReset()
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
  describe('e-mail e telefone (CA19)', () => {
    async function submit(wrapper: VueWrapper, email: string, phone: string) {
      await wrapper.get('input[type="email"]').setValue(email)
      await wrapper.get('input[type="tel"]').setValue(phone)
      await wrapper.get('form').trigger('submit')
      await flushPromises()
    }

    function fieldError(wrapper: VueWrapper, type: 'email' | 'tel') {
      const input = wrapper.get(`input[type="${type}"]`)
      const describedBy = input.attributes('aria-describedby')
      return {
        invalid: input.attributes('aria-invalid'),
        message: describedBy ? wrapper.get(`[id="${describedBy}"]`).text() : undefined,
      }
    }

    it('e-mail inválido mostra o erro no campo, sem chamar a API, e fica na tela', async () => {
      const { wrapper, router } = await mountReserva()

      await submit(wrapper, 'maria@', '(11) 98888-7777')

      expect(fieldError(wrapper, 'email')).toEqual({
        invalid: 'true',
        message: 'Informe um e-mail válido.',
      })
      expect(fieldError(wrapper, 'tel').invalid).toBeUndefined()
      expect(checkoutMock).not.toHaveBeenCalled()
      expect(router.currentRoute.value.name).toBe('reserva')
    })

    it('e-mail em branco ou com mais de 254 caracteres mostra o erro no campo', async () => {
      const { wrapper } = await mountReserva()

      await submit(wrapper, '   ', '11988887777')
      expect(fieldError(wrapper, 'email').message).toBe('Informe um e-mail válido.')

      await submit(wrapper, `${'a'.repeat(250)}@x.com`, '11988887777')
      expect(fieldError(wrapper, 'email').message).toBe(
        'O e-mail deve ter no máximo 254 caracteres.',
      )
      expect(checkoutMock).not.toHaveBeenCalled()
    })

    it('telefone sem 10 ou 11 dígitos mostra o erro no campo, sem chamar a API', async () => {
      const { wrapper } = await mountReserva()

      await submit(wrapper, 'maria@exemplo.com', '+55 (11) 9888-777')

      expect(fieldError(wrapper, 'tel')).toEqual({
        invalid: 'true',
        message: 'Informe o telefone com DDD (10 ou 11 dígitos).',
      })
      expect(checkoutMock).not.toHaveBeenCalled()
    })

    it('o erro de campo do fields da API aparece junto do campo, e fica na tela', async () => {
      checkoutMock.mockRejectedValue(
        new CheckoutError('Dados inválidos.', { fields: { email: 'Informe um e-mail válido.' } }),
      )
      const { wrapper, router } = await mountReserva()

      await submit(wrapper, 'maria@exemplo.com', '11988887777')

      expect(fieldError(wrapper, 'email')).toEqual({
        invalid: 'true',
        message: 'Informe um e-mail válido.',
      })
      expect(wrapper.find('[role="alert"]').exists()).toBe(false)
      expect(router.currentRoute.value.name).toBe('reserva')
    })
  })

  describe('Gerar Pix (CA20)', () => {
    async function fillAndSubmit(wrapper: VueWrapper) {
      await wrapper.get('input[type="email"]').setValue('maria@exemplo.com')
      await wrapper.get('input[type="tel"]').setValue('+55 (11) 98888-7777')
      await wrapper.get('form').trigger('submit')
    }

    it('fica desabilitado enquanto a requisição está em andamento e não envia duas vezes', async () => {
      let resolve!: (pix: Pix) => void
      checkoutMock.mockReturnValue(new Promise<Pix>((r) => (resolve = r)))
      const { wrapper } = await mountReserva()

      await fillAndSubmit(wrapper)

      const button = wrapper.get('button[type="submit"]')
      expect(button.attributes('disabled')).toBeDefined()
      expect(button.text()).toBe('Gerando o Pix…')
      await wrapper.get('form').trigger('submit')
      expect(checkoutMock).toHaveBeenCalledTimes(1)
      expect(checkoutMock).toHaveBeenCalledWith('p1', 'maria@exemplo.com', '+55 (11) 98888-7777')

      resolve(PIX)
      await flushPromises()
      expect(wrapper.find('[data-test="pix-code"]').exists()).toBe(true)
    })

    it('com a resposta, mostra o QR, o copia e cola com Copiar, o total e a validade', async () => {
      checkoutMock.mockResolvedValue(PIX)
      const { wrapper } = await mountReserva()

      await fillAndSubmit(wrapper)
      await flushPromises()

      expect(wrapper.get('img').attributes('src')).toBe('data:image/png;base64,iVBORw0KGgo=')
      expect(wrapper.get('[data-test="pix-code"]').text()).toBe('00020126-pix-fake-p1')
      expect(wrapper.get('[data-test="pix-copy"]').text()).toBe('Copiar')
      expect(wrapper.get('[data-test="pix-total"]').text()).toMatch(/R\$\s175,00/)
      expect(wrapper.get('[data-test="pix-validity"]').text()).toContain('15 minutos')
      // O formulário e o contador dos 3 minutos saem: vale a validade do Pix.
      expect(wrapper.find('form').exists()).toBe(false)
      expect(wrapper.find('[role="timer"]').exists()).toBe(false)
    })

    it('com o Pix na tela, o fim dos 3 minutos não leva de volta à grade', async () => {
      checkoutMock.mockResolvedValue(PIX)
      const { wrapper, router } = await mountReserva()
      await fillAndSubmit(wrapper)
      await flushPromises()

      vi.advanceTimersByTime(181_000)
      await flushPromises()

      expect(router.currentRoute.value.name).toBe('reserva')
      expect(usePurchase().notice.value).toBeUndefined()
      expect(wrapper.find('[data-test="pix-code"]').exists()).toBe(true)
    })

    it('o fim dos 3 minutos durante o envio espera a resposta da API', async () => {
      let resolve!: (pix: Pix) => void
      checkoutMock.mockReturnValue(new Promise<Pix>((r) => (resolve = r)))
      const { wrapper, router } = await mountReserva()
      await fillAndSubmit(wrapper)

      vi.advanceTimersByTime(181_000)
      await flushPromises()
      expect(router.currentRoute.value.name).toBe('reserva')

      resolve(PIX)
      await flushPromises()
      vi.advanceTimersByTime(2000)
      await flushPromises()
      expect(router.currentRoute.value.name).toBe('reserva')
      expect(wrapper.find('[data-test="pix-code"]').exists()).toBe(true)
    })

    it('com 502, mostra a mensagem e reabilita o botão para tentar de novo (CA12)', async () => {
      checkoutMock.mockRejectedValueOnce(new CheckoutError(PIX_FAILED))
      const { wrapper, router } = await mountReserva()

      await fillAndSubmit(wrapper)
      await flushPromises()

      expect(wrapper.get('[role="alert"]').text()).toBe(PIX_FAILED)
      const button = wrapper.get('button[type="submit"]')
      expect(button.attributes('disabled')).toBeUndefined()
      expect(button.text()).toBe('Gerar Pix')
      expect(router.currentRoute.value.name).toBe('reserva')

      checkoutMock.mockResolvedValueOnce(PIX)
      await wrapper.get('form').trigger('submit')
      await flushPromises()
      expect(checkoutMock).toHaveBeenCalledTimes(2)
      expect(wrapper.find('[data-test="pix-code"]').exists()).toBe(true)
    })

    it('com 409 (prazo acabou), volta à grade com a mensagem e esquece a compra', async () => {
      checkoutMock.mockRejectedValue(new CheckoutError(EXPIRED_HOLD, { expired: true }))
      const { wrapper, router } = await mountReserva()

      await fillAndSubmit(wrapper)
      await flushPromises()

      expect(router.currentRoute.value.name).toBe('grade')
      expect(usePurchase().notice.value).toBe(EXPIRED_HOLD)
      expect(usePurchase().purchase.value).toBeUndefined()
    })
  })

  describe('espera e confirmação do pagamento (CA8, CA9)', () => {
    const CODE = 'ABCDE-FGHJK-LMNPQ-RSTUV-WXYZ2-34567'
    // Só o primeiro horário foi confirmado: a confirmação mostra o que a API devolveu.
    const CONFIRMED: PurchaseStatus = {
      status: 'CONFIRMED',
      totalCents: 8000,
      slots: [PURCHASE.slots[0]!],
    }

    async function showPix() {
      checkoutMock.mockResolvedValue(PIX)
      const mounted = await mountReserva()
      await mounted.wrapper.get('input[type="email"]').setValue('maria@exemplo.com')
      await mounted.wrapper.get('input[type="tel"]').setValue('11988887777')
      await mounted.wrapper.get('form').trigger('submit')
      await flushPromises()
      return mounted
    }

    it('com o Pix na tela, mostra a espera com o Conferir pagamento', async () => {
      const { wrapper } = await showPix()

      expect(wrapper.find('[data-test="pix-code"]').exists()).toBe(true)
      expect(wrapper.get('[data-test="confirm-payment"]').text()).toBe('Conferir pagamento')
      expect(wrapper.text()).toContain(
        'Se a confirmação estiver demorando, use o botão para conferir.',
      )
    })

    it('em CONFIRMED pela consulta, troca o Pix pela confirmação com os horários e o código', async () => {
      statusMock.mockResolvedValue(CONFIRMED)
      cancelCodeMock.mockResolvedValue(CODE)
      const { wrapper } = await showPix()

      vi.advanceTimersByTime(5000)
      await flushPromises()

      expect(wrapper.find('[data-test="pix-code"]').exists()).toBe(false)
      expect(wrapper.find('[data-test="confirm-payment"]').exists()).toBe(false)
      expect(wrapper.find('[data-test="held-slot"]').exists()).toBe(false)
      expect(wrapper.find('[data-test="excluded"]').exists()).toBe(false)
      const slots = wrapper.findAll('[data-test="confirmed-slot"]')
      expect(slots).toHaveLength(1)
      expect(slots[0]?.text()).toContain('Quadra 1')
      expect(slots[0]?.text()).toContain('22 de novembro')
      expect(slots[0]?.text()).toContain('08:00')
      expect(wrapper.get('[data-test="cancel-code"]').text()).toBe(CODE)
      // A compra sai da memória: o código não fica guardado em lugar nenhum além da tela.
      expect(usePurchase().purchase.value).toBeUndefined()
    })

    it('em CONFIRMED pelo botão, com o código na resposta, mostra a confirmação', async () => {
      confirmMock.mockResolvedValue({ ...CONFIRMED, cancelCode: CODE })
      const { wrapper } = await showPix()

      await wrapper.get('[data-test="confirm-payment"]').trigger('click')
      await flushPromises()

      expect(wrapper.get('[data-test="cancel-code"]').text()).toBe(CODE)
      expect(cancelCodeMock).not.toHaveBeenCalled()
    })

    it('com o código já entregue (410), mostra a confirmação sem o código', async () => {
      confirmMock.mockResolvedValue(CONFIRMED)
      cancelCodeMock.mockResolvedValue(undefined)
      const { wrapper } = await showPix()

      await wrapper.get('[data-test="confirm-payment"]').trigger('click')
      await flushPromises()

      expect(wrapper.findAll('[data-test="confirmed-slot"]')).toHaveLength(1)
      expect(wrapper.get('[data-test="cancel-code-gone"]').text()).toContain(
        'não pode ser exibido de novo',
      )
    })

    it('Voltar para a grade leva à grade, com a compra fora da memória (CA17)', async () => {
      confirmMock.mockResolvedValue({ ...CONFIRMED, cancelCode: CODE })
      const { wrapper, router } = await showPix()

      await wrapper.get('[data-test="confirm-payment"]').trigger('click')
      await flushPromises()
      await wrapper.get('[data-test="back-to-grid"]').trigger('click')
      await flushPromises()

      expect(router.currentRoute.value.name).toBe('grade')
      expect(usePurchase().purchase.value).toBeUndefined()
    })
  })
})
