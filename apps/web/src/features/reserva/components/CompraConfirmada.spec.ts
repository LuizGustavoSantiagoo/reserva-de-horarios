import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import CompraConfirmada from './CompraConfirmada.vue'

const CODE = 'ABCDE-FGHJK-LMNPQ-RSTUV-WXYZ2-34567'
const SLOTS = ['Quadra 1 · sábado, 22 de novembro às 08:00', 'Quadra 2 · domingo, 23 de novembro às 19:00']

describe('CompraConfirmada (CA9)', () => {
  const writeText = vi.fn<(text: string) => Promise<void>>()

  beforeEach(() => {
    writeText.mockResolvedValue(undefined)
    vi.stubGlobal('navigator', { ...navigator, clipboard: { writeText } })
  })

  afterEach(() => {
    vi.unstubAllGlobals()
    writeText.mockReset()
  })

  it('mostra os horários reservados', () => {
    const wrapper = mount(CompraConfirmada, { props: { slots: SLOTS, cancelCode: CODE } })

    const items = wrapper.findAll('[data-test="confirmed-slot"]')
    expect(items.map((item) => item.text())).toEqual(SLOTS)
  })

  it('mostra o código em fonte monoespaçada e selecionável, com o aviso de que não volta', () => {
    const wrapper = mount(CompraConfirmada, { props: { slots: SLOTS, cancelCode: CODE } })

    const code = wrapper.get('[data-test="cancel-code"]')
    // Sem espaço nas pontas: a cópia manual tem de sair igual à do botão.
    expect(code.element.textContent).toBe(CODE)
    expect(code.classes()).toEqual(expect.arrayContaining(['font-mono', 'select-all']))
    expect(wrapper.text()).toContain('não será mostrado de novo')
  })

  it('Copiar põe o código na área de transferência e avisa "Copiado"', async () => {
    const wrapper = mount(CompraConfirmada, { props: { slots: SLOTS, cancelCode: CODE } })

    const button = wrapper.get('[data-test="cancel-code-copy"]')
    expect(button.text()).toBe('Copiar')
    await button.trigger('click')
    await flushPromises()

    expect(writeText).toHaveBeenCalledWith(CODE)
    expect(wrapper.get('[data-test="copy-status"]').text()).toBe('Copiado')
  })

  it('sem área de transferência, pede para copiar à mão', async () => {
    writeText.mockRejectedValue(new Error('NotAllowedError'))
    const wrapper = mount(CompraConfirmada, { props: { slots: SLOTS, cancelCode: CODE } })

    await wrapper.get('[data-test="cancel-code-copy"]').trigger('click')
    await flushPromises()

    expect(wrapper.get('[data-test="copy-status"]').text()).toBe(
      'Não foi possível copiar. Selecione o código e copie.',
    )
  })

  it('sem o código (já entregue, 410), mostra a confirmação e explica, sem Copiar', () => {
    const wrapper = mount(CompraConfirmada, { props: { slots: SLOTS } })

    expect(wrapper.findAll('[data-test="confirmed-slot"]')).toHaveLength(2)
    expect(wrapper.find('[data-test="cancel-code"]').exists()).toBe(false)
    expect(wrapper.find('[data-test="cancel-code-copy"]').exists()).toBe(false)
    expect(wrapper.get('[data-test="cancel-code-gone"]').text()).toBe(
      'O código de cancelamento já foi mostrado e não pode ser exibido de novo.',
    )
  })

  it('Voltar para a grade avisa a página (CA17)', async () => {
    const wrapper = mount(CompraConfirmada, { props: { slots: SLOTS } })

    const button = wrapper.get('[data-test="back-to-grid"]')
    expect(button.text()).toBe('Voltar para a grade')
    await button.trigger('click')

    expect(wrapper.emitted('back')).toHaveLength(1)
  })
})
