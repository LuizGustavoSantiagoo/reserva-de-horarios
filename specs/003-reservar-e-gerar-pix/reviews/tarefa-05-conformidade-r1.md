# Parecer de Conformidade — Tarefa 5

**Veredito:** APROVADO

A Tarefa 5 atende ao CA7. O lint passa sem erros, os 108 testes unitários passam e os 169 testes e2e também (rodados com a trava).

## Critérios verificados
| Critério (da spec) | Situação | Onde |
| --- | --- | --- |
| CA7: compra `HELD` com `holdExpiresAt` vencido vira `EXPIRED`, junto com as reservas dela | atendido | `apps/api/src/purchases/expiration.service.ts:24-33`. O teste usa o caso de fronteira `holdExpiresAt == NOW` com `lte`, o que bate com "passou" e com o prazo de 3 min da RN16. |
| CA7: os horários voltam a aparecer livres na grade | atendido | `apps/api/test/expiration.e2e-spec.ts:116-131`. A rota `GET /courts/:id/slots` devolve 8h `FREE`, 9h `HELD` e 10h `HELD`. |
| CA7: rodar de novo não muda nada | atendido | `apps/api/test/expiration.e2e-spec.ts:133-134`. A segunda chamada a `expireDue()` mantém o mesmo estado. |
| CA7: compras `PENDING` não são tocadas | atendido | O `where` filtra só `status: 'HELD'` (`expiration.service.ts:26`). O teste tem uma `PENDING` com prazo vencido, e ela continua `PENDING`. |
| CA7: cron do `@nestjs/schedule` a cada minuto (arquitetura §2.1, item 9) | atendido | `@Cron('* * * * *')` em `expiration.service.ts:20`, `ScheduleModule.forRoot` em `apps/api/src/app.module.ts:23` e a dependência em `apps/api/package.json`. |
| "Assume que": `// TODO #5` no `ExpirationService` | atendido | `expiration.service.ts:19` |
| Abandono X1 (some no formulário): nada fica preso, a expiração roda sem ninguém com a tela aberta | atendido | O cron roda dentro da API, sem depender do cliente. |
| Escopo: nada fora do que a spec pede | atendido | O diff só tem o service, o registro no módulo, o `ScheduleModule` e o e2e. Não expira `PENDING` e não traz nada de checkout. |
| CA8, CA21 (recusa pelo prazo no checkout, corrida com o cron) | fora desta tarefa | Tarefas 7 e posteriores. |

## Apontamentos

(nenhum)

Duas observações que não reprovam:
- O plano previa `expiration.service.ts` "(+ spec)", mas não há teste unitário do service. Isso não fere a spec: o "Teste primeiro" da tarefa pede só o e2e, e o e2e prova o CA7 inteiro. Fica para o revisor de código ou para a triagem decidir se o plano deve ser seguido ao pé da letra.
- O cron fica desligado quando `NODE_ENV=test` (`app.module.ts:23`), e o e2e prova que nenhum job é registrado nesse ambiente. Não há teste que prove que o job é registrado fora de `test`; isso depende do decorator e da opção `cronJobs`.

Não verifiquei:
- Se o teste falhou antes de existir o código (a fase RED do TDD): só olhei o estado final.
- O comportamento do cron num ambiente real fora de `test`.
