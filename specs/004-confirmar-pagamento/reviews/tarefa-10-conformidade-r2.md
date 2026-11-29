# Parecer de Conformidade — Tarefa 10

**Veredito:** APROVADO

A Tarefa 10 atende a spec. A correção da rodada 1 foi feita e tem teste. Não encontrei apontamento.

Passo 1: li a spec e separei os critérios da tarefa (CA8, CA9 e o lado da tela de CA10, CA11, CA13, CA14, além do abandono "a conexão cai durante a espera"). Passo 2: li o diff contra `78396c1` (8 arquivos de `apps/web`) e os pareceres e decisões da r1. Passo 3: rodei lint, type-check e os testes unitários. Passaram 23 arquivos e 242 testes (eram 241 na r1, o novo é o teste da correção). O `git status` ficou igual antes e depois do lint com `--fix`, então ele não alterou nenhum arquivo. Passo 4: julguei cada critério, na tabela abaixo.

## Critérios verificados
| Critério (da spec) | Situação | Onde |
| --- | --- | --- |
| CA8: mostra desde o início a mensagem "Se a confirmação estiver demorando, use o botão para conferir." e o botão **Conferir pagamento** | atendido | `apps/web/src/features/reserva/components/PagamentoEspera.vue:104-126`; `PagamentoEspera.spec.ts:61` |
| CA8: consulta a cada 5 s | atendido | `PagamentoEspera.vue:13,32-35`; `PagamentoEspera.spec.ts:71` |
| CA8: para em `CONFIRMED` e ao sair da tela | atendido | `PagamentoEspera.vue:38,62-63,93-96`; `PagamentoEspera.spec.ts:82,94` |
| CA8, correção r1: só existe uma cadeia de consulta e nada consulta depois de sair da tela | atendido | `PagamentoEspera.vue:32-35` (`schedule()` limpa o timer anterior), `:38` (`poll()` não roda depois de `done`); `PagamentoEspera.spec.ts:104-123` |
| CA8: uma falha mostra "Sem conexão, tentando de novo…", continua tentando e o aviso some quando a consulta volta | atendido | `PagamentoEspera.vue:41,47-51,109-111`; `PagamentoEspera.spec.ts:125` |
| CA9: em `CONFIRMED` pela consulta, busca o código no `cancel-code` | atendido | `PagamentoEspera.vue:43-44,56-64`; `PagamentoEspera.spec.ts:82` |
| CA9: em `CONFIRMED` pelo botão, usa o código do `confirm` | atendido | `PagamentoEspera.vue:81`; `PagamentoEspera.spec.ts:197` |
| CA9: mostra os horários, o código, o **Copiar** (com o clipboard dublado nos testes) e o aviso de que o código não será mostrado de novo | atendido | `apps/web/src/features/reserva/components/CompraConfirmada.vue:36-63`; `CompraConfirmada.spec.ts` |
| Tarefa: um `410` do `cancel-code` não quebra a tela | atendido | `apps/web/src/features/reserva/services/reserva.service.ts` (`getCancelCode` devolve `undefined`); `CompraConfirmada.vue:65-67`; `PagamentoEspera.spec.ts:221` |
| Abandono: a conexão cai com a compra já confirmada, o código continua guardado e a tela pede de novo | atendido | `PagamentoEspera.vue:65-68`; `PagamentoEspera.spec.ts:138` |
| CA10 (tela): com `PENDING`, mostra "O pagamento ainda não foi identificado." e fica na espera | atendido | `PagamentoEspera.vue:82`; `PagamentoEspera.spec.ts:154` |
| CA11 (tela): `CONFIRMED` sem código não é tratado como erro, a tela busca o código e não pede duas vezes | atendido | `PagamentoEspera.vue:29,43,57`; `PagamentoEspera.spec.ts:210,232,247` |
| CA13 e CA14 (tela): `502` e `429` mostram a mensagem e a tela fica na espera | atendido | `PagamentoEspera.vue:83-85`; `PagamentoEspera.spec.ts:170-183` |
| RN06: a compra sai da memória ao confirmar | atendido | `apps/web/src/features/reserva/pages/ReservaPage.vue` (`onConfirmed`) |

**Sobre a correção da r1.** O teste `PagamentoEspera.spec.ts:104` reproduz a sequência do apontamento:
- uma consulta fica em curso;
- o usuário clica em **Conferir**, a resposta vem `CONFIRMED` sem código, e o `cancel-code` falha por rede;
- em seguida a consulta que estava em curso também falha.

Com o código antigo, o `advance(5000)` dispararia T2 e T3, e o `getPurchaseStatus` seria chamado 3 vezes em vez de 2. Já o `toHaveBeenCalledTimes(2)` depois do `unmount` confirma que nada consulta ao sair da tela. A asserção prova o que o teste diz provar.

## Apontamentos

Nenhum.

Não verifiquei: os testes e2e da API não rodaram, porque não estavam no despacho. Não abri a tela no navegador. Continua valendo a observação da r1: uma compra que vire `EXPIRED` ou `CANCELLED` durante a espera faz a tela consultar sem parar. A spec deixa isso fora de escopo, para a US04 (#5).
