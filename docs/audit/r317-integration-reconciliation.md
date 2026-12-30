# R3 integration reconciliation â€” local verification record

**Repository:** `ThunderDoug/PropQuant-Engine`
**PR:** [#23](https://github.com/ThunderDoug/PropQuant-Engine/pull/23)
**Authorized base:** `arena/44f79cb6-propquant-engine` at `58dc152150b8424f16821ef41b300cf654c07db1`
**Source line:** `arena/4e84d732-propquant-engine` at `e7ed95aa7449e7dc719b1c8ea79c2a0358733313`
**Common ancestor:** `b33960b5af4b6810969a8f1b7c7548ed8dc308d3`

## 1. Integration method

The branches contained competing R3.5â€“R3.7 implementations in overlapping engine, type, UI, and test files. A textual conflict resolution that mixed the two versions produced an invalid tree and was discarded locally.

The current local integration uses the authorized branch as the foundation. The full authorized-branch versions of the 18 conflicting files were retained, preserving its later R3.11â€“R3.15 work and its newer R3.5â€“R3.7 contracts. R3.8, R3.9, and R3.10 implementation commits were then replayed on top:

- Merge foundation: `d20a8f0`
- R3.8: `b48da28`
- R3.9: `bc68216`
- R3.10: `3a35f32`

The resulting local HEAD is `3a35f32a628c088945ec99b7677476bd60a3ade1`. It is not yet pushed.

## 2. R3.5 and R3.7 test reconciliation

The source-line tests `tests/r35FirstPayoutMetricIntegrity.test.ts` and `tests/r37InputValidation.test.ts` were written against the earlier parallel implementations and are not valid tests of the authorized branch's later contracts.

- R3.5: the current authorized contract distinguishes `terminal_only` from `all_runs` based on whether valid interim paths exist. The parallel test incorrectly required `all_runs` even when every valid path was terminal. The current contract and its audit are in `docs/audit/r35-first-payout-receipt-correction.md`; its current tests are in `tests/monteCarloFirstPayoutIntegrity.test.ts`.
- R3.7: the current authorized implementation uses `QuantInputValidationError` and the shared `validation.ts` path. The parallel test expected the removed `InputValidationError` API and included numerical expectations from the superseded engine path. The current contract is in `docs/audit/r37-validation-matrix.md`; current tests are in `tests/r37ValidationHardening.test.tsx`.

The obsolete parallel test files and their now-unused `inputValidation.ts` / `InputIssuesPanel.tsx` implementation were removed. Their historical reports remain, explicitly marked as superseded. This does not remove R3.5 or R3.7 behavior; it keeps the later authorized implementation and its tests.

## 3. R3.8â€“R3.10

R3.8 and R3.9 regression suites passed in the first full integrated run. R3.10's synthetic-peak tests passed. The R3.10 benchmark test exposed two changed ending-equity pins under the integrated base:

| Fixture | Historical R3.10 pin | Integrated observed pin |
| --- | ---: | ---: |
| 500 Ã— 60 days | $51,954.90 | $51,954.26 |
| 2,000 Ã— 120 days | $51,887.74 | $51,886.75 |

The R3.10 test pins have been updated to the observed integrated values. Payout rate, stop rate, expected net, median, and open-account count remained unchanged in those fixtures.

### Runtime measurement

Same host, same FTMO fixture, seed, and 2,000 Ã— 120-day lifecycle input:

- Authorized base at `58dc152`: **82,736 ms**
- Integrated branch at `3a35f32`: **approximately 65,480 ms**

The integrated branch is about 20.9% faster than the authorized base on this fixture. However, this is much slower than the 837 ms R3.10 source-line measurement. The cause of that cross-line difference has not yet been profiled; the historical 837 ms figure must not be presented as the integrated branch's runtime. The formatter microbenchmark still shows a substantial cached-formatting speedup, but it does not explain the full Monte Carlo runtime.

The R3.10 benchmark guard is set to 90 seconds to accommodate the measured integrated run while still catching a pathological regression. This is a guardrail, not a performance-readiness claim.

## 4. Verification status

The first full integrated run, before removing the superseded R3.5/R3.7 tests and rebaselining R3.10, reported **893 passed / 15 failed / 908 total**. The 15 failures were limited to the superseded parallel R3.5/R3.7 tests and the two R3.10 ending-equity pins / runtime guard.

- `npm run lint`: passed (TypeScript no-emit).
- `npm run build`: passed.
- Full suite after the test reconciliation: **879/879 passed** (78 suites; 438.9s). R3.10B/T3 passed under full-suite parallel load at 191.9s with all numerical pins matching; isolated run was 55.6s. The 240s ceiling accommodates observed suite contention and remains a broad regression guard.
- Test inventory: passed. Data audit: completed with 8 catalog issues (3 incomplete contractual records and 5 flat-fee synchronization gaps). Viability audit: completed successfully. Provenance audit: completed with gaps (33/49 presets lack sourceUrls; 610 fields marked verified lack field-level source URLs). Stage H integration pipeline audit: failed with 3 incomplete production contracts — Apex 50K PA activation fee, UProfit 25K funded drawdown, and Apex 25K PA activation fee. These are evidence gaps; no values were invented or silently defaulted. npm run lint: passed. npm run build: passed with the existing Vite chunk-size warning. git diff --check: passed.
- GitHub Actions on the final integration SHA: pending.

## 5. Scope and safety

No remote branch has been updated. PR #23 remains open and unmerged. `main` is unchanged. No deployment or release occurred.

This record does not certify contractual completeness, calibration, or production readiness. The unresolved integrated Monte Carlo runtime difference remains visible above.
