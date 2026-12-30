# Lucid × Funding Pips × Topstep · impacto económico reproduzível

**Sem calibração, sem validação externa e sem previsão.** Resultados abaixo são outputs reproduzidos do motor com parâmetros de teste fixos; documentam alterações de modelo, não resultados financeiros prováveis. Em particular, hedge economicamente modelado nunca quer dizer permitido nem executável.

## Comparação Monte Carlo: baseline → finalização

- Baseline = código em `68e934061134ac27ad71aaf05c2d7e12ae6342a9`.
- 60 presets × duas configurações (`def`, `x3`) = **120 saídas pareadas**, 2.000 runs, seed 7, horizonte 60 sessões, mesmos inputs e modo de journey.
- **39/120 saídas mudaram**; todas as que mudaram pertencem a Lucid, Funding Pips ou Topstep. As outras 81 saídas ficaram idênticas.
- “Saques” = contagem de runs com oportunidade de saque, não dinheiro recebido. `gross` é a média bruta de payout opportunities; `net` é o líquido consolidado do cenário. Não é ganho observado.

| Programa/configuração | Runs com payout: antes → depois | Saques/run: antes → depois | Net esperado USD: antes → depois |
|---|---:|---:|---:|
| LucidFlex 50K, `def` | 294 → 277 | 0,475 → 0,383 | −1.774,19 → −1.716,51 |
| LucidFlex 50K, `x3` | 267 → 255 | 0,780 → 0,461 | −827,05 → −1.196,75 |
| LucidPro 50K, `def` | 519 → 818 | 1,018 → 1,389 | −5.868,76 → −5.283,19 |
| LucidPro 50K, `x3` | 734 → 1.471 | 2,542 → 3,043 | −4.569,78 → −4.655,49 |
| LucidDirect 50K, `def` | 835 → 991 | 0,555 → 0,644 | −4.501,86 → −3.596,01 |
| LucidDirect 50K, `x3` | 1.248 → 1.862 | 2,685 → 3,263 | −2.702,48 → −2.358,26 |
| Topstep Standard 50K, `def` | 543 → 543 | 1,120 → 1,120 | −3.480,77 → −3.710,12 |
| Topstep Standard 50K, `x3` | 438 → 438 | 1,350 → 1,350 | −1.108,01 → −1.166,53 |
| Funding Pips Standard 100K, `def` | 70 → 76 | 0,072 → 0,085 | −7.507,52 → −7.508,11 |
| Funding Pips Standard 100K, `x3` | 27 → 36 | 0,019 → 0,033 | −7.660,57 → −7.595,58 |

`def` and `x3` are the labels in `/tmp/base.mts` run; `x3` raises the funded short target to 0.9% of account size. A daily P&L cap, the new payout schedule/cap, and $30 fees are all applied; the effect is not monotonic across firms. The full 120-result before/after dataset used for the comparison was generated from baseline `68e9340` and final source and held in `/tmp/before.json` and `/tmp/after3.json` (outside Git).

The LucidDirect difference does not assert that the account is more profitable. The per-number cap and fifth-payout stop are now applied, but a larger number of paths can meet payout eligibility in a 60-session, synthetic horizon.

## Portfolio replay

- 1,000 paths, 60 sessions, seed 7.
- Joint outcomes: +1.2% of account size with probability 60%, −1.0% with probability 40%, two accounts? No: one account per reported row, hedge ratio 1, session IDs supplied for each of 60 sessions.
- Lifecycle uses fresh account per evaluation phase. Payout-opportunity metric is cumulative opportunity only; it is neither realized cash nor adjusted for transfer fees.

| Preset | Baseline cumulative opportunity | Final | Opportunity probability baseline → final |
|---|---:|---:|---:|
| LucidPro 50K | $43.840 | $29.446 | 74,6% → 59,8% |
| LucidFlex 50K | $45.540 | $34.970 | 74,9% → 66,1% |
| Topstep Standard 50K | $47.352 | $34.789 | 75,9% → 67,1% |
| Funding Pips Standard 10K | $6.894 | $7.812 | 64,0% → 70,7% |

Topstep’s payout opportunity falls because the gross debit from account equity preserves the 10% split; a $30 transfer fee also reduces cash received, not the published gross opportunity. Funding Pips’ opportunity increases because the official 14-calendar-day cycle is represented as 10 trading sessions, rather than 14 trading sessions in the prior baseline. Calendar-to-session conversion is a model approximation around holidays; the contract’s clock is not replaced by “days operated”.

The method and seed are reproducible in `tests/unifiedCrossFirm.test.ts` and the current engine. The previously published table from the integration task is retained in `docs/audit/unified-integration-baseline.md` for historical comparison.

## Funding Pips rerun anchors

On 2026-12-22 pages were found that were inaccessible to the preceding run. Standard 100K lifecycle MC with 10,000 runs, seed 20261221: expected net −$6,834.40; SE $89.81. Paired CRN (1,000 runs, 60 sessions, seed 99):

| Preset | Eval pass % | Payout % | Stop % | Expected net | P95 broker outlay |
|---|---:|---:|---:|---:|---:|
| Standard 100K | 4,0 | 2,9 | 96,0 | −$7.339,90 | $24.313,60 |
| Pro 100K | 35,7 | 30,7 | 67,9 | −$21.390,04 | $59.871,40 |

**Correction (R3, 2026-12-23).** The Pro 100K row above used the Standard 100K arbitrage inputs on the Pro preset. The earlier report's −$13,526 / $43,441 is what the same model gives with Pro's own inputs. Both runs use `include_dd`, activation fee $0, additional profit $150, payout gross target $2,000, split 80%, no first-payout refund, refund at payout 4, `numRuns=1,000`, `maxDays=60`, seed 99, lifecycle mode and `per_run`:

| Arbitrage inputs on `funding-pips-pro-100k` | Mean | P95 broker outlay | Mean, published unknown cap | P95, published unknown cap |
|---|---:|---:|---:|---:|
| Pro: drawdown 6,000, fee 349, target 12,000 | −$13,526.29 | $43,441.40 | −$14,364.59 | $49,741.40 |
| Standard: drawdown 10,000, fee 399, target 13,000 | −$21,390.04 | $59,871.40 | −$22,227.40 | $66,171.40 |

The first two result columns need a payout cap, because R2 blocks Funding Pips payouts while the cap is unknown. The regression test in `tests/fundingPipsEconomic.test.tsx` uses a synthetic cap for them; it is not a published term. The last two columns are what the committed preset gives today.

The original harness is still not in GitHub, so its inputs were inferred: Pro's committed preset values reproduce all five published Pro statistics (evaluation pass, payout and stop rates, mean and P95). No seed or assumption was changed. `unc-fp-economic-crn-pro-mean` is resolved. These are model-conditional results, not economic validation or calibration.
