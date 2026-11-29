import { afterEach, describe, expect, it, vi } from 'vitest'
import { ApiError, NetworkError, apiPost } from '@/api/client'
import { CheckoutError, checkout } from './reserva.service'

vi.mock('@/api/client', async (importOriginal) => {
  // O client exige `VITE_API_URL` ao ser carregado; o endereço não importa, nada sai daqui.
  vi.stubEnv('VITE_API_URL', 'http://api.test')
  const actual = await importOriginal<typeof import('@/api/client')>()
  return { ...actual, apiPost: vi.fn<typeof apiPost>() }
})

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
