<script setup lang="ts">
// A confirmação (CA9): os horários reservados e o código de cancelamento, mostrado uma vez só.
// Só recebe por props; quem fala com a API é a espera.
import { ref } from 'vue'

const props = defineProps<{
  /** Os horários já escritos para a tela (quadra, dia e hora). */
  slots: string[]
  /** Ausente quando o código já foi entregue a outro pedido (`410`). */
  cancelCode?: string
}>()

defineEmits<{ back: [] }>()

const copyStatus = ref<string>()

async function copy(): Promise<void> {
  if (!props.cancelCode) return
  try {
    await navigator.clipboard.writeText(props.cancelCode)
    copyStatus.value = 'Copiado'
  } catch {
    // Sem permissão ou fora de contexto seguro (http): o código continua na tela para copiar à mão.
    copyStatus.value = 'Não foi possível copiar. Selecione o código e copie.'
  }
}
</script>

<template>
  <section
    aria-label="Reserva confirmada"
    class="flex flex-col gap-lg rounded-xl border border-desabilitado bg-superficie p-lg sm:p-xl"
  >
    <h2 class="flex items-center gap-sm text-titulo-card">
      <span aria-hidden="true" class="size-3 shrink-0 rounded-full bg-sucesso" />
      Reserva confirmada
    </h2>
    <ul class="flex flex-col gap-sm">
      <li
        v-for="slot in slots"
        :key="slot"
        data-test="confirmed-slot"
        class="text-corpo first-letter:uppercase"
      >
        {{ slot }}
      </li>
    </ul>
    <div v-if="cancelCode" class="flex flex-col gap-sm">
      <p class="text-corpo">Código de cancelamento</p>
      <p
        data-test="cancel-code"
        class="rounded-lg border border-desabilitado p-md font-mono text-codigo break-all select-all"
      >{{ cancelCode }}</p>
      <p class="text-legenda text-texto">
        Guarde este código: ele não será mostrado de novo e é ele que cancela a reserva.
      </p>
      <button
        type="button"
        data-test="cancel-code-copy"
        class="flex h-11 items-center justify-center rounded-lg bg-primaria px-lg text-corpo font-semibold text-texto hover:bg-primaria-escura hover:text-superficie focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-primaria-escura"
        @click="copy"
      >
        Copiar
      </button>
      <p data-test="copy-status" role="status" class="text-legenda text-texto">{{ copyStatus }}</p>
    </div>
    <p v-else data-test="cancel-code-gone" role="status" class="text-corpo text-texto">
      O código de cancelamento já foi mostrado e não pode ser exibido de novo.
    </p>
    <button
      type="button"
      data-test="back-to-grid"
      class="flex h-11 items-center justify-center rounded-lg bg-primaria px-lg text-corpo font-semibold text-texto hover:bg-primaria-escura hover:text-superficie focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-primaria-escura"
      @click="$emit('back')"
    >
      Voltar para a grade
    </button>
  </section>
</template>
