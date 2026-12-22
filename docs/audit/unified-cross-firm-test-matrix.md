# Integração unificada · matriz de testes

`X` = `tests/unifiedCrossFirm.test.ts` · `O` = `tests/unifiedOfficialValues.test.ts`

| Área | Cenário | Lucid | Funding Pips | Topstep | Onde |
|---|---|:-:|:-:|:-:|---|
| Contratual | valores do preset = página oficial | ✅ 11 | ✅ 5 | ✅ 2 | O |
| Contratual | composição, IDs únicos, conflitos fora do catálogo | ✅ | ✅ | ✅ | X, `stageDConsolidated` |
| Contratual | regra nova cita evidência do próprio programa | ✅ | — | — | X |
| Fail-closed | regra de ciclo sem `verified` bloqueia | ✅ | — | — | X |
| Fail-closed | janela de saque ausente bloqueia; 0 é aceito | ✅ | ✅ | ✅ | X |
| Econômico | piso após o 1º saque no mesmo caminho | ✅ Flex ≠ Pro | ✅ | ✅ | X, `topstepRules` |
| Econômico | meta do 1º e do 2º ciclo | ✅ | — | — | X (saque e lifecycle) |
| Econômico | consistência sobre o ciclo | ✅ | — | ✅ | X, `topstepRules` |
| Econômico | daily loss pelo maior entre saldo e equity | — | ✅ | — | X, `fundingPipsEconomic` |
| Econômico | dia do saque não vira daily loss | ✅ | — | — | X |
| Econômico | conta nova a cada fase, 1 e 2 etapas | ✅ | ✅ | ✅ | X |
| Econômico | EOD × tempo real | — | — | ✅ | `topstepRules` |
| Multi-conta | choque comum, cada conta quebra pela própria regra | ✅ | ✅ | ✅ | X |
| Interface | portfólio abre com o preset ativo | ✅ | ✅ | ✅ | X |
| Interface | marca de hedge com o nome da firma | ✅ | ✅ | ✅ | X, `topstepHedgeMarkers` |
| Exportação | CSV e JSON marcam as três e só elas | ✅ | ✅ | ✅ | X |
| Persistência | catálogo salvo perde permissão de hedge e mantém proibição | ✅ | ✅ | ✅ | X, `topstepPolicies` |
| Regressão | Golden49, D8, inventário, Stage H | ✅ | ✅ | ✅ | suítes existentes, sem alteração |

## Testes existentes alterados

`topstepHedgeMarkers` e `topstepPolicies` usavam `lucid-50k-flex` como exemplo de firma sem política de hedge. Como a Lucid passou a ter uma, o exemplo virou `tradeify-select-flex-50k`. Nenhuma asserção mudou.

## Teste por mutação

Cada correção foi desfeita de propósito, uma a uma. O teste novo falhou nos casos: ajuste do dia do saque, `max_balance_equity`, janela 0, preset ativo no portfólio, meta do ciclo, meta do 2º ciclo (saque e lifecycle), trava do Flex e bloqueio no resolvedor.

Sem teste: a linha que liga `freshAccountPerPhase` na tela de portfólio. O repasse até o motor é testado; a linha da tela, não.
