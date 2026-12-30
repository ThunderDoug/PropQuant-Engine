# Monte Carlo · account state after a payout (2026-12-23)

Base: `897ffabe367ab14c494ed7e4af3ccc0b7c789a21`. Branch: `arena/44f79cb6-propquant-engine`.

This is a technical correction: the Monte Carlo now obeys the drawdown rule already written in each preset at the moment of a payout. It does not verify that the preset describes the firm's contract. For the two presets that motivated the work it probably does not (see "Contract evidence").

> **Update, engine `r10`.** The FTMO and FXIFY floors, and seven others, were later checked against official pages and corrected: see `post-payout-drawdown-contractual-verification.md`. The rule in this document still applies, but with the corrected presets no payout closes an account in the setup below. The numbers here describe the `r9` presets, which the tests keep in a fixture.
>
> **R3.5 update:** lifecycle multi-receipt continuation and post-payout closure economics are unchanged. First-payout mode now stops after every booked receipt, including an allowed uncovered receipt. Aggregation counts a receipt followed by a stop or an explicitly open/interim outcome as receipt evidence; it does not infer a receipt from the terminal label alone. See `r35-first-payout-receipt-correction.md`.
>
> **R3.6 update (2026-12-23):** payout-induced closure no longer receives the generic trading-stop drawdown charge. The gross debit remains in trading equity and the validated net receipt remains in external cash; the floor/terminal classification is unchanged. Genuine trading stops retain their existing economic stop adjustment. New cash fields are `externalCashNetUsd` / `expectedExternalCashNetUsd`; the saved-evidence engine version is `r36-2026-12-23`. See `r36-payout-closure-accounting.md` for the identity and reconciliation. The table below records the current rule; its earlier historical examples are superseded only on this accounting point.

## Defect and cause

A payout debits its gross amount from the account, while the drawdown floor stays tied to the account's peak. The debit can therefore leave the account at or below its floor.

`runMonteCarloSimulation` checked the floor once a day, before the payout, and never again after the debit. The account stayed open with three consequences:

- It traded the next day with a minimum of $10 of room, and could recover and be paid again.
- The dynamic hedge divided the outstanding cost by that $10, which produced very large hedge gains or losses.
- A run that recovered, or that ended on the payout day, was reported as `Jornada Concluída`.

## Rule

| Step of a funded day | What happens |
|---|---|
| 1. Trading | P&L enters trading equity; daily loss and floor are checked (unchanged) |
| 2. Payout | the gross amount leaves trading equity; the net amount enters external cash |
| 3. **New check** | the floor is recomputed and compared with equity after the debit |
| 4. Next day | starts only if the account is still open |

**The account is closed when equity after the debit is at or below the floor.** One cent above, it continues.

- *At the floor counts.* This is the existing rule of the engines: `evaluateFloorBreach` uses `<=`, a Stage G test fixes the exact threshold, and the lifecycle engine already used `<=` after a payout.
- *Which floor.* The one the next day would use: the real peak, which a payout does not lower, plus the first-payout lock where the preset has one.
- *Other endings keep their rule.* Daily loss and drawdown during trading are unchanged. If the payout is also the last one the firm publishes, the run still ends as `Jornada Concluída`. In `first_payout` mode the run still ends as `Aprovado para Saque`.

A closed run ends on the payout day, so there are no later days, P&L, qualifying days, payout evaluations or receipts. It keeps its payout history, gross debits, net receipts and ending equity.

| Field | Value for a run closed by its payout |
|---|---|
| `status` | `Reprovado (Stop)`, counted in `stopInFundedCount` |
| `terminalReason` (new) | `post_payout_drawdown_breached`, the lifecycle engine's code |
| `closedByPayoutCount` (new, summary) | also shown in the Monte Carlo table, the AI context and saved history |
| Final net | before R3.6, `include_dd` charged the drawdown as for every other stop; after R3.6, `post_payout_drawdown_breached` adds no trading-stop charge |
| Net at first payout | taken before any genuine trading-stop charge; payout-induced closure therefore has the same value in both modes |

The comparison is one function, `isClosedByPayout`, used by the Monte Carlo and the lifecycle engine. Daily does not need it: its first approved payout ends the run, and its uncovered payouts require $50 of room. The path-dependent Monte Carlo runs on the lifecycle engine, which already closed these accounts.

`ENGINE_VERSION` is now `r9-2026-12-23`, because results saved by the two versions are not comparable.

## The three reported paths

Preset in funded mode, seed 7, one stream per run, 100 runs, 45 days, risk of 15% of the drawdown, reward-to-risk 1.2, 60% win rate, no fees, no hedge, coverage rule off.

| Path | At the first payout | Before | Now |
|---|---|---|---|
| FTMO, run 56 | day 24: debit $5,120, equity $50,000, floor $50,120 | 45 days, second receipt of $6,489.00 on day 45, net $11,097.00, `Jornada Concluída` | ends on day 24, net $4,608.00, closed by payout |
| FXIFY, run 10 | day 19: debit $2,466, equity $52,644, floor $53,020 | 40 days, second receipt of $3,085.56 on day 39, net $5,304.96 | ends on day 19, net $2,219.40, closed by payout |
| FXIFY, run 95 | day 16: debit $2,958, equity $52,972, floor $53,430 | 38 days, second receipt of $3,197.88 on day 37, net $5,860.08 | ends on day 16, net $2,662.20, closed by payout |

## Impact on all 60 presets

They were not the only affected paths. In the same setup 114 runs on 7 presets are closed by a payout, and 6 of them had been paid again.

| Preset | Closed by a payout, of 100 | Paid again before | Net per run before → now |
|---|---|---|---|
| `ftmo-1step-50k-cfd` | 75 (72 by the first payout) | 1 | $5,426.19 → $5,361.30 |
| `fxify-futures-expert-50k` | 28 (7 by the first payout) | 2 | $1,776.12 → $1,713.29 |
| `alpha-futures-zero-50k` | 5 | 1 | $2,906.91 → $2,893.41 |
| `fff-premier-plus-eod-50k` | 2 | 2 | $2,074.78 → $2,051.37 |
| `elite-trader-1step-50k` | 2 | 0 | unchanged |
| `bulenox-momentum-25k` | 1 | 0 | unchanged |
| `apex-25k-eod` | 1 | 0 | unchanged |

- The other 53 presets give identical results. In the 7 above, every run that no payout closed is identical too, and each closed run is the old run cut at that payout.
- Over 120 days, `bulenox-momentum-50k` and `apex-50k-eod-pa` are also affected.
- With an evaluation phase and the 10:1 method off, `fff-premier-plus-eod-50k`, `fff-prime-50k`, `uprofit-day-eod-50k` and `uprofit-25k-eod` are affected when hedge coverage is not required. On `fff-prime-50k` the $10 room had distorted the mean of 300 runs from about −$1,377 to −$1,691.
- With the app's default switches (10:1 method and hedge coverage on), no payout closed an account on any preset in 300 runs each.
- Exact contact with the floor is rare: 3 of 176 closures over 120 days, none of the 114 over 45 days.

In the default `shared_stream` mode all runs draw from one random sequence. When a run ends earlier, the following runs receive different draws, so for an affected preset the whole sample changes. Path-by-path comparison needs `runSeedStrategy: 'per_run'`.

## Tests

`tests/monteCarloPayoutClosure.test.ts` (13 tests):

- Both presets above, at and below the floor, to the cent: later days, payouts, cash, gross and net, status, reason and history.
- The first-payout lock, `include_dd` accounting, `first_payout` mode, the last published payout, and the reasons for daily-loss and drawdown stops.
- The three reported paths, against the old output frozen in `tests/fixtures/monteCarloBeforePayoutClosure.ts`.
- The lifecycle engine closing the same 72 and 7 accounts on the same payout for the same reason.
- All 60 presets: runs that no payout closed match digests taken from the base commit; no closed account trades or is paid; equity, cash and totals reconcile.

`tests/payoutCashPersistence.test.tsx` checks the new line on the screen. The digests are tied to the current presets: a deliberate preset change will fail them and print the new value. The lifecycle comparison stops at the first payout, because the two engines count later cycles differently on 18 presets (`r3-final-acceptance.md`).

## Contract evidence (not applied in `r9`; applied in `r10`)

Both presets keep the peak-based floor after a payout. Pages read on 2026-12-23 say otherwise:

| Preset | What the source says | Effect |
|---|---|---|
| FTMO 1-Step | [FTMO](https://ftmo.com/en/trading-objectives/): "when a Reward is withdrawn and a new FTMO Account is provided, the Maximum Loss Limit fully resets, returning the first-day limit to 90% of the Initial Simulated Capital" | floor of $45,000 after a payout, so a payout would not close the account |
| FXIFY Expert | [FXIFY Futures, now Futureify](https://futureify.com/faqs/general-rules/what-is-the-maximum-loss-limit-mll/): when a payout is processed the limit "locks permanently at your starting account balance". The page covers Flex and Direct. For Expert only third-party reviews say the same, and the page the preset cites does not mention it | floor of $50,000 after a payout, so a payout would not close the account |

With floors set that way in the same setup, no account is closed by a payout on either preset, and payouts per run go from 0.94 to 1.32 (FTMO) and from 1.17 to 1.32 (FXIFY). This was a rough check with a fixed floor after the first payout, not a model of either contract.

**So the closures reported above for these two presets follow from the preset data and should not be read as what the firms do.** The presets were not changed, because contract rules are outside this correction. The engine check is still needed: FTMO's page says that on its Instant account the limit does not reset, and that past 110% of the initial capital "a Reward withdrawal would breach the Limit".

Open points:

1. Settled in `r10` for 9 of the 12 affected presets. `bulenox-momentum-25k`, `bulenox-momentum-50k` and `uprofit-25k-eod` still have no official source for this floor.
2. Equity exactly at the floor. FTMO says equity cannot drop *below* the limit; Futureify says *to or below*. The engines apply "at or below" to every preset, during trading and after payouts.

Passing tests and CI do not settle either point.
