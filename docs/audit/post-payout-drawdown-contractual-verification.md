# Drawdown floor after a payout: contractual verification and correction (2026-12-23)

Base: `d03bf4f7ee08f02bddc72efdc4ef8b152c3a2c39`. Branch: `arena/44f79cb6-propquant-engine`. All pages below were read on 2026-12-23.

> **R3.5 note:** the r9/r10 engine-version statements below are historical. R3.5 later changed Monte Carlo first-payout receipt evidence and population accounting; see `r35-first-payout-receipt-correction.md` for the current `ENGINE_VERSION` and comparability rule.

Before this change, 12 presets kept the funded floor at "peak minus drawdown" for the life of the account. Official pages contradict that for 9 of them. Those 9 are corrected, a tenth had a wrong evaluation drawdown, and 2 stay as they were because no official source settles their rule.

**This verifies the floor after a payout, not whole programs.** Rules listed under "Not implemented" still make these presets differ from the contracts.

## Verified rules and what the engines do

| Preset | Funded drawdown | Floor | What moves it | Source |
|---|---|---|---|---|
| `ftmo-1step-50k-cfd` | $5,000 (10%) | returns to $45,000 (90%) | every payout; it then trails again from the initial balance | [FTMO](https://ftmo.com/en/trading-objectives/): "when a Reward is withdrawn and a new FTMO Account is provided, the Maximum Loss Limit fully resets, returning the first-day limit to 90% of the Initial Simulated Capital" |
| `fxify-futures-expert-50k` (legacy) | $2,500 | locks at $50,000 | first payout, or a peak of $52,500 | [payout policy](https://intercom.help/fxify-futures/en/articles/10236826-fxify-futures-payout-policy-for-standard-and-expert-accounts): "After each withdrawal, the max drawdown locks at the account's starting balance"; [MLL](https://intercom.help/fxify-futures/en/articles/10235835-maximum-loss-limit-mll-at-fxify-futures) for the balance lock |
| `fff-premier-plus-eod-50k` | $1,500 (unverified) | locks at $50,000 | first payout **request**, or a peak of $51,500 | [payout page](https://intercom.help/funded-futures-family/en/articles/15811464): "once you request your first payout, your drawdown gets brought up to base account size" |
| `fff-prime-50k` | $2,000 | locks at $50,000 | peak of $52,000; a payout does not move it | [Prime](https://intercom.help/funded-futures-family/en/articles/15808767) |
| `alpha-futures-zero-50k` | $2,000 | trails to $50,000 and stops | peak of $52,000; a payout does not move it | [MLL](https://help.alpha-futures.com/en/articles/9491999-maximum-loss-limit-mll); [Zero](https://help.alpha-futures.com/en/articles/11771813-zero-account-overview): "If MLL was at $49,200 before payout, it will be after as well" |
| `uprofit-day-eod-50k` | $2,000 (2025 DAY; historical) | locks at $50,000 | peak of $52,000 | [DAY parameters](https://uprofit.com/es/ayuda/parametros-para-operar-en-nuestras-cuentas-day-38280041407892): "inicia en $48,000 y se actualiza solo hasta $50,000" |
| `apex-50k-eod-pa` | $2,000 | locks at $50,100 | peak of $52,100 | [EOD drawdown](https://apextraderfunding.com/help-center/eod-trailing-drawdown-accounts/eod-drawdown-explained/) |
| `apex-25k-eod` | $1,000 | locks at $25,100 | peak of $26,100 | the same page for the lock at initial balance + $100; [EOD performance accounts](https://apextraderfunding.com/help-center/eod-trailing-drawdown-accounts/eod-performance-accounts-pa/) for the amount |
| `elite-trader-1step-50k` | $2,000, intraday | locks at $50,100 | **realized** profit of $2,100; until then it follows the highest unrealized equity | [1-Step plan](https://elitetraderfunding.app/help/how-the-1-step-plan-works) |

"Peak" is the highest end-of-day balance, except on Elite.

### FTMO reset

`DrawdownRule.resetAfterPayout` returns the high-water mark to the initial balance when a payout is booked. The floor becomes initial balance minus drawdown, so it follows the account size. Nothing is fixed at $45,000. Each cycle has its own trailing, and the previous peak is never reused.

The gross payout leaves trading equity. The net receipt goes to external cash and never returns to the account.

### Lock triggers

- *Balance.* The existing `_locked` methods: the floor trails to `initial + lockOffsetUsd` and stops.
- *First payout.* The existing `lockAfterFirstPayout` flag, already used by Topstep and Lucid.
- *Realized profit (new).* `lockTrigger: 'realized_profit'`. The floating peak keeps moving the floor, with no cap, until a closing balance reaches initial + offset + drawdown. The lock applies from the next day.

A request, its approval and its debit happen at the same daily close in every engine. FFF's "request" trigger and a "payment" trigger therefore give the same floor from the next day on. If a real request waits days for approval, the simulator does not show the floor moving during the wait.

## Other values corrected

| Preset | Field | Before | Now | Source |
|---|---|---|---|---|
| `fxify-futures-expert-50k` | share of profit above the buffer | 60% on every payout | 60/70/80/90/100%, fifth onward 100% | payout policy |
| | $5,000 cap | per payout | also the total for the account; the run ends there as `payout_limit_reached` | "total payouts received on that account" |
| `alpha-futures-zero-50k` | withdrawal limit | none | 50% of profit, still capped at $1,500 | "Withdraw up to 50% of your profits" |
| `apex-25k-eod` | drawdown, both phases | $1,500 | $1,000 | [EOD evaluations](https://apextraderfunding.com/help-center/eod-trailing-drawdown-accounts/eod-evaluations/) |
| | safety net | $1,600 | $1,100 | [EOD payouts](https://apextraderfunding.com/help-center/eod-trailing-drawdown-accounts/eod-payouts/) ($26,100) |
| `uprofit-day-eod-50k` | safety net | $2,000 | $2,500, still unverified | [DAY payouts](https://uprofit.com/es/ayuda/uprofit-day-politica-de-payouts-32526417608212) |
| `bulenox-momentum-25k` | evaluation drawdown | $1,500 | $1,000 | [Momentum](https://bulenox.com/help-center/momentum) |

The $5,000 FXIFY total is counted on gross payouts. The amount is verified; counting it on gross is an **operational assumption**, because the page does not say gross or net. Its worked example calls the amount before the split "Payout 1", which is suggestive but not a definition.

## Not changed, because the evidence does not settle it

- **`bulenox-momentum-50k` and the `bulenox-momentum-25k` Master account.** No official text on the Master floor was found, and Fast Track rules are not evidence for Momentum. The official $1,000 for the 25K covers the qualification account only. With $1,000 and the unconfirmed floor, every payout (minimum and maximum both $1,000) would close the Master account, so its $1,500 stays and is now marked `unverified`.
- **`uprofit-25k-eod`.** Its page could not be read.
- **Contact with the floor.** FTMO writes "drops below"; Elite writes both "falls below" and "if you hit". The engines still close an account at the floor, on every preset. This is the simulator's existing convention, **not** a verified term for FTMO or Elite.

## Historical applicability

| Program | What is known |
|---|---|
| FTMO 1-Step | same text in an archived copy of 2026-10-31. The FTMO Account agreement itself is not public |
| FXIFY Expert | same text in an archived copy of 2026-08-04. FXIFY Futures became Futureify on 2026-10-22 and [existing accounts keep their rules](https://futureify.com/blog/fxify-futures-becomes-futureify/). Expert is no longer sold, so the preset is labelled `LEGADO` and is kept |
| Premier+ | current text. One FFF page lists a $2,000 drawdown without saying for which version, so $1,500 stays unverified |
| Apex 25K | the $1,000 drawdown is in archived copies of [EOD evaluations](https://web.archive.org/web/20260325193319/https://apextraderfunding.com/help-center/eod-trailing-drawdown-accounts/eod-evaluations/) and [EOD performance accounts](https://web.archive.org/web/20260325193329/https://apextraderfunding.com/help-center/eod-trailing-drawdown-accounts/eod-performance-accounts-pa/) from 2026-03-25. The $26,100 safety net is in a copy of [EOD payouts](https://web.archive.org/web/20260504202951/https://apextraderfunding.com/help-center/eod-trailing-drawdown-accounts/eod-payouts/) from 2026-05-04. These are the earliest copies opened, not effective dates: no page says when the values started or which accounts they cover. **Do not read the old $1,500 and $1,600 as proven wrong for older accounts** |
| UProfit DAY | pages dated 2025-06-09 and 2025-07-03. The preset pairs these DAY terms with DAY 2.0 pricing, and whether they apply to DAY 2.0 is not confirmed |
| Bulenox 25K | same amount on 2026-09-04; earlier values unknown |
| Alpha Zero, Prime, Elite | current text, with no claim about older accounts |

### How the presets state this (R3.1, 2026-12-23)

Three presets carried a doubt that only this document mentioned. The product now states it. No value, trigger or result changed.

| Preset | Rule | What is not known |
|---|---|---|
| `uprofit-day-eod-50k` | the $2,000 floor is `historical` (2025-06-09); the $2,500 safety net stays `unverified` (2025-07-03). The preset itself goes from `verified` to `unverified` | whether either applies to DAY 2.0, whose prices the preset uses. No DAY 2.0 rule was assumed |
| `fxify-futures-expert-50k` | the $5,000 cap and the 60/70/80/90/100% progression stay `verified` | whether the cap counts gross or net payouts. Gross is an operational assumption |
| `apex-25k-eod` | $1,000 in both phases and the $1,100 safety net stay `verified` | when they started, and which accounts they cover |

- `ContractualValue.uncertainApplicability` holds the earliest source date, the published effective date (`null` when none was found) and the reason. `status` describes the rule; this field describes the accounts it reaches.
- `fundedRules.maxTotalPayoutsBasis` holds the evidence for gross or net, apart from the evidence for the cap amount. The engine only implements gross. A preset with a cap and no verified basis gets the caveat, including one edited before this field existed.
- `validateFirmContract` turns both into `ruleCaveats`. They appear in the preset table, the arbitrage, daily, Monte Carlo and portfolio screens, saved scenarios, the history and the exports.
- Comparing two saved scenarios warns when their caveats differ. A record saved before this change is described as "ressalvas não registradas", not as free of caveats, and its values are not rewritten.
- Changing a value in the edit form removes the caveat from that value only.
- `CURRENT_CATALOG_VERSION` goes to `2026-nov-contractual-v6`, because a browser with v5 stored would otherwise keep the old evidence. `ENGINE_VERSION` stays `r10-2026-12-23`: the 60 presets give the same Monte Carlo output as before.

## Not implemented

These are published rules that the presets or engines do not apply. None of these programs should be called fully verified.

- **Elite:** after 20% profit, losing 35% or more of total profit may close the account. Its alert says this is not simulated. Another section of the same page says the drawdown is "removed permanently", which conflicts with a permanent minimum balance; the lock at $50,100 follows the more specific text. Caps by cycle for purchases from 2026-07-28 are not applied either.
- **Alpha:** the 50% limit is applied; other restrictions of the program were not reviewed.
- **FFF:** new profit required between payouts ($500 on Prime, $1 on Premier+), and Prime's $2,500 cap from the second payout.
- **Apex:** six payouts per account, and rising caps on the 50K. The evaluation floor also differs by platform. On the 25K, the official pages also list a $500 daily loss limit in evaluation (by tier on the performance account), at least $100 of profit on each qualifying day and no minimum number of evaluation days; the preset has no daily loss limit, no minimum daily profit and five evaluation days.
- **UProfit:** the DAY payout page lists 30% consistency; the preset has none.
- **FXIFY:** the 30-day wait after the cap, and the live-account review.

## Effect on results

Accounts already funded, 100 runs, seed 7, one stream per run, no fees or hedge, risk of 15% of the drawdown, reward-to-risk 1.2, 60% win rate. These are synthetic runs that compare two versions of the rules. They are not forecasts.

| Preset | Closed by a payout, 45 / 120 days | Payouts per run, 45 days | Net per run, 45 days | Net per run, 120 days |
|---|---|---|---|---|
| `ftmo-1step-50k-cfd` | 75 / 85 → 0 / 0 | 0.94 → 1.32 | $5,361.30 → $7,661.97 | $5,982.57 → $19,493.28 |
| `fxify-futures-expert-50k` | 28 / 51 → 0 / 0 | 1.17 → 1.34 | $1,713.29 → $2,133.89 | $2,751.91 → $3,864.45 |
| `fff-premier-plus-eod-50k` | 2 / 7 → 0 / 0 | 3.45 → 3.15 | $2,051.37 → $1,904.82 | $3,038.53 → $3,628.61 |
| `fff-prime-50k` | 0 / 0 → 0 / 0 | 3.49 → 3.80 | $1,934.10 → $2,132.64 | $3,700.62 → $7,402.77 |
| `alpha-futures-zero-50k` | 5 / 7 → 0 / 0 | 2.34 → 3.51 | $2,893.41 → $2,786.71 | $3,384.00 → $5,580.31 |
| `uprofit-day-eod-50k` | 0 / 0 → 0 / 0 | 3.24 → 2.88 | $1,730.16 → $1,519.60 | $3,245.28 → $6,704.64 |
| `apex-50k-eod-pa` | 0 / 2 → 0 / 0 | 2.17 → 2.37 | $2,009.60 → $2,197.10 | $3,547.10 → $8,081.10 |
| `elite-trader-1step-50k` | 2 / 12 → 0 / 0 | 1.75 → 1.88 | $1,238.80 → $1,333.30 | $3,063.00 → $5,618.20 |
| `apex-25k-eod`, $150 risk | 0 / 0 → 0 / 0 | 1.04 → 1.65 | $646.30 → $1,021.20 | $3,410.20 → $4,020.30 |
| `bulenox-momentum-25k`, $150 risk | 0 / 0 → 0 / 0 | unchanged | unchanged | unchanged |

- The two 25K rows use the same dollar risk before and after. Otherwise the smaller drawdown would also shrink the risk. For them the pass rate of the evaluation (300 runs, 90 days) goes from 96.33% to 88.33%.
- FXIFY runs that reach the $5,000 total: 16 of 100 in 45 days, 78 of 100 in 120 days.
- **The other 50 presets give identical results** in four setups: funded for 45 and 120 days, evaluation plus funded for 90 days, and the app's default switches.

## Engine and saved results

- `computePhaseDrawdownFloor` stays the only floor formula. Daily, Monte Carlo, the lifecycle and the payout evaluator share it, together with `peakAfterPayout`.
- With the old rules restored in a test fixture, the engines reproduce the outputs frozen in `897ffab` for all 60 presets, so the differences above come from the presets' rules.
- `ENGINE_VERSION` goes from `r9-2026-12-23` to `r10-2026-12-23`. Saved results keep the version that produced them and are not recalculated. The saved-scenario list and the scenario comparison now warn when versions differ or are missing.
- `CURRENT_CATALOG_VERSION` goes from v4 to `2026-nov-contractual-v5`. Neither was released. Without the change, a browser with v4 stored would keep the old rules. The evidence corrections below take it to v6.
- Presets edited by the user are kept as they are. The "edited preset" notice, which only some firms had, now covers all of them.
- The preset table describes how each funded floor locks or resets.

Known limits:

- An account that enters the lifecycle engine with earlier payouts (`initialPayoutsCompletedCount`) does not start with the first-payout lock. This already applied to Topstep and Lucid and no screen uses it. The caller can pass `initialHighWaterMarkUsd` instead. With a total cap, payouts stay blocked because the gross already paid is unknown.
- The two engines still count later payout cycles differently on 18 presets (`r3-final-acceptance.md`).

## Tests

- `tests/ruleApplicability.test.tsx` (9 tests, R3.1): the evidence of the three presets, where the caveats appear, saved and older scenarios, the comparison warning, stored catalogs, the edit form, and identical Monte Carlo ledgers with every field set to `verified`.
- `tests/postPayoutFloor.test.ts` (24 tests): FTMO in five account sizes and over three payouts; each lock and trigger one cent above, at and below; the corrected values; stored catalogs; the edit form. A separate implementation of the published rules explains every Monte Carlo ending on 8 presets. On FTMO the lifecycle gives the same account on all 100 paths, with every payout. Elite is tested on explicit paths, because the Monte Carlo ledger has no intraday peak.
- `tests/monteCarloPayoutClosure.test.ts` and part of `tests/dailyLifecycleParity.test.ts` use the previous rules from `tests/fixtures/fundedRulesBeforeFloorCorrection.ts`. On FTMO and FXIFY the current rules no longer let a payout close an account, so the closure check needs them.
- The Stage 0 validation snapshot changed in two entries: FXIFY loses the "withdrawal base not verified" warning, and Bulenox 25K gains one for the Master drawdown.

Passing tests and CI show that the code applies the rules in the tables. They do not verify the contracts.
