<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, useId } from 'vue'
import { useRouter } from 'vue-router'
import { usePurchase } from '@/shared/composables/usePurchase'
import type { SlotRef } from '@/shared/composables/usePurchase'
import PixPanel from '@/shared/components/PixPanel.vue'
import CompraConfirmada from '../components/CompraConfirmada.vue'
import PagamentoEspera from '../components/PagamentoEspera.vue'
import { CheckoutError, checkout } from '../services/reserva.service'
import type { CheckoutField, Pix, PurchaseStatus } from '../services/reserva.service'

const EXPIRED_NOTICE = 'O prazo de 3 minutos acabou e os horários foram liberados.'

const router = useRouter()
const handoff = usePurchase()
// A compra que a grade criou. Sem ela (recarregou ou URL direta), a tela volta à grade.
const purchase = handoff.purchase.value

const emailId = useId()
const phoneId = useId()
const email = ref('')
const phone = ref('')
const submitting = ref(false)
const fieldErrors = ref<Partial<Record<CheckoutField, string>>>({})
const errorMessage = ref<string>()
// O Pix gerado: com ele na tela, a compra já é `PENDING` e vale a validade dele (15 min, RN03).
const pix = ref<Pix>()
// A compra confirmada (CA9): os horários que a API confirmou e o código, se ainda veio.
const confirmed = ref<{ slots: string[]; cancelCode?: string }>()

const MAX_EMAIL_LENGTH = 254
// Mesmas regras e mensagens do `CheckoutDto` da API; a API continua sendo quem decide.
function validate(): Partial<Record<CheckoutField, string>> {
  const errors: Partial<Record<CheckoutField, string>> = {}
  const trimmedEmail = email.value.trim()
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail)) errors.email = 'Informe um e-mail válido.'
  else if (trimmedEmail.length > MAX_EMAIL_LENGTH)
    errors.email = `O e-mail deve ter no máximo ${MAX_EMAIL_LENGTH} caracteres.`
  const digits = phone.value.replace(/[\s()-]/g, '').replace(/^\+55/, '')
  if (!/^\d{10,11}$/.test(digits)) errors.phone = 'Informe o telefone com DDD (10 ou 11 dígitos).'
  return errors
}

// Volta à grade com o aviso, esquecendo a compra (fim dos 3 minutos ou `409` do checkout).
function backToGrade(notice: string): void {
  clearInterval(timer)
  handoff.purchase.value = undefined
  handoff.notice.value = notice
  void router.replace({ name: 'grade' })
}

async function submit(): Promise<void> {
  if (!purchase || submitting.value) return
  errorMessage.value = undefined
  fieldErrors.value = validate()
  if (fieldErrors.value.email || fieldErrors.value.phone) return
  submitting.value = true
  try {
    pix.value = await checkout(purchase.id, email.value, phone.value)
    clearInterval(timer)
  } catch (error) {
    if (!(error instanceof CheckoutError)) throw error
    if (error.expired) {
      backToGrade(error.message)
      return
    }
    fieldErrors.value = error.fields
    // Sem campo apontado (`502`, rede), a mensagem vai acima do botão e dá para tentar de novo.
    if (!error.fields.email && !error.fields.phone) errorMessage.value = error.message
  } finally {
    submitting.value = false
  }
}

// O dia e a hora são os da arena, não os do aparelho.
const slotFormat = new Intl.DateTimeFormat('pt-BR', {
  weekday: 'long',
  day: 'numeric',
  month: 'long',
  hour: '2-digit',
  minute: '2-digit',
  timeZone: 'America/Sao_Paulo',
})
const money = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' })

function slotLabel(slot: SlotRef): string {
  const court = handoff.courtNames.value[slot.courtId] ?? 'Quadra'
  return `${court} · ${slotFormat.format(new Date(slot.startsAt))}`
}

// A compra sai da memória ao confirmar: a tela já tem o que mostrar (o `purchase` acima é uma
// cópia lida na montagem), e voltar a `/reserva` depois não reabre o Pix de uma compra paga.
function onConfirmed(result: { slots: PurchaseStatus['slots']; cancelCode?: string }): void {
  confirmed.value = { slots: result.slots.map(slotLabel), cancelCode: result.cancelCode }
  handoff.purchase.value = undefined
}

// O contador parte do `holdExpiresAt` gravado pela API (RN16), não de um 3:00 fixo da tela.
// shortcut: compara com o relógio do aparelho; um aparelho adiantado volta à grade antes da
// hora, mas quem recusa o Pix vencido é o servidor (CA8). Corrigir só se aparecer o problema.
const expiresAtMs = purchase ? Date.parse(purchase.holdExpiresAt) : 0
const remainingMs = ref(Math.max(0, expiresAtMs - Date.now()))
const countdown = computed(() => {
  const seconds = Math.ceil(remainingMs.value / 1000)
  const mm = String(Math.floor(seconds / 60)).padStart(2, '0')
  const ss = String(seconds % 60).padStart(2, '0')
  return `${mm}:${ss}`
})

let timer: ReturnType<typeof setInterval> | undefined

// Fim dos 3 minutos sem Pix (CA18): esquece a compra e leva à grade com o aviso. Com o Pix
// sendo gerado, espera a resposta: quem decide o prazo é o servidor (o `409` também volta).
function tick(): void {
  remainingMs.value = Math.max(0, expiresAtMs - Date.now())
  if (remainingMs.value > 0 || submitting.value) return
  backToGrade(EXPIRED_NOTICE)
}

onMounted(() => {
  if (!purchase) {
    void router.replace({ name: 'grade' })
    return
  }
  tick()
  if (remainingMs.value > 0) timer = setInterval(tick, 1000)
})

onUnmounted(() => {
  clearInterval(timer)
})
</script>

<template>
  <div v-if="purchase" class="mx-auto flex max-w-(--container-sm) flex-col gap-xl p-lg sm:p-2xl">
    <header class="flex flex-col gap-sm">
      <p class="text-legenda text-texto-suave uppercase">Reserve seu jogo</p>
      <h1 class="text-titulo-pagina">Seus horários</h1>
      <p v-if="!pix" role="timer" class="text-corpo text-texto">
        Os horários ficam guardados por
        <span class="font-semibold">{{ countdown }}</span>
      </p>
    </header>
    <section
      v-if="!confirmed"
      aria-label="Horários pré-reservados"
      class="flex flex-col gap-lg rounded-xl border border-desabilitado bg-superficie p-lg sm:p-xl"
    >
      <ul class="flex flex-col gap-sm">
        <li
          v-for="slot in purchase.slots"
          :key="`${slot.courtId}|${slot.startsAt}`"
          data-test="held-slot"
          class="flex justify-between gap-lg text-corpo"
        >
          <span class="first-letter:uppercase">{{ slotLabel(slot) }}</span>
          <span class="shrink-0">{{ money.format(slot.priceCents / 100) }}</span>
        </li>
      </ul>
      <hr class="border-desabilitado" />
      <p data-test="total" class="flex justify-between gap-lg text-titulo-card">
        <span>Total</span>
        <span>{{ money.format(purchase.totalCents / 100) }}</span>
      </p>
    </section>
    <!-- CA2: os que outra pessoa pegou primeiro saíram da compra e do total. -->
    <section
      v-if="!confirmed && purchase.excluded.length > 0"
      data-test="excluded"
      aria-label="Horários que saíram"
      class="flex flex-col gap-sm rounded-lg border border-desabilitado p-md"
    >
      <p class="flex items-center gap-sm text-corpo text-texto">
        <span aria-hidden="true" class="size-2 shrink-0 rounded-full bg-perigo" />
        Estes horários já estavam ocupados e saíram da compra:
      </p>
      <ul class="flex flex-col gap-xs text-legenda text-texto-suave">
        <li
          v-for="slot in purchase.excluded"
          :key="`${slot.courtId}|${slot.startsAt}`"
          class="first-letter:uppercase"
        >
          {{ slotLabel(slot) }}
        </li>
      </ul>
    </section>
    <!-- CA9: a confirmação toma o lugar dos horários pré-reservados, do Pix e da espera. -->
    <CompraConfirmada
      v-if="confirmed"
      :slots="confirmed.slots"
      :cancel-code="confirmed.cancelCode"
      @back="router.push({ name: 'grade' })"
    />
    <template v-else-if="pix">
      <PixPanel
        :pix-qr-code="pix.pixQrCode"
        :pix-qr-code-base64="pix.pixQrCodeBase64"
        :total-cents="pix.totalCents"
        :expires-at="pix.expiresAt"
      />
      <PagamentoEspera :purchase-id="purchase.id" @confirmed="onConfirmed" />
    </template>
    <!-- A tela valida antes de enviar (CA19), sem a mensagem do navegador; a API valida de novo. -->
    <form
      v-else
      novalidate
      aria-label="Seus dados"
      class="flex flex-col gap-lg rounded-xl border border-desabilitado bg-superficie p-lg sm:p-xl"
      @submit.prevent="submit"
    >
      <div class="flex flex-col gap-sm">
        <label :for="emailId" class="text-corpo">E-mail</label>
        <input
          :id="emailId"
          v-model="email"
          type="email"
          autocomplete="email"
          :aria-invalid="fieldErrors.email ? true : undefined"
          :aria-describedby="fieldErrors.email ? `${emailId}-erro` : undefined"
          class="h-11 w-full rounded-lg border border-desabilitado bg-superficie px-md text-corpo text-texto focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-primaria-escura"
        />
        <p v-if="fieldErrors.email" :id="`${emailId}-erro`" class="text-legenda text-perigo">
          {{ fieldErrors.email }}
        </p>
      </div>
      <div class="flex flex-col gap-sm">
        <label :for="phoneId" class="text-corpo">Telefone</label>
        <input
          :id="phoneId"
          v-model="phone"
          type="tel"
          autocomplete="tel"
          :aria-invalid="fieldErrors.phone ? true : undefined"
          :aria-describedby="fieldErrors.phone ? `${phoneId}-erro` : undefined"
          class="h-11 w-full rounded-lg border border-desabilitado bg-superficie px-md text-corpo text-texto focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-primaria-escura"
        />
        <p v-if="fieldErrors.phone" :id="`${phoneId}-erro`" class="text-legenda text-perigo">
          {{ fieldErrors.phone }}
        </p>
      </div>
      <p v-if="errorMessage" role="alert" class="text-legenda text-perigo">
        {{ errorMessage }}
      </p>
      <!-- Estado "carregando" dos tokens: fundo normal, indicador, rótulo da ação, inerte. -->
      <button
        type="submit"
        :disabled="submitting"
        :aria-busy="submitting"
        class="flex h-11 items-center justify-center gap-sm rounded-lg bg-primaria px-lg text-corpo font-semibold text-texto focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-primaria-escura enabled:hover:bg-primaria-escura enabled:hover:text-superficie disabled:cursor-progress"
      >
        <span
          v-if="submitting"
          aria-hidden="true"
          class="size-4 animate-spin rounded-full border-2 border-texto border-t-transparent"
        />
        {{ submitting ? 'Gerando o Pix…' : 'Gerar Pix' }}
      </button>
    </form>
  </div>
</template>
