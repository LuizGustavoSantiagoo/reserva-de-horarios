# Parecer de Conformidade — Tarefa 6

**Veredito:** APROVADO

## Critérios verificados
| Critério (da spec) | Situação | Onde |
| --- | --- | --- |
| CA7: `GET /purchases/:id` responde `200` com `{ data: { status, totalCents, slots: [{ courtId, startsAt, priceCents }] } }` | atendido | `apps/api/src/purchases/purchases.service.ts:366`, `apps/api/src/purchases/dto/purchase-status.dto.ts`, teste `apps/api/test/purchases-status.e2e-spec.ts:139` (`toEqual` exato, PENDING e CONFIRMED) |
| Definições + RN06: sem e-mail, telefone nem dados do pagamento | atendido | `select` explícito em `purchases.service.ts:368-377`. O `toEqual` exato do teste barra qualquer campo a mais |
| Definições: o GET "só lê, não muda nada" | atendido | o teste compara o snapshot (compra, reservas, pagamento e eventos) de antes e de depois, em `purchases-status.e2e-spec.ts:145,163` |
| Rotas públicas (`@Public()`) | atendido | `purchases.controller.ts:131,159`. O `swagger.e2e-spec.ts` confere `security` indefinido nas duas rotas |
| CA7: `POST /purchases/:id/cancel-code` com a compra `CONFIRMED` → `200` com `{ data: { cancelCode } }`, e a cópia é apagada | atendido | `purchases.service.ts:395-412`. O teste em `purchases-status.e2e-spec.ts:169` confere as chaves de `data`, o hash contra `cancelCodeHash`, `cancelCodePending` nulo depois do pedido e o hash preservado |
| CA7: "só uma resposta recebe o código, mesmo com pedidos simultâneos" | atendido | `updateMany` com `cancelCodePending: { not: null }` e checagem de `count`, em `purchases.service.ts:404-409`. No Postgres, o segundo `UPDATE` espera a trava da linha e reavalia o filtro, o que dá `count 0` e `410`. Teste com `Promise.all` em `purchases-status.e2e-spec.ts:202` → `[200, 410]` |
| CA7: com a cópia já entregue → `410` "O código de cancelamento já foi entregue." | atendido | `purchases.service.ts:59,409`. Teste em `:184` confere o corpo exato e que nada mudou |
| CA7: compra em outro status → `409` "Esta compra ainda não foi confirmada." | atendido | `purchases.service.ts:58,402-403`. Teste em `:219` usa a compra `PENDING`, que é o caso pedido pela tarefa |
| CA7: id inexistente → `404` "compra não encontrada"; id que não é UUID → `400` apontando o campo | atendido para as duas rotas desta tarefa | `PurchaseIdParamDto` foi reaproveitado. Teste em `:251,267`, com `fields` igual a `['id']`. A rota `/confirm` fica para a Tarefa 7 |
| Plano: as rotas que entregam o código respondem com `Cache-Control: no-store` | atendido | `purchases.controller.ts:162`, verificado no teste `:178` |
| Glossário e nomes do plano (`PurchaseStatusDto`, `CancelCodeDto`, `cancelCodePending`, `cancelCodeHash`) | atendido | estão iguais ao plano, linhas 10 e 85-92 |
| Escopo: nada além do pedido | atendido | o diff tem só os 5 arquivos previstos e mais as asserções de documentação em `apps/api/test/swagger.e2e-spec.ts`, que acompanham as rotas novas. Não tem `/confirm` nem mudança de front |

Testes que rodei:
- `npm run lint`: limpo.
- `npm test`: 22 arquivos, 153 testes passaram.
- `flock ... npm run test:e2e`: 14 arquivos, 229 testes passaram, incluindo `purchases-status.e2e-spec.ts`. Os `ERROR` no log saem de testes de 502 de outras suítes e são esperados.

## Apontamentos

O que não verifiquei: a fase RED do TDD ("Falha: as rotas não existem"). Ela não deixa rastro num diff que ainda não foi commitado. O caso de `409` com uma compra `HELD`, `EXPIRED` ou `CANCELLED` também não tem teste, mas a tarefa só pede `PENDING`.
