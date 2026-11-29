# Parecer de Código — Tarefa 10

**Veredito:** APONTAMENTOS

Como revisei: li o `docs/architecture.md` (§2, §2.1 item 11, §2.2, §3, §4), depois o diff inteiro (`git diff 4460f9f… -- . ':!specs'`, 7 arquivos, +673/−12), depois `client.ts`, `grade.service.ts`, `usePurchase.ts`, o `CheckoutDto`/`PixDto` da API e o `ci.yml` para comparar. Por último rodei os testes. `lint` e `type-check` passaram limpos, e `test:unit` deu 21 arquivos e 208 testes passando. O `lint --fix` não mudou nada: o `git status` e o tamanho do diff ficaram iguais (33177 bytes antes e depois).

## Apontamentos (bloqueiam)

1. **Endereço da API fixo no E2E** — `apps/web/e2e/reserva.spec.ts:6`
   ```ts
   const API_URL = 'http://localhost:3000'
   ```
   Regra violada: §2.1 item 11. O endereço da API é a `VITE_API_URL`, "sem endereço padrão no código". O agente revisor também reprova "URL de ambiente escrita no código".
   Prejuízo concreto: o navegador usa a `VITE_API_URL` do `.env.development`, e o helper usa a porta 3000. Se o dev mudar a porta ou apontar para outra API, as duas partes do teste falam com servidores diferentes. Aí ou o teste é pulado com "API fora do ar" mesmo com a API no ar, ou o helper acha um horário "livre" num banco e o navegador tenta reservar em outro, e o teste falha de forma intermitente. O CI já exporta `VITE_API_URL` (`ci.yml:38`). Ler `process.env.VITE_API_URL` (o `playwright.config.ts` já usa `process.env`) fecha a divergência.

2. **O helper do E2E transforma erro da API em "API fora do ar"** — `apps/web/e2e/reserva.spec.ts:24-31` (e `:46`, `:50-51` em `findFreeSlot`)
   ```ts
   return response.ok() ? ((await response.json()) as { data: T }).data : undefined
   ```
   Regra violada: tratamento de erro que engole a falha (lista de reprovação do revisor). Erro de conexão e resposta 4xx/5xx viram o mesmo `undefined`.
   Prejuízo concreto: se `GET /courts` ou `GET /courts/:id/slots` passar a responder 500 ou 400, o teste do caminho feliz não falha. Ele é pulado com um motivo falso ("API fora do ar" ou "rode o seed"). Justamente a regressão que esse E2E deveria pegar vira um "skipped" no relatório. Só o `catch` de conexão deve levar ao pulo; `!response.ok()` deve lançar o erro.

## Sugestões (não bloqueiam)

- **Lugar do `PixPanel` (`apps/web/src/shared/components/PixPanel.vue`).** O motivo citado está certo: com o painel em `features/pagamento/`, a `ReservaPage` importaria de outro domínio, e o §4 proíbe. Mas o §3 descreve `shared/` como "componentes base (botão, campo, aviso)" e põe o Pix em `pagamento/` ("Pix, espera e confirmação"). O painel é peça de domínio, não componente base, e hoje só uma tela o usa. Há três saídas coerentes:
  - (a) `features/reserva/components/`, já que tem um único uso hoje;
  - (b) `shared/`, se a espera da US03 em `pagamento/` vai reusar o painel;
  - (c) levar a exibição do Pix para uma página de `pagamento/`.

  A escolha é do usuário. Qualquer uma deve entrar nas decisões da tarefa, e a (b) deve também atualizar a frase do §3, para que documento e código digam a mesma coisa. Como o plano dizia `features/pagamento/`, o desvio também é assunto do revisor de conformidade.
- **Validação da tela (`ReservaPage.vue:28-37`).** Ela copia o `CheckoutDto` (mesmas mensagens, mesma normalização do telefone). É aceitável, porque o CA19 pede validação na tela e o §3 não admite código compartilhado entre os apps, e o comentário já avisa. Uma diferença a conhecer: a regex do e-mail aceita `a@b.c` e o `@IsEmail` recusa. Nesse caso o erro chega pelo `fields` da API, então o comportamento continua certo.
- **`404` do checkout (`reserva.service.ts:64-66`).** Vira mensagem acima do botão e deixa tentar de novo, sem fim. Numa compra que não existe, tentar de novo não resolve. É raro na prática, porque a compra vem do `usePurchase`.

## Observações fora do escopo deste diff

- **§4 contra a prática:** o §4 diz que os services devolvem dados "tipados pelo `schema.d.ts`", mas esse arquivo não é commitado e não existe no CI. Os services tipam à mão, espelhando os DTOs: já era assim no `grade.service.ts`, e o `Pix` deste diff segue o padrão. Conferi, e o `Pix` bate com o `PixDto`. Vale uma Issue de manutenção para alinhar o §4 (ou gerar os tipos no CI).
- **E2E do web nunca roda no CI:** o `ci.yml` não sobe a API para o E2E do web, então este teste sempre é pulado lá. O §2 sugere que o E2E do web roda no CI. Candidata a Issue: subir a API no job antes do Playwright.

Não rodei o E2E Playwright, porque não subi a API.
O pulo em silêncio do apontamento 2 deixa o E2E desta tarefa sem efeito no CI, onde ele é sempre pulado, e frágil quando rodado localmente.
