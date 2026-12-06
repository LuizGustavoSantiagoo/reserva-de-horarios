# Decisões da triagem: bug #35, rodada 1

Pareceres: `tarefa-01-conformidade-r1.md` e `tarefa-01-codigo-r1.md`, sobre o commit `d4f9c06`.
Quem triou: o usuário, em 2026-12-06 ("concordo com tudo").

## Conformidade

| # | Apontamento | Decisão | Justificativa ou correção |
| :- | :- | :- | :- |
| C1 | A spec 004 ainda diz que o aviso é `payment` e que a Orders API está fora de escopo | **Recusado** | É um bug sem spec. A Issue #35 substitui esses trechos da spec 004: o aviso processado passa a ser o do tópico `order`, e a integração passa a usar a Orders API. Fica registrado aqui. A spec aprovada não é editada. |
| C2 | O nome de teste, um comentário e o `action: 'payment.updated'` ainda falam em `payment` | **Aceito** | Teste renomeado para "monta o aviso de tipo order". O JSDoc do `notify()` no e2e passa a dizer `order`. O aviso simulado passa a usar `action: 'order.processed'` (script e teste). |

## Código

| # | Apontamento | Decisão | Justificativa ou correção |
| :- | :- | :- | :- |
| K1 | O `data.id` alfanumérico (`ORD…`) precisaria ir em minúsculas no manifesto da assinatura | **Recusado** | A documentação da Orders API monta o manifesto como `id:<data.id>;request-id:<x-request-id>;ts:<ts>;` com o valor como chega. O `WebhookSignatureValidator` do SDK oficial (`buildManifest`) faz o mesmo, sem converter. O próprio revisor marcou o apontamento como "a confirmar, de memória". A confirmação final vem do aviso real no sandbox depois do merge. |
| K2 | O aviso do tópico `order` poderia não trazer `id` no corpo | **Recusado** | O exemplo oficial de notificação do tópico `order` traz `"id"` no topo do corpo. A notificação simulada enviada pelo painel do Mercado Pago para a API publicada também trazia `id`, e a API respondeu 200. |
| K3 | Usar `MPNotFoundError` no teste do 404 | **Aceito** | O teste rejeita com `new MPNotFoundError({ status: 404, ... })`, a classe real do SDK. |
| K4 | O cabeçalho do `architecture.md` ainda diz 1.16.0 | **Aceito** | O cabeçalho passa a dizer 1.17.0, de 2026-12-06, igual ao histórico. |
| K5 | `'TEST-token'` no `payments.module.spec.ts` | **Aceito** | Trocado por `'APP_USR-token'`, o prefixo atual. |
| K6 | Teste da ligação `PAGAMENTO_APROVAR_TESTE` → gateway | **Recusado** | O ramo `APRO` já está testado no gateway. O `config.get(..., { infer: true })` com `keyof Env` impede erro de digitação na chave. O risco é baixo e não justifica outro teste. |

## Fora do escopo (não triado: vira Issue de manutenção se o usuário quiser)
- O vocabulário de `ProviderPayment.status` em `payment-gateway.ts` ainda é o da API de Pagamentos.
- `Payment` local antigo com `providerChargeId` numérico. Não existe em produção.

## Verificação depois das correções
- `npx vitest run`: 177/177.
- `npm run test:e2e` (suíte inteira, sem nada em paralelo): 14 arquivos, 246/246.
- `npm run lint`: limpo.
- `npm run build`: ok.
