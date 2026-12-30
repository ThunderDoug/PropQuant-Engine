# R3.5 · First-payout receipt evidence and population correction

> **Data:** 2026-12-23 · **Branch:** `arena/44f79cb6-propquant-engine`  
> **Base da sessão:** `55b37a984d766908c2c496bb347b54e9d612f6d5`  
> **Engine evidence version:** `r35-2026-12-23`

## 1 · Defeito corrigido

O branch `allowsUncoveredPayout` reservava um saque mesmo quando a cobertura do
hedge ainda não era atingida, mas chamava `startNextPayoutCycle()` também em
`first_payout`. Assim, um path podia continuar e reservar receipts depois do
primeiro evento de sucesso. Além disso, a agregação usava o rótulo terminal
`Aprovado para Saque` como proxy de payout e excluía paths incompletos das
distribuições.

A correção separa três coisas que antes estavam misturadas:

1. **receipt reservado no ledger** — evidência de que o evento ocorreu;
2. **estado terminal da jornada** — approved, stop ou interim;
3. **população estatística** — paths válidos usados nas médias e taxas.

## 2 · Contrato atual

### Receipt e estado terminal

- Em `first_payout`, ambos os caminhos de booking — totalmente cobertos e
  uncovered permitido — param no primeiro receipt. Nenhum novo ciclo é iniciado.
- `payoutCount` conta paths com receipt, não apenas paths com status approved.
- Um path com receipt seguido de stop ou de estado explicitamente incompleto
  continua sendo sucesso de primeiro payout e também aparece na contagem de stop
  ou incomplete. Esses eventos **não** formam uma partição mutuamente exclusiva.
- Na agregação `first_payout`, `payoutsCount` explícito é autoritativo, inclusive
  zero. Quando o count está ausente, valores explicitamente registrados de
  receipt/débito podem servir de evidência para fixtures legados. Approved sem
  evidência de receipt é inválido; count zero com valores de receipt não nulos
  também é tratado como contraditório e o path é excluído.
- Lifecycle continua após cada receipt, mantém múltiplos payouts e preserva o
  fechamento pós-payout e a cobrança de drawdown já testados.

### População, inválidos e denominadores

| Modo | Distribuições (média, percentis, histograma, curva, outlay) | Taxas de desfecho | Inválidos/ausentes |
|---|---|---|---|
| `first_payout` | todos os paths válidos solicitados, inclusive líquido interim de `Em Andamento` | denominador = paths válidos solicitados (`payoutSuccessDenominator`) | `invalidCount` inclui malformados, approved sem receipt, paths ausentes e excedentes; nunca viram zero |
| `lifecycle` | política B-14 terminal-only, com fallback para todos quando não há terminal | denominador = `numRuns` | `invalidCount = 0` (política legada preservada) |

Em `first_payout`, `statPopulation` descreve a amostra real:

- `terminal_only`: há terminal válido e nenhum path incompleto;
- `all_runs`: há terminal válido e pelo menos um path incompleto;
- `all_runs_fallback`: não há terminal válido; os paths válidos incompletos são
  mantidos como fallback, sem NaN ou vazio silencioso.

Paths inválidos não alteram o rótulo da população válida; eles são revelados
por `invalidCount` e pela divulgação da UI. Se paths foram solicitados ou recebidos
mas nenhum é válido, `first_payout` aborta com erro explícito (`invalid`, `missing` e `excess`) em vez
de publicar placeholders numéricos que poderiam parecer um resultado zero. A
política legada de fallback de `lifecycle` permanece inalterada.

### `runNets`, ledgers e análises

Quando `collectRunNets` ou `collectRunLedgers` está ativo, `runNets`,
`runLedgers` e `runIds` descrevem a mesma amostra válida. `runIds` preserva os
índices originais quando um path first-payout é excluído. A média exportada é
reconciliada com `expectedNetUsd` na mesma população. Welch continua usando as
amostras válidas independentes; comparações pareadas com `per_run` alinham os
valores pelo ID original, não pela posição em arrays filtrados.

### UI, cash e evidência salva

- A UI divulga `paths com 1º receipt / denominador válido`, incompletos como
  interim e inválidos/ausentes. A tabela usa o mesmo denominador das taxas.
- `payoutReceiptAssumption = 'assumed_paid_on_receipt'` e a disclosure de caixa
  distinguem o Monte Carlo da simulação diária, que mantém a premissa de
  elegibilidade.
- Novos snapshots preservam os campos numéricos em `keyOutputs` e os metadados
  de receipt/população em `mcContext`; o histórico `scenario_save` também os
  preserva. Comparações alertam quando a evidência de receipt difere ou está
  ausente de um dos lados.
- `ENGINE_VERSION` foi para `r35-2026-12-23`, porque os resultados mudam. Registros
  antigos continuam legíveis e não são reescritos nem reinterpretados.

## 3 · Reprodução seeded before/after

Configuração idêntica nos dois motores: `lucid-50k-flex`, arbitragem
`include_dd` com DD 2.000, evaluation fee 98, additional profit 150, target
3.000, payout gross profit 2.000 e split 90%; `numRuns=300`, `seed=424242`,
`runSeedStrategy='per_run'`, `journeyMode='first_payout'`, `maxDays=90`, cobertura
de hedge ativa, ledgers e nets coletados. O baseline foi lido de `HEAD` em um
arquivo temporário e removido ao final.

| Métrica | Antes | Depois |
|---|---:|---:|
| `payoutCount` (rótulo terminal antes; receipt depois) | 5 | **128** |
| `payoutSuccessRatePct` | 1,67 | **42,67** |
| Paths com pelo menos um receipt | 128 | **128** |
| Eventos de receipt no ledger | 615 | **128** |
| Paths com múltiplos receipts | 102 | **0** |
| Status: stop / open / approved | 251 / 44 / 5 | **172 / 0 / 128** |
| `statSampleSize` | 256 | **300** |
| `incompleteCount` | 44 | **0** |
| `invalidCount` | 0 | **0** |
| `payoutSuccessDenominator` | 300 | **300** |
| `expectedNetUsd` | −2.148,78 | **−2.495,07** |
| Média de `runNets` | −2.471,775333 | **−2.495,071733** |
| `avgPayoutsPerRun` | 2,05 | **0,4267** |
| Soma de `runNets` | −741.532,60 | **−748.521,52** |
| `payoutReceiptAssumption` | `assumed_paid_on_eligibility` | `assumed_paid_on_receipt` |

Comparação path a path com o mesmo sub-stream por run:

| Verificação | Resultado |
|---|---:|
| Primeiro receipt idêntico | **128** |
| Primeiro receipt alterado | **0** |
| Paths sem receipt idênticos | **172** |
| Paths sem receipt alterados | **0** |

O número anterior de `payoutCount=5` não significava que só cinco paths tinham
receipt: havia 128 paths com receipt, muitos deles continuando no lifecycle ou
no ramo uncovered. A correção muda o que é contado como evidência; ela não inventa paths novos.

Outro caso seeded (`maxDays=45`, cobertura desativada) teve 3 paths incompletos;
`statPopulation='all_runs'`, `statSampleSize=runNets.length=300`, e a média de
`runNets` reconciliou com `expectedNetUsd`.

## 4 · Regressões determinísticas

`tests/monteCarloFirstPayoutIntegrity.test.ts` cobre:

- zero payout e closure antes do primeiro receipt;
- payout no último dia permitido;
- elegibilidade contratual sem cobertura ou sem room — nenhum receipt;
- branch uncovered permitido: 55 paths com exatamente um receipt no dia 14 em
  100 runs seeded; lifecycle teve 26 paths com múltiplos receipts;
- lifecycle multi-receipt versus primeiro receipt idêntico em `first_payout`;
- receipt seguido de stop e receipt em path aberto;
- inválidos, `approved` sem receipt, contradição entre count zero e valores de
  receipt, paths ausentes e excedentes;
- zero paths válidos aborta explicitamente, sem publicar estatísticas zeradas;
- reconciliação de `runNets`, `runLedgers`, `runIds`, médias e denominadores.

Os testes existentes de closure lifecycle e os goldens de paths sem receipt
continuam verdes.

## 5 · Validação final

- `npm run lint` (`tsc --noEmit`): **passou**.
- `npm test`: **814/814 testes, 78 suites, 0 falhas**.
- `npm run build`: **passou** (Vite emitiu apenas o aviso existente de chunks
  maiores que 500 kB).
- A reprodução seeded acima foi executada contra o baseline de `HEAD`; o arquivo
  temporário `monteCarlo.r35baseline.tmp.ts` foi removido.

## 6 · Arquivos das superfícies reconciliadas

- `src/utils/quant/monteCarlo.ts`, `src/types/quant.ts`
- `src/utils/quant/monteCarloAnalysis.ts`
- `src/components/MonteCarloModule.tsx`, `src/components/monteCarlo/displayModel.ts`
- `src/utils/payoutCash.ts`, `src/utils/quant/savedScenarioEvidence.ts`
- `src/App.tsx` (workspace/history evidence)
- `tests/quantEngine.test.ts`, `tests/displayModel.test.ts`,
  `tests/r6SavedSimulationEvidence.test.ts`,
  `tests/monteCarloFirstPayoutIntegrity.test.ts`
- audits históricos marcados como superseded e este relatório.
