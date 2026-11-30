# Parecer de Conformidade — Tarefa 9

**Veredito:** APROVADO

## Critérios verificados
| Critério (da spec) | Situação | Onde |
| --- | --- | --- |
| CA15: o comando marca a cobrança como paga no provedor local (`simulatedPaidAt`, guardado no banco, por isso sobrevive a reinícios) | atendido | `apps/api/scripts/simular-pagamento.ts:39-43` |
| CA15: o comando envia ao `POST /webhooks/mercadopago` um aviso assinado com o `data.id` da cobrança (`?data.id=…&type=payment`, assinado pelo `signWebhook`) | atendido | `apps/api/scripts/payment-simulation.ts:51-85`, `simular-pagamento.ts:45-56`. O unitário confere a assinatura com o próprio `isAuthenticWebhook` (`payment-simulation.spec.ts:98-109`) |
| CA15: a compra é confirmada pelo mesmo caminho do CA1, pelo provedor local real e sem dublê | atendido | `apps/api/test/webhooks.e2e-spec.ts:519-602`. O teste só troca o `CLOCK`, não o `PAYMENT_GATEWAY`. O aviso sai do mesmo `buildSignedNotice` que o comando usa. O teste verifica `CONFIRMED`, `APPROVED` com `paidAt` e o registro em `PaymentEvent` |
| CA15: sem o comando, a consulta ao provedor local responde pendente e o `POST /confirm` devolve `PENDING` | atendido | `apps/api/test/webhooks.e2e-spec.ts:603-613` |
| CA15: o comando recusa com mensagem clara se faltar o segredo | atendido | `payment-simulation.ts:21-25`. Teste com `undefined` e com `''` em `payment-simulation.spec.ts:19-28` |
| CA15: o comando recusa com mensagem clara se a compra não tiver Pix | atendido | `payment-simulation.ts:35-48`. Testa sem `payment` e sem `providerChargeId` (`spec.ts:55-63`) |
| CA15: o comando nunca mostra o segredo | atendido | `spec.ts:111-130` cobre as mensagens de recusa e o pedido montado. O script só imprime o id da cobrança, o status HTTP e a mensagem do erro |
| Plano: script `pix:pagar` rodando com `node` e lendo o `.env` por `process.loadEnvFile` | atendido | `apps/api/package.json:23`, `simular-pagamento.ts:13` |
| CA15: "a tela de espera vira a confirmação com o código" | fora desta tarefa (Tarefa 10) | — |
| CA15: execução do comando contra a API no ar | fora do automatizado. O plano diz que é demonstrada à mão | — |

Testes que rodei:
- `npm run lint`: limpo, agora cobrindo também `scripts/`.
- `npm test`: 23 arquivos, 166 testes, todos passando.
- `npm run test:e2e` com a trava: 14 arquivos, 245 testes, todos passando.

## Apontamentos

Não li:
- `docs/architecture.md`, porque o termo `simulatedPaidAt` vem do próprio plano.

Para registrar, sem virar apontamento:
- O comando não recusa compra que não esteja `PENDING` (ela já tem Pix, mas expirou ou foi cancelada). Ele marca a cobrança mesmo assim e manda o aviso. Nem a spec nem o plano pedem essa recusa, e o webhook não confirma compra fora de `PENDING`.
- A recusa quando falta o id da compra não está na spec. É validação de entrada do comando, não escopo inflado.
