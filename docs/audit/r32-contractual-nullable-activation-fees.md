# R3.2 — contractual activation fees and nullable activation (2026-12-23)

Scope: completion of the R3.2 contractual and nullable-activation-fee review on
`arena/44f79cb6-propquant-engine`. This records implemented behavior; it does not
turn synthetic simulation output into contractual proof.

## Data rule

- `pricing.activationFee.value === null` means **unknown**.
- `0` is accepted only when the structured record deliberately declares a known
  zero (for example, verified evidence or an explicit user entry).
- The legacy `PropFirmPreset.activationFeeUsd` field is now `number | null` too.
  `buildFirmPreset` and normalization do not reintroduce zero when the structured
  source is absent.
- In an old flat record, zero does not distinguish “no fee” from “not published”.
  Zero or an absent value without structured evidence migrates to `null`/`missing`.
  Positive legacy values remain historical inputs. A deliberate zero can be
  entered again in the editable form.
- Catalog normalization preserves the canonical value and synchronizes the flat
  compatibility field. A legacy `flat=0` cannot overwrite a canonical `null`.

## Presets with unknown fees

These five records previously had `flat=0` with a missing canonical value. Both
fields are now `null`:

| Preset | Contractual status |
|---|---|
| `goat-funded-futures-daily-50k` | missing fee; warning retained, without a global criticality change |
| `tradeday-quick-pay-50k` | missing fee; warning retained, without a global criticality change |
| `blue-guardian-50k` | missing fee; warning retained, without a global criticality change |
| `apex-50k-eod-pa` | incomplete: activation/membership is not included in the $35 promo |
| `apex-25k-eod` | incomplete: activation is required within 7 days but its value is unpublished; account-version caveat retained |

No Apex fee was invented. Both Apex PA presets remain blocked in engines that
require a complete contract. The other presets were not promoted to `verified`
or treated as deliberate zero.

## Direct and downstream consumers

- `calculateArbitrage`: `null` invalidates the result; explicit zero is valid and
  produces `activationFeePaid: 0`; known values are preserved.
- Daily and Monte Carlo: a null input produces the existing fail-closed
  `ContractIncompleteError`; there is no fallback to the legacy flat value.
  Approval and random trajectory generators return no entries while the fee is
  unknown.
- Method 101: null produces `isValid=false` with a fee-specific message; explicit
  zero remains valid.
- The pure contractual payoff evaluator returns a blocked result for an incomplete
  contract (including Apex), with zero payout fields and no global exception. A
  manual zero commitment therefore cannot create Apex payout evidence.
- CSV, JSON, history, ratings, and exports: an unknown fee is blank,
  `Não calculada`, or `entryCostPct=null`; explicit zero remains `0`.
- Sanitized CSV continues to use the parser in `src/utils/dataset/csv.ts`, not
  naive comma splitting.

## Portfolio and UI

- A deleted `firmPresetId` is not silently replaced by the active firm. The account
  is marked and the joint matrix is invalidated.
- Changing a contract resets accumulated profit, prior days, drawdown, and
  upfront commitment instead of inheriting another contract’s state.
- `upfrontCashCommitmentUsd` accepts `null` in its type to represent unknown, but
  both portfolio engines reject it. They also reject an omitted commitment when
  a canonical contractual fee is unknown. Unknown commitments are never aggregated
  as numeric zero.
- Cash-dependent phases (external capital, unified/path-dependent simulation, and
  allocation/Pareto) return no result until the commitment is supplied or
  explicitly set to zero. Contract optimization and payoff evaluation do not
  acquire a global throw.
- Regressions in both portfolio engines verify that an explicit zero cash
  commitment cannot turn an incomplete Apex contract into payout evidence:
  payout opportunity and realized payout remain zero. This is not a fee fallback;
  `null` and omitted commitments remain rejected when contract fees are unknown.
- The portfolio form uses a blank placeholder for unknown values; zero requires
  an explicit user entry/confirmation.

## Apex and UProfit evidence

- Apex Monte Carlo digests for both incomplete PA presets were removed from
  `tests/fixtures/monteCarloBeforePayoutClosure.ts`. Tests assert that simulation
  fails for those presets and that a golden cannot be reintroduced silently.
  Lifecycle payout-path tests likewise exclude these presets while retaining
  their reset metadata and asserting that they generate no payout evidence.
- Remaining goldens and counts are **synthetic motor regression fixtures**, not
  contractual validation or forecasts. UProfit metadata does not validate DAY 2.0.
- UProfit DAY 50K now uses the official `2025-06-09` balance-based $1,100 DLL in
  both phases and separates evaluation/current-profit consistency dated
  `2025-06-09` from funded cycle-net-profit consistency dated `2025-07-03`.
  Applicability of those 2025 pages to DAY 2.0 remains unconfirmed.
- Sources reviewed: Apex EOD payouts and PA scaling pages; UProfit trading
  parameters and DAY payout policy. Their URLs and caveats are recorded in the
  presets and `ruleCaveats`.

## Limits that remain open

- Apex 25K still has no `payoutCapSchedule`; acceptance of the $1,000 fallback and
  of version applicability remains a separate review.
- Historical UProfit digest/safety-net differences and the Apex floor mismatch,
  potentially involving its $500 DLL cap, are not declared resolved here.
- Apex rules listed as not implemented in the drawdown audit (including platform
  and evaluation differences) remain model limitations, not proof of compliance.
- CI, production build, commit, and push are checked separately in the final
  acceptance report; local tests do not replace those steps.

## Validation

Final commands and counts are recorded in `docs/audit/r3-final-acceptance.md`
after the full validation run.
