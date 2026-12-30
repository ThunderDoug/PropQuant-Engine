# R3 · Final acceptance (2026-12-23)

Base: R2 `465a5996392ac3375370cdc10d226571b99b244f`. Work branch: `arena/44f79cb6-propquant-engine`. `main`, R0, R1 and R2 were not changed. CI run IDs are in the final report, because a commit cannot contain its own run.

CI success shows that the code builds and the tests pass. It is not contractual verification, economic calibration or production approval.

R3.2’s nullable activation-fee, Apex golden, UProfit metadata, direct downstream,
and portfolio/UI review is recorded in
[`r32-contractual-nullable-activation-fees.md`](./r32-contractual-nullable-activation-fees.md).
Its unknown-fee and fail-closed limitations are part of this acceptance, not
hidden by a green test run.

## A · Funding Pips parity

`tests/payoutParityMatrix.test.ts` compares the contractual lifecycle, the ordinary Monte Carlo, Daily and the path-dependent Monte Carlo over the same days. For each case it checks decision, payout day, gross account debit, net receipt, ending trading equity, ending external cash and terminal status.

Cases: Weekly, Bi-Weekly, ordinary target not met, cycle ready while an ordinary restriction fails, missing profile, invalid profile, unknown cap, synthetic verified cap, several cycles, termination before payout, On Demand, and Topstep/Lucid regression.

- Caps in these tests are synthetic. Funding Pips publishes none.
- The path-dependent Monte Carlo runs on the lifecycle engine, so those two are not independent evidence of each other.

### Known differences outside Funding Pips

These existed in R2 and were not changed.

1. **Qualifying days after a payout.** The lifecycle resets them only when the preset has `requireCycleNetProfit` or a Funding Pips profile. The Monte Carlo always resets them. Over 60 presets and 100 random paths each, the first payout day matched on every preset that runs. Later payout days differed on 18 presets, so lifecycle and Monte Carlo totals over several payouts are not interchangeable for them:
   `lucid-50k-flex`, `apex-50k`, `apex-50k-eod-pa`, `apex-25k-eod`, `tradeify-select-flex-50k`, `tradeify-select-flex-25k`, `alpha-futures-zero-50k`, `fff-premier-plus-eod-50k`, `fff-prime-50k`, `bulenox-momentum-50k`, `bulenox-momentum-25k`, `uprofit-day-eod-50k`, `uprofit-25k-eod`, `fundednext-futures-flex-50k`, `fundednext-futures-flex-25k`, `ftmo-1step-50k-cfd`, `fxify-futures-expert-50k`, `elite-trader-1step-50k`.
   Which behavior is right depends on each firm's terms and was not decided here.
2. **Daily and lifecycle** also differ at or before the first payout for `ftmo-1step-50k-cfd` (72 of 100 paths) and `fxify-futures-expert-50k` (7 of 100). Investigated later: only Daily had been given the hedge-coverage rule. The lifecycle now accepts it, and with the same inputs the first payouts match. See `daily-lifecycle-first-payout-parity.md`.
3. **`blue-guardian-50k`** cannot run in the lifecycle: its `payoutCycleDays` is missing, and the engine refuses it.
4. **Accounts closed by a payout.** Found later: the lifecycle closed an account that a payout left at or below its floor, and the Monte Carlo kept trading it. Both now close it. See `monte-carlo-post-payout-terminal-state.md`.

## B · On Demand and Striking warnings

- `payoutCycleHistory { strikeWarnings, bestDayBeforeCycleUsd }` is an explicit input of Daily, Monte Carlo (including the trajectory generators) and the lifecycle.
- Absent means unknown, and On Demand stays blocked. Zero warnings must be stated. A warning total that decreases also blocks. After an earlier payout, the best day before the cycle is required.
- Warnings reduce the trader's split (100%, 50%, 20%; the third closes the account). They do not reduce the gross debit. Random draws never create warnings.
- No preset uses On Demand and nothing activates it. The app has no field for this history, so On Demand is only available by calling the engines directly.
- The modeled table is for cycles chosen after 2026-12-07. The older four-warning table is not modeled (H-09).

## R3.2 validation checkpoint (2026-12-23)

- `npm run lint` — passed (`tsc --noEmit`) on the integrated rebase tree.
- `npm run build` — passed; Vite reported only the large-chunk warning.
- `npm test` — **802 tests, 802 passed, 0 failed** (78 suites).
- Focused conflict/R3.11–R3.15/R3.2 regression run — **69 passed, 0 failed**;
  both portfolio engine suites — **19 passed, 0 failed**, including explicit-zero
  Apex payout-evidence regressions.
- The integrated tree retains the remote R3.11–R3.15 lifecycle/evidence fixes
  and the R3.2 nullable-fee behavior. Apex PA payout-generating paths remain
  excluded where the activation fee is unknown; no fee was invented.
- CI run and push are recorded separately after the commit; local success is not
  contractual verification or production approval.

## C · Saved data

- Scenarios and history are restored from `localStorage`. The app has no file import for them.
- Unreadable scenarios are copied to `propquant_simulations_v1_corrupt` before the list is rewritten. Readable ones are kept.
- A field that an old record lacks stays empty ("não registrado", empty CSV cell, `null` in JSON). It is never zero and never derived.
- `avgGrossPayoutsReceivedUsd` always held net receipts, so old records are read as net and their gross debit stays unknown.
- The history and scenario CSVs prefix negative values with an apostrophe as formula protection. That was already the case.
- **Limitation:** cash flows have no transaction ID, so repeated equal amounts are added and cannot be recognized as duplicates.

Tests: `tests/payoutCashPersistence.test.tsx`.

## D · Disclosures

The four figures are gross debit on the firm account, net receipt, external cash and ending trading equity. Monte Carlo, Daily, Saved results, History, the AI context and the exports show them with one shared text (`src/utils/payoutCash.ts`). Portfolio shows trading P&L before payouts instead of ending equity, plus a text on external cash typed by the user. Both texts say that a receipt never increases trading equity.

## E · Pro 100K

Resolved: the later rerun used Standard's arbitrage inputs on the Pro preset. See `unified-economic-validation.md`.

## F · Reward cap

Funding Pips' help center (checked 2026-12-22) publishes no dollar cap for Standard 10K/25K/100K or Pro 10K/100K. It also does not say whether a cap would apply per payout, per cycle, in total, by program or by size. The scope is therefore unknown, not unlimited, and payouts stay blocked. The question for support is H-06 in `finalization-deep-research-handoffs.md`.
