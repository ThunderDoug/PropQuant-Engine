# R3 · Matriz de Evidência de Cenário

> **Propósito:** matriz viva e regenerável de TODO input material do motor —
> insumo, status, fonte, data de vigência e requisito de verificação.
> Companheira de `docs/audit/r3-scenario-provenance-and-calibration.md`.
>
> **Registro:** `r3-2026-12-10` (`PROVENANCE_REGISTRY_VERSION` em
> `src/utils/quant/provenance.ts`).

## 1. Como regenerar (fonte de verdade = código, não este documento)

```bash
node_modules/.bin/tsx scripts/audit-provenance.ts            # veredito + exit 1 se violação estrutural
node_modules/.bin/tsx scripts/audit-provenance.ts --matrix   # tabela desta Seção 3
node_modules/.bin/tsx --test tests/r3Provenance.test.ts      # 13 validações §10
```

O CI executa o audit a cada push (`.github/workflows/ci.yml`). Se o audit
falhar, **não** promova status nem edite valores: corrija a estrutura
(motivo/data/fonte) sem inventar dado.

## 2. Registro estático dos insumos de simulação (SCENARIO_INPUTS, 16)

| id | Label | Valor | Status | Origem | Fonte | Vigência/observação |
|---|---|---|---|---|---|---|
| `trading.winRatePct` | Win rate da avaliação (default da UI) | 58 % | unverified | illustrative_default | src/components/MonteCarloModule.tsx (useState 58) — default do Ciclo B, sem dataset | 2026-12-10 |
| `trading.rewardToRisk` | Relação risco/retorno (R:R) default | 0.75  | unverified | illustrative_default | src/components/MonteCarloModule.tsx (useState 0.75) | 2026-12-10 |
| `trading.dailyModel` | Modelo diário (Bernoulli win/loss com TP/SL fixos) | bernoulli_tp_sl_fixo  | unverified | design_decision | src/utils/quant/monteCarlo.ts (loop diário) | 2026-12-10 |
| `trading.intradayAdverseOffsetUsd` | Excursão adversa intradiária (offset) | 0 USD | user_assumed | ui_default | MonteCarloModule (mc-adverse-offset, default 0 = desligado) | 2026-12-10 |
| `hedge.protectDoubleLossDefault` | Proteção anti-loss duplo (F dinâmico) default ON | true  | verified | design_decision | docs/audit/r1-economic-result-semantics-and-correction.md §5 (correção do F dinâmico + testes B-06) | 2026-12-10 |
| `hedge.executionCosts` | Custos de execução do hedge (slippage/spread/comissão) | 0 USD | unverified | illustrative_default | src/utils/quant/monteCarlo.ts (brokerDailyPnl sem custos) | 2026-12-10 |
| `hedge.hedgeDuringFundedDefault` | Espelho de hedge na fase funded (default ON) | true  | unverified | engine_default | monteCarlo.ts (hedgeDuringFunded ?? true) — tensão documentada com o arbitrage (subsequentes puros) em R1 §4 | 2026-12-10 |
| `sim.fundedWinRatePct` | Win rate da fase funded (default do engine) | 92 % | unverified | illustrative_default | src/utils/quant/monteCarlo.ts (fundedWinRatePct ?? 92, clamp 50–99) | 2026-12-10 |
| `sim.horizonDays` | Horizonte da jornada (maxDays default) | 50 dias | user_assumed | ui_default | monteCarlo.ts (maxDays ?? 50) — semântica definida em R1 | 2026-12-10 |
| `sim.numRuns` | Nº de runs por simulação | 1000  | user_assumed | ui_default | MonteCarloModule (useState 1000) — incerteza medida em R2 | 2026-12-10 |
| `sim.seed` | Seed do PRNG (default da UI) | 202611  | user_assumed | ui_default | MonteCarloModule (seedInput 202611); PRNG Mulberry32 em prng.ts | 2026-12-10 |
| `sim.journeyMode` | Modo de jornada default (lifecycle) | lifecycle  | verified | design_decision | docs/audit/r1-economic-result-semantics-and-correction.md §3 (estimador + goldens) | 2026-12-10 |
| `sim.prng` | Gerador pseudoaleatório (Mulberry32, seed fixa) | mulberry32  | verified | design_decision | src/utils/quant/prng.ts + testes de determinismo R1-S9/R2-6 | 2026-11-01 |
| `sim.jointScenarioProbabilities` | Probabilidades padrão da matriz de cenários (p=0,52 / 0,28 / 0,14) | 0.52/0.28/0.14  | unverified | illustrative_default | src/components/PortfolioQuantModule.tsx (defaults da Fase 8) | 2026-12-10 |
| `sim.accountResetBehavior` | Reset/recompra de conta após stop | nao_modelado  | missing | model_gap | R1 §9 (limitações) | 2026-12-10 |
| `sim.crossAccountCorrelation` | Correlação entre contas/estratégias | nao_modelado  | missing | model_gap | Ciclo H §gaps (matriz de correlação inexistente) | 2026-12-10 |

**Requisito de verificação por status:**

| Status | O que torna o campo promovível a `verified` |
|---|---|
| `unverified` (ilustrativo/engine) | Fonte autoritativa (URL ou doc) **+** data de vigência/observação + ausência de limitação não resolvida |
| `user_assumed` (input de método) | Nunca vira `verified` por fonte — é escolha de método; documentar no registro |
| `missing` (lacuna de modelo) | Primeiro implementar o modelo; depois calibrar com dataset; nunca "chutar" valor |
| `verified` (decisão de projeto) | Já rastreável a artefato do repositório (R1/R2/testes) — manter apontando ao artefato |
| `calibrated` (futuro) | `calibration.method` + `calibration.dataset` + `sampleSize ≥ 1` + fonte do dataset — **continua contando como sem evidência completa para veredito `empirical`** |

## 3. Cobertura contratual por preset (gerado por `--matrix`)

<!-- gerado por scripts/audit-provenance.ts --matrix · registro r3-2026-12-10 -->

> Só as linhas `uprofit-day-eod-50k`, `fxify-futures-expert-50k` e `apex-25k-eod` foram
> atualizadas em 2026-12-23. As outras, e a fila da Seção 4, são de 2026-12-10; para o estado
> atual, rode `--matrix`. A versão da conta e a base do teto dessas três estão em
> `docs/audit/post-payout-drawdown-contractual-verification.md`.

| Firmante (preset) | Status geral | Fonte (sourceUrls) | Campos por status | Verified s/ fonte |
|---|---|---|---|---|
| lucid-50k-flex | verified | sim | verified:23 unverified:1 | — |
| funding-pips-std-100k | verified | sim | verified:23 unverified:1 | — |
| funding-pips-pro-100k | verified | sim | verified:23 unverified:1 | — |
| ftmo-std-100k | verified | sim | verified:24 | — |
| fundednext-stellar-100k | verified | sim | verified:23 unverified:1 | — |
| the5ers-high-stakes-100k | verified | sim | verified:23 unverified:1 | — |
| topstep-50k | verified | sim | verified:24 | — |
| apex-50k | verified | sim | verified:23 unverified:1 | — |
| tradeify-select-flex-50k | verified | NÃO | verified:23 unverified:1 | 23 |
| lucid-lucidflex-50k | verified | NÃO | verified:23 unverified:1 | 23 |
| topstep-combine-50k-xfa | unverified | NÃO | verified:20 unverified:4 | 20 |
| tradeify-select-daily-50k | verified | NÃO | verified:23 unverified:1 | 23 |
| mffu-rapid-intraday-50k | verified | NÃO | verified:22 unverified:2 | 22 |
| alpha-futures-zero-50k | unverified | NÃO | unverified:4 verified:20 | 20 |
| fff-premier-plus-eod-50k | unverified | NÃO | verified:19 unverified:5 | 19 |
| fff-prime-50k | unverified | NÃO | unverified:5 verified:19 | 19 |
| goat-funded-futures-daily-50k | missing | NÃO | unverified:10 missing:4 verified:10 | 10 |
| bulenox-momentum-50k | verified | NÃO | verified:21 unverified:3 | 21 |
| fundednext-futures-rapid-daily-50k | unverified | NÃO | unverified:4 verified:20 | 20 |
| tradeday-quick-pay-50k | unverified | NÃO | verified:16 missing:3 unverified:5 | 16 |
| uprofit-day-eod-50k | unverified | NÃO | verified:19 unverified:4 historical:1 | 19 |
| apex-50k-eod-pa | unverified | NÃO | verified:22 missing:1 unverified:1 | 22 |
| tpt-test-pro-50k | verified | NÃO | verified:24 | 24 |
| fundednext-futures-flex-50k | unverified | NÃO | verified:23 unverified:2 | 23 |
| ftmo-1step-50k-cfd | missing | NÃO | unverified:4 verified:18 missing:2 | 18 |
| plutus-lightning-freedom-50k | missing | NÃO | unverified:6 verified:10 missing:8 | 10 |
| fxify-futures-expert-50k | unverified | sim | verified:27 unverified:4 | — |
| fundingtraders-instant-50k | missing | NÃO | unverified:4 verified:16 missing:4 | 16 |
| onefunded-1step-50k-cfd | missing | NÃO | unverified:7 verified:12 missing:6 | 12 |
| elite-trader-1step-50k | unverified | NÃO | unverified:4 verified:20 | 20 |
| blue-guardian-50k | missing | NÃO | unverified:10 missing:8 verified:6 | 6 |
| ftmo-std-10k | verified | NÃO | verified:24 | 24 |
| ftmo-std-25k | verified | NÃO | verified:24 | 24 |
| funding-pips-std-10k | verified | NÃO | verified:24 | 24 |
| funding-pips-std-25k | verified | NÃO | verified:24 | 24 |
| funding-pips-pro-10k | verified | NÃO | verified:24 | 24 |
| fundednext-stellar-15k | verified | NÃO | verified:24 | 24 |
| fundednext-stellar-25k | verified | NÃO | verified:24 | 24 |
| the5ers-high-stakes-10k | verified | NÃO | verified:24 | 24 |
| the5ers-high-stakes-20k | verified | NÃO | verified:24 | 24 |
| onefunded-1step-10k-cfd | unverified | NÃO | unverified:7 verified:15 missing:2 | 15 |
| onefunded-1step-25k-cfd | unverified | NÃO | unverified:7 verified:15 missing:2 | 15 |
| lucid-lucidflex-25k | verified | NÃO | verified:23 unverified:1 | 23 |
| tradeify-select-flex-25k | unverified | NÃO | unverified:5 verified:19 | 19 |
| fundednext-futures-flex-25k | unverified | NÃO | unverified:5 verified:20 | 20 |
| bulenox-momentum-25k | verified | NÃO | verified:21 unverified:3 | 21 |
| uprofit-25k-eod | unverified | NÃO | verified:19 unverified:5 | 19 |
| tpt-test-pro-25k | verified | NÃO | verified:24 | 24 |
| apex-25k-eod | unverified | NÃO | verified:22 missing:1 unverified:1 | 19 |

**Leitura da coluna "Verified s/ fonte":** nº de campos `verified` do preset
sem `sourceUrl` **por campo** (o `methodology` documenta o quê foi afirmado;
a URL por campo ainda não foi preenchida — ver relatório §4.3). "—" = preset
com `sourceUrls` no nível do firmante.

## 4. Fila de re-verificação manual (41 presets sem `sourceUrls`)

Prioridade = uso no app. Para cada preset: abrir página oficial → extrair
valor + vigência → preencher `sourceUrls`/`sourceUrl` → rodar audit → commit
com URL e data. **Sem URL+data, status não muda.**

tradeify-select-flex-50k · lucid-lucidflex-50k · topstep-combine-50k-xfa ·
tradeify-select-daily-50k · mffu-rapid-intraday-50k · alpha-futures-zero-50k ·
fff-premier-plus-eod-50k · fff-prime-50k · goat-funded-futures-daily-50k ·
bulenox-momentum-50k · fundednext-futures-rapid-daily-50k ·
tradeday-quick-pay-50k · uprofit-day-eod-50k · apex-50k-eod-pa ·
tpt-test-pro-50k · fundednext-futures-flex-50k · ftmo-1step-50k-cfd ·
plutus-lightning-freedom-50k · fxify-futures-expert-50k ·
fundingtraders-instant-50k · onefunded-1step-50k-cfd · elite-trader-1step-50k ·
blue-guardian-50k · ftmo-std-10k · ftmo-std-25k · funding-pips-std-10k ·
funding-pips-std-25k · funding-pips-pro-10k · fundednext-stellar-15k ·
fundednext-stellar-25k · the5ers-high-stakes-10k · the5ers-high-stakes-20k ·
onefunded-1step-10k-cfd · onefunded-1step-25k-cfd · lucid-lucidflex-25k ·
tradeify-select-flex-25k · fundednext-futures-flex-25k · bulenox-momentum-25k ·
uprofit-25k-eod · tpt-test-pro-25k · apex-25k-eod

**Com `sourceUrls` (8):** lucid-50k-flex · funding-pips-std-100k ·
funding-pips-pro-100k · ftmo-std-100k · fundednext-stellar-100k ·
the5ers-high-stakes-100k · topstep-50k · apex-50k.

## 5. Regras de atualização (mantêm a matriz viva)

1. **Nunca** alterar `value`/`status` de campo contratual sem evidência em
   mão (URL + data de coleta). Correções de estrutura (motivo/data) são
   permitidas e são o que o audit exige.
2. Novo input material de UI/engine → adicionar entrada em `SCENARIO_INPUTS`
   com `status` honesto + `limitations` + `source` apontando ao código; o
   teste T6 (contagem/unicidade) deve continuar verde — atualizar o nº 16.
3. Cenário salvo guarda `evidenceSnapshot` da época (registry version);
   comparar salvo-antigo vs atual = comparar `registryVersion`.
4. Reclassificação `unverified → verified` só com os requisitos da Seção 2.
5. `calibrated` nunca é atalho para `verified` (teste T3).

## 6. Consistência de superfícies

| Superfície | Campo |
|---|---|
| UI (MC) | barra `mc-evidence-summary` — rótulo + registro + ponteiro à matriz |
| UI (presets) | badges Verified/Unverified/User assumed/Calibrado (azul)/Missing |
| Registro salvo | `SavedSimulation.evidenceSnapshot: EvidenceSummary` |
| Payload IA | `evidenciaCenario.{veredito, rotulo, contagens, ultimaVerificacao, registro, lacunas}` |
| Exportação/clone | JSON roundtrip do `EvidenceSummary` (testado T10/T11) |
