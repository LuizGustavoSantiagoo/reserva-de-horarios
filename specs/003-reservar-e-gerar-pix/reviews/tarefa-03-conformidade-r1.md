# Parecer de Conformidade — Tarefa 3

**Veredito:** APROVADO

## Critérios verificados
| Critério (da spec) | Situação | Onde |
| --- | --- | --- |
| CA2: os horários ocupados (pré-reserva, reserva pendente ou confirmada de outra compra) saem em `excluded` como `{ courtId, startsAt }`. A resposta é `201` só com os livres em `slots` e o `totalCents` soma só os que ficaram. | atendido | `apps/api/src/purchases/purchases.service.ts:72-118`; teste `apps/api/test/purchases.e2e-spec.ts:183-223` (`it.each` com HELD, PENDING e CONFIRMED, que confere a resposta e o banco: `totalCents` gravado e reservas da compra) |
| CA3: com todos os horários ocupados, a resposta é `409` com a mensagem literal da spec e nenhuma compra é gravada. | atendido | `purchases.service.ts:22-24` e `:93` (o throw dentro de `$transaction` desfaz a compra criada); teste `purchases.e2e-spec.ts:225-247` (corpo inteiro no formato único de erro e contagem `purchase = 1` / `reservation = 1`, ou seja, só a compra que já existia) |
| CA4: dois pedidos simultâneos pelo mesmo horário deixam só uma compra com ele. A outra recebe o horário em `excluded`, ou `409` se era o único. A garantia vem do índice único parcial (RN01), não de uma consulta prévia. | atendido | `purchases.service.ts:76-90`: `createMany({ skipDuplicates: true })` vira `ON CONFLICT DO NOTHING` sobre o índice `Reservation_courtId_startsAt_key ... WHERE status IN ('HELD','PENDING','CONFIRMED')` (migração `20261113132023_grade_publica`, linha 77). O `findMany` posterior lê só as reservas da própria compra, então não é verificação prévia. Testes `purchases.e2e-spec.ts:249-290` (variante com `excluded`) e `:292-305` (variante `201` + `409`, uma compra só) |
| CA5, CA7 em diante (expiração, checkout, telas) | fora desta tarefa | o `TODO #3` da Tarefa 4 continua em `purchases.service.ts:59-61` |

Testes executados (passo 1 -> passo 2 -> passo 3):
1. `npm run lint` passou sem avisos.
2. `npm test` passou: 17 arquivos, 101 testes.
3. `npm run test:e2e`, rodado com a trava `flock`, passou: 11 arquivos, 160 testes.

O diff mexe só nos dois arquivos previstos no plano (`purchases.service.ts` e `apps/api/test/purchases.e2e-spec.ts`). Não há comportamento além do que a spec pede, e os termos seguem o glossário (compra, reserva, `HELD`, `excluded`).

## Apontamentos

Não verifiquei a fase RED, porque rodar o teste contra o código antigo exigiria alterar arquivo, o que é proibido para mim. Também não li o `docs/architecture.md` inteiro, porque isso cabe ao revisor de código.

Fica uma ressalva: os testes de CA4 disparam as duas requisições com `Promise.all` via supertest, mas não forçam que elas se intercalem no banco. Mesmo se rodassem em sequência, o resultado seria o mesmo, então o teste prova o resultado esperado e não a disputa em si. O que garante a concorrência está no código (`ON CONFLICT DO NOTHING` sobre o índice parcial), e por isso não abri apontamento.
