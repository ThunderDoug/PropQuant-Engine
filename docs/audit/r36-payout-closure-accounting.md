# R3.6 — Monte Carlo payout-induced closure accounting integrity

Baseline: `2404841a5e9990f33bba6211780c8dc197290431` (`Complete R3.5 receipt-based first-payout semantics`).

Branch: `arena/44f79cb6-propquant-engine`.

Scope: accounting for a receipt whose gross debit leaves a funded account at or below its drawdown floor. This is a technical accounting correction, not a verification of a firm's contract or a production release.

## 1. Root cause

The Monte Carlo terminal accounting used only `status === 'Reprovado (Stop)'` to apply the legacy drawdown stop adjustment. That status now has two different causes:

1. a daily-loss or trading-drawdown breach, where the existing economic stop adjustment is retained; and
2. `post_payout_drawdown_breached`, where the payout's gross debit has already reduced trading equity and the floor check has terminated the account.

In the second case there is no new trading loss on the payout day. Applying `activeDdLimit` again conflated a contractual threshold/terminal classification with a cash flow. Daily and the contractual/path-dependent engines already book the gross debit and net receipt in their respective ledgers without that extra charge. The first-payout Monte Carlo mode also retained the receipt valuation.

The correction is deliberately narrow: `post_payout_drawdown_breached` does not receive the legacy trading-stop adjustment. Genuine trading stops, first-payout probability/receipt logic, confidence-interval formulas, input validation, terminal labels, intraday modeling, and contractual floor rules are unchanged.

A related presentation issue was fixed in the same pass: `externalCashNetUsd` had been populated from `finalNetOutcomeUsd`/`expectedNetUsd`, which can include a genuine stop adjustment. New engine outputs now expose `externalCashNetUsd` (Daily), `expectedExternalCashNetUsd` (Monte Carlo mean), and optional per-run `runExternalCashNets`. UI, history, CSV/JSON, and saved evidence use those explicit cash fields. Old snapshots without the decomposition keep their economic result but report external-cash net as unavailable rather than inventing a split.

## 2. One accounting identity

For a funded phase, define:

- `E`: trading equity; `E0`: opening trading equity;
- `T`: trading P&L; `G`: gross payout debits;
- `X`: external cash; `X0`: opening external cash;
- `N`: validated net payout receipts; `H`: hedge/broker P&L;
- `R`: fee refunds; `F`: fees; `O`: other explicit cash flows;
- `S`: the explicitly modeled trading-stop adjustment, not a cash flow.

The ledgers and the economic result reconcile as one tuple identity:

```text
(E_end, X_end, FinalNet) =
  (E0 + ΣT - ΣG,
   X0 + ΣN + ΣH + ΣR - ΣF + ΣO,
   ΣN + ΣH + ΣR - ΣF + ΣO - S)
```

`FinalNet` is the per-run `finalNetUsd` / `finalNetOutcomeUsd` economic result. The pre-adjustment cash measure is `externalCashNetUsd` / `expectedExternalCashNetUsd`; equivalently, `FinalNet = cashNet - S` for each run. It is not, on a genuine trading stop, a pure external-cash balance. `S` is `activeDdLimit` only for a daily-loss/max-drawdown trading stop in `include_dd` mode; it is zero for `post_payout_drawdown_breached`, for non-stop terminal states, and for `fee_only` stops. The drawdown floor itself never appears as a cash-flow term.

The gross debit belongs only in `E`; only the validated net receipt belongs in `X`. A payout opportunity is neither `N` nor `G`. The path-dependent engine uses the same `E`/`X` distinction, but it does not infer `H` or `F`: those enter only when explicitly supplied as cash flows. Lifecycle similarly validates `N` and computes `G`; broker/fee running totals supplied for coverage must be included explicitly when reconciling its external cash.

## 3. Reproduced fixture and complete reconciliation

Synthetic r9 FTMO fixture (the fixture is not a contractual claim): 14 winning days of `+$358`, opening trading equity `$50,000`, trailing EOD floor with `$5,000` drawdown, 90% split, no transfer fee, hedge factor `1`, no fees unless stated.

| Quantity | Reconciliation |
|---|---:|
| Trading P&L `ΣT` | `14 × 358 = +5,012.00` |
| Hedge mirror `ΣH` | `-1 × 5,012 = -5,012.00` |
| Gross payout debit `ΣG` | `5,012.00` |
| Validated net receipt `ΣN` | `5,012 × 90% = 4,510.80` |
| Ending trading equity | `50,000 + 5,012 - 5,012 = 50,000.00` |
| Post-payout floor | `55,012 - 5,000 = 50,012.00` |
| Terminal test | `50,000 <= 50,012` → `post_payout_drawdown_breached` |
| External-cash flow `ΣN + ΣH` | `4,510.80 - 5,012 = -501.20` |
| Trading-stop adjustment `S` | `0` for payout-induced closure |
| Correct final net | `-501.20` |
| Former erroneous result | `-501.20 - 5,000 = -5,501.20` |

With opening external cash of `$1,000`, external cash is `$498.80`; the path-dependent engine reports `$1,000 + $4,510.80 = $5,510.80` because it has no broker P&L input in that fixture. These are different, explicitly named scopes, not an offset to force equality.

| Engine | Terminal/account result | Gross / net | Ending trading equity | Final net or external cash |
|---|---|---|---:|---|
| Daily | `Aprovado para Saque`; the shared floor predicate independently says closed | `5,012 / 4,510.80` | `50,000` | `-501.20` |
| Monte Carlo lifecycle | `Reprovado (Stop)`, `post_payout_drawdown_breached` | `5,012 / 4,510.80` | `50,000` | `-501.20` |
| Monte Carlo first-payout | `Aprovado para Saque`, `first_payout_approved` | `5,012 / 4,510.80` | `50,000` | `-501.20` |
| Contractual lifecycle | `breached`, same transition reason | `5,012 / 4,510.80` | `50,000` | external cash = opening + net + supplied hedge/fees |
| Path-dependent Monte Carlo | `breached`; portfolio stop after the closing period | `5,012 / 4,510.80` | `50,000` | `5,510.80` from opening cash + one net receipt |
| Unified Phase 9 | payout opportunity remains a snapshot, not a withdrawal | opportunity unchanged | not modeled as equity | `1,000.00` without explicit inflow; `5,510.80` with one explicit `$4,510.80` inflow |

Additional reproduced values:

- With a `$500` evaluation fee, the same closure has final net `4,510.80 - 5,012 - 500 = -1,001.20`.
- With coverage on and hedge factor `0.1`, the covered closure has `H=-501.20` and final net `4,510.80 - 501.20 = 4,009.60`.
- A 15-day no-closure path at `+$357` per day books one `$4,998` gross debit and one `$4,498.20` net receipt, remains active, and has final net `-856.80` after the fifteenth day's `-5,355` hedge mirror. Its first-payout value is `-499.80`.
- A genuine one-day trading stop with a `-$5,000` input is capped to `-$1,500` trading P&L, produces `+$1,500` hedge P&L, ends at `$48,500` equity, and retains `S=$5,000`: external cash net is `+$1,500`, while final economic net is `1,500 - 5,000 = -3,500` in Daily and Monte Carlo; lifecycle ends breached with the same equity and no receipt.

## 4. Required regression matrix

`tests/payoutClosureAccounting.test.ts` adds nine focused tests; `tests/monteCarloPayoutClosure.test.ts` retains its floor/terminal pins and updates the one obsolete accounting pin. `tests/payoutCashPersistence.test.tsx` and `tests/r6SavedSimulationEvidence.test.ts` pin the new cash-field/save-version behavior and the unknown value for legacy records.

| Case | Evidence |
|---|---|
| Reported payout-induced closure | Exact path, gross/net/equity/floor/final-net reconciliation in Daily, MC, lifecycle and path-dependent; Phase 9 explicit-cash boundary checked separately |
| Trading stop | One drawdown charge retained in Daily and MC; lifecycle terminal equity and zero receipt checked |
| Payout without closure | Account continues, one receipt/debit only, first-payout and lifecycle valuations reconciled |
| Floor above / at / below | `$4,900.01`, `$4,900`, and `$4,899.99` drawdown fixtures; closure and accounting checked |
| Hedge coverage on/off | Covered `0.1` closure, uncovered `1.0` closure, and uncovered blocked path checked separately |
| Positive/negative hedge outcomes | A losing day produces `+$100` mirror P&L and a winning day `- $358`; no payout cash is invented |
| Gross/net separation | Trading-equity and external-cash identities asserted independently |
| Duplicates/omissions | Excess receipt rejected; repeated post-closure scenario books zero additional receipt/debit; path-dependent closing period books one receipt |
| Cash versus economic result | Genuine stop keeps cash net `+$1,500` and final net `−$3,500`; new UI/saved fields and legacy `null` behavior pinned |

The path-dependent/lifecycle comparison is deliberately limited to the inputs those engines actually receive. It does not claim economic-result parity when broker P&L or fees were not supplied. Daily's approved label and lifecycle's breached label also remain distinct; the shared floor predicate, not a forced label change, establishes account closure.

## 5. Validation and delivery

Local validation on the working tree before commit:

- `npm run lint` (`tsc --noEmit`): passed.
- Focused existing payout/lifecycle/economic/cost suites: **128/128 passed**.
- Complete `npm test`: **823/823 passed across 78 suites**.
- `npm run build`: passed (only the existing large-chunk warning).
- Test inventory: **72 files covered by the npm test glob**.
- `audit-data`: exit 0, reporting seven catalog issues (null activation-fee sync and two incomplete contracts); no catalog files are changed by R3.6.
- `audit-viability`, `audit-provenance`, and `repro-inconsistencies`: exit 0; their existing diagnostic output is preserved, not treated as contractual verification.
- `git diff --check`: passed.

The exact final commit SHA, push, and GitHub CI run are recorded in the delivery summary. CI success is not contractual verification, economic calibration, or production approval.

## 6. Unresolved questions and preserved limitations

1. The r9 floor fixture is synthetic. Existing contract-evidence audits remain authoritative for real presets; this task does not change them.
2. Aggregate non-payout cash inflows still have no transaction IDs. Engine-generated payout events are prevented from repeating after absorbing closure, but arbitrary equal aggregate inflows cannot be transaction-level deduplicated.
3. Legacy saved Monte Carlo/Daily records do not contain a per-run decomposition between external cash and a genuine trading-stop adjustment. They remain readable with their economic result; the external-cash field is `null`/unavailable instead of reusing that result as cash.
4. Path-dependent scenarios do not carry broker P&L/fee running totals. Explicit cash flows are supported; inferring those missing economic inputs would be a separate modeling change.
5. Unified Phase 9 intentionally does not model account withdrawals, contractual drawdown, or equity closure; it books only explicit realized cash. Phase 3 portfolio survival is survival-only and has no payout/cash ledger. Neither is presented as a full economic-parity engine.
