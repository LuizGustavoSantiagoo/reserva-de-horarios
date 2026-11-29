# Plano — Issue #3

## Decisões técnicas

**Migration nova** (`apps/api/prisma/schema.prisma`), em duas tarefas:

- Tarefa 1: `Purchase.customerName` vira `customerEmail`, com `RENAME COLUMN` na
  migration (não drop + add), para não perder dado do banco de dev.
- Tarefa 6: modelo `Payment` e enum `PaymentStatus { CREATED PENDING }`. Os status de
  aprovação e recusa chegam com a US03 (#4). Campos: `id` (UUID, é a chave de
  idempotência), `purchaseId` `@unique`, `provider`, `providerChargeId String? @unique`,
  `amountCents`, `status`, `pixQrCode String?`, `pixQrCodeBase64 String?`,
  `expiresAt DateTime?` (os 15 min do sistema), `paidAt DateTime?`,
  `isLate Boolean @default(false)`, `createdAt`.

**Pré-reserva parcial sem abortar a transação (CA2 + CA4).** Dentro de um
`prisma.$transaction` interativo:

1. cria a `Purchase` `HELD`;
2. faz `reservation.createMany({ data, skipDuplicates: true })`. No Postgres isso vira
   `ON CONFLICT DO NOTHING` **sem alvo**, que vale também para o índice único parcial;
3. relê as reservas daquela compra para saber quais entraram.

Os que não entraram vão para `excluded`. Se nenhum entrou → `ConflictException`, e o
rollback desfaz a `Purchase`. Duas transações disputando o mesmo horário: a segunda
espera a primeira e cai no `DO NOTHING`. Quem garante é o índice, sem consulta prévia.

**Validação de horário (CA5) antes da transação**, reaproveitando o que existe:
- `CourtsService`: quadra existe e está ativa;
- `BlocksService.listBlockedStarts`: horário bloqueado;
- `SchedulesService`: ganha a leitura do `priceCents` da faixa (hoje ela só devolve as
  horas);
- `CLOCK`: horário já iniciado;
- `sao-paulo-time.ts` (funções puras de `slots/`): `weekdayOf`, `saoPauloDate` e a
  hora cheia.

O `PurchasesModule` importa `CourtsModule`, `BlocksModule` e `SchedulesModule` pelos
services exportados.

**Rotas** no `PurchasesController` novo, as duas com `@Public()`:
- `POST /purchases`, DTO `CreatePurchaseDto { slots: SlotRefDto[] }` com
  `@ArrayMinSize(1)` e checagem de repetidos;
- `POST /purchases/:id/checkout`, `ParseUUIDPipe` e DTO `CheckoutDto { email, phone }`.
  O `@Transform` normaliza o telefone (só dígitos, tira o `+55`) e o e-mail
  (`normalizeEmail`).

O `whitelist` + `forbidNonWhitelisted` global recusa `totalCents`/`amount`.

**Expiração** (`purchases/expiration.service.ts`): `ExpirationService.expireDue()` é
um `updateMany` de `HELD` com `holdExpiresAt <= now` para `EXPIRED`, na compra e nas
reservas, numa transação, com `@Cron('* * * * *')`. Dependência nova:
`@nestjs/schedule` (`ScheduleModule.forRoot()` no `AppModule`). `// TODO #5` para as
`PENDING`.

**Fronteira de pagamento** (`payments/`):
- token `PAYMENT_GATEWAY` e a interface:
  ```ts
  interface PaymentGateway {
    createPixCharge(input: {
      idempotencyKey; amountCents; payerEmail; externalReference; expiresAt;
    }): Promise<{ providerChargeId; pixQrCode; pixQrCodeBase64 }>;
  }
  ```
  A consulta de pagamento chega com a #4.
- `useFactory` com `ConfigService`: sem `PAGAMENTO_ACCESS_TOKEN` → `FakePaymentGateway`;
  com ele → `MercadoPagoGateway`. Dependência nova: `mercadopago` (SDK oficial), usada
  só dentro do adapter.
- O adapter converte centavos em reais (`transaction_amount`), manda
  `date_of_expiration` = agora + 30 min e `requestOptions.idempotencyKey`, e lança
  `BadGatewayException` em qualquer falha.

**Checkout** (`PurchasesService.checkout`), na ordem:
1. **CA13:** compra existe;
2. **CA11:** se já está `PENDING`, devolve o Pix guardado (`200`);
3. **CA8:** `EXPIRED`/`CANCELLED` ou `holdExpiresAt <= now` → `409`;
4. grava e-mail e telefone **só se ainda não gravados** (CA12) e cria o `Payment`
   `CREATED` se não existe;
5. chama o gateway com o `Payment.id`;
6. transação: `Payment` → `PENDING` com os dados do Pix, e
   `purchase.updateMany({ where: { id, status: 'HELD' } })` mais as reservas.

Se o `updateMany` atualizou 0 linhas (CA21) → guarda o `providerChargeId` e responde
`409`. `201` na criação e `200` no reenvio: o service diz se criou, e o controller
ajusta o status com `@Res({ passthrough: true })`, sem montar a resposta à mão.

**Grade (CA15):** `first-name.ts` dá lugar a `email-local-part.ts` (o que vem antes do
`@`). `SlotDto.firstName` vira `reservedBy`, e `ActiveReservation.customerName` vira
`customerEmail`.

**Frontend:**
- `features/grade/` ganha a seleção: composable `useSlotSelection`, em memória,
  sobrevive à troca de quadra e de dia.
- `features/reserva/` tem a `ReservaPage` (rota `/reserva`): contador de 3 min,
  formulário e `reserva.service.ts`.
- `features/pagamento/` tem o `PixPanel` (QR, copia e cola, **Copiar**).
- A compra criada passa da grade para a `/reserva` por um composable `usePurchase` em
  memória. Recarregou, volta à grade (fora de escopo retomar).

**Config:** `PAGAMENTO_ACCESS_TOKEN` opcional no `validateEnv` e no `.env.example` (só
o nome). Os testes não a definem, então rodam com o fake.

## Tarefas

- [x] **Tarefa 1 — Trocar o primeiro nome pela parte do e-mail na grade**
  - Cobre: CA15
  - Teste primeiro: `email-local-part.spec.ts` (`joao.silva@x.com` → `joao.silva`); e2e de `GET /courts/:id/slots` com reserva `CONFIRMED` montada no banco, esperando `reservedBy` sem `@` e sem telefone; `SlotItem.spec.ts` esperando "Reservado" e o texto embaixo. Falham porque o campo hoje é `firstName`/`customerName`.
  - Arquivos previstos: `apps/api/prisma/schema.prisma` + migration, `apps/api/src/slots/email-local-part.ts` (sai `first-name.ts`), `slots.service.ts`, `dto/slot-grid.dto.ts`, `purchases/purchases.service.ts`, `apps/api/test/slots.e2e-spec.ts`, `apps/web/src/features/grade/services/grade.service.ts`, `components/SlotItem.vue` e specs.

- [x] **Tarefa 2 — Pré-reservar horários livres**
  - Cobre: CA1, CA6
  - Teste primeiro: e2e `POST /purchases` com dois horários livres → `201`, compra e reservas `HELD`, preços da agenda, `holdExpiresAt` = agora + 3 min (relógio fixo pelo `CLOCK`), grade mostrando `HELD`; corpo inválido (vazio, repetido, UUID ruim, `totalCents`) → `400` com `fields` e nada gravado. Falha: a rota não existe.
  - Arquivos previstos: `apps/api/src/purchases/purchases.controller.ts`, `purchases.service.ts`, `purchases.module.ts`, `dto/create-purchase.dto.ts`, `dto/purchase.dto.ts`, `schedules/schedules.service.ts`, `apps/api/test/purchases.e2e-spec.ts`.

- [ ] **Tarefa 3 — Excluir da compra os horários já ocupados**
  - Cobre: CA2, CA3, CA4
  - Teste primeiro: e2e com um horário já `HELD` por outra compra → `201` com ele em `excluded` e total só dos outros; todos ocupados → `409` e nenhuma compra gravada; dois `POST /purchases` simultâneos (`Promise.all`) para o mesmo horário → só uma compra fica com ele. Falha: hoje o conflito derruba a transação inteira.
  - Arquivos previstos: `purchases.service.ts`, `apps/api/test/purchases.e2e-spec.ts`.

- [ ] **Tarefa 4 — Recusar horário bloqueado, iniciado ou fora da agenda**
  - Cobre: CA5
  - Teste primeiro: unitário do `PurchasesService` com dublês dos services e e2e para cada caso (bloqueado, já iniciado, quadra inativa, quadra inexistente → `404`, fora da agenda) → `409` com a mensagem e nenhuma compra, nem com os outros horários.
  - Arquivos previstos: `purchases.service.ts`, `purchases.service.spec.ts`, `apps/api/test/purchases.e2e-spec.ts`.

- [ ] **Tarefa 5 — Expirar a pré-reserva vencida**
  - Cobre: CA7
  - Teste primeiro: e2e chamando `ExpirationService.expireDue()` direto, com compra `HELD` vencida (vira `EXPIRED`, com as reservas, e o horário fica livre na grade), `HELD` no prazo (intacta) e `PENDING` vencida (intacta); segunda chamada não muda nada. Falha: o service não existe.
  - Arquivos previstos: `apps/api/src/purchases/expiration.service.ts` (+ spec), `purchases.module.ts`, `app.module.ts`, `package.json` (`@nestjs/schedule`).

- [ ] **Tarefa 6 — Criar a fronteira de pagamento com o provedor local e o Mercado Pago**
  - Cobre: CA14
  - Teste primeiro: unitário da factory (sem token → `FakePaymentGateway`; com token → `MercadoPagoGateway`); unitário do `MercadoPagoGateway` com o cliente do SDK dublado, provando reais a partir de centavos, `date_of_expiration` de 30 min, `external_reference`, `idempotencyKey` e `BadGatewayException` na falha; `validateEnv` aceitando a variável ausente. Passo técnico: destrava a Tarefa 7.
  - Arquivos previstos: `apps/api/src/payments/` (`payment-gateway.ts`, `fake-payment.gateway.ts`, `mercado-pago.gateway.ts`, `payments.module.ts` + specs), `schema.prisma` + migration (`Payment`), `config/env.validation.ts`, `apps/api/.env.example`, `package.json` (`mercadopago`).

- [ ] **Tarefa 7 — Gerar o Pix da compra pré-reservada**
  - Cobre: CA9, CA10, CA13
  - Teste primeiro: e2e `POST /purchases/:id/checkout` com o gateway trocado por dublê → `201` com o Pix, e-mail/telefone normalizados na compra, `Payment` `PENDING` com `providerChargeId`, `expiresAt` = +15 min, compra e reservas `PENDING`, e o dublê recebendo o total do banco, o e-mail, o `external_reference` e o `Payment.id` como chave; corpo inválido ou com `amount` → `400` sem chamar o dublê; id inexistente → `404`, não-UUID → `400`. Falha: a rota não existe.
  - Arquivos previstos: `purchases.controller.ts`, `purchases.service.ts`, `dto/checkout.dto.ts`, `dto/pix.dto.ts`, `purchases.module.ts`, `apps/api/test/purchases.e2e-spec.ts`.

- [ ] **Tarefa 8 — Gerar o Pix uma vez só, mesmo com falha, reenvio ou prazo vencido**
  - Cobre: CA8, CA11, CA12, CA21
  - Teste primeiro: e2e com dublê do gateway:
    - **CA11:** segundo checkout de compra `PENDING` → `200`, mesmo Pix e o dublê chamado uma vez só;
    - **CA12:** dublê falhando → `502`, compra `HELD`, `Payment` `CREATED`; a nova tentativa, com outro e-mail, leva a mesma chave e o e-mail da primeira;
    - **CA8:** `holdExpiresAt` vencido com status `HELD` → `409` sem chamar o dublê;
    - **CA21:** dublê que expira a compra antes de responder → `409`, compra `EXPIRED`, `providerChargeId` guardado.
  - Arquivos previstos: `purchases.service.ts`, `purchases.controller.ts`, `apps/api/test/purchases.e2e-spec.ts`.

- [ ] **Tarefa 9 — Selecionar horários na grade e abrir a tela de reserva**
  - Cobre: CA16, CA17, CA18
  - Teste primeiro: specs de componente:
    - seleção de livres sobrevive à troca de quadra e dia, e não-livres não selecionam;
    - **Reservar** chama `POST /purchases` e abre `/reserva` com total, excluídos e contador;
    - `409` volta à grade com a mensagem;
    - contador em zero (timers falsos) volta à grade com o aviso.
  - Arquivos previstos: `apps/web/src/features/grade/` (`composables/useSlotSelection.ts`, `GradePage.vue`, `SlotItem.vue` + specs), `apps/web/src/features/reserva/` (`pages/ReservaPage.vue`, `services/reserva.service.ts`, `composables/usePurchase.ts` + specs), `apps/web/src/router/index.ts`.

- [ ] **Tarefa 10 — Informar e-mail e telefone e ver o Pix**
  - Cobre: CA19, CA20
  - Teste primeiro: specs de componente:
    - e-mail/telefone inválidos mostram o erro no campo (da tela e do `fields` da API);
    - **Gerar Pix** fica desabilitado durante o envio;
    - a resposta mostra o QR, o copia e cola e o **Copiar** (clipboard dublado);
    - `502` mostra a mensagem e reabilita o botão.

    E2E Playwright do caminho feliz com a API real (provedor local).
  - Arquivos previstos: `apps/web/src/features/reserva/pages/ReservaPage.vue`, `apps/web/src/features/pagamento/components/PixPanel.vue` (+ specs), `apps/web/e2e/reserva.spec.ts`.

## Critérios sem tarefa

-
