# Parecer de Código — Tarefa 1

**Veredito:** APROVADO

Como revisei, passo a passo: li `.agents/agents/revisor-codigo.md` → li `docs/architecture.md` (v1.15.0) e o `plan.md` → li o `git diff 13ee0b6` inteiro (6 arquivos, +131/−21) → rodei lint, unitários e e2e com a trava → conferi a deriva entre o banco e o schema, sem alterar nada.

**Testes**
- `npm run lint`: limpo.
- `npm test`: 20 arquivos, 137 testes, todos passaram.
- `flock … npm run test:e2e`: 12 arquivos, 192 testes, todos passaram. O `BadGatewayException` que aparece no log é o caso esperado em `test/purchases.e2e-spec.ts:839`.

**Índice parcial (Issue #27): intacto**
- A migration `apps/api/prisma/migrations/20261129160000_payment_event/migration.sql` não tem DROP nem CREATE de `Reservation_courtId_startsAt_key`.
- `prisma migrate status` diz "Database schema is up to date!" com as 5 migrations.
- `prisma migrate diff --from-config-datasource --to-schema prisma/schema.prisma --script` só devolve o DROP/CREATE do índice parcial com `WHERE (status IN ('HELD','PENDING','CONFIRMED'))`, que é o falso positivo já conhecido. Não sobra outra diferença: `APPROVED`, `simulatedPaidAt`, `cancelCodePending`, `PaymentEvent` (com o único em `providerEventId` e a FK) e `Purchase_cancelCodeHash_key` batem com o schema.

**Conferência contra a arquitetura**
- **§2.1 item 11:** `PAGAMENTO_WEBHOOK_SECRET` é lida só no `validateEnv` e é opcional sem o token e obrigatória com ele. Reaproveita o `requireVariable` e o `readOptional` que já existiam, então não há regra duplicada nem abstração nova. A variável aparece só pelo nome no `.env.example`, e o valor fictício fica só no `vitest.config.e2e.ts`, como o `EXPIRACAO_CRON_ATIVO`. Não há `process.env` novo e nenhum segredo real no código.
- **§5.1 e §5.2:** o `PaymentEvent` tem exatamente os atributos do glossário e do diagrama ER, e `cancelCodeHash` ficou único, como o glossário pede. A FK `ON DELETE RESTRICT` combina com "Payment e PaymentEvent nunca são apagados".
- **§2.1 item 12:** os instantes novos (`simulatedPaidAt`, `receivedAt`) são `@db.Timestamptz`.
- **Banco:** `ALTER TYPE … ADD VALUE 'APPROVED'` dentro da transação da migration é aceito no PG 18, porque o valor novo não é usado na mesma migration. O `@unique` em `cancelCodeHash` não quebra dados existentes, já que hoje a coluna é toda `NULL`.
- **Testes:** os casos do spec testam pelo comportamento público (`validateEnv` lança erro citando a variável, ou devolve o valor), sem depender de detalhe interno. O `it.each` cobre `undefined`, `''` e `'  '`.

## Apontamentos (bloqueiam)
Nenhum.

## Sugestões (não bloqueiam)
- O comentário do `.env.example` ("sem ele, opcional (o comando de simular pagamento assina com ela)") cita um comando que só chega na Tarefa 9. Não está errado, só fica adiantado.

## Observações fora do escopo deste diff
Ficam para o fechamento da issue, não para manutenção.
- O glossário em `/home/santiago/Documentos/dev/faculdade/reserva-de-horarios/docs/architecture.md` (§5.1, linha 414) ainda diz que o `Payment.status` vai de "`CREATED` → `PENDING` nesta entrega; aprovação e recusa chegam com a US03". O schema agora diz o contrário: "Recusa não vira status", e só entra `APPROVED`.
- No mesmo glossário, a linha do `Payment` não lista `simulatedPaidAt`, e o diagrama ER (§5.2) não mostra `cancelCodePending` nem `simulatedPaidAt`.

Arquivos revisados (em `/home/santiago/Documentos/dev/faculdade/reserva-de-horarios/apps/api/`): `prisma/schema.prisma`, `prisma/migrations/20261129160000_payment_event/migration.sql`, `src/config/env.validation.ts`, `src/config/env.validation.spec.ts`, `.env.example` e `vitest.config.e2e.ts`.

Não verifiquei se o CI define `PAGAMENTO_ACCESS_TOKEN` nos secrets. O grep em `.github/` não achou nada. Se o CI passar a definir o token, também vai precisar de `PAGAMENTO_WEBHOOK_SECRET`, senão o boot cai.
