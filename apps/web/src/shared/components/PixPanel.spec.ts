import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import PixPanel from './PixPanel.vue'

const PROPS = {
  pixQrCode: '00020126-pix-fake-p1',
  pixQrCodeBase64: 'iVBORw0KGgo=',
  totalCents: 17500,
  // 07:16 em America/Sao_Paulo.
  expiresAt: '2026-11-22T10:16:00.000Z',
}

describe('PixPanel', () => {
  const writeText = vi.fn<(text: string) => Promise<void>>()

  beforeEach(() => {
    writeText.mockResolvedValue(undefined)
    vi.stubGlobal('navigator', { ...navigator, clipboard: { writeText } })
  })

  afterEach(() => {
    vi.unstubAllGlobals()
    writeText.mockReset()
  })

  it('mostra o QR Code a partir do base64 da API', () => {
    const wrapper = mount(PixPanel, { props: PROPS })

    const img = wrapper.get('img')
    expect(img.attributes('src')).toBe('data:image/png;base64,iVBORw0KGgo=')
    expect(img.attributes('alt')).toBe('QR Code do Pix')
  })

  it('mostra o copia e cola, o total e a validade de 15 minutos (CA20)', () => {
    const wrapper = mount(PixPanel, { props: PROPS })

    // Sem espaço nas pontas: a cópia manual do código tem de sair igual à do botão.
    expect(wrapper.get('[data-test="pix-code"]').element.textContent).toBe('00020126-pix-fake-p1')
    expect(wrapper.get('[data-test="pix-total"]').text()).toMatch(/R\$\s175,00/)
    const validity = wrapper.get('[data-test="pix-validity"]').text()
    expect(validity).toContain('15 minutos')
    expect(validity).toContain('07:16')
  })

  it('Copiar põe o copia e cola na área de transferência e avisa "Copiado"', async () => {
    const wrapper = mount(PixPanel, { props: PROPS })

    const button = wrapper.get('[data-test="pix-copy"]')
    expect(button.text()).toBe('Copiar')
    await button.trigger('click')
    await flushPromises()

    expect(writeText).toHaveBeenCalledWith('00020126-pix-fake-p1')
    expect(wrapper.get('[role="status"]').text()).toBe('Copiado')
  })

  it('sem área de transferência, pede para copiar à mão', async () => {
    writeText.mockRejectedValue(new Error('NotAllowedError'))
    const wrapper = mount(PixPanel, { props: PROPS })

    await wrapper.get('[data-test="pix-copy"]').trigger('click')
    await flushPromises()

    expect(wrapper.get('[role="status"]').text()).toBe(
      'Não foi possível copiar. Selecione o código e copie.',
    )
  })
})
