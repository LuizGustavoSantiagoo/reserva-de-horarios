# Parecer de conformidade, bug #35 (commit d4f9c06, branch `35-pix-orders-api`), rodada 1

**Veredito:** APONTAMENTOS. Os dois apontamentos são de gravidade baixa. Nada da Issue ficou de fora e nenhum critério de aceite (CA) existente quebrou.

Como revisei: passo 1, li `.agents/agents/revisor-conformidade.md` -> passo 2, li a Issue #35 (seção "Correção proposta") e as specs 003 e 004 -> passo 3, li o diff inteiro (`git diff main...35-pix-orders-api`, 14 arquivos) -> passo 4, rodei os testes -> passo 5, comparei cada item com o código. Não alterei nenhum arquivo.

## Testes
- **Unitários** (`npx vitest run` em `apps/api`): 23 arquivos, 177 testes, todos passam.
- **E2e completo** (`npm run test:e2e`): rodei duas vezes e cada vez falharam testes diferentes.
  - 1ª vez: `Court_arenaId_fkey` em `test/webhooks.e2e-spec.ts:551`.
  - 2ª vez: 19 falhas em `arena`, `auth`, `users`, `seed` e `expiration`, arquivos que o diff não toca.
  - Falha que muda a cada execução aponta para outro processo usando o mesmo Postgres local ao mesmo tempo. Isso eu não confirmei. Sugiro rodar o e2e de novo sem nada em paralelo.
- **Só os e2e que o diff toca** (`test/webhooks.e2e-spec.ts` e `test/purchases-status.e2e-spec.ts`): 50 de 50 passam.

## Critérios verificados
| Critério | Situação | Onde |
| --- | --- | --- |
| Issue: `createPixCharge` usa `Order.create` (Pix, `bank_transfer`) | atendido | `apps/api/src/payments/mercado-pago.gateway.ts:44-66` |
| Issue e 003-CA9.3: validade de 30 min (`expiration_time`) | atendido (`PT30M`) | `mercado-pago.gateway.ts:61` |
| Issue e 003-CA9.3: `external_reference` = `Purchase.id` | atendido | `mercado-pago.gateway.ts:~52` |
| Issue e 003-CA9.3/CA12: chave de idempotência = `Payment.id` | atendido (`requestOptions.idempotencyKey`, sem mudança) | `mercado-pago.gateway.ts:~67` |
| Issue: `providerChargeId` passa a ser o id `ORD…` | atendido | `mercado-pago.gateway.ts:~84`; teste em `mercado-pago.gateway.spec.ts` |
| Issue: `getPayment` usa `Order.get`, e `processed/accredited` equivale a `approved` | atendido; `in_review`, `action_required` e `expired` não aprovam | `mercado-pago.gateway.ts:103-112` |
| 004 "Pagamento aprovado": `id` = `providerChargeId`, valor em centavos arredondado | atendido (`String(response.id)`, `Math.round(Number(total_amount)*100)`) | `mercado-pago.gateway.ts:108-112` |
| Issue: webhook processa `type=order` em vez de `payment` | atendido | `apps/api/src/purchases/purchases.service.ts:297` |
| 004-CA2: assinatura antes de tudo, `401` | atendido (`verifyWebhook` continua antes do filtro de tipo); e2e com `type=order` passa | `purchases.service.ts:296`; `test/webhooks.e2e-spec.ts:~194-217` |
| 004-CA5: falha do provedor dá `502`, sem gravar em `PaymentEvent` | atendido (caminho igual, e2e verde) | `mercado-pago.gateway.ts:~95-100` |
| 004-CA4: idempotência por aviso (`PaymentEvent`) | atendido (sem mudança, e2e verde) | `purchases.service.ts` |
| 004-CA6: tipo diferente do processado dá `200` sem mudar nada | atendido; agora testado com `merchant_order` e `payment` | `test/webhooks.e2e-spec.ts:221` |
| Issue: `PAGAMENTO_APROVAR_TESTE` opcional, padrão `false`; com `true` manda `payer.first_name = "APRO"` | atendido, com teste | `apps/api/src/config/env.validation.ts:~172`; `mercado-pago.gateway.ts:54-56` |
| 003-CA14: sem token usa o provedor local; com token usa o Mercado Pago; token nunca em log nem no `.env.example` | atendido (o log de erro continua só com message, status e causes) | `apps/api/src/payments/payments.module.ts:~20-31`; `.env.example` |
| Issue: atualizar `pix:pagar` | atendido (`type=order`) | `apps/api/scripts/payment-simulation.ts:66,79` |
| Issue: atualizar e2e, `.env.example` e `architecture.md` | atendido (§ Pagamento, item 10, item 11 e linha 1.17.0 no histórico) | `docs/architecture.md:67-71, 228-230, 251-260, 602` |
| Escopo além da Issue | nenhum que mude comportamento. A troca de `readExpiracaoCronAtivo` por `readBoolean` gera a mesma mensagem de erro para `EXPIRACAO_CRON_ATIVO`. A saída do `Clock` vem de a Orders API receber a validade como duração | `env.validation.ts:49-66` |

## Apontamentos

1. **A spec 004 aprovada diz o contrário do código no tipo do aviso** — `specs/004-confirmar-pagamento/spec.md` ("Definições: Aviso de pagamento", CA1, CA4, CA6, "Fora de escopo")
   Gravidade: baixa. É divergência de documento: o código segue a Issue.
   Critério: a spec diz "só o aviso de tipo `payment` é processado". CA6 fala em "tipo diferente de `payment`". O "Fora de escopo" diz "Aviso de pagamento de cartão e da API de Orders do Mercado Pago (o projeto é só Pix, Payments API)".
   Evidência:
   - `purchases.service.ts:297` processa só `order`.
   - `test/webhooks.e2e-spec.ts:221` passa a provar que o aviso `payment` é ignorado.
   - A Issue manda atualizar `pix:pagar`, e2e, `.env.example` e `architecture.md`, mas não fala da spec 004. Então o diff não deixou nada da Issue para trás.
   - Mesmo assim, a spec aprovada, que é a referência de conformidade e a prova usada na defesa, agora descreve outro comportamento.
   - Cabe a você decidir na triagem: emendar a spec 004 (sem mexer na linha `status`) ou registrar em `decisoes` que a Issue #35 substitui esses trechos.

2. **Nome de teste e comentário ainda falam em aviso `payment`, mas o código manda `order`** — `apps/api/scripts/payment-simulation.spec.ts:81`, `apps/api/test/webhooks.e2e-spec.ts:150`
   Gravidade: baixa.
   Critério: a regra do revisor reprova "teste que não prova o critério que diz provar".
   Evidência:
   - `payment-simulation.spec.ts:81` se chama "monta o aviso de tipo payment da cobrança", mas as asserções esperam `type=order` (linhas 83 e 91).
   - O JSDoc de `notify()` em `webhooks.e2e-spec.ts:150` diz "O aviso autêntico de tipo `payment`", mas manda `type=order`.
   - O aviso simulado (`payment-simulation.ts:~80`) ainda leva `action: 'payment.updated'`, mesmo dizendo imitar o aviso real do tópico `order`. Nenhum código lê `action`, então o comportamento não muda.

## Risco a verificar (não pesa no veredito, porque não confirmei)
- **Letras maiúsculas no id da order podem quebrar a assinatura** — `apps/api/src/payments/webhook-signature.ts` (dentro de `isAuthenticWebhook`)
  - Pela minha memória da documentação do Mercado Pago sobre validar a origem do aviso, quando o `data.id` é alfanumérico, ele entra no manifesto em minúsculas.
  - O id da Orders API (`ORD…`) é alfanumérico e maiúsculo. O `WebhookSignatureValidator` do SDK que está em `node_modules` usa o `dataId` como chega, sem converter (`buildManifest` em `node_modules/mercadopago/dist/utils/webhook/index.js`).
  - Se a documentação for como lembro, todo aviso real do tópico `order` vai responder `401`, e o caminho do 004-CA1 pelo webhook não funciona em produção. O botão Conferir pagamento continua funcionando.
  - Os e2e não pegam isso, porque assinam com o mesmo `dataId` maiúsculo que enviam.
  - Não consultei a documentação: não havia Context7 nesta sessão. O jeito de tirar a dúvida é um aviso real no sandbox com `PAGAMENTO_APROVAR_TESTE=true`, olhando o log do Render.

Não conferi o formato exato da Orders API (`expiration_time` em `transactions.payments[]`, `total_amount` em texto, `processed/accredited`) na documentação nem no tipo do SDK. Aceitei o que a Issue diz, que veio de teste real.
