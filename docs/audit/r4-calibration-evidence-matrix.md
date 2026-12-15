# R4 · Matriz de Evidência de Calibração

> **Propósito:** todo parâmetro material do motor — valor original, status de
> evidência, fonte, **decisão de calibração** e requisitos restantes.
> Companheira de `docs/audit/r4-evidence-based-calibration-and-robustness.md`.
> Registro: `r4-2026-12-10` (`PROVENANCE_REGISTRY_VERSION`).
>
> **Regra:** decisão ∈ {`preservado`, `cenário modelado`, `evidência registrada`,
> `calibrado`} — **`calibrado` exige** `calibration.{method,dataset,sampleSize}`
> + fonte (regra R3) e ainda assim **não** vira `verified`.

## 1. Regenerar (fonte de verdade = código)

```bash
node_modules/.bin/tsx scripts/audit-provenance.ts            # veredito + exit 1 se violação estrutural
node_modules/.bin/tsx scripts/audit-provenance.ts --matrix   # cobertura por preset (coluna URLs por campo)
node_modules/.bin/tsx --test tests/r4CalibrationRobustness.test.ts   # 14 validações §10
```

## 2. Parâmetros de simulação (SCENARIO_INPUTS — decisão R4)

| id | Valor original | Status | Fonte/evidência R4 | Decisão | Requisito restante |
|---|---|---|---|---|---|
| `trading.winRatePct` | 58% | unverified | UI default Ciclo B; **nenhuma fonte publica P(dia) de avaliação** | **preservado** | trades diários de avaliação por firmante |
| `trading.rewardToRisk` | 0,75 | unverified | UI default; FundedNext Fev/2026 R:R **por trade** 1,49 (semântica ≠ TP/SL diário); inerte no modo padrão | **preservado** | TP/SL reais por conta ou troca de semântica documentada |
| `trading.dailyModel` | bernoulli_tp_sl_fixo | unverified | estrutura do motor (loop diário) | **preservado** | validação contra distribuições diárias reais |
| `trading.intradayAdverseOffsetUsd` | 0 | user_assumed | controle da UI (default desligado) | **preservado** | dados de MFE/drawdown intra-dia |
| `hedge.protectDoubleLossDefault` | true | verified (design) | R1 §5 + testes B-06 (artefato no repo) | **preservado** | — (custo +US$ 431 medido e reportado) |
| `hedge.executionCosts` | 0 | unverified | **R4:** faixas publicadas 2026 (CME tick values; RT ES/NQ $3,30–5,30; MNQ $0,60–1,10; slip 1 tick/lado) | **cenário modelado** (`executionCostPerDayUsd` 0/2/15/30 — nunca medições do nosso hedge) | extratos reais do hedge p/ calibrar a banda |
| `hedge.hedgeDuringFundedDefault` | true | unverified | tensão arbitrage×MC documentada (R1 §4); ΔE +861…+1.145 (R3/R4 multi-seed) | **preservado** | prática real de hedging em funded (sem fonte pública) |
| `sim.fundedWinRatePct` | **92% global** | unverified | **bounding R4:** FundedNext Fev/2026 (50/63% por trade; 82,1% ≥1 semana perdedora → p_dia 0,85–0,96 iid); Topstep 33,3% funded→payout; FPFX 45%; payout do modelo 45,4% ∈ [28,5–45%] | **preservado** (não identificável: fontes publicam por trade, não por dia) | **resultados diários** de contas funded por firmante/plano (ou trades/dia × win rate) |
| `sim.horizonDays` | 50 | user_assumed | escolha de método (R1) | **preservado** | — (semântica reportada) |
| `sim.numRuns` | 1000 | user_assumed | método (incerteza quantificada no R2) | **preservado** | — |
| `sim.seed` | 202611 | user_assumed | método (PRNG documentado) | **preservado** | — |
| `sim.journeyMode` | lifecycle | verified (design) | R1 §3 + goldens | **preservado** | — |
| `sim.prng` | mulberry32 | verified (design) | `prng.ts` + testes de determinismo | **preservado** | — |
| `sim.jointScenarioProbabilities` | 0,52/0,28/0,14 | unverified | autoria Ciclo H; **R4:** literatura (correlação 1–25% temporal, cauda) — EV do portfólio varia US$ 232 em p plausíveis | **preservado** (hipotético rotulado) | frequência de estados ou elicitação documentada |
| `sim.accountResetBehavior` | nao_modelado | missing | lacuna R1 §9 | **preservado** | modelo de tentativas sucessivas |
| `sim.crossAccountCorrelation` | nao_modelado | missing | lacuna Ciclo H; R4 confirmou insuficiência de coeficiente constante | **preservado** | série de retornos entre contas (tail dependence) |

**Nenhum parâmetro na coluna `calibrado`. Zero alterações de valor.**

## 3. Evidência contratual por campo (R4 — nível de campo)

| Preset | Campo(s) | Valor | URL por campo | Fonte |
|---|---|---|---|---|
| fundednext-futures-flex-50k | `fundedRules.profitBufferUsd` | 0 | `helpfutures.fundednext.com/en/articles/17229848` | regra oficial "Flex não tem buffer" |
| fundednext-futures-flex-50k | `maxWithdrawalPctBase` | 'profit' | idem | 50% lucro acumulado |
| fundednext-futures-flex-50k | `minWithdrawalUsd` / `maxPayoutUsd` / `maxWithdrawalPct` / `payoutCycleDays` | 250 / 1500 / 50 / 5 | idem | cap/min/ciclo oficiais (R1) |
| fundednext-futures-flex-25k | `profitBufferUsd` / `maxWithdrawalPctBase` / `minWithdrawalUsd` / `maxWithdrawalPct` / `payoutCycleDays` | 0 / 'profit' / 250 / 50 / 5 | idem | idem (cap 25K segue `unverified`) |
| fxify-futures-expert-50k | `fundedRules.profitBufferUsd` | 1000 | `intercom.help/fxify-futures/en/articles/10236063` | buffer zone oficial |
| fxify-futures-expert-50k | `maxWithdrawalPct` | 60 | idem | política de payout oficial (1º saque) |
| fxify-futures-expert-50k | `payoutCycleDays` | 14 | idem | ciclo oficial |

Métricas: campos com URL por campo **14** (era 4) · presets sem fonte
**38/49** · verified sem fonte **759** (era 823) · históricos **0**.

## 4. Achados de divergência (marketing × FAQ × binding)

| Item | Achado | Estado |
|---|---|---|
| FXIFY tiers 60→100% (5 saques) | 3 reviews secundárias confirmam a escada citando o help center; marketing oficial confirma "up to 100%" e 80/90; **review Nov/2026 relata mudança de plano/rebrand** | **base `unverified`** — exigir página oficial direta antes de promover |
| FXIFY split exibido × entrega |80% no marketing pode entregar 60% no 1º saque (duas multiplicadores: % de saque × split) | documentado no relatório |
| FundedNext Flex | "Flex does not use a buffer rule (buffer only Rapid Daily)" — oficial | verificado por campo (URLs acima) |
| FTMO/the5ers/blue-guardian | sem teto de lote oficial → ausente nos presets | ausência honesta preservada |

## 5. Fila de re-verificação (38 presets sem `sourceUrls`)

tradeify-select-flex-50k · lucid-lucidflex-50k · topstep-combine-50k-xfa ·
tradeify-select-daily-50k · mffu-rapid-intraday-50k · alpha-futures-zero-50k ·
fff-premier-plus-eod-50k · fff-prime-50k · goat-funded-futures-daily-50k ·
bulenox-momentum-50k · fundednext-futures-rapid-daily-50k ·
tradeday-quick-pay-50k · uprofit-day-eod-50k · apex-50k-eod-pa ·
tpt-test-pro-50k · ftmo-1step-50k-cfd · plutus-lightning-freedom-50k ·
fundingtraders-instant-50k · onefunded-1step-50k-cfd · elite-trader-1step-50k ·
blue-guardian-50k · ftmo-std-10k · ftmo-std-25k · funding-pips-std-10k ·
funding-pips-std-25k · funding-pips-pro-10k · fundednext-stellar-15k ·
fundednext-stellar-25k · the5ers-high-stakes-10k · the5ers-high-stakes-20k ·
onefunded-1step-10k-cfd · onefunded-1step-25k-cfd · lucid-lucidflex-25k ·
tradeify-select-flex-25k · bulenox-momentum-25k · uprofit-25k-eod ·
tpt-test-pro-25k · apex-25k-eod

**Com fonte (11):** lucid-50k-flex · funding-pips-std/pro-100k · ftmo-std-100k ·
fundednext-stellar-100k · the5ers-high-stakes-100k · topstep-50k · apex-50k ·
**fundednext-futures-flex-50k · fundednext-futures-flex-25k · fxify-futures-expert-50k (novos em R4)**.

## 6. Regras de atualização

1. Promover status só com URL + data de coleta (workflow do relatório R3 §4.3).
2. Calibrar só com Categoria 1 da Seção 6 do relatório R4 (método+dataset+amostra).
3. Bandas de custo são **cenários** — nunca renomear para "observado".
4. Novo parâmetro material → entrada no registro com status honesto; audit e
   14 testes R4 + 13 R3 devem continuar verdes.
5. `calibrated` nunca é atalho para `verified` (teste R3-T3).

## 7. Consistência de superfícies

| Superfície | Campo |
|---|---|
| UI (MC) | barra `mc-evidence-summary` + seletor de custo com rótulo de cenário |
| UI (presets) | badges incl. `Calibrado` (azul, nunca verde) |
| Registro salvo | `SavedSimulation.evidenceSnapshot` |
| Payload IA | `evidenciaCenario` + `custoExecucaoDiarioUsd` |
| Exportação/clone | JSON roundtrip do `EvidenceSummary` (testes R3-T10/T11) |
| CI | `Audit provenance` (fail-closed, registro `r4-2026-12-10`) |
