# Parecer de Conformidade — Tarefa 10

**Veredito:** APONTAMENTOS

## Critérios verificados
| Critério (da spec) | Situação | Onde |
| --- | --- | --- |
| CA19: e-mail ou telefone inválido mostra o erro no campo, vindo da validação da tela | atendido | `apps/web/src/features/reserva/pages/ReservaPage.vue:29` (regras e mensagens iguais às do `CheckoutDto`: formato, até 254 caracteres, 10 ou 11 dígitos depois de tirar espaços, parênteses, hífens e `+55`); specs `ReservaPage.spec.ts:201`, `:215`, `:228` |
| CA19: erro vindo do `fields` da API aparece no campo | atendido | `apps/web/src/features/reserva/services/reserva.service.ts:43` (o `ApiError.fields` vira uma mensagem por campo); specs `reserva.service.spec.ts` (400) e `ReservaPage.spec.ts:240` |
| CA19: continuo na tela | atendido | `ReservaPage.spec.ts:201`, `:240` (rota continua `reserva`; a API não é chamada quando a tela recusa) |
| CA20: **Gerar Pix** desabilitado durante a requisição, sem dá para enviar duas vezes | atendido | `ReservaPage.vue:49` (guarda no `submit`) e `:226` (`:disabled`); spec `ReservaPage.spec.ts:264` (segundo submit, `checkout` chamado 1 vez) |
| CA20: com a resposta, QR Code, copia e cola, **Copiar**, total e validade de 15 min | atendido | `ReservaPage.vue:175`; `apps/web/src/shared/components/PixPanel.vue:23`, `:45`, `:49`, `:55`, `:62`; specs `PixPanel.spec.ts` (clipboard dublado com `vi.stubGlobal`) e `ReservaPage.spec.ts:283` |
| CA20 + CA12: com `502`, vejo a mensagem e o botão volta a ficar habilitado | atendido | `ReservaPage.vue:220` (`role="alert"`); spec `ReservaPage.spec.ts:332` (mensagem, botão reabilitado e a segunda tentativa funciona) |
| Abandono: "rede caindo" no meio do Pix | atendido | `reserva.service.ts` (o `NetworkError` vira mensagem e o botão volta); spec `reserva.service.spec.ts` (falha de rede) |
| Abandono / CA8 vindo da tela: `409` do prazo no checkout | atendido | `ReservaPage.vue` `backToGrade`; spec `ReservaPage.spec.ts:352` |
| CA18 continua valendo com o Pix na tela ou durante o envio | atendido | `ReservaPage.vue:105`; specs `ReservaPage.spec.ts:300`, `:314` (quem decide o prazo é o servidor, como no CA8/CA21) |
| E2E do caminho feliz com a API real (provedor local) | atendido | `apps/web/e2e/reserva.spec.ts:51`. Rodei sem a API: `1 skipped`, com a anotação "API fora do ar em http://localhost:3000: este teste precisa da API real (no CI do web ela não sobe)." |
| Nenhum valor vai no corpo (RN10) | atendido | `reserva.service.ts:43` (só `email` e `phone`); spec `reserva.service.spec.ts` (corpo exato) |

Testes que rodei: `npm run lint` passou e o `--fix` não mudou nenhum arquivo (comparei o `git status` e o `git diff --stat` de antes e de depois). `npm run type-check` passou. `npm run test:unit -- --run` deu 21 arquivos e 208 testes passando.

Não vi escopo inflado. A volta à grade no `409` e a espera do contador enquanto o envio está em andamento são o tratamento que a tela precisa dar a respostas que a spec define (CA8, CA21). Não são funcionalidades a mais.

Desvio do plano, que não é da spec: o `PixPanel.vue` ficou em `apps/web/src/shared/components/` e não em `features/pagamento/components/`. A spec não fixa caminho de arquivo, então isso não pesa na conformidade. Fica para o revisor de código confirmar contra o §4 do `docs/architecture.md`.

## Apontamentos
1. **O título do E2E diz que prova o CA19, mas o teste não envia nenhum dado inválido** — `apps/web/e2e/reserva.spec.ts:51`
   Critério violado: CA19, "**quando** envio com e-mail ou telefone inválido, **então** vejo o erro no campo". O agente revisor reprova "teste que não prova o critério que diz provar".
   Evidência: o teste se chama `'reserva um horário livre e vê o Pix (CA16, CA17, CA19, CA20)'`, mas só preenche `e2e@exemplo.com` e `(11) 98888-7777`, que são válidos (linhas 69 e 70), e segue direto para o Pix. Nenhuma asserção olha erro de campo. O CA19 em si está atendido e provado pelos specs de componente, então isso é só um rótulo errado (gravidade baixa). Há duas saídas: tirar o CA19 do título, ou incluir um envio inválido antes do válido. A triagem fica com o usuário, e recusar com justificativa é razoável.

---
Não verifiquei: não subi a API nem rodei o E2E pelo caminho feliz. O resultado "1 passou" com a API real é o que o implementador relatou. Também não comparei a regex de e-mail da tela com o `IsEmail` do class-validator em casos de borda. Se as duas divergirem, a API continua decidindo e o erro volta pelo `fields`, que está coberto.
