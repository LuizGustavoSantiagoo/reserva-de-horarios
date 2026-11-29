# Parecer de Conformidade — Tarefa 10

**Veredito:** APROVADO

A Tarefa 10 atende a spec e não encontrei nada para reprovar. Lint, type-check e testes unitários do `apps/web` passaram: 23 arquivos e 241 testes. Depois do lint com `--fix`, o `git status` não mostra nenhuma alteração fora do que já estava no stage.

## Critérios verificados
| Critério (da spec) | Situação | Onde |
| --- | --- | --- |
| CA8: desde o início, a mensagem "Se a confirmação estiver demorando, use o botão para conferir." e o botão **Conferir pagamento** | atendido | `apps/web/src/features/reserva/components/PagamentoEspera.vue:101-125`; testes em `PagamentoEspera.spec.ts:60` e `ReservaPage.spec.ts` ("com o Pix na tela...") |
| CA8: consulta a cada 5 s, com `setTimeout` encadeado como no plano | atendido | `PagamentoEspera.vue:13,31-49`; teste em `PagamentoEspera.spec.ts:70` (4999 ms sem chamada, 5000 ms com chamada, depois 2 chamadas) |
| CA8: para em `CONFIRMED` e ao sair da tela | atendido | `PagamentoEspera.vue:40-42,57-60,90-93`; testes em `PagamentoEspera.spec.ts:81,93` |
| CA8: falha mostra "Sem conexão, tentando de novo…", continua tentando e o aviso some quando volta | atendido | `PagamentoEspera.vue:37,45-47,106-108`; teste em `PagamentoEspera.spec.ts:103` |
| CA9: em `CONFIRMED` pela consulta, busca o código no `cancel-code` | atendido | `PagamentoEspera.vue:53-69`; testes em `PagamentoEspera.spec.ts:81` e `ReservaPage.spec.ts` ("em CONFIRMED pela consulta...") |
| CA9: em `CONFIRMED` pelo botão, usa o `cancelCode` do `confirm` e não chama o `cancel-code` | atendido | `PagamentoEspera.vue:79-80`; teste em `PagamentoEspera.spec.ts:174` |
| CA9: a confirmação mostra os horários, o código, o botão **Copiar** (clipboard dublado) e o aviso "não será mostrado de novo" | atendido | `apps/web/src/features/reserva/components/CompraConfirmada.vue:37-63`; testes em `CompraConfirmada.spec.ts:22-48` |
| CA9: um `410` do `cancel-code` não quebra a tela | atendido | `apps/web/src/features/reserva/services/reserva.service.ts:126` devolve `undefined`; `CompraConfirmada.vue:64` mostra a confirmação sem o código; testes nos três specs |
| Abandono, conexão cai já com a compra confirmada: o código fica guardado e a tela pede de novo ao voltar | atendido | `PagamentoEspera.vue:62-66`; teste em `PagamentoEspera.spec.ts:117` |
| CA10 (tela): com `PENDING`, "O pagamento ainda não foi identificado." e continua na espera | atendido | `PagamentoEspera.vue:81`; teste em `PagamentoEspera.spec.ts:134` |
| CA11 (tela): `CONFIRMED` sem código não é tratado como erro, a tela busca o código e não faz o pedido duas vezes | atendido | `PagamentoEspera.vue:28,39,55`; testes em `PagamentoEspera.spec.ts:186,209,225` |
| CA13 (tela): o `502` mostra a mensagem da API e a tela continua na espera | atendido | `reserva.service.ts:86-91` e `PagamentoEspera.vue:84`; testes em `PagamentoEspera.spec.ts:150` e `reserva.service.spec.ts` |
| CA14 (tela): o `429` mostra a mensagem e a tela continua na espera | atendido | mesmo caminho e mesmos testes do CA13 |
| RN06: a tela não guarda dado de quem pagou e a compra sai da memória ao confirmar | atendido | `ReservaPage.vue` `onConfirmed`; teste em `ReservaPage.spec.ts` (`usePurchase().purchase.value` fica `undefined`) |

## Apontamentos

Nenhum apontamento.

Algumas mensagens e comportamentos da tela não estão escritos na spec. Avaliei cada um e não considerei escopo inflado, porque todos servem a critérios da tarefa:
- "Copiado" e "Não foi possível copiar. Selecione o código e copie." completam o botão **Copiar** do CA9.
- O botão desabilitado com "Conferindo…" evita mandar duas conferências ao mesmo tempo (CA11).
- O texto mostrado no caso do `410` atende ao "não quebra a tela" da tarefa.

Esses pontos ficam para a triagem do usuário, se ele quiser.

Não rodei os testes e2e da API, como o despacho pediu. A verificação dos critérios veio do diff e dos testes unitários, sem abrir a tela no navegador. Uma compra que vire `EXPIRED` ou `CANCELLED` durante a espera faz a tela continuar consultando para sempre. Isso fica para a US04 (#5), que está fora do escopo da spec.
