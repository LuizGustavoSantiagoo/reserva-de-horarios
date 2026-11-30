# Decisões — Tarefa 2, rodada 1

| # | Apontamento (resumo) | Parecer | Decisão | Justificativa |
| --- | --- | --- | --- | --- |
| 1 | O `describeFailure` lê só `error.message` quando o erro é instância de `Error`, e o erro real do SDK (`MercadoPagoError extends Error`, com `status` e `causes`) perde o status e as causas no log; o teste passa com um dublê em formato que o SDK não lança (architecture §2.1 item 5). Corrigir no helper compartilhado, o que conserta também o `createPixCharge` | código | aceito | |
