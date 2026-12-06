# Parecer de Conformidade — Tarefa 01 (bug #38, rodada 1)

**Veredito:** APROVADO

Referências: texto da Issue #38 (`/tmp/claude-1000/s/592337765248/scratchpad/issue-38.md`), `specs/004-confirmar-pagamento/spec.md` (CA1 a CA6 e as definições do webhook) e `specs/35-pix-orders-api/reviews/tarefa-01-decisoes-r1.md` (K1 e K2, recusados no #35, que este bug confirma). Diff revisado: `git diff main...chore/38-webhook-order`, commit `5f091ca`, 8 arquivos com 148 linhas a mais e 46 a menos. Testes de unidade: `npx vitest run` deu 23 arquivos e 179/179. O e2e não foi rodado por mim, como pedido no despacho. O despacho informa 247/247 neste commit.

Nota de escopo: o trecho da spec 004 "Aviso sem `id` no corpo é ignorado" e o "`id` do aviso (campo `id` do corpo)" do `PaymentEvent` agora valem como a Issue #38 define. O caso é o mesmo do C1 do #35: bug sem spec, a Issue manda nesses trechos e a spec aprovada não é editada.

## Critérios verificados
| Critério (da spec) | Situação | Onde |
| --- | --- | --- |
| Issue, item 1: `isAuthenticWebhook` passa o `data.id` em minúsculas ao validador do SDK | atendido | `apps/api/src/payments/webhook-signature.ts:67` (`signedDataId`, linhas 17-19) |
| Issue, item 1: `signWebhook` (e2e e `pix:pagar`) assina como o Mercado Pago | atendido | `apps/api/src/payments/webhook-signature.ts:37`. O teste confere contra um HMAC calculado à parte, sem usar `signWebhook`, em `webhook-signature.spec.ts:10-13,37-46` |
| Issue, item 2: `providerEventId` = `<data.id>:<action>`. Aviso sem `action` é ignorado e o motivo vai para o log | atendido | `apps/api/src/purchases/purchases.service.ts:300-305,325`. Teste em `test/webhooks.e2e-spec.ts:433-450` |
| Issue, item 3: o motivo de cada 401 vai para o log (`SignatureFailureReason` e `x-request-id`) | atendido nos 401 que vêm do SDK (veja a observação 1) | `webhook-signature.ts:74-80`. Teste em `test/webhooks.e2e-spec.ts:219-224`, nos 5 casos do CA2 |
| Issue, item 4: teste com o aviso real (`ORD…` maiúsculo na URL, assinado em minúsculas, corpo sem `id`) | atendido | `test/webhooks.e2e-spec.ts:299-328` |
| Issue, item 4: `pix:pagar` sem `id` no corpo | atendido | `apps/api/scripts/payment-simulation.ts:77-80`, `payment-simulation.spec.ts:81-95`, e2e em `test/webhooks.e2e-spec.ts:647-649` |
| Issue, item 4: `docs/architecture.md` em 1.18.0 | atendido | `docs/architecture.md:4,224-227,242-245,606` |
| Spec 004, CA1: aviso aprovado confirma, fica registrado e responde 200 | atendido | `test/webhooks.e2e-spec.ts:249-298` (`providerEventId` = `EVENT_ID`) e `:301-328` |
| Spec 004, CA2: a assinatura é conferida antes de tudo e a falha dá 401 sem consultar o provedor e sem mudar nada | atendido | `purchases.service.ts:296` (`verifyWebhook` continua sendo a primeira linha). Teste em `test/webhooks.e2e-spec.ts:173-227`, que inclui "data.id diferente do assinado" com o id `999999`, de fato diferente |
| Spec 004, CA3: aviso autêntico que não confirma responde 200 com o motivo no log | atendido | `test/webhooks.e2e-spec.ts:331-450` (só trocou `98765` por `EVENT_ID` nas mensagens) |
| Spec 004, CA4: idempotência por aviso | atendido | `test/webhooks.e2e-spec.ts:485-500` (mesmo aviso repetido), `:502-518` (actions diferentes) e `:520-552` (concorrência em `Promise.all`) |
| Spec 004, CA5: provedor falhando dá 502 sem registrar, e o reenvio volta a ser processado | atendido | `test/webhooks.e2e-spec.ts:452-463,554-565`. O registro continua depois do `fetchPayment` (`purchases.service.ts:318-329`) |
| Spec 004, CA6: tipo diferente de `order` dá 200 sem mudar nada | atendido | `purchases.service.ts:297` (o `return` vem antes da leitura de `action`). Teste em `test/webhooks.e2e-spec.ts:230-246` |
| Nada além do escopo da Issue | atendido | As outras mudanças são ajustes obrigatórios de fixtures (`purchases-status.e2e-spec.ts:146-150`) e comentários ou JSDoc do que mudou |

O teste do aviso real prova o que diz provar. O corpo é o da Issue: sem `id`, com `api_version`, `user_id`, `data.status` e `data.status_detail`. O `data.id` vai em maiúsculas na URL e a assinatura é feita explicitamente com `CHARGE_ID.toLowerCase()`. O teste confere 200, compra `CONFIRMED` e `providerEventId` igual a `ORD…:order.processed`. Sem a correção em `isAuthenticWebhook`, o SDK montaria o manifesto com o id em maiúsculas e o teste receberia 401. Sem a correção em `processPaymentNotice`, o aviso cairia no "sem id: ignorado" e a compra não seria confirmada. As duas correções ficam presas pelo teste. O teste de unidade `isAuthenticWebhook` (`webhook-signature.spec.ts:66-76`) também usa um HMAC independente.

## Apontamentos

## Observações (não são apontamentos, ficam para o usuário decidir)
1. Um caminho do 401 continua sem log: `if (!secret) return false;` em `webhook-signature.ts:59`. A Issue pede o motivo de "cada 401", mas o parêntese dela fala de `SignatureFailureReason`, que esse caminho não tem. Em produção ele não acontece, porque o boot falha sem o segredo quando há `PAGAMENTO_ACCESS_TOKEN` (CA16). Só acontece localmente.
2. A asserção do log no CA2 usa a regex `\w+`. Ela prova que um motivo e o `x-request-id` foram registrados, mas não que o motivo é o certo em cada caso. É suficiente para o que a Issue pede.
3. Efeito do desenho escolhido na Issue: dois avisos diferentes com o mesmo `data.id` e a mesma `action` passam a ser tratados como um só. Exemplo: um `order.processed` em que a consulta ao provedor não confirmou fica registrado, e um segundo `order.processed` dessa order seria ignorado como repetido. O botão Conferir pagamento continua cobrindo esse caso (CA10). O `pix:pagar` rodado duas vezes para a mesma compra também cai como repetido, o que não faz diferença porque a compra já foi confirmada.

O que não verifiquei: não rodei o e2e (uso o 247/247 informado no despacho). Também não conferi a regra das minúsculas contra o aviso real em sandbox. Essa prova só vem depois do deploy, olhando o 200 no painel de Webhooks.
