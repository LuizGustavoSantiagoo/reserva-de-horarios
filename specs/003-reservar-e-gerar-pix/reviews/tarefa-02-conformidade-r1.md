# Parecer de Conformidade — Tarefa 2

**Veredito:** APROVADO

## Critérios verificados
| Critério (da spec) | Situação | Onde |
| --- | --- | --- |
| Rotas públicas: `POST /purchases` com `@Public()` (RN05) | atendido | `apps/api/src/purchases/purchases.controller.ts:20`. O e2e faz o POST sem token e recebe `201`, e o `AuthGuard` é global (`app.module.ts:39`) |
| CA1: `201` com `{ data: { id, holdExpiresAt, totalCents, slots:[{courtId,startsAt,priceCents}], excluded: [] } }` | atendido | `purchases.service.ts` (`create`), `dto/purchase.dto.ts`. O e2e `purchases.e2e-spec.ts` compara o corpo inteiro com `toEqual` |
| CA1: horários de quadras e dias diferentes | atendido | O e2e usa a quadra 1 no domingo às 8h e a quadra 2 na segunda às 14h |
| CA1: compra `HELD` e uma reserva `HELD` por horário | atendido | O service cria a `Purchase` e faz `createMany` na mesma transação. O e2e confere os dois no banco |
| CA1: cada reserva com o preço da agenda daquele horário | atendido | `schedules.service.ts` (`findPriceCents`). O e2e tem faixas de preços diferentes (8000, 9500, 12000), e o segundo teste prova que o preço segue a faixa em que o horário cai |
| CA1: `holdExpiresAt` = agora + 3 min (RN16) | atendido | `HOLD_MS` no service. O e2e fixa o `CLOCK` em `09:00Z` e espera `09:03Z` tanto na resposta quanto no banco |
| CA1: horários aparecem `HELD` na grade | atendido | O e2e lê `GET /courts/:id/slots` e espera `HELD` no horário reservado e `FREE` no vizinho |
| "O valor nunca vem da tela": `totalCents` ou outro campo não declarado dá `400` | atendido | O pipe global usa `whitelist` + `forbidNonWhitelisted` (`common/validation.pipe.ts:28-29`). O e2e cobre `totalCents` na raiz e `priceCents` dentro do horário |
| CA6: sem `slots`, lista vazia, horário repetido, `courtId` que não é UUID, `startsAt` que não é data, campo não declarado: `400` com `fields` e nada gravado | atendido | `dto/create-purchase.dto.ts`. O e2e (`it.each`, 7 casos) confere o formato único de erro, o campo exato em `fields` e as contagens zeradas de `purchase` e `reservation` |
| CA6: horário repetido | atendido | O `slotKey` compara pelo instante, então `Z` e `-03:00` valem como o mesmo horário, e o e2e cobre exatamente esse caso |
| Glossário (`Purchase`, `Reservation`, `ScheduleRule`, `priceCents`, `holdExpiresAt`, `customerEmail`, `HELD`) | atendido | Sem divergência com `docs/architecture.md` §5.1 |
| CA2, CA3, CA4, CA5, CA7+ | fora desta tarefa | Ficam para as Tarefas 3 a 10 |

## Apontamentos

(nenhum)

## Notas (não bloqueantes, sem pedido de correção)
- Por enquanto, um horário fora da agenda cai em `throw new Error(...)` e a API responde `500` (`purchases.service.ts`, no `create`). Isso está marcado com `// TODO #3` para a Tarefa 4 (CA5), que vai trocar por `409`.
- O `createMany` ainda não usa `skipDuplicates`. Um horário já ocupado derruba a transação com erro e `excluded` é sempre `[]`. É o ponto de partida que o plano previu para a Tarefa 3 ("Falha: hoje o conflito derruba a transação inteira").

## Testes
Rodei tudo:
- **lint:** limpo.
- **unitários:** 101 de 101 passando.
- **e2e (com a trava `flock`):** 154 de 154 passando, em 11 arquivos.

Arquivo principal da revisão: `/home/santiago/Documentos/dev/faculdade/reserva-de-horarios/apps/api/test/purchases.e2e-spec.ts`.

Não olhei o `SchedulesService` com mais de uma faixa sobreposta no mesmo dia: o `findFirst` pega qualquer uma. O CA5 e o revisor de código cobrem esse ponto melhor. Também não chequei estilo, que é trabalho do revisor de código.
