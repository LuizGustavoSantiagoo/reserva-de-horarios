import { afterEach, describe, expect, it, vi } from 'vitest'
import { ApiError, NetworkError, apiGet, apiPost } from '@/api/client'
import {
  CheckoutError,
  PaymentError,
  checkout,
  confirmPayment,
  getCancelCode,
  getPurchaseStatus,
} from './reserva.service'

vi.mock('@/api/client', async (importOriginal) => {
  // O client exige `VITE_API_URL` ao ser carregado; o endereço não importa, nada sai daqui.
  vi.stubEnv('VITE_API_URL', 'http://api.test')
  const actual = await importOriginal<typeof import('@/api/client')>()
  return { ...actual, apiGet: vi.fn<typeof apiGet>(), apiPost: vi.fn<typeof apiPost>() }
})

const apiGetMock = vi.mocked(apiGet)
const apiPostMock = vi.mocked(apiPost)

const PIX = {
  purchaseId: 'p1',
  totalCents: 17500,
  expiresAt: '2026-11-22T10:16:00.000Z',
  pixQrCode: '00020126-pix-fake-p1',
  pixQrCodeBase64: 'iVBORw0KGgo=',
}

async function checkoutError(): Promise<CheckoutError> {
  const error = await checkout('p1', 'maria@exemplo.com', '11988887777').catch((e: unknown) => e)
  expect(error).toBeInstanceOf(CheckoutError)
  return error as CheckoutError
}

describe('reserva.service checkout', () => {
  afterEach(() => {
    apiPostMock.mockReset()
  })

  it('manda só e-mail e telefone para POST /purchases/:id/checkout e devolve o Pix', async () => {
    apiPostMock.mockResolvedValue(PIX)

    await expect(checkout('p1', 'maria@exemplo.com', '11988887777')).resolves.toEqual(PIX)
    expect(apiPostMock).toHaveBeenCalledWith('/purchases/p1/checkout', {
      email: 'maria@exemplo.com',
      phone: '11988887777',
    })
  })

  it('o 400 vira CheckoutError com a mensagem de cada campo (CA19)', async () => {
    apiPostMock.mockRejectedValue(
      new ApiError(400, 'Dados inválidos.', {
        email: ['Informe um e-mail válido.'],
        phone: ['Informe o telefone com DDD (10 ou 11 dígitos).'],
      }),
    )

    const error = await checkoutError()

    expect(error.fields).toEqual({
      email: 'Informe um e-mail válido.',
      phone: 'Informe o telefone com DDD (10 ou 11 dígitos).',
    })
    expect(error.expired).toBe(false)
  })

  it('o 409 vira CheckoutError de prazo vencido, com a mensagem da API', async () => {
    apiPostMock.mockRejectedValue(
      new ApiError(409, 'O prazo da pré-reserva acabou. Escolha os horários de novo.'),
    )

    const error = await checkoutError()

    expect(error.expired).toBe(true)
    expect(error.message).toBe('O prazo da pré-reserva acabou. Escolha os horários de novo.')
  })

  it('o 502 vira CheckoutError só com a mensagem, sem campo (CA12)', async () => {
    apiPostMock.mockRejectedValue(
      new ApiError(502, 'Não foi possível gerar o Pix agora. Tente de novo.'),
    )

    const error = await checkoutError()

    expect(error.message).toBe('Não foi possível gerar o Pix agora. Tente de novo.')
    expect(error.fields).toEqual({})
    expect(error.expired).toBe(false)
  })

  it('a falha de rede vira CheckoutError com a mensagem de conexão do client', async () => {
    apiPostMock.mockRejectedValue(new NetworkError(new TypeError('fetch failed')))

    const error = await checkoutError()

    expect(error.message).toBe('Não foi possível conectar ao servidor.')
    expect(error.fields).toEqual({})
  })
})

const STATUS = {
  status: 'PENDING',
  totalCents: 8000,
  slots: [{ courtId: 'q1', startsAt: '2026-11-22T11:00:00.000Z', priceCents: 8000 }],
}
const CODE = 'ABCDE-FGHJK-LMNPQ-RSTUV-WXYZ2-34567'

describe('reserva.service da espera do pagamento (CA8, CA9)', () => {
  afterEach(() => {
    apiGetMock.mockReset()
    apiPostMock.mockReset()
  })

  it('getPurchaseStatus lê GET /purchases/:id', async () => {
    apiGetMock.mockResolvedValue(STATUS)

    await expect(getPurchaseStatus('p1')).resolves.toEqual(STATUS)
    expect(apiGetMock).toHaveBeenCalledWith('/purchases/p1')
  })

  it('getPurchaseStatus: a falha de rede vira PaymentError', async () => {
    apiGetMock.mockRejectedValue(new NetworkError(new TypeError('fetch failed')))

    await expect(getPurchaseStatus('p1')).rejects.toBeInstanceOf(PaymentError)
  })

  it('confirmPayment manda POST /purchases/:id/confirm sem corpo e devolve a situação', async () => {
    apiPostMock.mockResolvedValue({ ...STATUS, status: 'CONFIRMED', cancelCode: CODE })

    await expect(confirmPayment('p1')).resolves.toEqual({
      ...STATUS,
      status: 'CONFIRMED',
      cancelCode: CODE,
    })
    expect(apiPostMock).toHaveBeenCalledWith('/purchases/p1/confirm', {})
  })

  it.each([
    [409, 'Esta compra não está aguardando pagamento.'],
    [429, 'Muitas tentativas. Aguarde um minuto e tente de novo.'],
    [502, 'Não foi possível conferir o pagamento agora. Tente de novo.'],
  ])('confirmPayment: o %i vira PaymentError com a mensagem da API', async (status, message) => {
    apiPostMock.mockRejectedValue(new ApiError(status, message))

    const error = await confirmPayment('p1').catch((e: unknown) => e)

    expect(error).toBeInstanceOf(PaymentError)
    expect((error as PaymentError).message).toBe(message)
  })

  it('getCancelCode pede POST /purchases/:id/cancel-code e devolve o código', async () => {
    apiPostMock.mockResolvedValue({ cancelCode: CODE })

    await expect(getCancelCode('p1')).resolves.toBe(CODE)
    expect(apiPostMock).toHaveBeenCalledWith('/purchases/p1/cancel-code', {})
  })

  it('getCancelCode: o 410 (já entregue) devolve undefined, sem erro', async () => {
    apiPostMock.mockRejectedValue(new ApiError(410, 'O código de cancelamento já foi entregue.'))

    await expect(getCancelCode('p1')).resolves.toBeUndefined()
  })

  it('getCancelCode: outra falha vira PaymentError', async () => {
    apiPostMock.mockRejectedValue(new NetworkError(new TypeError('fetch failed')))

    await expect(getCancelCode('p1')).rejects.toBeInstanceOf(PaymentError)
  })
})
