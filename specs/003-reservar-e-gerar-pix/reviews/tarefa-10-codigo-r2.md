# Parecer de Código — Tarefa 10 (rodada 2)

**Veredito:** APONTAMENTOS

O que fiz, em ordem: li `.agents/agents/revisor-codigo.md`, depois o `docs/architecture.md` (§2, §2.1 item 11, §3, §4), os pareceres e as decisões da rodada 1 e o diff inteiro (`git diff 4460f9f… -- . ':!specs'`: 7 arquivos, +686/−12). Para confirmar o que vi no diff, li também `playwright.config.ts`, `e2e/tsconfig.json`, `tsconfig*.json`, `SlotItem.vue`, `GradePage.vue` e `grade.service.ts`. Depois rodei `lint`, `type-check` e `test:unit -- --run`. Os três passaram: 21 arquivos e 208 testes. Medi o hash do diff e do `git status --porcelain` antes e depois, e os dois ficaram iguais (`d1e1c4a6…` e `af99bc6f…`), então o `--fix` não mexeu em nada.

**Os aceitos da rodada 1 foram resolvidos?**
- **Apontamento 3 (código): sim.** Em `apps/web/e2e/reserva.spec.ts:72-75`, o `apiData` agora lança erro quando `!response.ok()`. Em `:106`, o `.then(apiData<Court[]>, () => undefined)` só troca por `undefined` a rejeição do próprio `get`, ou seja, a falha de conexão. O erro lançado dentro do `apiData` não cai no segundo argumento do mesmo `then` e faz o teste falhar. As chamadas dentro de `findFreeSlot` (`:90-97`) também falham em vez de pular. A correção não trouxe problema novo.
- **Apontamento 1 (conformidade): sim.** O E2E (`:127-133`) agora envia e-mail e telefone inválidos, confere a mensagem de cada campo pela descrição acessível e confere que a página continua em `/reserva`. Só depois envia os dados válidos.
- **Apontamento 2 (recusado):** não voltei a tratar dele.

## Apontamentos (bloqueiam)

1. **O E2E disputa o mesmo horário nos três navegadores e falha em dois deles** (`apps/web/e2e/reserva.spec.ts:113-121`)
   ```ts
   const free = await findFreeSlot(request, courts ?? [])
   ...
   await page.locator('[data-test="slot-toggle"]').first().click()
   await page.locator('[data-test="reserve"]').click()
   await expect(page).toHaveURL(/\/reserva$/)
   ```
   - **Regra violada:** um teste que falha sozinho quando é rodado do jeito documentado. O §2 define `npm run test:e2e` como o comando do E2E do web, e a tarefa pede o "E2E Playwright do caminho feliz com a API real".
   - **Prejuízo concreto:**
     - O `playwright.config.ts` tem três projetos (chromium, firefox, webkit). Fora do CI, `workers` fica `undefined`, ou seja, um worker por metade dos núcleos. Por isso o mesmo teste roda **ao mesmo tempo** nos três navegadores.
     - Os três chamam `findFreeSlot` antes de qualquer pré-reserva, recebem a mesma quadra e o mesmo dia e clicam no primeiro `slot-toggle`. O `SlotItem.vue:47-49` só desenha esse botão para horário `FREE`, então os três escolhem o mesmo horário.
     - O primeiro `POST /purchases` ganha. Os outros dois recebem `409`, o `GradePage.vue:216-217` mostra a mensagem e a página fica na grade. Com isso, o `toHaveURL(/\/reserva$/)` falha nesses dois navegadores.
     - Resultado: quem roda o E2E localmente com a API no ar (o único caso em que ele roda) quase sempre vê duas falhas, sem defeito no app.
     - O problema já existia na rodada 1 e a correção não o criou. Escapou do parecer da rodada 1.
   - **Saídas pequenas, a escolha é do usuário:**
     - restringir o teste a um navegador, com `test.skip(browserName !== 'chromium', …)`;
     - ou fazer cada projeto pegar um horário livre diferente, deslocando pelo índice do projeto.
   - **Ressalva:** concluí isso lendo o código e a configuração. Não rodei o Playwright, porque não subi servidores.
   - **Nota de fluxo:** este parecer é da rodada 2. Se o usuário aceitar o apontamento, pela constituição (§2) o fluxo para e escala. Não existe rodada 3.

## Sugestões (não bloqueiam)

- **Copiar em Firefox e WebKit** (`reserva.spec.ts:143-144`): o E2E espera `Copiado` nos três navegadores. O `navigator.clipboard.writeText` depende de gesto do usuário e de permissão, e isso varia entre os motores no Playwright. Se algum deles recusar, o painel mostra a mensagem de copiar à mão, que é o comportamento certo, mas o teste falha. Não consegui confirmar sem rodar. Se acontecer, o mesmo recorte por navegador do apontamento 1 resolve, ou então um `context.grantPermissions(['clipboard-write'])` onde o navegador aceitar.
- O que já foi sugerido na rodada 1 sobre o lugar do `PixPanel` em `shared/` (frase do §3), a regex do e-mail diferente do `@IsEmail` e o `404` do checkout que deixa tentar de novo continua igual. Não repito os detalhes.

## Observações fora do escopo deste diff

- **O E2E não passa pelo type-check:** o `npm run type-check` (`vue-tsc --build`) segue as referências do `tsconfig.json`: `tsconfig.node.json`, `tsconfig.app.json` e `tsconfig.vitest.json`. Nenhuma inclui `e2e/`, e o `e2e/tsconfig.json` fica fora. O Playwright só transpila, então um erro de tipo em `e2e/*.spec.ts` não aparece em lugar nenhum. A configuração é anterior a esta tarefa e serve de candidata a Issue de manutenção.
- Continua valendo o que a rodada 1 registrou: o E2E do web é sempre pulado no CI, porque não há API no job, e o §4 cita o `schema.d.ts` como fonte dos tipos, mas os services tipam à mão.

Não rodei o E2E Playwright, porque não subi API nem Vite. O apontamento 1 e a sugestão do Copiar vêm da leitura do código e não foram confirmados em execução.
