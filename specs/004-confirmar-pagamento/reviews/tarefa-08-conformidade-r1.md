# Parecer de Conformidade — Tarefa 8

**Veredito:** APROVADO

## Critérios verificados
| Critério (da spec) | Situação | Onde |
| --- | --- | --- |
| CA14: com mais de 5 conferências por minuto da mesma origem, a próxima recebe `429` | atendido | `apps/api/src/app.module.ts:37-50` (limitador `conferir`, 60 s, 5), `apps/api/src/purchases/purchases.controller.ts:211-212` (`@UseGuards(ThrottlerGuard)` + `@SkipThrottle({ login: true })`) |
| CA14: o provedor não é consultado no `429` | atendido | `apps/api/test/purchases-status.e2e-spec.ts:421-436`, com `expect(getPayment).toHaveBeenCalledTimes(5)` |
| CA14: a mensagem é "Muitas tentativas. Aguarde um minuto e tente de novo." | atendido | `app.module.ts` (`errorMessage`). O e2e confere o corpo inteiro, com `statusCode`, `error`, `message` e `path` |
| CA14: "vejo ... sem sair da espera" | fora desta tarefa | É a tela, na Tarefa 10 |
| CA14: o limite do login continua o mesmo (5 a cada 10 min) | atendido | Limitador `login` com 600 s e 5. `auth.controller.ts:30` usa `@SkipThrottle({ conferir: true })`. `test/auth.e2e-spec.ts` não mudou e passa, com a mesma mensagem de login |

## Apontamentos

## Testes rodados
Passo 1: `npm run lint` passou sem erros.
Passo 2: `npm test` passou com 22 arquivos e 153 testes.
Passo 3: `flock ... npm run test:e2e` passou com 14 arquivos e 243 testes. A saída mostra pilhas de erro no meio, mas são só log: o resultado final foi de 243 aprovados, incluindo o novo teste do CA14 e o do login.

## Observações (não bloqueiam)
- O plan.md diz que "a mensagem do `429` sai pelo nome do limitador". O código escolhe a mensagem pela `ttl`, porque o `ThrottlerLimitDetail` da v6.8 não traz o nome. Isso está registrado num comentário `shortcut:` em `app.module.ts`. O comportamento que a spec pede é o mesmo; muda só o mecanismo, então é assunto do revisor de código.
- O diff também mexe em `apps/api/test/swagger.e2e-spec.ts`, que não estava entre os arquivos previstos. A mudança só documenta e verifica o `429` da rota no Swagger. Não é escopo inflado.

Não verifiquei a documentação do `@nestjs/throttler` sobre o detalhe sem o nome do limitador; considerei verdadeiro o que diz o comentário no código.
