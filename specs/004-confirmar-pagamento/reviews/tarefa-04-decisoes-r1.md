# Decisões — Tarefa 4, rodada 1

| # | Apontamento (resumo) | Parecer | Decisão | Justificativa |
| --- | --- | --- | --- | --- |
| 1 | Nenhum teste prova que um aviso aprovado para uma compra que já não está `PENDING` (ex.: `EXPIRED`) não confirma nada (CA3, Fora de escopo) | conformidade | aceito | |
| 2 | Nenhum teste confere que o motivo da não confirmação vai para o log (CA3) | conformidade | aceito | |
| 3 | Regra fora da spec: aviso sem `id` no corpo é descartado (200 + log) sem consultar o provedor | conformidade | aceito: manter a regra e acrescentar teste; a regra é registrada na spec no fechamento, como decisão do usuário | |
