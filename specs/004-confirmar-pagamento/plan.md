# Plano — Issue #4

## Decisões técnicas

**Migration nova** (`apps/api/prisma/schema.prisma`, Tarefa 1). Como na US02, a
migration é escrita à mão a partir do `prisma migrate diff`, **sem** as linhas que
apagam e recriam o índice parcial `Reservation_courtId_startsAt_key` (Issue #27):
- `PaymentStatus` ganha `APPROVED`;
- `Purchase.cancelCodeHash` passa a `@unique`, e `Purchase` ganha
  `cancelCodePending String?`: a cópia temporária do código, apagada na entrega;
- `Payment` ganha `simulatedPaidAt DateTime?`: a marca de "pago" do provedor local
  (CA15), gravada só pelo comando de simular. Fica no banco para sobreviver a
  reinícios da API;
- modelo `PaymentEvent` (glossário §5.1): `id` (UUID), `paymentId` (FK), `providerEventId`
  `@unique` (o `id` do corpo do aviso), `type`, `payload Json`, `receivedAt`.

**Config:** `PAGAMENTO_WEBHOOK_SECRET` no `validateEnv`, opcional sem
`PAGAMENTO_ACCESS_TOKEN` e obrigatória com ele (CA16). O `vitest.config.e2e.ts` define um
segredo de teste, porque os e2e assinam avisos.

**Consulta ao provedor** (`payments/`, Tarefa 2). A interface `PaymentGateway` ganha:
```ts
getPayment(providerChargeId: string): Promise<ProviderPayment | null>;
// ProviderPayment = { id: string; status: 'approved' | 'pending' | 'rejected' | 'cancelled' | string;
//                     externalReference: string | null; amountCents: number }
```
- `null` quando o provedor diz que o pagamento não existe (404);
- `BadGatewayException` em falha de rede, timeout ou 5xx, com a causa no log e sem o
  token (o mesmo padrão do `createPixCharge`).

As duas pontas:
- `MercadoPagoGateway` usa `Payment.get({ id })` do SDK e converte
  `transaction_amount` em centavos com `Math.round(valor * 100)`.
- `FakePaymentGateway` passa a receber o `PrismaService` pela factory e lê o `Payment`
  pelo `providerChargeId`. Responde `approved` só se `simulatedPaidAt` estiver
  preenchido, e `pending` nos demais casos.

**Assinatura** (`payments/webhook-signature.ts`):
- a verificação usa o `WebhookSignatureValidator` do SDK, com `toleranceSeconds: 300`
  e o `now` vindo do `CLOCK`;
- uma função `signWebhook({ dataId, requestId, ts, secret })` monta o `x-signature`. É
  usada pelos e2e e pelo comando de simular, e tem teste unitário que confere a saída
  contra o validador do SDK.

**Onde mora cada peça (evita o ciclo `payments/` ↔ `purchases/`).**
- **`PaymentsService`**, dono de `Payment` e `PaymentEvent`, ganha:
  - `verifyWebhook(...)`: a assinatura (401);
  - `fetchPayment(...)`: a consulta ao provedor;
  - `findByProviderCharge(...)`;
  - `recordEvent(tx, ...)`;
  - `markApproved(tx, ...)`.
- **`PurchasesService`**, dono de `Purchase` e `Reservation`, ganha:
  - `confirmPaid(purchaseId, paidAt)`: o **método único** de confirmação, com o
    `updateMany` de `PENDING` para `CONFIRMED` condicionado ao status e o código;
  - `getStatus`, `deliverCancelCode` e `confirmByCheck`.
- **`WebhooksController`** (`POST /webhooks/mercadopago`) mora em `purchases/`, porque
  o `PurchasesModule` já importa o `PaymentsModule`. A arquitetura §3 hoje põe o
  webhook em `payments/`, e o fechamento da issue atualiza esse trecho.

**Webhook sem DTO de corpo.**
- O controller lê `data.id` e `type` da query e os cabeçalhos crus, e chama
  `verifyWebhook` **antes** de qualquer outra coisa.
- O corpo é recebido como objeto livre, com `@Body()` sem classe, para o
  `ValidationPipe` global não recusá-lo.
- Do corpo, só o `id` vira `providerEventId`.

**Ordem do processamento do aviso:**
1. assinatura (401);
2. tipo diferente de `payment` (200);
3. `PaymentEvent` com o mesmo `providerEventId` já registrado (200);
4. cobrança não gravada (200, log);
5. consulta ao provedor (502 se falhar);
6. numa transação: `recordEvent` + (se aprovado e conferido) `confirmPaid`.

O `recordEvent` usa `createMany({ skipDuplicates: true })`. Aviso repetido em corrida
cai no `DO NOTHING` em vez de dar 500.

**Código de cancelamento** (`purchases/cancel-code.ts`, função pura com teste):
- 30 caracteres de `crypto.randomBytes`, cada byte mapeado no alfabeto de 32 símbolos
  (sem viés, porque 256 é múltiplo de 32);
- formato `XXXXX-XXXXX-XXXXX-XXXXX-XXXXX-XXXXX`;
- `hashCancelCode(code)` = SHA-256 hex do código sem hífens e em maiúsculas.

**Entrega do código** (`deliverCancelCode`): `updateMany({ where: { id, status:
'CONFIRMED', cancelCodePending: { not: null } }, data: { cancelCodePending: null } })`
dentro de uma transação que lê o valor antes. Só quem atualizou 1 linha devolve o
código. As rotas que entregam o código respondem com `Cache-Control: no-store`.

**Rotas novas** no `PurchasesController`, todas com `@Public()` e o `PurchaseIdParamDto`
da US02:
- `GET /purchases/:id` (`PurchaseStatusDto`);
- `POST /purchases/:id/cancel-code` (`CancelCodeDto`);
- `POST /purchases/:id/confirm` (`PurchaseStatusDto` + `cancelCode?`).

**Limite do Conferir.**
- O `ThrottlerModule.forRoot` sai do `AuthModule` e vai para o `AppModule`, com dois
  limitadores nomeados: `login` (600 s, 5) e `conferir` (60 s, 5).
- O login usa `@SkipThrottle({ conferir: true })` e o Conferir usa
  `@SkipThrottle({ login: true })`, os dois com o `ThrottlerGuard` na rota.
- A mensagem do `429` sai pelo nome do limitador. O e2e do login continua passando
  sem mudança.

**Comando de simular pagamento** (`apps/api/scripts/simular-pagamento.ts`, `npm run
pix:pagar -- <id da compra>`):
- roda com `node`, como o seed;
- lê `DATABASE_URL`, `PAGAMENTO_WEBHOOK_SECRET` e `PORT` pelo `process.loadEnvFile`,
  como o `prisma.config.ts`. É a mesma exceção do seed na arquitetura §2.1 item 11, e
  o fechamento registra;
- marca `Payment.simulatedPaidAt`, assina um aviso com `signWebhook` e faz
  `POST http://localhost:<PORT>/webhooks/mercadopago?data.id=…&type=payment`;
- recusa com mensagem clara se faltar o segredo, se a compra não existir ou se ela não
  tiver Pix. Nunca imprime o segredo.

**Frontend** (Tarefa 10):
- a espera e a confirmação ficam na `ReservaPage` (`features/reserva/`), em componentes
  do próprio domínio (`components/PagamentoEspera.vue` e
  `components/CompraConfirmada.vue`), porque o Pix já aparece nela;
- o `reserva.service.ts` ganha `getPurchaseStatus`, `confirmPayment` e
  `getCancelCode`;
- o polling usa `setTimeout` encadeado de 5 s, que para em `CONFIRMED` e no
  `onUnmounted`;
- a pasta `features/pagamento/` da arquitetura §3 continua sem uso, e o fechamento
  atualiza esse trecho.

**Testes:** os e2e da API trocam o `PAYMENT_GATEWAY` por um dublê (`overrideProvider`)
e assinam os avisos com `signWebhook` e o segredo de teste. Esse é o teste obrigatório
da Atividade 14 ("notificação assinada por você").

## Tarefas

- [x] **Tarefa 1 — Preparar o banco e o segredo do webhook**
  - Cobre: CA16
  - Teste primeiro: unitário do `validateEnv`: com `PAGAMENTO_ACCESS_TOKEN` e sem `PAGAMENTO_WEBHOOK_SECRET` derruba o boot citando a variável; sem os dois, ou com os dois, sobe. Falha: a variável não existe no `validateEnv`. Passo técnico: a migration (`APPROVED`, `PaymentEvent`, `cancelCodePending`, `cancelCodeHash @unique`, `simulatedPaidAt`) destrava as Tarefas 2 a 9.
  - Arquivos previstos: `apps/api/prisma/schema.prisma` + migration, `apps/api/src/config/env.validation.ts` (+ spec), `apps/api/.env.example`, `apps/api/vitest.config.e2e.ts`.

- [x] **Tarefa 2 — Consultar o pagamento no provedor**
  - Cobre: passo técnico (destrava as Tarefas 4 e 7)
  - Teste primeiro: unitário do `MercadoPagoGateway.getPayment` com o SDK dublado: aprovado com centavos arredondados (19.99 → 1999), `external_reference`, 404 → `null`, falha → `BadGatewayException` com a causa no log e sem o token. Unitário do `FakePaymentGateway.getPayment`: `pending` sem `simulatedPaidAt`, `approved` com ele, `null` para cobrança desconhecida. Falha: o método não existe.
  - Arquivos previstos: `apps/api/src/payments/payment-gateway.ts`, `mercado-pago.gateway.ts`, `fake-payment.gateway.ts`, `payments.module.ts` (+ specs).

- [x] **Tarefa 3 — Recusar aviso sem assinatura válida**
  - Cobre: CA2, CA6
  - Teste primeiro: unitário de `signWebhook` contra o `WebhookSignatureValidator` do SDK. E2e de `POST /webhooks/mercadopago` com o gateway dublado: sem `x-signature`, assinatura errada, segredo errado, `ts` a 6 min do relógio fixo e `data.id` trocado → `401`, dublê não chamado, nada no banco; aviso assinado de tipo `merchant_order` → `200`, dublê não chamado. Falha: a rota não existe.
  - Arquivos previstos: `apps/api/src/payments/webhook-signature.ts` (+ spec), `payments.service.ts`, `apps/api/src/purchases/webhooks.controller.ts`, `purchases.module.ts`, `apps/api/test/webhooks.e2e-spec.ts`.

- [x] **Tarefa 4 — Confirmar a compra pelo aviso de pagamento aprovado**
  - Cobre: CA1, CA3, CA5
  - Teste primeiro: unitário de `generateCancelCode`/`hashCancelCode` (formato, alfabeto, hash do código normalizado). E2e com compra `PENDING` montada pelo checkout e o dublê respondendo:
    - aprovado e conferido → `200`, compra e reservas `CONFIRMED`, `Payment` `APPROVED` com `paidAt` do relógio fixo, `cancelCodeHash` e `cancelCodePending` gravados, `PaymentEvent` registrado, grade com **Reservado**;
    - pendente, recusado, `null`, valor diferente, `external_reference` de outra compra, cobrança desconhecida → `200` e nada muda;
    - dublê lançando `BadGatewayException` → `502`, nada muda, nenhum `PaymentEvent`.

    Falha: o webhook ainda não consulta nem confirma.
  - Arquivos previstos: `apps/api/src/purchases/cancel-code.ts` (+ spec), `purchases.service.ts`, `webhooks.controller.ts`, `apps/api/src/payments/payments.service.ts`, `apps/api/test/webhooks.e2e-spec.ts`.

- [x] **Tarefa 5 — Processar o mesmo aviso uma vez só**
  - Cobre: CA4
  - Teste primeiro: e2e enviando o mesmo aviso aprovado duas vezes, e dois avisos de `id` diferente do mesmo pagamento, em sequência e com `Promise.all`. Resultado: uma confirmação, o mesmo `cancelCodeHash` e o mesmo `paidAt`, um `PaymentEvent` por `id`, e todas as respostas `200`. Falha: sem a checagem do `providerEventId`, o segundo aviso consulta e regrava, ou o `create` do evento repetido dá 500.
  - Arquivos previstos: `purchases.service.ts`, `apps/api/src/payments/payments.service.ts`, `apps/api/test/webhooks.e2e-spec.ts`.

- [x] **Tarefa 6 — Mostrar a situação da compra e entregar o código uma vez**
  - Cobre: CA7
  - Teste primeiro: e2e:
    - `GET /purchases/:id` devolve status, total e horários, sem e-mail, telefone nem dados de pagamento, e não muda o banco;
    - `POST /purchases/:id/cancel-code` com a compra confirmada → `200` com o código, cujo hash bate com `cancelCodeHash`, e a cópia é apagada;
    - segundo pedido → `410`; dois pedidos em `Promise.all` → um `200` e um `410`;
    - compra `PENDING` → `409`; inexistente → `404`; não-UUID → `400`;
    - `Cache-Control: no-store`.

    Falha: as rotas não existem.
  - Arquivos previstos: `purchases.controller.ts`, `purchases.service.ts`, `dto/purchase-status.dto.ts`, `dto/cancel-code.dto.ts`, `apps/api/test/purchases-status.e2e-spec.ts`.

- [x] **Tarefa 7 — Conferir o pagamento pelo botão**
  - Cobre: CA10, CA11, CA12, CA13
  - Teste primeiro: e2e de `POST /purchases/:id/confirm` com o dublê:
    - aprovado → `200` com `CONFIRMED` e `cancelCode` (cópia apagada);
    - pendente → `200` `PENDING` sem código;
    - `HELD`, `EXPIRED` ou `CANCELLED` → `409` sem consultar;
    - `CONFIRMED` → `200` sem código e sem consultar;
    - dublê falhando → `502` com a mensagem;
    - aviso e botão em `Promise.all` → uma confirmação, um código, entregue uma vez só.

    Falha: a rota não existe.
  - Arquivos previstos: `purchases.controller.ts`, `purchases.service.ts`, `apps/api/test/purchases-status.e2e-spec.ts`.

- [x] **Tarefa 8 — Limitar as conferências por minuto**
  - Cobre: CA14
  - Teste primeiro: e2e com 6 `POST /confirm` seguidos da mesma origem → o 6º dá `429` com "Muitas tentativas. Aguarde um minuto e tente de novo." e o dublê é chamado 5 vezes; o e2e do login (5 a cada 10 min) continua passando. Falha: não há limite na rota.
  - Arquivos previstos: `apps/api/src/app.module.ts`, `auth/auth.module.ts`, `auth/auth.controller.ts`, `purchases.controller.ts`, `apps/api/test/purchases-status.e2e-spec.ts`.

- [x] **Tarefa 9 — Simular o pagamento pelo terminal**
  - Cobre: CA15
  - Teste primeiro: unitário das partes puras do comando (montar o pedido assinado a partir da cobrança, recusar sem segredo ou sem Pix, não imprimir o segredo) e e2e mostrando que, com `simulatedPaidAt` gravado, um aviso assinado pelo mesmo `signWebhook` confirma a compra pelo provedor local real (sem dublê), e que sem a marca o `POST /confirm` responde `PENDING`. Falha: o comando e a marca não existem. A execução do comando contra a API no ar é demonstrada à mão.
  - Arquivos previstos: `apps/api/scripts/simular-pagamento.ts` (+ spec), `apps/api/package.json` (`pix:pagar`), `apps/api/test/webhooks.e2e-spec.ts`.

- [x] **Tarefa 10 — Esperar a confirmação e ver o código na tela**
  - Cobre: CA8, CA9
  - Teste primeiro: specs de componente com timers falsos:
    - com o Pix na tela aparecem a mensagem e o **Conferir pagamento**;
    - a consulta repete a cada 5 s e para em `CONFIRMED` e ao sair da tela;
    - uma falha mostra "Sem conexão, tentando de novo…", que some quando volta;
    - **Conferir** com `PENDING`, `502` e `429` mostra cada mensagem e fica na espera;
    - `CONFIRMED` (pela consulta ou pelo botão) mostra os horários e o código, vindo do `confirm` ou do `cancel-code`, com **Copiar** (clipboard dublado) e o aviso de que não será mostrado de novo;
    - um `410` do `cancel-code` não quebra a tela.

    Falha: os componentes não existem.
  - Arquivos previstos: `apps/web/src/features/reserva/pages/ReservaPage.vue` (+ spec), `apps/web/src/features/reserva/components/PagamentoEspera.vue` e `CompraConfirmada.vue` (+ specs), `apps/web/src/features/reserva/services/reserva.service.ts` (+ spec).

- [x] **Tarefa 11 — Voltar da confirmação para a grade**
  - Cobre: CA17
  - Teste primeiro: spec de componente: a confirmação mostra o botão **Voltar para a grade** e, ao clicar, a página navega para a grade (`name: 'grade'` ou a rota `/`), e a compra não fica mais na memória (`usePurchase`). Falha: o botão não existe.
  - Arquivos previstos: `apps/web/src/features/reserva/components/CompraConfirmada.vue` (+ spec), `apps/web/src/features/reserva/pages/ReservaPage.vue` (+ spec).

## Critérios sem tarefa

-
