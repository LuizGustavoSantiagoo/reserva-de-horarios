# Parecer de Conformidade — Tarefa 6

**Veredito:** APROVADO

Passos seguidos: li `.agents/agents/revisor-conformidade.md` -> li a spec, a Tarefa 6 do plano e os três arquivos da rodada 1 (`tarefa-06-conformidade-r1.md`, `tarefa-06-codigo-r1.md`, `tarefa-06-decisoes-r1.md`) -> li o diff inteiro contra `3706a74e`, que tem 15 arquivos, sem `specs/` -> procurei usos de `PAYMENT_GATEWAY`, `createPixCharge` e `PAGAMENTO_ACCESS_TOKEN` fora de `payments/` (só aparecem em `config/`) e conferi se algum `.env` está no Git (nenhum está) -> rodei os testes. O `npm run lint` não deu avisos. O `npm test` passou com 20 arquivos e 131 testes (eram 129 na r1). O `npm run test:e2e`, rodado com a trava, passou com 12 arquivos e 169 testes.

## Critérios verificados
| Critério (da spec) | Situação | Onde |
| --- | --- | --- |
| CA14: sem `PAGAMENTO_ACCESS_TOKEN`, a API usa o `FakePaymentGateway` (RN20) | atendido | `apps/api/src/payments/payments.module.ts:21`, teste em `payments.module.spec.ts:16-20` |
| CA14: com a variável, a API usa o `MercadoPagoGateway` | atendido | `payments.module.ts:23-27`, teste em `payments.module.spec.ts:22-26` |
| CA14: o fluxo funciona sem rede (o fake não usa rede e devolve a mesma cobrança para a mesma chave) | atendido | `fake-payment.gateway.ts:12-22`, teste em `fake-payment.gateway.spec.ts` |
| CA14: o Access Token nunca aparece em resposta, log ou repositório, e o `.env.example` traz só o nome | atendido | `.env.example:15` (valor vazio). `mercado-pago.gateway.ts:15-19` (`describeFailure` pega só `message`, `status` e `cause`). O teste `mercado-pago.gateway.spec.ts:85-103` simula um erro com `headers.Authorization` e prova que o token não vai para o log. Nenhum `.env` está versionado. |
| `validateEnv` aceita a variável ausente ou vazia | atendido | `config/env.validation.ts:60-67,77`, testes em `env.validation.spec.ts:105-129` |
| CA9.3 (parte do adapter): reais a partir dos centavos, `payer.email`, `external_reference` e chave de idempotência | atendido | `mercado-pago.gateway.ts:37-47`, testes em `mercado-pago.gateway.spec.ts:36-64` |
| CA9.3: "validade de **30 min** no gateway". Era o apontamento 1 da r1, opção (a) aceita. | atendido | `mercado-pago.gateway.ts:12,32-34,44`. O `expiresAt` saiu do `PixChargeInput` (`payment-gateway.ts:4-11`). O unitário fixa `NOW = 09:00` e espera `date_of_expiration = '09:30:00.000Z'` (`spec.ts:5-6,47`), então hoje uma validade diferente de 30 min faz o teste falhar. |
| CA12 (parte do adapter): falha do gateway, resposta sem Pix ou demora viram `502` "Não foi possível gerar o Pix agora. Tente de novo." | atendido | `mercado-pago.gateway.ts:10,48-59`, `payments.module.ts:13,26` (timeout de 5 s), testes em `spec.ts:77-128` |
| Falha do SDK e resposta sem Pix vão para o `Logger`, sem o token, e o cliente recebe a mensagem genérica. Era o apontamento 2 da r1 (do revisor de código), aceito. | atendido | `mercado-pago.gateway.ts:48-58`, testes em `spec.ts:85-103` (causa do SDK no log, token fora) e `spec.ts:113-128` (`status` e `status_detail` no log) |
| Modelo `Payment` + `PaymentStatus { CREATED PENDING }` com os campos do plano | atendido | `prisma/schema.prisma:25-29,97-113`, `migrations/20261127231000_payment/migration.sql`. A migration não toca no índice parcial `Reservation_courtId_startsAt_key`. |
| Dependência `mercadopago` usada só dentro do adapter e da factory | atendido | `package.json:38`, `mercado-pago.gateway.ts:2`, `payments.module.ts:3` |
| Checkout (`POST /purchases/:id/checkout`), CA8 a CA13 e CA21 | fora desta tarefa (Tarefas 7 e 8) | — |

## Apontamentos

## Observações (não bloqueiam)
- O `plan.md` (linhas 57-62) ainda mostra `expiresAt` no input de `createPixCharge`. O código está certo ao seguir a decisão (a) da r1. Só o texto do plano ficou desatualizado, e mexer nele é com você.
- A interface ganhou `readonly provider`, que o plano não lista. Isso não amplia o escopo: é o valor do campo `Payment.provider`, que o próprio plano prevê.

Não testei contra a API real do Mercado Pago, porque o SDK está dublado. Por isso ainda não sei se o `date_of_expiration` no formato UTC com `Z` (o do `toISOString()`) é aceito no sandbox. Se for recusado, o sintoma é um 502, mas agora com a causa registrada no log.
