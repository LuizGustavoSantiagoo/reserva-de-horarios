<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, useId } from 'vue'
import { useRouter } from 'vue-router'
import { usePurchase } from '@/shared/composables/usePurchase'
import type { SlotRef } from '@/shared/composables/usePurchase'

const EXPIRED_NOTICE = 'O prazo de 3 minutos acabou e os horários foram liberados.'

const router = useRouter()
const handoff = usePurchase()
// A compra que a grade criou. Sem ela (recarregou ou URL direta), a tela volta à grade.
const purchase = handoff.purchase.value

const emailId = useId()
const phoneId = useId()
const email = ref('')
const phone = ref('')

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

// Fim dos 3 minutos sem Pix (CA18): esquece a compra e leva à grade com o aviso.
function tick(): void {
  remainingMs.value = Math.max(0, expiresAtMs - Date.now())
  if (remainingMs.value > 0) return
  clearInterval(timer)
  handoff.purchase.value = undefined
  handoff.notice.value = EXPIRED_NOTICE
  void router.replace({ name: 'grade' })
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
      <p role="timer" class="text-corpo text-texto">
        Os horários ficam guardados por
        <span class="font-semibold">{{ countdown }}</span>
      </p>
    </header>
    <section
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
      v-if="purchase.excluded.length > 0"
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
    <!-- Só os campos e o botão: a validação, o envio e o Pix chegam com a Tarefa 10 (CA19, CA20). -->
    <form
      novalidate
      aria-label="Seus dados"
      class="flex flex-col gap-lg rounded-xl border border-desabilitado bg-superficie p-lg sm:p-xl"
      @submit.prevent
    >
      <div class="flex flex-col gap-sm">
        <label :for="emailId" class="text-corpo">E-mail</label>
        <input
          :id="emailId"
          v-model="email"
          type="email"
          autocomplete="email"
          class="h-11 w-full rounded-lg border border-desabilitado bg-superficie px-md text-corpo text-texto focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-primaria-escura"
        />
      </div>
      <div class="flex flex-col gap-sm">
        <label :for="phoneId" class="text-corpo">Telefone</label>
        <input
          :id="phoneId"
          v-model="phone"
          type="tel"
          autocomplete="tel"
          class="h-11 w-full rounded-lg border border-desabilitado bg-superficie px-md text-corpo text-texto focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-primaria-escura"
        />
      </div>
      <button
        type="submit"
        class="flex h-11 items-center justify-center rounded-lg bg-primaria px-lg text-corpo font-semibold text-texto hover:bg-primaria-escura hover:text-superficie focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-primaria-escura"
      >
        Gerar Pix
      </button>
    </form>
  </div>
</template>
