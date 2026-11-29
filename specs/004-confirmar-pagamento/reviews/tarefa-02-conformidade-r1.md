# Parecer de Conformidade — Tarefa 2

**Veredito:** APROVADO

## Critérios verificados
| Critério (da spec) | Situação | Onde |
| --- | --- | --- |
| "Pagamento aprovado": a API consulta o pagamento no provedor pelo `data.id`, pela fronteira `PaymentGateway` (RN20) | atendido. A interface ganhou `getPayment(providerChargeId): Promise<ProviderPayment \| null>`, e as duas pontas a implementam | `apps/api/src/payments/payment-gateway.ts:20-35` |
| "Pagamento aprovado": a resposta traz status, `external_reference` e `id` do pagamento para comparar com a compra e o `providerChargeId` | atendido. `ProviderPayment` tem `id`, `status`, `externalReference` e `amountCents`, e o Mercado Pago mapeia `id`, `status` e `external_reference` (sem ele, devolve `null`) | `apps/api/src/payments/mercado-pago.gateway.ts:72-92`; spec `mercado-pago.gateway.spec.ts:143-174` |
| "a conversão de reais para centavos é arredondada" | atendido. `Math.round(transaction_amount * 100)`, com teste 19.99 → 1999. Se faltar o valor, o resultado é `NaN`, que nunca bate com o `amountCents` ("Qualquer outra resposta não confirma nada") | `mercado-pago.gateway.ts:90`; spec `:143-159` |
| CA3 "ou não existe": provedor diz que o pagamento não existe | atendido. 404 do SDK devolve `null` | `mercado-pago.gateway.ts:78`; spec `:176-183` |
| CA5 "provedor não responde ou falha (rede, timeout, 5xx)": gera a base para o `502` | atendido. Erro de rede e 5xx lançam `BadGatewayException`, com a causa (`message`, `status`, `cause`) no log e sem o token | `mercado-pago.gateway.ts:79-83`; spec `:185-212` |
| CA13: mensagem "Não foi possível conferir o pagamento agora. Tente de novo." | atendido no gateway: o texto de `LOOKUP_FAILED` é igual ao da spec. O teste unitário só confere o tipo da exceção; o texto será provado no e2e da tarefa do botão | `mercado-pago.gateway.ts:12-13` |
| "Provedor local (RN20)": pendente para toda cobrança, exceto as marcadas pelo comando de simular; a marca sobrevive a reinícios | atendido. Lê o `Payment` pelo `providerChargeId` no banco e só responde `approved` com `simulatedPaidAt` preenchido. Como a marca está no banco, ela sobrevive a reinícios | `apps/api/src/payments/fake-payment.gateway.ts:28-44`; spec `fake-payment.gateway.spec.ts:32-71` |
| Provedor local: cobrança desconhecida dá `null` | atendido | `fake-payment.gateway.ts:37`; spec `:67-71` |
| Ligação na factory (o provedor local recebe o `PrismaService`) | atendido. `PrismaModule` é `@Global`, a injeção foi feita e os testes do módulo foram ajustados | `apps/api/src/payments/payments.module.ts:18-24,38` |
| Escopo: nada além do que a tarefa pede | atendido. O dublê do e2e ganhou só `getPayment: vi.fn()`, para cumprir a interface. Não há rota, webhook nem confirmação adiantados | `apps/api/test/purchases.e2e-spec.ts:38-42` |

Testes que rodei:
- `npm run lint` passou sem avisos.
- `npm test`: 146 de 146 passaram, em 20 arquivos.
- `npm run test:e2e`, com a trava: 192 de 192 passaram, em 12 arquivos. O `ERROR` de `BadGatewayException` que aparece no log vem de um teste da US02 que provoca essa falha de propósito.

## Apontamentos

## Observações fora do meu escopo
- Isto é para o revisor de código. A linha 558 de `/home/santiago/Documentos/dev/faculdade/reserva-de-horarios/docs/architecture.md` diz que o `PaymentsService` é "o único que lê e grava `Payment`". Agora o `FakePaymentGateway` lê `Payment` direto pelo Prisma. O `plan.md` aprovado prevê isso (linhas 34-36), então para a spec não é falha. A questão é de arquitetura.
- Não conferi contra a documentação do SDK se o `MPNotFoundError` traz mesmo `status: 404`. Acreditei no comentário do código e no dublê do teste.
