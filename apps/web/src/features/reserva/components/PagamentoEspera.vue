<script setup lang="ts">
// A espera do pagamento (CA8): consulta a compra a cada 5 s e oferece o Conferir pagamento.
// Em `CONFIRMED`, busca o código (CA9) e avisa a página, que troca a espera pela confirmação.
import { onMounted, onUnmounted, ref } from 'vue'
import {
  PaymentError,
  confirmPayment,
  getCancelCode,
  getPurchaseStatus,
} from '../services/reserva.service'
import type { PurchaseStatus } from '../services/reserva.service'

const POLL_MS = 5000

const props = defineProps<{ purchaseId: string }>()
const emit = defineEmits<{
  confirmed: [{ slots: PurchaseStatus['slots']; cancelCode?: string }]
}>()

const offline = ref(false)
const checking = ref(false)
const notice = ref<string>()
const errorMessage = ref<string>()

let timer: ReturnType<typeof setTimeout> | undefined
// Fim da espera: o código já foi pedido (ou a tela saiu). Nada mais consulta nem emite.
let done = false
// Um pedido do código por vez: o segundo levaria `410` e poderia chegar antes do primeiro.
let fetchingCode = false

// Limpa o anterior: o Conferir e a consulta podem agendar juntos, e só pode haver uma cadeia.
function schedule(): void {
  clearTimeout(timer)
  if (!done) timer = setTimeout(poll, POLL_MS)
}

async function poll(): Promise<void> {
  if (done) return
  try {
    const purchase = await getPurchaseStatus(props.purchaseId)
    offline.value = false
    // Com o Conferir em curso, é ele que fica com o código, se veio nele (CA11).
    if (purchase.status === 'CONFIRMED' && !checking.value) {
      await finish(purchase)
      return
    }
  } catch (error) {
    if (!(error instanceof PaymentError)) throw error
    offline.value = true
  }
  schedule()
}

// Sem o código na resposta, pede o `cancel-code`; `undefined` é o `410` (já entregue).
// Se a conexão cair aqui, o código continua guardado no servidor e a consulta tenta de novo.
async function finish(purchase: PurchaseStatus, cancelCode?: string): Promise<void> {
  if (done || fetchingCode) return
  fetchingCode = true
  try {
    const code = cancelCode ?? (await getCancelCode(props.purchaseId))
    if (done) return
    done = true
    clearTimeout(timer)
    emit('confirmed', { slots: purchase.slots, cancelCode: code })
  } catch (error) {
    if (!(error instanceof PaymentError)) throw error
    offline.value = true
    schedule()
  } finally {
    fetchingCode = false
  }
}

async function check(): Promise<void> {
  if (checking.value || done) return
  checking.value = true
  notice.value = undefined
  errorMessage.value = undefined
  try {
    const purchase = await confirmPayment(props.purchaseId)
    if (purchase.status === 'CONFIRMED') await finish(purchase, purchase.cancelCode)
    else notice.value = 'O pagamento ainda não foi identificado.'
  } catch (error) {
    if (!(error instanceof PaymentError)) throw error
    errorMessage.value = error.message
  } finally {
    checking.value = false
  }
}

onMounted(schedule)

onUnmounted(() => {
  done = true
  clearTimeout(timer)
})
</script>

<template>
  <section
    aria-label="Esperando o pagamento"
    class="flex flex-col gap-md rounded-xl border border-desabilitado bg-superficie p-lg sm:p-xl"
  >
    <p class="text-legenda text-texto">
      Estamos confirmando seu pagamento. Se a confirmação estiver demorando, use o botão para
      conferir.
    </p>
    <!-- As regiões ficam sempre na página para o leitor de tela anunciar quando mudam. -->
    <p data-test="offline" role="status" class="text-legenda text-texto-suave">
      {{ offline ? 'Sem conexão, tentando de novo…' : '' }}
    </p>
    <button
      type="button"
      data-test="confirm-payment"
      :disabled="checking"
      :aria-busy="checking"
      class="flex h-11 items-center justify-center gap-sm rounded-lg bg-primaria px-lg text-corpo font-semibold text-texto focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-primaria-escura enabled:hover:bg-primaria-escura enabled:hover:text-superficie disabled:cursor-progress"
      @click="check"
    >
      <span
        v-if="checking"
        aria-hidden="true"
        class="size-4 animate-spin rounded-full border-2 border-texto border-t-transparent"
      />
      {{ checking ? 'Conferindo…' : 'Conferir pagamento' }}
    </button>
    <p data-test="confirm-notice" role="status" class="text-legenda text-texto">{{ notice }}</p>
    <p v-if="errorMessage" role="alert" class="text-legenda text-perigo">{{ errorMessage }}</p>
  </section>
</template>
