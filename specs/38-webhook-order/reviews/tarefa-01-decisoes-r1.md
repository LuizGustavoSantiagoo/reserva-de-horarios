# Decisões da triagem: bug #38, rodada 1

Pareceres: `tarefa-01-conformidade-r1.md` (APROVADO) e `tarefa-01-codigo-r1.md` (APROVADO), sobre o commit `5f091ca`. Nenhum apontamento bloqueante; a triagem é das sugestões e observações.
Quem triou: o usuário, em 2026-12-06 ("concordo").

## Sugestões do revisor de código

| # | Sugestão | Decisão | Justificativa ou correção |
| :- | :- | :- | :- |
| S1 | `schema.prisma:124` e o JSDoc de `isEventRecorded` (`payments.service.ts:201`) ainda dizem que a chave do aviso é o `id` do corpo | **Aceito** | Os dois comentários passam a dizer `<data.id>:<action>`. Só comentário: sem migration (`prisma validate` ok). |
| S2 | `action` vazia (`""`) gera a chave `ORD…:` | **Recusado** | O aviso só chega aqui com assinatura válida do Mercado Pago, que sempre manda `action`; o efeito seria nulo (consulta o provedor e só confirma se ele disser pago). |
| S3 | O comentário do `data.id` em array pode sugerir que o array é aceito | **Recusado** | O próprio parecer mostra que o array com id `ORD…` termina sempre em 401 (falha fechada), e o Mercado Pago não repete o parâmetro. |

## Observações do revisor de conformidade

| # | Observação | Decisão |
| :- | :- | :- |
| O1 | `if (!secret) return false` sem log | Nada a fazer: em produção o boot falha sem o segredo (CA16). |
| O2 | A regex do log no CA2 não prova qual motivo | Nada a fazer: prova o que a Issue pede (motivo e `x-request-id` no log). |
| O3 | Dois `order.processed` da mesma order viram um só | Nada a fazer: o botão Conferir pagamento cobre o caso (CA10). |

## Fora do escopo (não triado)
- `data.id` repetido na query com id numérico dá 500 (anterior a este diff).
- Reenvio de aviso capturado variando `action` dentro dos 5 minutos (anterior ao diff; a confirmação continua dependendo do provedor).

## Verificação depois da correção
- `npx vitest run`: 179/179.
- `npm run lint`: limpo.
- `npx prisma validate`: ok.
