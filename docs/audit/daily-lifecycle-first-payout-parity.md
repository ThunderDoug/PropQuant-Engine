# Daily / contractual lifecycle: first-payout parity (2026-12-23)

Scope: `ftmo-1step-50k-cfd` and `fxify-futures-expert-50k`. Base: `4b390243989c4b4c9bbb936f007ed930525d8135`. This follows item 2 of "Known differences outside Funding Pips" in `r3-final-acceptance.md`.

All paths, fees and hedges below are synthetic. Matching engines means they apply the same rules to the same inputs. It does not verify the firms' contracts.

> **Update, engine `r10`.** Both presets now have a different floor after a payout (`post-payout-drawdown-contractual-verification.md`). With it, a payout always leaves more than $50 of room, so the coverage rule no longer blocks one on these paths and the 72 and 7 become 0. The numbers below describe the previous floor, which the tests keep in a fixture.

## Result

The two engines were not given the same inputs. The R3 comparison ran Daily with "only withdraw after covering hedge + fees" switched on and a $1,000,000 fee. The lifecycle had no way to receive that rule. It now has one, and with the same inputs the first payout matches on every path tested.

| 100 random paths, coverage required, $1M fee | FTMO | FXIFY |
|---|---|---|
| Before: only Daily has the rule | 72 differ | 7 differ |
| After: both have the rule | 0 differ | 0 differ |
| Paths that pay, rule on and not covered | 19 | 85 |
| Paths that pay, rule off or covered | 91 | 91 |

## Proven causes

**1. Hedge coverage (both presets; all of the 72 and 7).** When coverage is required and not met, Daily and Monte Carlo allow a payout only if at least $50 of room remains above the drawdown floor afterwards. The floor follows the account's peak and a payout does not lower it.

- FTMO withdraws all profit, so the account returns to $50,000. Room is $5,000 minus the peak profit. Above $4,950 of profit Daily blocks the payout.
- FXIFY keeps a $1,000 buffer and 40% of the rest. Room is $3,100 minus 60% of the peak profit, so the block starts later, above about $5,083. That is why it diverged less often.

**2. Payout target (only when the caller omits it).** Daily always has a target: `payoutGrossProfitUsd`, at least $100. In the lifecycle `payoutTargetUsd` is optional and absent means none. With a $4,000 target given only to Daily, 15 (FTMO) and 73 (FXIFY) of 100 paths differ. With the same value in both, none do. This did not contribute to the 72 and 7, where both had $100.

**3. Account status after the payout (a reporting difference).** When the payout leaves the account at or below its floor, both engines pay the same amount and leave the same equity. The lifecycle then reports `breached`. Daily stops at `Aprovado para Saque`, which by design ends its run and only says the payout went out. Daily also publishes the ending equity and the floor, and comparing them gives the lifecycle's answer on every path tested.

Not causes: decision order (both apply the daily-loss cap, check violations, then evaluate the payout), buffer, withdrawal limits, consistency, cycle length, qualifying days, daily loss and drawdown.

## How each engine reads the inputs

| Input | Daily | Lifecycle |
|---|---|---|
| Daily P&L | gross; subtracts `commissionAndFeesUsd` | must already be net |
| External fees | in cash and in coverage, never in equity | only read by the coverage rule |
| Broker hedge P&L | computed from the hedge factor | supplied by the caller, as a running total |
| Payout target | at least $100 | as given; absent means none |
| Split | `profitSplitPct` from the inputs | from the contract |
| Intraday loss | positive offset | negative P&L excursion |
| Payout | taken on the first eligible day | offered; the caller requests the net amount |
| Active-days target of the 10:1 mode | can delay the payout | no equivalent; not used here |

## What changed

- `eligibility.ts`: `allowsUncoveredPayout` holds the $50 rule once. Daily and Monte Carlo had one copy each and now call it, with the same behavior.
- `contractualLifecycleEngine.ts`: account options `requireHedgeCoverageForPayout` and `hedgeDuringFunded`; daily inputs `brokerPnlToDateUsd`, `feesPaidToDateUsd` and `feeRefundIfPaidUsd`. Off by default.
- `contractualPayoffEngine.ts`: applies the rule. A missing or invalid input blocks the payout and is named in `payoutBlockedReasons`. `payoutContractuallyEligible` stays purely contractual.
- `pathDependentPortfolioMonteCarloEngine.ts`: its account type excludes the option, because its sampled scenarios carry no broker P&L or fees. If untyped code sets it anyway, payouts are blocked.

The target needed no code change. Daily's $100 minimum decides nothing for these presets, because both contracts already require a $100 minimum withdrawal. Presets with a lower minimum withdrawal can still differ if a target below $100 is given to the lifecycle.

## Evidence

`tests/dailyLifecycleParity.test.ts` (15 tests) lets each engine choose its own first payout day, then compares day, gross debit, net receipt, ending equity, ending cash and whether the account is closed. Each preset has paid and blocked cases for the target, coverage, the $50 boundary, missing data, drawdown, consistency and minimum withdrawal. Commissions are tested by giving the lifecycle net and then gross P&L: only net matches Daily. Daily loss is tested on FTMO and the buffer on FXIFY, the only one of the two with each rule.

**The 72 and 7.** The random-path test reproduces both counts from the matrix test's settings: seed 7, one stream per run, 45 days, risk of 15% of the drawdown, reward-to-risk 1.2 and a 60% win rate. The original R3 paths and settings were not kept in any commit, release or CI artifact, so equal counts do not prove these are the same paths.

**Other presets.** With the coverage option unused, outputs of Daily, Monte Carlo, the lifecycle and the payoff function are identical to the base on all 60 presets, in evaluation and funded modes. With equal inputs, Daily and the lifecycle also agree on the first payout in all 59 presets that run, over 100 paths and five combinations of coverage, fee and hedge. In 11 of the 59 neither engine ever pays on these paths, so there the agreement only shows that both block. Both checks were one-time scripts and are not in the test suite.

## Left unchanged

- After a payout the lifecycle resets qualifying days only for some presets, so later payouts still differ on 18 presets, including these two.
- Resolved later: at this commit the Monte Carlo kept trading an account that a payout had left at or below its floor. It now closes the account at the payout. First payouts did not change. See `monte-carlo-post-payout-terminal-state.md`.
- `blue-guardian-50k` still cannot run in the lifecycle, because its cycle length is missing.
- Funding Pips caps are unknown and its payouts stay blocked. On Demand has no field in the app.
- The app's Portfolio screens use neither a payout target nor the coverage rule, while Daily and Monte Carlo start with coverage on. Their payouts are therefore not directly comparable on screen.
- Without the coverage rule, `calculateContractualPayoff` still measures `postPayoutDrawdownRemainingUsd` from current equity instead of the peak. No lifecycle decision uses it.
