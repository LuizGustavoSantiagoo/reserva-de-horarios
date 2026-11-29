# Parecer de Conformidade — Tarefa 3

**Veredito:** APROVADO

Revisei só o diff contra a base `9919e0a`: 7 arquivos, +388/−2. Rodei lint, os testes unitários e os e2e, este último com `flock` na trava. O lint passou limpo. Os unitários deram 150/150 em 21 arquivos e os e2e deram 199/199 em 13 arquivos, `webhooks.e2e-spec.ts` incluído. Nenhum arquivo foi alterado.

## Critérios verificados
| Critério (da spec) | Situação | Onde |
| --- | --- | --- |
| CA2: `x-signature` ausente gera 401, o provedor não é consultado e nada muda | atendido | `apps/api/test/webhooks.e2e-spec.ts:108-155` (caso "sem x-signature") |
| CA2: assinatura inválida gera 401 | atendido | `apps/api/test/webhooks.e2e-spec.ts` (caso "assinatura errada", `v1` com zeros) |
| CA2: segredo errado gera 401 | atendido | `apps/api/test/webhooks.e2e-spec.ts` (caso "segredo errado") |
| CA2: `ts` fora da tolerância gera 401 | atendido | `apps/api/test/webhooks.e2e-spec.ts` (caso `TS - 360` contra o `CLOCK` fixo); tolerância de 300 s em `apps/api/src/payments/webhook-signature.ts:8` |
| CA2: `data.id` diferente do assinado gera 401 | atendido | `apps/api/test/webhooks.e2e-spec.ts` (caso `999999`) |
| CA2: nada muda na compra, no pagamento nem em `PaymentEvent` | atendido | os testes comparam um retrato da compra, do pagamento e dos eventos antes e depois, conferem `paymentEvent.count() === 0` e `getPayment` não chamado |
| Aviso autêntico: HMAC do manifesto pelo `WebhookSignatureValidator` do SDK, `data.id` lido da query, `now` vindo do `CLOCK` | atendido | `apps/api/src/payments/webhook-signature.ts:42-65`, `apps/api/src/payments/payments.service.ts:40-54`, `apps/api/src/purchases/webhooks.controller.ts:39-45` |
| Assinatura conferida antes de qualquer outra validação, corpo sem DTO, assinatura errada sempre 401 e nunca 400 | atendido | `apps/api/src/purchases/webhooks.controller.ts:46` (`verifyWebhook` é a primeira linha; não há `@Body` nem DTO de query). Erros do SDK como cabeçalho malformado ou sem `ts` são todos `InvalidWebhookSignatureError` e viram 401; os outros erros sobem |
| Sem segredo configurado, nenhum aviso é autêntico | atendido | `apps/api/src/payments/webhook-signature.ts:50`; teste `apps/api/src/payments/webhook-signature.spec.ts:49-58` |
| Teste unitário de `signWebhook` contra o validador do SDK (pedido do plano) | atendido | `apps/api/src/payments/webhook-signature.spec.ts:8-29` |
| CA6: aviso autêntico `merchant_order` gera 200, o provedor não é consultado e nada muda | atendido | `apps/api/src/purchases/webhooks.controller.ts:48`; teste em `apps/api/test/webhooks.e2e-spec.ts:157-172` |
| Rota pública `POST /webhooks/mercadopago` com `@Public()` | atendido | `apps/api/src/purchases/webhooks.controller.ts:18`; `apps/api/test/swagger.e2e-spec.ts:204-214` confere que a rota não exige `security` |
| CA1, CA3 e CA5: aviso `payment` autêntico consultado e confirmado | fora desta tarefa | Tarefa 4. O stub responde 200 com `data: null` e marca o ponto em `webhooks.controller.ts:50`, como a nota do despacho prevê |

## Apontamentos

Nenhum.

---
Não verifiquei o `ts` adiantado no futuro (o e2e cobre só o atrasado). A checagem de tolerância fica a cargo do SDK. Também não tratei como escopo inflado o teste novo de Swagger, porque ele só documenta a rota e segue o padrão de documentação já adotado no projeto.
