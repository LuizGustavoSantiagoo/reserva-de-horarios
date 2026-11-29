# Parecer de Conformidade — Tarefa 4 (rodada 2)

**Veredito:** APROVADO

O CA5 está implementado e coberto por testes, e a correção da rodada 1 entrou sem mudar comportamento. Não há apontamentos.

## Critérios verificados
| Critério (da spec) | Situação | Onde |
| --- | --- | --- |
| CA5: horário **bloqueado** → `409` "O horário <data e hora> da quadra <nome> não pode ser reservado." | atendido | `apps/api/src/purchases/purchases.service.ts` (`priceSlot`, via `blocks.listBlockedStarts`); unitário "horário bloqueado" em `purchases.service.spec.ts`; e2e "bloqueado → 409" em `apps/api/test/purchases.e2e-spec.ts` |
| CA5: horário **já iniciado** → `409` | atendido | `purchases.service.ts` (`instant > now`, com o `CLOCK` injetado); no unitário e no e2e o horário começa agora e está dentro da agenda, então a recusa vem só do "já iniciado" |
| CA5: quadra **inativa** → `409` com o nome da quadra | atendido | `purchases.service.ts` (`court.isActive`); unitário e e2e "quadra inativa → 409 com o nome dela" |
| CA5: quadra **inexistente** → `404` "quadra não encontrada" | atendido | `purchases.service.ts` (`NotFoundException(COURT_NOT_FOUND)`); `findById` em `apps/api/src/courts/courts.service.ts:49`; unitário e e2e "quadra inexistente → 404" |
| CA5: horário **fora da agenda** → `409` | atendido | `purchases.service.ts` (`findPriceCents` devolve `null`); e2e com 11h de domingo, entre as faixas da agenda; início fora da hora cheia (08:30) também é recusado, como o plano pede |
| CA5: **nenhuma** compra gravada, nem com os outros horários | atendido | toda a validação roda antes do `$transaction`; cada caso de teste pede junto um horário válido; o unitário confere que `$transaction` não foi chamado, e o e2e confere `purchase.count() === 0` e `reservation.count() === 0` |
| Formato de erro (`statusCode`, `error`, `message`, `path`, `timestamp`) | atendido | `expectNothingSaved` no e2e compara o corpo inteiro (sem `timestamp`) |
| Correção da r1: Swagger de `POST /purchases` documenta o 404 e o 409 (CA5 e CA3) | atendido | `apps/api/src/purchases/purchases.controller.ts:40-49`: as descrições trazem os textos literais da spec ("quadra não encontrada", a mensagem do CA5 e a do CA3); teste em `apps/api/test/swagger.e2e-spec.ts:162-169` (rota pública e respostas 201, 400, 404 e 409) |
| Testes rodam | atendido | `npm run lint` sem erros; `npm test`: 17 arquivos, 108 testes passando; `npm run test:e2e` com a trava `flock`: 11 arquivos, 167 testes passando (1 a mais que na r1, o do Swagger) |

## Apontamentos

Nenhum.

Observações, sem reprovação:
- O teste do Swagger confere só que os códigos 404 e 409 aparecem, não o texto das descrições. Para o apontamento aceito, que pedia que essas respostas estivessem documentadas, isso basta. Os textos foram conferidos à mão contra a spec.
- `courts.service.ts` e `purchases.module.ts` não estão na lista de arquivos da tarefa, mas o plano prevê os dois. Não é escopo inflado.

Passo a passo: li o agente revisor-conformidade -> li a spec e separei o CA5 -> li os pareceres e as decisões da r1 -> rodei `git diff 3ba5b1221ba45639712a4db50725e805f3906bd5` (`--stat` e completo, sem a pasta `reviews/`) -> conferi a correção no controller e no teste do Swagger -> rodei lint, unitários e e2e (com a trava).

Não verifiquei os termos contra o glossário do `docs/architecture.md` (os nomes já existiam no código), nem estilo e organização interna, que são do revisor de código. Não alterei nenhum arquivo.
