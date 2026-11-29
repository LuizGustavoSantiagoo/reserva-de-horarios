# Parecer de Conformidade — Tarefa 1

**Veredito:** APROVADO

A Tarefa 1 atende ao CA15 e não encontrei nenhum apontamento bloqueante. Os testes passam: 101 de unidade na API, 145 e2e na API e 168 de unidade no web.

## Critérios verificados
| Critério (da spec) | Situação | Onde |
| --- | --- | --- |
| CA15: com reserva `CONFIRMED`, a grade traz `reservedBy` com a parte do e-mail antes do @ | atendido | `apps/api/src/slots/slots.service.ts:106-108`, `apps/api/src/slots/email-local-part.ts:2-3`, `apps/api/src/slots/dto/slot-grid.dto.ts:24-29` |
| CA15: nunca o e-mail inteiro nem o telefone | atendido | `apps/api/test/slots.e2e-spec.ts:467-484`: o corpo da resposta não pode conter `@`, `x.com`, os telefones nem o e-mail de reservas que não estão confirmadas (`pedro`, `bruno`). `purchases.service.ts:41` continua sem ler o telefone (o spec unitário confere o `select`) |
| CA15: o e2e monta a reserva `CONFIRMED` no banco e espera `reservedBy` sem @ | atendido | `apps/api/test/slots.e2e-spec.ts:347-354`, `:418-430` (`reservedBy: 'maria.silva'`, presente só no horário reservado) |
| CA15: a tela mostra "Reservado" e, embaixo, esse texto | atendido | `apps/web/src/features/grade/components/SlotItem.vue:13`, `:72-78`; `SlotItem.spec.ts:37-52` confere os dois elementos (`slot-status` = "Reservado", `slot-reserved-by` = "joao.silva") |
| A tarefa promete `email-local-part.spec.ts` (`joao.silva@x.com` → `joao.silva`) | atendido | `apps/api/src/slots/email-local-part.spec.ts:4-6` |
| A tarefa promete schema e migration, e a saída de `first-name.ts` | atendido | `apps/api/prisma/schema.prisma:65`; `migrations/20261127211608_purchase_customer_email/migration.sql:2` (`RENAME COLUMN`, sem perder dado); `first-name.ts` e o spec dele foram removidos |
| Glossário do `docs/architecture.md` (`Purchase.customerEmail`) | atendido | `docs/architecture.md:400`, `:406`, `:461` batem com `schema.prisma` e `purchases.service.ts:16` |

Também procurei nomes antigos pelo projeto: não sobrou nenhum `firstName`, `customerName` nem `first-name`. A única ocorrência de `customerName` está na migration antiga, que é histórico. Não há escopo a mais: a única mudança fora da troca de campo é o rótulo "Reservado" com R maiúsculo, que é o texto que a própria spec pede.

## Apontamentos

## Notas
- **E2e com banco compartilhado:** as duas primeiras rodadas de `npm run test:e2e` deram 39 e depois 7 falhas por causa de outro `vitest` e2e rodando ao mesmo tempo no mesmo banco. Eram erros de chave única em `AdminUser_email_key` e de FK em `Court_arenaId_fkey`, em arquivos que não são desta tarefa, como `users` e `courts-admin`. Esperei esse processo terminar, rodei de novo sozinho e passaram os 145. Se o outro revisor rodar e2e em paralelo, o resultado dele pode vir contaminado da mesma forma.
- **O que não conferi:** se o layout "embaixo" bate visualmente com o protótipo. Conferi só que são dois parágrafos separados, na ordem certa.
- **Risco, que não bloqueia:** o `v-if="item.reservedBy"` em `SlotItem.vue:76` não confere o status. Quem garante que o texto só aparece em `RESERVED` é a API, e isso está coberto no e2e.

Nenhum arquivo foi alterado; usei o shell só para `git diff`, buscas e testes.
