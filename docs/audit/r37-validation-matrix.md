# R3.7 — Validation matrix and removed clamps

Data: 2026-12-23  
Scope: quantitative engines, contractual readiness, and numeric React inputs.

## 1. Validation contract

The common rule is **validate first, then calculate, then round for presentation**. A malformed value is never converted to zero, rounded into an integer, or clamped to a familiar limit. `QuantInputValidationError` carries a stable `field`, `reason`, and received `value`; simulation APIs fail closed. The arbitrage, sizing, Method 101, and capital-bonus APIs retain their existing `isValid: false` result contract and include the field error in `validationError`.

| Input / API | Accepted domain | Invalid or absent behavior |
| --- | --- | --- |
| General finite numbers | Finite JavaScript numbers within `±Number.MAX_SAFE_INTEGER` | `NaN`, infinities, non-numbers, and unsafe magnitudes throw a field error |
| Probabilities (`winRatePct`, `fundedWinRatePct`, statistical win rate) | Inclusive `[0, 100]` | Values outside the interval throw; no 5–95 or 50–99 clamp |
| Risk, take-profit, stop-loss, and required drawdown limits | Strictly positive where the calculation requires them | Zero, negative, non-finite, or missing values throw; no `$1`/`$25`/`$50` floor |
| Fees, execution costs, commissions, and permitted monetary inputs | Finite and non-negative; explicit zero is valid | Negative or non-finite values throw; no conversion to zero |
| Integer fields | Exact integers; no implicit rounding | Fractional values throw |
| Seeds | Unsigned 32-bit integers, including `0` | Invalid explicit seeds throw; only an omitted seed gets an automatic value |
| Monte Carlo `numRuns` | Integer `1…10,000` | Zero, negative, fractional, or excessive values throw |
| Monte Carlo `maxDays` | Integer `1…10,000` | The old 15–120 rounding/clamping is removed |
| Monte Carlo work | `numRuns × maxDays <= 10,000,000` | Excess work throws before allocation or execution |
| Bootstrap resamples | Integer `1…1,000,000` | Fractional, zero, negative, or excessive values throw |
| Daily entries | Finite P&L; non-negative peak/adverse offsets and fees; optional integer warning counts | Malformed entries identify their array index and field |
| Contractual critical numeric facets | Complete, finite, and in the rule-specific domain | Missing/null/unverified-active critical values block simulation with `ContractIncompleteError` |

### Explicit zero is data, not absence

The following remain valid when the surrounding rule permits zero: `activationFeeUsd: 0`, `additionalProfitUsd: 0`, `totalTargetUsd: 0`, `payoutGrossProfitUsd: 0`, evaluation/activation/monthly fees, execution cost, adverse offset, and an explicit zero daily-loss limit. An empty numeric React field is **not** zero: `parseNumericInput('')` returns `NaN`, and the engine reports the field error. Only an actually absent optional value receives a default.

## 2. Established statistical sentinels

These are insufficient-sample results, not malformed-input fallbacks:

- empty `quantile` → `0`;
- singleton `sampleVariance` and `standardError` → `0`;
- `studentTCi95` and `bootstrapCi95` → `null` for fewer than two samples;
- the existing paired small-sample sentinel is preserved;
- Monte Carlo summary numeric CI fallback behavior is unchanged.

A seed of `0` is a real deterministic state. Derived per-run seeds no longer use `|| 1` coercion.

## 3. Removed clamps — before/after examples

| Example | R3.6 behavior | R3.7 behavior |
| --- | --- | --- |
| `maxDays: 1` | Rounded and raised to 15 days | One day, subject to the work budget |
| `fundedWinRatePct: 200` | Clamped to 99 | Field error |
| `fundedWinRatePct: 1` | Clamped to 50 | Valid 1% scenario |
| `executionCostPerDayUsd: -5` | Treated as zero | Field error |
| Negative intraday adverse offset | Treated as absent/zero | Field error |
| `evaluationCycles: 1.9` | Floored to 1 | Field error |
| `customBonusPct: 201` | Clamped to 200 | Invalid capital-bonus result with field error |
| `computePhaseDrawdownFloor(..., ddLimit: 0, ...)` | `safeDd = 1` | `ddLimit` field error |
| Explicit seed `0` | Replaced by seed `1` | Preserved as seed `0` |

The finalization regression that intentionally tests a multi-day stop-out now passes `maxDays: 15` explicitly instead of relying on the removed horizon floor. This keeps that economic test focused on daily-loss behavior.

## 4. Contractual readiness

Strict checks now reject malformed active numeric rules instead of allowing a later `?? 0` or rounding helper to hide them. In particular, `uprofit-25k-eod` has no published funded drawdown value and is therefore **not simulable**. The Stage 0 golden and catalog readiness tests were updated to make that intentional fail-closed state explicit; no value was inferred from another plan.

The accepted R3.6 payout/closure accounting is unchanged: payout-induced closure remains **−$501.20**; a genuine one-day trading stop retains pre-stop external cash **+$1,500** and final economic net **−$3,500** after the retained stop adjustment.

## 5. UI behavior

Numeric inputs use the shared parser rather than `Number('') → 0` or handler-level `Math.max`/`Math.round` normalization. Monte Carlo and daily simulation catch validation failures, clear the summary, and render an error state instead of a stale or zeroed result. Funding Pips history preserves malformed supplied values for validation instead of silently dropping them. Failed Monte Carlo history records the actual validation message rather than mislabeling it as an incomplete contract.

Changing a firm or loading a saved scenario clears Monte Carlo summary/context evidence and dependent daily/portfolio results. Arbitrage, sizing, funded-101, hedge/protection, and execution-cost changes invalidate saved MC evidence. MC options and results are emitted together from the same render; saving includes them only as a complete pair with matching finite seed and run count. Failed previews, context-only records, and mismatched pairs save no MC summary/context evidence.

## 6. Verification

Final R3.7 checkpoint verification before commit: **832/832 tests passed across 78 suites** in about 11.5 minutes. `npm run lint` (TypeScript no-emit), `npm run build`, `git diff --check`, the focused R3.7 regression suite (**9/9**), and the numeric catalog probe (**60 presets, 0 invalid**) all passed. Production bundling retains the existing large-chunk advisory; it completed successfully. CI is tracked separately after the branch is pushed.
