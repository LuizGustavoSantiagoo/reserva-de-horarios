# Parecer de Conformidade — Tarefa 01 (bug #35, commit 41fb490, rodada 2)

**Veredito:** APROVADO

Como revisei: passo 1, li `.agents/agents/revisor-conformidade.md` -> passo 2, li o meu parecer da rodada 1 (`tarefa-01-conformidade-r1.md`) e a triagem (`tarefa-01-decisoes-r1.md`) -> passo 3, li o diff inteiro de `git show 41fb490` (9 arquivos: 6 de código e documentação, 3 de pareceres e decisões) -> passo 4, conferi no SDK instalado que `MPNotFoundError` preenche `status` a partir do corpo -> passo 5, rodei `npx vitest run` em `apps/api` -> passo 6, comparei cada correção aceita com o que a decisão descreve. Não alterei nenhum arquivo. Os apontamentos recusados (C1, K1, K2, K6) não foram reabertos.

## Testes
- **Unitários** (`npx vitest run` em `apps/api`): 23 arquivos, 177 testes, todos passam.
- **E2e:** não rodei, como o despacho pediu. A suíte inteira (246/246) consta como verde em `tarefa-01-decisoes-r1.md`. O único arquivo e2e que o commit muda é `test/webhooks.e2e-spec.ts`, e a mudança é só no comentário.

## Critérios verificados
| Critério | Situação | Onde |
| --- | --- | --- |
| C2 (aceito): renomear o teste para "monta o aviso de tipo order" | atendido | `apps/api/scripts/payment-simulation.spec.ts:81` |
| C2 (aceito): o JSDoc do `notify()` no e2e passa a dizer `order` | atendido | `apps/api/test/webhooks.e2e-spec.ts:150` |
| C2 (aceito): o aviso simulado usa `action: 'order.processed'`, no script e no teste | atendido. Script e asserção mudaram juntos, e o teste continua passando | `apps/api/scripts/payment-simulation.ts:80`; `payment-simulation.spec.ts:92` |
| K3 (aceito): o teste do 404 rejeita com `new MPNotFoundError({ status: 404, ... })` | atendido. O construtor do SDK copia `body.status` para `this.status`, então o ramo `status === 404` do gateway continua sendo testado de verdade | `apps/api/src/payments/mercado-pago.gateway.spec.ts:2, 238-240`; `mercado-pago.gateway.ts:96` |
| K4 (aceito): o cabeçalho do `architecture.md` passa a dizer 1.17.0 e 2026-12-06 | atendido, igual à linha do histórico | `docs/architecture.md:4-5` e `:602` |
| K5 (aceito): trocar `'TEST-token'` por `'APP_USR-token'` | atendido | `apps/api/src/payments/payments.module.spec.ts:26` |
| Nenhum critério da Issue #35 e das specs 003/004 quebrou | atendido. O commit não muda nenhum código de produção. A troca de `action` está só no script `pix:pagar`, e nenhum código lê `action` | diff de `41fb490` |
| Sem escopo novo além das correções aceitas | atendido. As únicas outras mudanças são os três arquivos de revisão e triagem em `specs/35-pix-orders-api/reviews/` | diff de `41fb490` |
| Nada sobrou com `payment` onde deveria estar `order` | atendido. Uma busca por `payment.updated` e "tipo payment" em `apps/api` não encontrou nada | `apps/api` |

## Apontamentos

Não deixei de verificar nada que esta rodada pedia. O que já estava em aberto continua igual: o formato real do aviso `order` (minúsculas no manifesto e `id` no corpo) só se confirma com um aviso real no sandbox depois do merge, como diz a decisão K1/K2.
