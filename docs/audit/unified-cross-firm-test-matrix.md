# Lucid × Funding Pips × Topstep · matriz de regressão da finalização

`finalizationRules.test.ts` cobre as correções de motor e UI desta etapa; testes nominais de cada programa permanecem nos arquivos originais. Nenhum snapshot foi usado para substituir um teste comportamental.

| Regra / requisito | Regressão direta | Resultado verificado |
|---|---|---|
| Novo default e registro legado | `finalizationRules` | abre LucidFlex oficial; legacy preservado mas não eleito |
| Economia separada do contrato | `finalizationRules`, `fundingPipsContract` | a mesma economia para um preset com `PROHIBITED`, `NOT_AUTHORIZED` ou `UNVERIFIED`; execução “Somente simulação” |
| Hedge nunca suprimido | `finalizationRules`, `unifiedCrossFirm`, `topstepHedgeMarkers` | o mesmo Monte Carlo produz números com e sem política; selos refletem status |
| Exports/history | `topstepHedgeMarkers`, `unifiedCrossFirm`, `history` | CSV e JSON incluem status, econômico, contratual e execução; história conserva clasificación |
| Payout cap-by-number | `finalizationRules`, `stageEUncertaintyRegister`, `stageFContractualPresentation` | Pro muda a partir do #2, Direct do #4; cap UI override remove tabela antiga |
| Limite máximo de payout Lucid | `finalizationRules`, `unifiedOfficialValues` | o 5º saque fecha Flex/Pro/Direct na simulação; restante não presume Live |
| LucidFlex scaling plan | `finalizationRules`, `lucidFlexStageC` | 25K/50K/100K/150K, thresholds e contrato ×10 mini/micro |
| LucidScale DLL | `finalizationRules`, `lucidProStageC`, `lucidDirectStageC` | somente funded Pro/Direct com DLL e tamanhos 50K+; 60% do maior EOD |
| Topstep $30 fee | `finalizationRules`, `topstepRules` | payout $500 gross ⇒ $420 net; aplicado no arbitrage e payout engine |
| Topstep XFA scaling | `finalizationRules`, `topstepPolicies` | tiers 50K 2/3/5; lote comparado em minis e incerteza indicada |
| Funding Pips cycles/reward | `fundingPipsPayoutCycle`, `fundingPipsContract`, `fundingPipsEconomic` | timers, 60/80/100 split, 35%, 7 dias, minimum, strikes; totais persistem não verificados onde falta teto/preço |
| Evaluation→funded | `contractualLifecycleEngine`, `unifiedCrossFirm` | conta nova padrão; teste opt-in legado continua |
| Gross withdrawal debit | `contractualLifecycleEngine`, `pathDependentPortfolioMonteCarloEngine`, `finalizationRules` | debit bruto, split/fee só no cash recebido |
| Daily loss cap | `finalizationRules`, `dailyLossMaxBalanceEquity`, `topstepRules` | diário/MC/lifecycle param em DLL ou drawdown remanescente |
| Serialization/restore | `catalogStorage`, `stageF*`, `topstepPolicies` | versão v4 intacta; preset stale avisa; “Restaurar 2026” continua disponível |
| 60 presets / program leakage | Golden49, `unifiedOfficialValues`, `stageDConsolidated`, `stageEUncertaintyRegister` | nenhum preset acrescentado/removido, rules scoped |
| Reprodutibilidade | Monte Carlo Golden / `fundingPipsStageHReconciliation` | diferenças das novas regras são esperadas; seeds reproduzem os números documentados |

## Inventário de verificação desta revisão

- 660 testes / 78 suites passam.
- `tsc --noEmit`, build e `git diff --check` passam.
- Test inventory: 60 arquivos cobertos pelo glob de CI.
- `audit-data`: 60 presets, sem issue.
- `audit-viability`, `audit-provenance`, `audit-integration-pipeline`: rodados. Pipeline integrated reports 0 issues. Provenance audit continua listando records sem per-field sources; isso é um aviso, não uma promoção.
- Mutação local: alteração de cap limit, tier boundary, taxa de transferência, ciclo calendar→sessions, escala LucidScale, ledger gross debit, economia sob hedge proibido e preset default causam falha na suíte dedicada.
