import { test, expect, type APIRequestContext, type APIResponse } from '@playwright/test'

// Caminho feliz da US02 contra a API real com o provedor local (sem `PAGAMENTO_ACCESS_TOKEN`).
// O mesmo endereço do `apps/web/.env.example`. No CI do web não há API: o teste pula, com o
// motivo no relatório, em vez de falhar.
const API_URL = 'http://localhost:3000'
// Quantos dias à frente procurar um horário livre, a partir do "hoje" do servidor.
const DAYS_TO_SEARCH = 14

interface Court {
  id: string
}
interface SlotGrid {
  today: string
  slots: Array<{ status: string }>
}

// Resposta de erro da API (4xx/5xx) faz o teste falhar; só a falha de conexão leva ao pulo.
async function apiData<T>(response: APIResponse): Promise<T> {
  if (!response.ok()) throw new Error(`GET ${response.url()} respondeu ${response.status()}`)
  return ((await response.json()) as { data: T }).data
}

function addDays(day: string, days: number): string {
  const date = new Date(`${day}T00:00:00.000Z`)
  date.setUTCDate(date.getUTCDate() + days)
  return date.toISOString().slice(0, 10)
}

// O banco de dev é compartilhado com os e2e da API: procura um horário livre de verdade,
// quadra por quadra e dia por dia, em vez de depender de um dia fixo.
async function findFreeSlot(
  request: APIRequestContext,
  courts: Court[],
): Promise<{ courtId: string; day: string } | undefined> {
  for (const court of courts) {
    const { today } = await apiData<SlotGrid>(
      await request.get(`${API_URL}/courts/${court.id}/slots`),
    )
    for (let offset = 0; offset < DAYS_TO_SEARCH; offset++) {
      const day = addDays(today, offset)
      const grid = await apiData<SlotGrid>(
        await request.get(`${API_URL}/courts/${court.id}/slots?date=${day}`),
      )
      if (grid.slots.some((slot) => slot.status === 'FREE')) return { courtId: court.id, day }
    }
  }
  return undefined
}

test('reserva um horário livre e vê o Pix (CA16, CA17, CA19, CA20)', async ({ page, request }) => {
  // O segundo argumento do `then` só pega a falha de conexão do `get`, não o erro do `apiData`.
  const courts = await request.get(`${API_URL}/courts`).then(apiData<Court[]>, () => undefined)
  // eslint-disable-next-line playwright/no-skipped-test -- pulo condicional e explícito: sem API (CI)
  test.skip(
    !courts,
    `API fora do ar em ${API_URL}: este teste precisa da API real (no CI do web ela não sobe).`,
  )

  const free = await findFreeSlot(request, courts ?? [])
  // eslint-disable-next-line playwright/no-skipped-test -- pulo condicional: banco sem agenda livre
  test.skip(!free, `Nenhum horário livre nos próximos ${DAYS_TO_SEARCH} dias: rode o seed da API.`)

  await page.goto(`/?quadra=${free?.courtId}&dia=${free?.day}`)
  await page.locator('[data-test="slot-toggle"]').first().click()
  await page.locator('[data-test="reserve"]').click()

  await expect(page).toHaveURL(/\/reserva$/)
  await expect(page.getByRole('timer')).toBeVisible()
  const email = page.getByLabel('E-mail')
  const phone = page.getByLabel('Telefone')
  const generatePix = page.getByRole('button', { name: 'Gerar Pix' })

  // CA19: dados inválidos mostram o erro no campo e a tela continua no formulário.
  await email.fill('sem-arroba')
  await phone.fill('1234')
  await generatePix.click()
  await expect(email).toHaveAccessibleDescription('Informe um e-mail válido.')
  await expect(phone).toHaveAccessibleDescription('Informe o telefone com DDD (10 ou 11 dígitos).')
  await expect(page).toHaveURL(/\/reserva$/)

  await email.fill('e2e@exemplo.com')
  await phone.fill('(11) 98888-7777')
  await generatePix.click()

  await expect(page.getByRole('img', { name: 'QR Code do Pix' })).toBeVisible()
  await expect(page.locator('[data-test="pix-code"]')).toHaveText(/^00020126-pix-fake-/)
  await expect(page.locator('[data-test="pix-total"]')).toContainText('R$')
  await expect(page.locator('[data-test="pix-validity"]')).toContainText('15 minutos')
  await page.getByRole('button', { name: 'Copiar' }).click()
  await expect(page.getByRole('status')).toHaveText('Copiado')
})
