# Parecer de Conformidade — Tarefa 10 (rodada 2)

**Veredito:** APROVADO

Como revisei, passo a passo:
1. Li a spec (CA19, CA20 e a seção "Abandono no meio").
2. Li os pareceres e as decisões da r1. Os itens 1 e 3 foram aceitos e o item 2 foi recusado, por isso não o cobro.
3. Li o diff inteiro: 7 arquivos, +686/−12.
4. Rodei os testes.

Resultado dos testes:
- `lint` passou.
- `type-check` passou.
- `test:unit`: 21 arquivos, 208 testes, todos passando.
- O `lint --fix` não mudou nada. O `git status --short` ficou idêntico ao de antes, e o diff ficou com 33886 bytes antes e depois.
- Playwright (chromium) sem a API: `1 skipped`. O motivo registrado é "API fora do ar em http://localhost:3000: este teste precisa da API real (no CI do web ela não sobe)."

## Critérios verificados
| Critério (da spec) | Situação | Onde |
| --- | --- | --- |
| CA19: e-mail ou telefone inválido mostra o erro no campo, vindo da validação da tela | atendido | `apps/web/src/features/reserva/pages/ReservaPage.vue:28-37`. Specs de componente em `ReservaPage.spec.ts` (e-mail inválido, em branco ou com mais de 254 caracteres; telefone sem 10 ou 11 dígitos; a API não é chamada) |
| CA19: erro vindo do `fields` da API aparece no campo | atendido | `apps/web/src/features/reserva/services/reserva.service.ts:50-60` e `ReservaPage.vue:57-60`. Specs em `reserva.service.spec.ts` (400) e `ReservaPage.spec.ts` ("o erro de campo do fields da API…") |
| CA19: continuo na tela | atendido | Os specs conferem que a rota continua `reserva` |
| CA19 no E2E (correção 1 da r1) | atendido | `apps/web/e2e/reserva.spec.ts:74-80`. O teste envia `sem-arroba` e `1234`, confere a mensagem de cada campo com `toHaveAccessibleDescription` (pelo `aria-describedby`) e confirma que a URL continua `/reserva`. Só depois envia os dados válidos. O título do teste agora corresponde ao que ele prova. |
| CA20: **Gerar Pix** fica desabilitado durante a requisição e não envia duas vezes | atendido | `ReservaPage.vue:49` (guarda no `submit`) e `:226` (`:disabled`). O spec dispara um segundo submit e confere que o `checkout` foi chamado uma vez só |
| CA20: com a resposta, aparecem o QR, o copia e cola, o **Copiar**, o total e a validade de 15 min | atendido | `apps/web/src/shared/components/PixPanel.vue`. Em `PixPanel.spec.ts` o clipboard é dublado com `vi.stubGlobal` e o spec cobre também a falha ao copiar. O `ReservaPage.spec.ts` cobre o painel montado na página. O E2E cobre `reserva.spec.ts:82-88` |
| CA20 + CA12: com `502`, aparece a mensagem e o botão volta a ficar habilitado | atendido | `ReservaPage.vue:220` (`role="alert"`). O spec "com 502…" cobre a mensagem, o botão reabilitado e uma segunda tentativa que funciona |
| Abandono: a rede cai no meio da geração do Pix | atendido | `reserva.service.ts:63`: o `NetworkError` vira mensagem e o botão volta. Coberto em `reserva.service.spec.ts` |
| CA8 visto da tela: `409` do prazo no checkout | atendido | `ReservaPage.vue` (`backToGrade`) e o spec "com 409…" |
| CA18 com o Pix na tela ou durante o envio | atendido | `ReservaPage.vue:111-114` e dois specs que usam o relógio falso |
| E2E do caminho feliz com a API real (provedor local) | atendido | `apps/web/e2e/reserva.spec.ts:51`. Pula com motivo claro quando a API está fora do ar |
| Helper do E2E pula só quando não há conexão e falha em 4xx/5xx (correção 3 da r1) | atendido | `reserva.spec.ts:19-22`: `apiData` lança erro quando a resposta não é `ok()`. Em `reserva.spec.ts:53`, o `.then(apiData, () => undefined)` transforma só a rejeição do `get` em pulo, e o erro de `apiData` propaga e falha o teste. O `findFreeSlot` (`:32-49`) também usa `apiData`, então um 4xx/5xx da grade faz o teste falhar em vez de pular com "rode o seed" |
| Nenhum valor vai no corpo (RN10) | atendido | `reserva.service.ts:46-49` manda só `email` e `phone`. O spec confere o corpo exato |

Não encontrei escopo inflado. A rodada 2 só mudou o E2E, e as duas correções aceitas fazem exatamente o que a triagem pediu.

## Apontamentos

---
O que não verifiquei: não subi a API, então o caminho feliz do E2E (a resposta "1 passed") não foi visto por mim nesta rodada. A asserção `Copiado` (`reserva.spec.ts:88`) depende de o Chromium do Playwright permitir `navigator.clipboard.writeText` em `localhost` sem conceder permissão no config. Se o navegador negar, o teste falha nessa linha, embora o comportamento da tela esteja correto: ela mostra a mensagem de cópia manual. Isso é risco de estabilidade do teste, não de conformidade.

Não gravei o parecer em arquivo porque sou somente leitura. Quem grava é o fluxo, em `/home/santiago/Documentos/dev/faculdade/reserva-de-horarios/specs/003-reservar-e-gerar-pix/reviews/tarefa-10-conformidade-r2.md`.
