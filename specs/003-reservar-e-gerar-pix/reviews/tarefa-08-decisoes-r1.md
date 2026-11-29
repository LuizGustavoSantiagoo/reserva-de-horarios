# Decisões — Tarefa 8, rodada 1

| # | Apontamento (resumo) | Parecer | Decisão | Justificativa |
| --- | --- | --- | --- | --- |
| 1 | Dois checkouts simultâneos: a segunda requisição recebe o 409 "prazo acabou" para uma compra que já está `PENDING` e no prazo; o `count === 0` não distingue `EXPIRED` de `PENDING` (CA11, clique duplo) | conformidade | aceito | |

Escopo do aceite (texto da opção escolhida pelo usuário na triagem): "quando o updateMany não atualizar nada, o código relê a compra. Se ela já estiver PENDING, devolve 200 com o Pix guardado, e teste com duas requisições simultâneas. **A 2ª chamada ao gateway continua acontecendo (é idempotente).**" Ou seja, a segunda chamada ao gateway, com a mesma chave de idempotência, ficou aceita.
