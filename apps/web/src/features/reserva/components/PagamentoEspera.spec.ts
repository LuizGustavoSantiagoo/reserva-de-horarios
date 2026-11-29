import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import {
  PaymentError,
  confirmPayment,
  getCancelCode,
  getPurchaseStatus,
} from '../services/reserva.service'
import type { PurchaseStatus } from '../services/reserva.service'
import PagamentoEspera from './PagamentoEspera.vue'

vi.mock('../services/reserva.service', async (importOriginal) => {
  // O client exige `VITE_API_URL` ao ser carregado; nada sai daqui. O `PaymentError` é o real.
  vi.stubEnv('VITE_API_URL', 'http://api.test')
  const actual = await importOriginal<typeof import('../services/reserva.service')>()
  return {
    ...actual,
    getPurchaseStatus: vi.fn<typeof getPurchaseStatus>(),
    confirmPayment: vi.fn<typeof confirmPayment>(),
    getCancelCode: vi.fn<typeof getCancelCode>(),
  }
})

const statusMock = vi.mocked(getPurchaseStatus)
const confirmMock = vi.mocked(confirmPayment)
const cancelCodeMock = vi.mocked(getCancelCode)

const SLOTS = [{ courtId: 'q1', startsAt: '2026-11-22T11:00:00.000Z', priceCents: 8000 }]
const PENDING: PurchaseStatus = { status: 'PENDING', totalCents: 8000, slots: SLOTS }
const CONFIRMED: PurchaseStatus = { ...PENDING, status: 'CONFIRMED' }
const CODE = 'ABCDE-FGHJK-LMNPQ-RSTUV-WXYZ2-34567'
const OFFLINE = 'Sem conexão, tentando de novo…'

function mountEspera() {
  return mount(PagamentoEspera, { props: { purchaseId: 'p1' } })
}

async function advance(ms: number) {
  vi.advanceTimersByTime(ms)
  await flushPromises()
}

function confirmButton(wrapper: ReturnType<typeof mountEspera>) {
  return wrapper.get('[data-test="confirm-payment"]')
}

describe('PagamentoEspera', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    statusMock.mockResolvedValue(PENDING)
    cancelCodeMock.mockResolvedValue(CODE)
  })

  afterEach(() => {
    statusMock.mockReset()
    confirmMock.mockReset()
    cancelCodeMock.mockReset()
    vi.useRealTimers()
  })

  it('mostra desde o início a mensagem e o botão Conferir pagamento (CA8)', () => {
    const wrapper = mountEspera()

    expect(wrapper.text()).toContain(
      'Se a confirmação estiver demorando, use o botão para conferir.',
    )
    expect(confirmButton(wrapper).text()).toBe('Conferir pagamento')
  })

  describe('consulta sozinha (CA8)', () => {
    it('consulta a compra a cada 5 segundos enquanto ela está PENDING', async () => {
      mountEspera()

      await advance(4999)
      expect(statusMock).not.toHaveBeenCalled()
      await advance(1)
      expect(statusMock).toHaveBeenCalledWith('p1')
      await advance(5000)
      expect(statusMock).toHaveBeenCalledTimes(2)
    })

    it('para em CONFIRMED, busca o código e avisa a tela com os horários (CA9)', async () => {
      statusMock.mockResolvedValueOnce(PENDING).mockResolvedValueOnce(CONFIRMED)
      const wrapper = mountEspera()

      await advance(10_000)
      await advance(20_000)

      expect(statusMock).toHaveBeenCalledTimes(2)
      expect(cancelCodeMock).toHaveBeenCalledWith('p1')
      expect(wrapper.emitted('confirmed')).toEqual([[{ slots: SLOTS, cancelCode: CODE }]])
    })

    it('para ao sair da tela', async () => {
      const wrapper = mountEspera()
      await advance(5000)

      wrapper.unmount()
      await advance(20_000)

      expect(statusMock).toHaveBeenCalledTimes(1)
    })

    it('com a consulta e o Conferir falhando juntos, fica uma só consulta e ela para ao sair', async () => {
      let rejectStatus!: (error: Error) => void
      statusMock.mockReturnValueOnce(new Promise((_, reject) => (rejectStatus = reject)))
      confirmMock.mockResolvedValue(CONFIRMED)
      cancelCodeMock.mockRejectedValue(new PaymentError('Não foi possível conectar ao servidor.'))
      const wrapper = mountEspera()

      await advance(5000)
      await confirmButton(wrapper).trigger('click')
      await flushPromises()
      rejectStatus(new PaymentError('Não foi possível conectar ao servidor.'))
      await flushPromises()

      await advance(5000)
      expect(statusMock).toHaveBeenCalledTimes(2)

      wrapper.unmount()
      await advance(20_000)
      expect(statusMock).toHaveBeenCalledTimes(2)
    })

    it('uma falha mostra "Sem conexão, tentando de novo…", que some quando volta', async () => {
      statusMock.mockRejectedValueOnce(new PaymentError('Não foi possível conectar ao servidor.'))
      const wrapper = mountEspera()

      await advance(5000)
      expect(wrapper.get('[data-test="offline"]').text()).toBe(OFFLINE)
      expect(wrapper.get('[data-test="offline"]').attributes('role')).toBe('status')

      await advance(5000)
      expect(statusMock).toHaveBeenCalledTimes(2)
      expect(wrapper.find('[data-test="offline"]').text()).toBe('')
    })

    it('se o código não vem por falha de conexão, avisa e tenta de novo em 5 s', async () => {
      statusMock.mockResolvedValue(CONFIRMED)
      cancelCodeMock.mockRejectedValueOnce(new PaymentError('Não foi possível conectar ao servidor.'))
      const wrapper = mountEspera()

      await advance(5000)
      expect(wrapper.get('[data-test="offline"]').text()).toBe(OFFLINE)
      expect(wrapper.emitted('confirmed')).toBeUndefined()

      await advance(5000)
      expect(cancelCodeMock).toHaveBeenCalledTimes(2)
      expect(wrapper.emitted('confirmed')).toEqual([[{ slots: SLOTS, cancelCode: CODE }]])
    })
  })

  describe('Conferir pagamento', () => {
    it('com PENDING, diz que o pagamento ainda não foi identificado e fica na espera (CA10)', async () => {
      confirmMock.mockResolvedValue(PENDING)
      const wrapper = mountEspera()

      await confirmButton(wrapper).trigger('click')
      await flushPromises()

      expect(confirmMock).toHaveBeenCalledWith('p1')
      expect(wrapper.get('[data-test="confirm-notice"]').text()).toBe(
        'O pagamento ainda não foi identificado.',
      )
      expect(wrapper.emitted('confirmed')).toBeUndefined()
      await advance(5000)
      expect(statusMock).toHaveBeenCalledTimes(1)
    })

    it.each([
      ['502', 'Não foi possível conferir o pagamento agora. Tente de novo.'],
      ['429', 'Muitas tentativas. Aguarde um minuto e tente de novo.'],
    ])('com %s, mostra a mensagem como alerta e fica na espera (CA13, CA14)', async (_, message) => {
      confirmMock.mockRejectedValue(new PaymentError(message))
      const wrapper = mountEspera()

      await confirmButton(wrapper).trigger('click')
      await flushPromises()

      expect(wrapper.get('[role="alert"]').text()).toBe(message)
      expect(confirmButton(wrapper).attributes('disabled')).toBeUndefined()
      expect(wrapper.emitted('confirmed')).toBeUndefined()
    })

    it('fica desabilitado enquanto confere e não envia duas vezes', async () => {
      confirmMock.mockReturnValue(new Promise(() => {}))
      const wrapper = mountEspera()

      await confirmButton(wrapper).trigger('click')
      await confirmButton(wrapper).trigger('click')

      expect(confirmButton(wrapper).attributes('disabled')).toBeDefined()
      expect(confirmButton(wrapper).text()).toBe('Conferindo…')
      expect(confirmMock).toHaveBeenCalledTimes(1)
    })

    it('com CONFIRMED e o código na resposta, usa esse código e para a consulta (CA9)', async () => {
      confirmMock.mockResolvedValue({ ...CONFIRMED, cancelCode: CODE })
      const wrapper = mountEspera()

      await confirmButton(wrapper).trigger('click')
      await flushPromises()
      await advance(20_000)

      expect(cancelCodeMock).not.toHaveBeenCalled()
      expect(statusMock).not.toHaveBeenCalled()
      expect(wrapper.emitted('confirmed')).toEqual([[{ slots: SLOTS, cancelCode: CODE }]])
    })

    it('com CONFIRMED sem código (outro confirmou antes), busca o código (CA11)', async () => {
      confirmMock.mockResolvedValue(CONFIRMED)
      const wrapper = mountEspera()

      await confirmButton(wrapper).trigger('click')
      await flushPromises()

      expect(cancelCodeMock).toHaveBeenCalledWith('p1')
      expect(wrapper.emitted('confirmed')).toEqual([[{ slots: SLOTS, cancelCode: CODE }]])
    })

    it('com o código já entregue (410), avisa a tela sem o código', async () => {
      confirmMock.mockResolvedValue(CONFIRMED)
      cancelCodeMock.mockResolvedValue(undefined)
      const wrapper = mountEspera()

      await confirmButton(wrapper).trigger('click')
      await flushPromises()

      expect(wrapper.emitted('confirmed')).toEqual([[{ slots: SLOTS, cancelCode: undefined }]])
    })

    it('a consulta que volta durante a conferência não pega o código no lugar dela', async () => {
      let resolveConfirm!: (value: PurchaseStatus & { cancelCode?: string }) => void
      confirmMock.mockReturnValue(new Promise((r) => (resolveConfirm = r)))
      statusMock.mockResolvedValue(CONFIRMED)
      const wrapper = mountEspera()

      await confirmButton(wrapper).trigger('click')
      await advance(5000)
      resolveConfirm({ ...CONFIRMED, cancelCode: CODE })
      await flushPromises()

      expect(cancelCodeMock).not.toHaveBeenCalled()
      expect(wrapper.emitted('confirmed')).toEqual([[{ slots: SLOTS, cancelCode: CODE }]])
    })

    it('com o código sendo pedido pela consulta, o Conferir não pede de novo', async () => {
      statusMock.mockResolvedValue(CONFIRMED)
      let resolveCode!: (code: string | undefined) => void
      cancelCodeMock.mockReturnValue(new Promise((r) => (resolveCode = r)))
      confirmMock.mockResolvedValue(CONFIRMED)
      const wrapper = mountEspera()

      await advance(5000)
      await confirmButton(wrapper).trigger('click')
      await flushPromises()
      resolveCode(CODE)
      await flushPromises()

      expect(cancelCodeMock).toHaveBeenCalledTimes(1)
      expect(wrapper.emitted('confirmed')).toEqual([[{ slots: SLOTS, cancelCode: CODE }]])
    })
  })
})
