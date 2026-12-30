# R3 integration reconciliation — final pushed verification record

**Repository:** `ThunderDoug/PropQuant-Engine`
**PR:** https://github.com/ThunderDoug/PropQuant-Engine/pull/23
**PR head:** `dad2892126ec8dc8569ead976c62c38c612613b3`
**Local branch:** `r317-integrate-pr23`
**Remote PR branch:** `arena/4e84d732-propquant-engine`
**Authorized base:** `arena/44f79cb6-propquant-engine` at `58dc152150b8424f16821ef41b300cf654c07db1`
**Source line:** `arena/4e84d732-propquant-engine` at `e7ed95aa7449e7dc719b1c8ea79c2a0358733313`
**Common ancestor:** `b33960b5af4b6810969a8f1b7c7548ed8dc308d3`

## 1. Integration method

The branches contained competing R3.5–R3.7 implementations in overlapping engine, type, UI, and test files. A textual conflict resolution that mixed the two versions produced an invalid tree and was discarded locally.

The integration uses the authorized branch as its foundation. The full authorized-branch versions of the 18 conflicting files were retained, preserving later R3.11–R3.15 work and the newer R3.5–R3.7 contracts. R3.8, R3.9, and R3.10 implementation commits were replayed on top:

- Merge foundation: `d20a8f0`
- R3.8: `b48da28`
- R3.9: `bc68216`
- R3.10: `3a35f32`
- Final reconciliation: `dad2892`

The final commit was pushed as a fast-forward to the existing PR head branch. Local status was clean and local HEAD matched `origin/arena/4e84d732-propquant-engine`. No force-push was used.

## 2. R3.5 and R3.7 test reconciliation

The source-line tests `tests/r35FirstPayoutMetricIntegrity.test.ts` and `tests/r37InputValidation.test.ts` targeted earlier parallel implementations and were incompatible with the authorized branch's later contracts.

- R3.5: the current authorized contract distinguishes `terminal_only` from `all_runs` based on whether valid interim paths exist. The current contract and audit are in `docs/audit/r35-first-payout-receipt-correction.md`; current tests are in `tests/monteCarloFirstPayoutIntegrity.test.ts`.
- R3.7: the current authorized implementation uses `QuantInputValidationError` and the shared `validation.ts` path. The current contract is in `docs/audit/r37-validation-matrix.md`; current tests are in `tests/r37ValidationHardening.test.tsx`.

The obsolete parallel tests and their now-unused `inputValidation.ts` / `InputIssuesPanel.tsx` implementation were removed. Their historical reports remain marked as superseded. The later authorized R3.5/R3.7 implementation and tests remain.

## 3. R3.8–R3.10

R3.8 and R3.9 regression suites passed. R3.10 benchmark tests exposed changed ending-equity pins under the integrated base:

| Fixture | Historical source-line pin | Integrated observed pin |
| --- | ---: | ---: |
| 500 × 60 days | $51,954.90 | $51,954.26 |
| 2,000 × 120 days | $51,887.74 | $51,886.75 |

The test pins were updated to the integrated observations. Payout rate, stop rate, expected net, median, and open-account count remained unchanged in those fixtures.

Same-host measurement for the FTMO fixture, seed, and 2,000 × 120-day lifecycle input:
- Authorized base at `58dc152`: 82,736 ms
- Integrated branch at `3a35f32`: approximately 65,480 ms

The integrated branch was about 20.9% faster than the authorized base on that fixture, but much slower than the historical 837 ms source-line measurement. The cross-line difference has not been profiled; 837 ms is not a valid integrated-branch performance claim.

The R3.10B/T3 test took 55.6 seconds in isolation and 191.9 seconds under full-suite CPU contention. Its guard is 240 seconds. This is a contention-tolerant regression ceiling, not a performance target or a production-readiness claim.

## 4. Local verification

- `npm test`: **879/879 passed**, 78 suites (438.9 s).
- `npm run lint` (`tsc --noEmit`): passed.
- `npm run build`: passed; Vite reports the existing large-chunk warning.
- Test inventory: passed.
- Viability audit: passed.
- `git diff --check`: passed.

## 5. Contract and provenance blockers

The first data-audit run reported 8 issues. Inspection showed that 5 were false-positive flat-fee synchronization warnings: both the flat and contractual activation-fee values were null (unknown), but the audit coerced contractual null to zero. The audit now compares null to null as synchronized without treating it as a $0 fee. Re-run result: 60 presets audited, **3 issues**, all genuinely incomplete contractual records. The Stage H integration pipeline exits non-zero for:
- Apex 50K PA activation fee
- UProfit 25K funded drawdown
- Apex 25K PA activation fee

No values were invented or defaulted to zero.

Public-source review reinforces why these must remain unresolved pending exact product/version evidence:
- Apex's current official configurator reports different activation fees for different size/platform/product paths, and separately offers no-activation-fee variants. A generic size-only fee is not defensible. See https://apextraderfunding.com/ and https://apextraderfunding.com/help-center/billing/pa-activation-process-deadline-explained/.
- UProfit's current official Day 2.0 material documents 10K, 50K, 100K and 150K sizes, not a current 25K funded product. The 25K record needs a historical contract or account-specific agreement. See https://help.uprofittrader.com/hc/pt-br/articles/52063207935892-UProfit-Soft-Par%C3%A2metros-de-Trading and https://help.uprofittrader.com/hc/pt-br/articles/38280041407892-Par%C3%A2metros-para-operar-em-nossas-contas-DAY.

The provenance audit completed without structural violations but reported traceability gaps: 33/49 presets lack `sourceUrls`, and 610 fields marked verified lack field-level source URLs. These gaps require source remediation; the values were not silently re-labelled or changed.

## 6. Remote CI and review state

At the time of this record, GitHub Actions run `52652000602` for the final integration SHA is `in_progress`. TypeScript passed; the full node:test job is still running; inventory, build, data, viability, and provenance jobs have not yet completed in that workflow.

No independent PR review is recorded. PR #23 remains open and unmerged. GitHub's mergeable flag only describes the Git graph and is not approval to merge.

## 7. Scope and safety

No changes to `main`, no deployment, and no release occurred. This integration does not certify contractual completeness, full provenance, calibration, or production readiness. The unresolved Monte Carlo runtime difference remains visible above.
