# Parecer de Conformidade — Tarefa 1

**Veredito:** APROVADO

## Critérios verificados
| Critério (da spec) | Situação | Onde |
| --- | --- | --- |
| CA16: com `PAGAMENTO_ACCESS_TOKEN` e sem `PAGAMENTO_WEBHOOK_SECRET`, o boot falha com erro que cita a variável | atendido | `apps/api/src/config/env.validation.ts:83-85`; testes em `apps/api/src/config/env.validation.spec.ts:132-145` (`it.each` com `undefined`, `''` e `'  '`, todos com `toThrow(/PAGAMENTO_WEBHOOK_SECRET/)`) |
| Definição "Segredo do webhook": opcional sem `PAGAMENTO_ACCESS_TOKEN` (sobe sem os dois, sobe com os dois, lê o segredo sozinho para o provedor local) | atendido | `env.validation.ts:85`; testes em `env.validation.spec.ts:147-175` |
| Definição "Segredo do webhook": só o nome no `.env.example` | atendido | `apps/api/.env.example:16` (`PAGAMENTO_WEBHOOK_SECRET=` sem valor) |
| Passo técnico do plano: migration com `APPROVED`, `PaymentEvent`, `cancelCodePending`, `cancelCodeHash @unique`, `simulatedPaidAt` | atendido | `apps/api/prisma/schema.prisma` e `apps/api/prisma/migrations/20261129160000_payment_event/migration.sql`. Os campos de `PaymentEvent` (`id`, `paymentId`, `providerEventId` único, `type`, `payload`, `receivedAt`) batem com o glossário §5.1 do `docs/architecture.md:416`. `cancelCodeHash` único bate com `:417` |
| `vitest.config.e2e.ts` com segredo fictício para os e2e | atendido | `apps/api/vitest.config.e2e.ts:12-15` |
| CA1 a CA15 | fora desta tarefa | Tarefas 2 a 9 do plano |

## Apontamentos

## Como verifiquei
Passo 1: li a spec e separei o que cabe à Tarefa 1 (CA16, a definição "Segredo do webhook" e o passo técnico da migration).
Passo 2: li o diff inteiro com `git diff 13ee0b6`: 6 arquivos, +131/-21.
Passo 3: rodei `npm run lint`, que passou limpo, e `npm test`: 20 arquivos, 137 testes, todos verdes.
Passo 4: rodei `flock ... npm run test:e2e`: 12 arquivos, 192 testes, todos verdes. O `BadGatewayException` que aparece no log vem do teste de 502 do checkout da US02, que é esperado.
Passo 5: conferi cada critério com o código e com o glossário.

Não verifiquei por ferramenta se a migration bate com o `schema.prisma`. O `prisma migrate status/diff` foi negado pelo classificador de permissões, porque o shadow database usaria o banco compartilhado. Comparei os dois à mão e eles batem. Também não há escopo além do que a tarefa pede.
Risco: a migration tira à mão o DROP/CREATE do índice parcial `Reservation_courtId_startsAt_key` (o comentário cita a Issue #27). Isso continua correto, mas um `prisma migrate dev` futuro vai propor esse diff de novo.
