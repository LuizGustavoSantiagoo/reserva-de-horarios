# Parecer de Código — Tarefa 11

**Veredito:** APROVADO

Passo 1: li a régua `/home/santiago/Documentos/dev/faculdade/reserva-de-horarios/docs/architecture.md` §4. Passo 2: li o diff dos 4 arquivos da tarefa. Passo 3: rodei lint, type-check e testes. Lint ok, type-check ok, 244/244 testes passando, e o `--fix` do lint não deixou nenhum arquivo novo sem stage.

## Apontamentos (bloqueiam)
Nenhum.
- `CompraConfirmada.vue` só emite `back` e não conhece o router. A navegação fica na página (`ReservaPage.vue:192`). Isso respeita a divisão pages/components da §4.
- Não há chamada de API nem import de outro domínio.
- Os testes usam `data-test`, o texto visível, o evento emitido e o estado observável (`router.currentRoute`, `usePurchase().purchase`). Nada está preso a detalhe interno.

## Sugestões (não bloqueiam)
- `ReservaPage.vue:192` usa `router.push`, mas as outras saídas para a grade usam `router.replace` (linhas 49 e 122). Com `push`, o botão "voltar" do navegador leva de novo a `/reserva`, que só redireciona para a grade, porque o `onMounted` não acha compra. Não chega a quebrar, mas trocar por `replace` mantém o histórico consistente.
- O teste da página confirma que `purchase` fica `undefined`, mas a limpeza não acontece nesta tarefa. Ela já vinha de uma tarefa anterior, no momento da confirmação. Se a intenção era limpar ao clicar em "Voltar", o teste não diferencia os dois momentos. Isso é questão de conformidade, para o outro revisor.

## Observações fora do escopo deste diff
- Nenhuma.

Não conferi: só revisei os 4 arquivos da Tarefa 11, não o restante do diff da Issue #4.
