<script setup lang="ts">
// Mora em `shared/` e não em `features/pagamento/`: quem a mostra é a tela de reserva, e um
// domínio não importa de outro (architecture §4). Só recebe o Pix por props; não fala com a API.
import { ref } from 'vue'

const props = defineProps<{
  pixQrCode: string
  pixQrCodeBase64: string
  totalCents: number
  expiresAt: string
}>()

const money = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' })
// A hora é a da arena, não a do aparelho.
const timeFormat = new Intl.DateTimeFormat('pt-BR', {
  hour: '2-digit',
  minute: '2-digit',
  timeZone: 'America/Sao_Paulo',
})

const copyStatus = ref<string>()

async function copy(): Promise<void> {
  try {
    await navigator.clipboard.writeText(props.pixQrCode)
    copyStatus.value = 'Copiado'
  } catch {
    // Sem permissão ou fora de contexto seguro (http): o código continua na tela para copiar à mão.
    copyStatus.value = 'Não foi possível copiar. Selecione o código e copie.'
  }
}
</script>

<template>
  <section
    aria-label="Pix"
    class="flex flex-col items-center gap-lg rounded-xl border border-desabilitado bg-superficie p-lg sm:p-xl"
  >
    <h2 class="text-titulo-card">Pague com Pix</h2>
    <img
      :src="`data:image/png;base64,${pixQrCodeBase64}`"
      alt="QR Code do Pix"
      class="size-48 [image-rendering:pixelated]"
    />
    <p data-test="pix-total" class="flex w-full justify-between gap-lg text-titulo-card">
      <span>Total</span>
      <span>{{ money.format(totalCents / 100) }}</span>
    </p>
    <p data-test="pix-validity" class="text-corpo text-texto">
      O Pix vale por 15 minutos, até {{ timeFormat.format(new Date(expiresAt)) }}.
    </p>
    <div class="flex w-full flex-col gap-sm">
      <p class="text-corpo">Pix copia e cola</p>
      <p
        data-test="pix-code"
        class="rounded-lg border border-desabilitado p-md font-mono text-legenda break-all select-all"
      >
        {{ pixQrCode }}
      </p>
      <button
        type="button"
        data-test="pix-copy"
        class="flex h-11 items-center justify-center rounded-lg bg-primaria px-lg text-corpo font-semibold text-texto hover:bg-primaria-escura hover:text-superficie focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-primaria-escura"
        @click="copy"
      >
        Copiar
      </button>
      <!-- A região fica sempre na página para o leitor de tela anunciar o retorno do Copiar. -->
      <p role="status" class="text-legenda text-texto">{{ copyStatus }}</p>
    </div>
  </section>
</template>
