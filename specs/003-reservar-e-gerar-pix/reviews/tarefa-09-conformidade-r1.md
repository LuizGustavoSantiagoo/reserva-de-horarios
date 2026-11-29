# Parecer de Conformidade — Tarefa 9

**Veredito:** APROVADO

## Critérios verificados
| Critério (da spec) | Situação | Onde |
| --- | --- | --- |
| CA16: tocar em livres seleciona; a seleção sobrevive à troca de quadra e de dia | atendido | `apps/web/src/features/grade/composables/useSlotSelection.ts:9-48` (chave `courtId\|startsAt`); testes em `GradePage.spec.ts:324` (quadra e dia, ida e volta) e `useSlotSelection.spec.ts` |
| CA16: botão **Reservar** aparece com a quantidade escolhida | atendido | `GradePage.vue` (botão `data-test="reserve"`, `v-if="selection.count.value > 0"`, rótulo `Reservar N horário(s)`); teste `GradePage.spec.ts:380` (ausente sem seleção, "Reservar 1 horário" e depois "Reservar 2 horários") |
| CA16: horários que não estão livres não são selecionáveis | atendido | `useSlotSelection.ts` `toggle` (só `FREE`); testes `GradePage.spec.ts` ("tocar em em reserva, reservado, bloqueado ou indisponível...") e `useSlotSelection.spec.ts` |
| CA17: **Reservar** chama `POST /purchases` só com `{ slots: [{courtId, startsAt}] }` e abre `/reserva` | atendido | `grade.service.ts` `createPurchase`; `GradePage.vue` `reserve()`; `router/index.ts` (rota `reserva`); testes `grade.service.spec.ts` (corpo exato, sem valor) e `GradePage.spec.ts:417` |
| CA17: a tela mostra os horários pré-reservados, o total, o contador regressivo dos 3 minutos e o formulário de e-mail e telefone | atendido | `apps/web/src/features/reserva/pages/ReservaPage.vue`; testes em `ReservaPage.spec.ts` (itens com quadra, dia, hora e preço; total R$ 175,00; `role="timer"` a partir do `holdExpiresAt`; formulário com `email`, `tel` e "Gerar Pix") |
| CA17: se algum horário saiu (CA2), vejo quais saíram | atendido | `ReservaPage.vue` (seção `data-test="excluded"`); testes com e sem excluídos |
| CA17: se nenhum sobrou (CA3), fico na grade com a mensagem do `409` | atendido | `GradePage.vue` `reserve()` (catch, `reserveMessage`, `role="alert"`); teste `GradePage.spec.ts` ("com o 409 de todos ocupados...") |
| CA18: contador em zero leva de volta à grade com "O prazo de 3 minutos acabou e os horários foram liberados." | atendido | `ReservaPage.vue` `tick()` grava `notice` e chama `router.replace`; `GradePage.vue` mostra o aviso uma vez. Testes com timers falsos: `ReservaPage.spec.ts` (179 s ainda na reserva, aos 180 s volta para a grade com o aviso; prazo já vencido ao abrir) e `GradePage.spec.ts` (aviso exibido e consumido) |
| Abandono: recarregar ou abrir `/reserva` pela URL (fora de escopo retomar) | atendido (sem inflar) | `ReservaPage.vue` `onMounted` volta à grade sem aviso; teste correspondente |
| CA19 / CA20 (validação, envio, Pix) | fora desta tarefa | Tarefa 10. O formulário existe e o `@submit.prevent` ainda não faz nada, como a nota do despacho permite |

## Apontamentos

(nenhum)

## Notas (não bloqueiam)
- **Testes:** `npm run lint` mudou zero arquivos. O `git status --porcelain` e o hash do `git diff` da árvore de trabalho ficaram iguais antes e depois. `npm run type-check` passou. `npm run test:unit -- --run` deu 19 arquivos e 189 testes, todos verdes.
- **Desvio de arquivos em relação ao plano:** `usePurchase` está em `apps/web/src/shared/composables/usePurchase.ts` e `createPurchase` está em `apps/web/src/features/grade/services/grade.service.ts`. O plano previa os dois em `features/reserva/`, e não existe `reserva.service.ts`. A spec não depende disso, então para a conformidade não há falha. Mas a árvore do `docs/architecture.md` (linha 331) descreve `reserva/` como "revisão, dados e pré-reserva". Quem deve dizer se o desvio fica em `shared/` e `grade/` é o revisor de código, contra o §3 e o §4.
- **Teste do 409:** em `GradePage.spec.ts` o mock rejeita com `new Error(CONFLICT)`, e não com `ApiError(409, ...)`. A prova se fecha junto com `grade.service.spec.ts`, que mostra a `ApiError` 409 passando sem mudança, e com o `errorMessage`, que não olha o status. Por isso não conta como asserção fraca.
- **Botão "Reservando…" desabilitado durante o `POST`:** é o estado de carregamento dos tokens e evita pedir os mesmos horários duas vezes. Não conta como regra de negócio nova, então não tratei como escopo inflado.

Não conferi o comportamento visual no navegador nem rodei os e2e (a API não tem mudança nesta tarefa). Um risco fica: o contador usa o relógio do aparelho, como diz o `shortcut:` em `ReservaPage.vue`. Num aparelho adiantado a pessoa volta à grade antes da hora, mas o servidor continua barrando pelo prazo gravado (CA8).
