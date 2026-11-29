# Decisões — Tarefa 5, rodada 1

| # | Apontamento (resumo) | Parecer | Decisão | Justificativa |
| --- | --- | --- | --- | --- |
| 1 | O cron é ligado/desligado por `process.env.NODE_ENV` lido direto no `app.module.ts`, fora do `ConfigModule`/`validateEnv` (architecture §2.1 item 11) | código | aceito | |
