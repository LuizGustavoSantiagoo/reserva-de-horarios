# Parecer de Código — Tarefa 5 (rodada 2)

**Veredito:** APROVADO

Como revisei:
1. Li `/home/santiago/Documentos/dev/faculdade/reserva-de-horarios/docs/architecture.md` e o parecer e as decisões da rodada 1.
2. Li o diff inteiro de `git diff 107383bfce68347fb7bde597e1e74a4f194f7430 -- . ':!specs'` (11 arquivos, +302/-5). Ele mexe em `.env.example`, `package.json` e no lock, `app.module.ts`, `config/env.validation.ts` e o spec dele, `purchases/expiration.service.ts`, `purchases/purchases.module.ts`, `test/expiration.e2e-spec.ts`, `vitest.config.e2e.ts` e `docs/architecture.md`.
3. Rodei os testes:
   - `npm run lint` passou, sem nenhum aviso.
   - `npm test` passou: 116 testes em 17 arquivos.
   - `npm run test:e2e`, rodado com o `flock`, passou: 169 testes em 12 arquivos.

## O apontamento da rodada 1 foi resolvido

O `process.env.NODE_ENV` saiu do `AppModule`. A correção ficou assim:

- **`/home/santiago/Documentos/dev/faculdade/reserva-de-horarios/apps/api/src/app.module.ts:24-31`**: o módulo usa `ScheduleModule.forRootAsync({ inject: [ConfigService], useFactory })` e lê `EXPIRACAO_CRON_ATIVO` com `config.get(..., { infer: true })`. Conferi no `@nestjs/config` instalado que o `get` devolve primeiro o valor que o `validateEnv` gerou. O que chega ao `cronJobs` é o booleano, não a string `'false'`, que seria truthy. O e2e confirma isso: `SchedulerRegistry.getCronJobs().size === 0`. A opção `cronJobs?: boolean` e o `forRootAsync` existem nos `.d.ts` da versão instalada.
- **`/home/santiago/Documentos/dev/faculdade/reserva-de-horarios/apps/api/src/config/env.validation.ts:43-56`**: o valor é validado no boot. Se a variável não vier, o cron fica ligado. Qualquer valor diferente de `true` ou `false` derruba a API na subida, com a mensagem citando a variável. Os unitários cobrem os três casos, inclusive `''` e `'False'`.
- **Documentação**: a variável entrou na lista do §2.1, item 11 do `architecture.md` e no `.env.example`. Ela só é desligada no `vitest.config.e2e.ts` (`env: { EXPIRACAO_CRON_ATIVO: 'false' }`).
- **`process.env` fora do lugar**: não sobrou nenhum `process.env` novo em `src/`. O único que resta é o `main.ts:16`, que já existia antes deste diff (veja as observações).

A correção não criou problema novo. O padrão (ausente = ligado) é o lado seguro, porque este cron é o único caminho de expiração (§2.1, item 9). A camada também está certa: o `ExpirationService` mora em `purchases/` e só acessa o banco pelo `PrismaService`, dentro de `$transaction`.

## Apontamentos (bloqueiam)

Nenhum.

## Sugestões (não bloqueiam)

- **Repetida da rodada 1: nenhum teste prova que o cron fica ligado fora dos e2e.** Se alguém apagar o `@Cron('* * * * *')` em `/home/santiago/Documentos/dev/faculdade/reserva-de-horarios/apps/api/src/purchases/expiration.service.ts:20`, a suíte continua verde e a expiração para em produção. O unitário do `validateEnv` só prova que o padrão é `true`, não que o job é registrado. Um unitário pequeno resolveria, conferindo a metadata de cron do método ou o `SchedulerRegistry` com `cronJobs: true`. O plano previa `expiration.service.ts (+ spec)`, e esse spec não existe.
- **Histórico do `architecture.md` (§7)**: a variável nova não ganhou linha nem versão. A tabela é o rastro das mudanças de regra estrutural, então vale uma linha (ou uma menção na 1.13.0) registrando `EXPIRACAO_CRON_ATIVO`.

## Observações fora do escopo deste diff

- `/home/santiago/Documentos/dev/faculdade/reserva-de-horarios/apps/api/src/main.ts:16` lê `process.env.PORT` direto, o que viola o §2.1, item 11. Isso já existia antes deste diff e pode virar uma Issue de manutenção, como já foi dito na rodada 1.

Não verifiquei a conformidade com o CA7 da spec, que é trabalho do outro revisor. Também não testei o cron ligado de verdade, com a API rodando e um minuto passando: o lado ligado só está provado pela leitura do código e pelo unitário do padrão.
