# Parecer de Conformidade — Tarefa 4

**Veredito:** APROVADO

## Critérios verificados
| Critério (da spec) | Situação | Onde |
| --- | --- | --- |
| CA5: horário **bloqueado** → `409` "O horário <data e hora> da quadra <nome> não pode ser reservado." | atendido | `apps/api/src/purchases/purchases.service.ts` (`priceSlot`, checagem com `blocks.listBlockedStarts`); unit em `purchases.service.spec.ts` ("horário bloqueado"); e2e em `apps/api/test/purchases.e2e-spec.ts` ("bloqueado → 409") |
| CA5: horário **já iniciado** → `409` | atendido | `purchases.service.ts` (`instant > now`, relógio `CLOCK`); o unit e o e2e usam início = agora, dentro da agenda, então a recusa vem só do prazo |
| CA5: quadra **inativa** → `409` com o nome da quadra | atendido | `purchases.service.ts` (`court.isActive`); unit e e2e ("quadra inativa → 409 com o nome dela") |
| CA5: quadra **inexistente** → `404` "quadra não encontrada" | atendido | `purchases.service.ts` (`NotFoundException(COURT_NOT_FOUND)`); `CourtsService.findById` em `apps/api/src/courts/courts.service.ts:49`; unit e e2e ("quadra inexistente → 404") |
| CA5: horário **fora da agenda** → `409` | atendido | `purchases.service.ts` (`findPriceCents` devolve `null`); e2e com 11h de domingo, entre as faixas; o caso de início fora da hora cheia (08:30) também é recusado, como o plano pede (plan.md:34-35) |
| CA5: **nenhuma** compra gravada, nem com os outros horários | atendido | a validação roda inteira antes do `$transaction`. Todo caso de teste manda junto um horário válido (`court2`, `MONDAY_2PM`). O unit confere `$transaction` não chamado, e o e2e confere `purchase.count() === 0` e `reservation.count() === 0`, com o corpo de erro completo no formato único |
| Formato de erro (`statusCode`, `error`, `message`, `path`, `timestamp`) | atendido | `expectNothingSaved` no e2e compara o corpo inteiro (sem `timestamp`) |
| Testes rodam | atendido | `npm run lint` sem erros; `npm test` com 17 arquivos e 108 testes passando; `npm run test:e2e` (com a trava `flock`) com 11 arquivos e 166 testes passando |

## Apontamentos

Nenhum apontamento.

Observações, sem reprovação:
- O diff mexe em dois arquivos que a tarefa não lista: `apps/api/src/courts/courts.service.ts` (ganha `findById`) e `apps/api/src/purchases/purchases.module.ts` (importa `CourtsModule` e `BlocksModule`). Os dois estão previstos no plano em plan.md:28-38, então não é escopo inflado.
- A recusa de início fora da hora cheia de São Paulo (08:30) não está escrita com essas palavras no CA5. Ela entra em "fora da agenda" (a grade é por hora cheia) e o plano a pede explicitamente.

Passo a passo do que fiz: li o agente revisor-conformidade -> li a spec e separei o CA5 -> li o trecho de validação do plano -> rodei `git diff` contra a base (`--stat` e completo) -> conferi que `listBlockedStarts`, os exports dos módulos e o fixture do e2e (agenda das quadras, `NOW`, horário válido) existem -> rodei lint, unit e e2e (com a trava).

Não verifiquei: termos contra o glossário do `docs/architecture.md` (os nomes usados já existiam no código) e estilo e organização interna (são do revisor de código). Não alterei nenhum arquivo.
