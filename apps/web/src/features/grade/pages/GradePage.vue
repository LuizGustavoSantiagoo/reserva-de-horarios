<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref } from 'vue'
import { RouterLink, useRoute, useRouter } from 'vue-router'
import type { LocationQuery, LocationQueryRaw } from 'vue-router'
import CourtPicker from '../components/CourtPicker.vue'
import DayPicker from '../components/DayPicker.vue'
import SlotList from '../components/SlotList.vue'
import { usePurchase } from '@/shared/composables/usePurchase'
import { useSlotSelection } from '../composables/useSlotSelection'
import { createPurchase, getSlots, listCourts } from '../services/grade.service'
import type { Court, SlotGrid } from '../services/grade.service'
import { GradeRefusal } from '../services/grade-refusal'

// `undefined` enquanto a lista de quadras não chegou; `[]` quando não há quadra ativa.
const courts = ref<Court[]>()
const courtId = ref<string>()
const grid = ref<SlotGrid>()
// Link recusado pela API (CA11): quadra não encontrada ou dia inválido ou passado.
const refusal = ref<GradeRefusal>()
// Horários marcados (CA16): sobrevivem à troca de quadra e de dia.
const selection = useSlotSelection()
const handoff = usePurchase()
// Pré-reserva em andamento: o botão fica inerte, para não pedir os mesmos horários duas vezes.
const reserving = ref(false)
// Recusa do `POST /purchases` (CA17) ou o aviso que a tela de reserva deixou (CA18). O aviso
// aparece uma vez: sai da memória assim que a grade o lê.
const reserveMessage = ref(handoff.notice.value)
handoff.notice.value = undefined
// Falha de rede ou do servidor quando não há grade a mostrar (CA10): a tela mostra o erro e
// "Tentar de novo". Guarda a mensagem do formato padrão da API.
const loadError = ref<string>()
// Falha com a grade na tela (atualização automática ou troca de quadra/dia): a grade e a
// seleção ficam, com o aviso "Não foi possível atualizar." até a próxima carga que der certo.
const refreshFailed = ref(false)

// A quadra e o dia moram na query (`?quadra=<id>&dia=YYYY-MM-DD`): o link abre a mesma grade,
// e trocar de quadra ou de dia só troca a query, sem montar a página de novo.
const route = useRoute()
const router = useRouter()

function queryText(query: LocationQuery, key: string): string | undefined {
  const value = query[key]
  return typeof value === 'string' && value !== '' ? value : undefined
}

function writeQuery(quadra: string, dia?: string): Promise<unknown> {
  const query: LocationQueryRaw = { ...route.query, quadra }
  if (dia) query.dia = dia
  else delete query.dia
  return router.replace({ query })
}

// O dia é uma data de calendário (`YYYY-MM-DD`): formatado em UTC, sem o fuso do aparelho.
const dayFormat = new Intl.DateTimeFormat('pt-BR', {
  weekday: 'long',
  day: 'numeric',
  month: 'long',
  timeZone: 'UTC',
})

// O cabeçalho descreve a grade em exibição, não a quadra que ainda está carregando.
const courtName = computed(
  () => courts.value?.find((court) => court.id === grid.value?.courtId)?.name,
)
const dayLabel = computed(() =>
  grid.value ? dayFormat.format(new Date(`${grid.value.date}T00:00:00.000Z`)) : '',
)

// Os horários marcados da grade em exibição, pelo `startsAt`, para a lista.
const selectedInGrid = computed(() =>
  grid.value ? selection.selectedIn(grid.value) : new Set<string>(),
)

const plural = (count: number) => (count === 1 ? '1 horário' : `${count} horários`)
const selectionCount = computed(() =>
  selection.count.value === 1
    ? '1 horário selecionado'
    : `${selection.count.value} horários selecionados`,
)

function toggleSlot(startsAt: string): void {
  if (grid.value) selection.toggle(grid.value, startsAt)
}

// Põe a grade na tela e tira da seleção os horários dela que deixaram de estar livres (CA9).
// Vale para a atualização automática e para a volta a uma grade com seleção antiga.
function showGrid(loaded: SlotGrid): void {
  grid.value = loaded
  selection.prune(loaded)
}

const FALLBACK_ERROR_MESSAGE = 'Não foi possível carregar a grade.'

function errorMessage(error: unknown): string {
  return error instanceof Error && error.message ? error.message : FALLBACK_ERROR_MESSAGE
}

// Falha de rede ou do servidor (CA10). Com a grade na tela, ela fica — e a quadra escolhida
// volta a ser a dela — com o aviso; sem grade, a tela mostra o erro com "Tentar de novo".
function showFailure(error: unknown): void {
  if (grid.value) {
    courtId.value = grid.value.courtId
    refreshFailed.value = true
    return
  }
  refusal.value = undefined
  loadError.value = errorMessage(error)
}

// Link recusado (CA11): a grade sai da tela e fica a mensagem com "Voltar para hoje".
function showRefusal(error: GradeRefusal): void {
  grid.value = undefined
  refreshFailed.value = false
  refusal.value = error
}

// Sem dia escolhido, a grade é pedida sem `date`: o "hoje" é sempre o do servidor.
// Nunca rejeita: a recusa do link e a falha de rede viram estado da tela.
async function loadGrid(day?: string): Promise<void> {
  if (!courtId.value) return
  try {
    const loaded = await getSlots(courtId.value, day)
    showGrid(loaded)
    refusal.value = undefined
    loadError.value = undefined
    refreshFailed.value = false
    await writeQuery(loaded.courtId, loaded.date)
  } catch (error) {
    if (error instanceof GradeRefusal) {
      showRefusal(error)
      return
    }
    showFailure(error)
  }
}

// Primeira carga, e também o "Tentar de novo": pede as quadras se ainda não vieram e a grade
// da quadra e do dia da URL (o link, ou a última grade que carregou).
async function loadPage(): Promise<void> {
  loadError.value = undefined
  if (!courts.value) {
    try {
      courts.value = await listCourts()
    } catch (error) {
      loadError.value = errorMessage(error)
      return
    }
  }
  if (courts.value.length === 0) return
  courtId.value = queryText(route.query, 'quadra') ?? courts.value[0]?.id
  await loadGrid(queryText(route.query, 'dia'))
}

// Volta para hoje: pede a grade sem `date` e tira o dia da URL. Se a recusa foi da quadra,
// pedir a mesma quadra de novo daria o mesmo 404; por isso volta para a primeira quadra ativa.
async function backToToday(): Promise<void> {
  if (refusal.value?.reason === 'court') {
    courtId.value = courts.value?.[0]?.id
  }
  if (!courtId.value) return
  await writeQuery(courtId.value)
  await loadGrid()
}

function selectCourt(id: string): void {
  courtId.value = id
  void loadGrid(grid.value?.date)
}

function selectDay(day: string): void {
  void loadGrid(day)
}

// Atualização automática (CA9): pede de novo só a grade em exibição, sem limpar a tela —
// a grade antiga fica visível até a nova chegar.
async function refreshGrid(): Promise<void> {
  const shown = grid.value
  if (!shown) return
  // Se a pessoa trocou de quadra ou de dia enquanto a resposta vinha, ela já é velha.
  const isStale = () => grid.value?.courtId !== shown.courtId || grid.value.date !== shown.date
  try {
    const loaded = await getSlots(shown.courtId, shown.date)
    if (isStale()) return
    showGrid(loaded)
    refreshFailed.value = false
  } catch (error) {
    if (isStale()) return
    // Virada da meia-noite: o dia em tela passou e a API recusa; a grade de hoje é a do servidor.
    if (error instanceof GradeRefusal && error.reason === 'day') {
      await loadGrid()
      return
    }
    // A quadra em tela foi desativada ou apagada: é a recusa do CA11, não uma falha de rede.
    if (error instanceof GradeRefusal) {
      showRefusal(error)
      return
    }
    refreshFailed.value = true
  }
}

// Pré-reserva os marcados e abre a tela de reserva (CA17). Recusada (todos ocupados, horário que
// não pode ser reservado, rede), fica na grade com a mensagem da API e recarrega a grade, porque
// os horários mudaram; a seleção fica, sem os que deixaram de estar livres.
async function reserve(): Promise<void> {
  if (reserving.value) return
  reserving.value = true
  reserveMessage.value = undefined
  try {
    handoff.purchase.value = await createPurchase(selection.slots())
    handoff.courtNames.value = Object.fromEntries(
      (courts.value ?? []).map((court) => [court.id, court.name]),
    )
    selection.clear()
    await router.push({ name: 'reserva' })
  } catch (error) {
    reserveMessage.value = errorMessage(error)
    await refreshGrid()
  } finally {
    reserving.value = false
  }
}

const POLL_INTERVAL_MS = 15_000
let pollTimer: ReturnType<typeof setInterval> | undefined

onMounted(async () => {
  // `refreshGrid` trata as próprias falhas: nenhuma rejeição escapa do intervalo.
  pollTimer = setInterval(() => void refreshGrid(), POLL_INTERVAL_MS)
  await loadPage()
})

onUnmounted(() => {
  clearInterval(pollTimer)
})
</script>

<template>
  <div class="mx-auto flex max-w-(--container-6xl) flex-col gap-xl p-lg sm:p-2xl">
    <header class="flex flex-col gap-sm">
      <div class="flex items-start justify-between gap-lg">
        <div class="flex flex-col gap-sm">
          <p class="text-legenda text-texto-suave uppercase">Reserve seu jogo</p>
          <h1 class="text-titulo-pagina">Escolha seus horários</h1>
        </div>
        <!-- Pedido do usuário (22/11): o dono da arena chega ao painel sem digitar o endereço. -->
        <RouterLink
          :to="{ name: 'admin-login' }"
          class="flex min-h-11 shrink-0 items-center justify-center rounded-lg border border-desabilitado bg-superficie px-lg text-corpo font-semibold text-texto hover:bg-primaria-escura hover:text-superficie focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-primaria-escura"
        >
          Entrar no painel
        </RouterLink>
      </div>
      <p class="text-corpo text-texto-suave">Escolha a quadra e o dia para ver o que está livre.</p>
    </header>
    <p
      v-if="reserveMessage"
      data-test="reserve-message"
      role="alert"
      class="flex items-center gap-sm rounded-lg border border-desabilitado bg-superficie p-md text-corpo text-texto"
    >
      <span aria-hidden="true" class="size-2 shrink-0 rounded-full bg-perigo" />
      {{ reserveMessage }}
    </p>
    <p v-if="courts?.length === 0" class="text-legenda text-texto-suave">
      Nenhuma quadra disponível.
    </p>
    <div v-else-if="refusal" role="alert" class="flex flex-col items-start gap-lg">
      <p class="text-corpo text-perigo">{{ refusal.message }}</p>
      <button
        type="button"
        data-test="back-to-today"
        class="min-h-11 rounded-lg bg-primaria px-lg text-corpo font-semibold text-texto hover:bg-primaria-escura hover:text-superficie focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-primaria-escura"
        @click="backToToday"
      >
        Voltar para hoje
      </button>
    </div>
    <div v-else-if="loadError" role="alert" class="flex flex-col items-start gap-lg">
      <p class="flex items-center gap-sm text-corpo text-texto">
        <span aria-hidden="true" class="size-2 shrink-0 rounded-full bg-perigo" />
        {{ loadError }}
      </p>
      <button
        type="button"
        data-test="retry"
        class="min-h-11 rounded-lg bg-primaria px-lg text-corpo font-semibold text-texto hover:bg-primaria-escura hover:text-superficie focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-primaria-escura"
        @click="loadPage"
      >
        Tentar de novo
      </button>
    </div>
    <p v-else-if="!courts || !grid" class="text-legenda text-texto-suave">Carregando a grade…</p>
    <section
      v-else
      aria-label="Grade de horários"
      class="flex flex-col gap-xl rounded-xl border border-desabilitado bg-superficie p-lg sm:p-xl"
    >
      <div class="flex flex-col gap-lg lg:flex-row lg:gap-xl">
        <CourtPicker
          class="lg:w-(--container-3xs) lg:shrink-0"
          :courts="courts"
          :selected-id="courtId"
          @select="selectCourt"
        />
        <DayPicker
          class="min-w-0 lg:flex-1"
          :day="grid.date"
          :today="grid.today"
          @change="selectDay"
        />
      </div>
      <hr class="border-desabilitado" />
      <div class="flex flex-col gap-sm sm:flex-row sm:items-end sm:justify-between">
        <div data-test="grid-heading" class="flex flex-col gap-xs">
          <h2 class="text-titulo-card">{{ courtName }}</h2>
          <p class="text-corpo text-texto-suave first-letter:uppercase">{{ dayLabel }}</p>
        </div>
        <div class="flex flex-col gap-xs sm:items-end">
          <p data-test="selection-count" aria-live="polite" class="text-corpo font-semibold">
            {{ selectionCount }}
          </p>
          <p class="text-legenda text-texto-suave">Claro: livre · Escuro: selecionado</p>
          <!-- A região fica sempre na página para o leitor de tela anunciar o aviso quando ele entra. -->
          <div data-test="refresh-warning-region" aria-live="polite">
            <p
              v-if="refreshFailed"
              data-test="refresh-warning"
              class="flex items-center gap-sm text-legenda text-texto"
            >
              <span aria-hidden="true" class="size-2 shrink-0 rounded-full bg-perigo" />
              Não foi possível atualizar.
            </p>
          </div>
        </div>
      </div>
      <SlotList :slots="grid.slots" :selected="selectedInGrid" @toggle="toggleSlot" />
      <!-- Estado "carregando" dos tokens: fundo normal, indicador, rótulo da ação, inerte. -->
      <button
        v-if="selection.count.value > 0"
        type="button"
        data-test="reserve"
        :disabled="reserving"
        :aria-busy="reserving"
        class="flex min-h-11 items-center justify-center gap-sm self-stretch rounded-lg bg-primaria px-lg text-corpo font-semibold text-texto focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-primaria-escura enabled:hover:bg-primaria-escura enabled:hover:text-superficie disabled:cursor-progress sm:self-end"
        @click="reserve"
      >
        <span
          v-if="reserving"
          aria-hidden="true"
          class="size-4 animate-spin rounded-full border-2 border-texto border-t-transparent"
        />
        {{ reserving ? 'Reservando…' : `Reservar ${plural(selection.count.value)}` }}
      </button>
    </section>
  </div>
</template>
