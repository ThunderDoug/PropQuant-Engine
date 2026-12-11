# Phase 12B — Catalogue Migration and Provenance Audit

**Branch:** `feature/phase-12a-contract-provenance`
**Baseline:** Phase 12A commit `6f02e4641134f2c1a0fae7375283126e3cd2adce`
**Scope:** deterministic migration and audit of the 49 built-in prop-firm presets. No external contractual research or numeric correction was performed.

## Executive result

The source catalogue contained 49 presets. At program level, 27 were marked `verified`, 16 `unverified`, and 6 `missing`. The audit inspected 1,127 structured contractual values: 982 were marked `verified`, 83 `unverified`, and 62 `missing`. None of the 982 verified values had complete rule-level evidence. All 490 composite rule instances lacked complete rule-level evidence. There were 266 null values without explicit null semantics. The audit produced 1,738 total findings across value evidence, null semantics, and composite-rule provenance; the in-memory summary retains the first 50 examples while preserving the full finding count.

The migration preserves all contractual values and changes only provenance/status metadata:

| Metric | Before | After |
|---|---:|---:|
| Presets | 49 | 49 |
| Program status: verified | 27 | 0 |
| Program status: unverified | 16 | 43 |
| Program status: missing | 6 | 6 |
| Contractual values: verified | 982 | 0 |
| Contractual values: unverified | 83 | 1,065 |
| Contractual values: missing | 62 | 62 |
| Verified values without rule evidence | 982 | 0 |
| Composite rules without adequate evidence | 490 | 490 |
| Null values without explicit meaning | 266 | 0 |
| Null values explicitly classified as unknown | 0 | 266 |

The 490 composite rules remain unverified by design. Migration adds explicit provenance records with empty evidence lists; it does not claim those rules have been researched or verified.

## Migration rules

1. A `verified` contractual value is downgraded to `unverified` unless it has complete rule-level evidence: evidence ID, valid HTTP(S) source URL, provision, ISO access/effective-from dates, and contract version.
2. A null value is assigned `nullMeaning: 'unknown'` when no explicit meaning exists. It is never inferred to mean unlimited or not applicable.
3. A null value cannot remain `verified` with `nullMeaning: 'unknown'`, even if an evidence record exists. Explicit `no_limit` or `not_applicable` semantics are required.
4. Composite provenance is represented separately for daily-loss mechanics, drawdown mechanics, consistency methodology, permitted strategies, news restrictions, weekend holding restrictions, and payout frequency.
5. A composite rule without adequate evidence is marked `unverified`; no source URL at program level is promoted into rule-level evidence.
6. Program-level `verified` status is retained only when every structured value and every composite rule has adequate evidence.
7. Existing numeric/boolean values, effective dates, verification-date metadata, legacy `sourceUrl`, and non-verified statuses are preserved.
8. The migration is pure, non-mutating, deterministic, and idempotent. Already-structured persisted presets also pass through it in `normalizePropFirmPreset`.

## Audit and implementation surfaces

- `src/types/quant.ts`: adds provenance slots for permitted strategies, news restrictions, weekend holding restrictions, and payout frequency.
- `src/utils/contractual.ts`: evidence completeness checks, pure preset/catalogue migration, and catalogue audit summary.
- `src/data/propFirms2026.ts`: audits the original seed catalogue and exports migrated presets as the runtime catalogue.
- `tests/contractualMigration.test.ts`: regression coverage for downgrade, value preservation, null semantics, composite provenance, evidence handling, structured persistence, idempotence, and catalogue-wide behavior.
- `tests/contractual.test.ts`: existing catalogue and legacy migration regression suite remains in place.

## Important interpretation

The migration does **not** establish that any listed contractual number is correct or current. It only corrects the confidence label to match the evidence currently stored in the repository. No online verification of the firms' current terms was performed. The default catalogue therefore has 43 unverified presets and 6 presets with missing program-level information after migration.

This is intentional. Phase 12C must use this provenance state to distinguish contractually validated calculations from explicitly assumption-based calculations, and must fail closed for missing or unknown required terms.

## Verification record

Targeted Phase 12B tests: 8 migration tests passed.
Full suite: 122/122 tests passed.
Type-check: `npm run lint` passed (`tsc --noEmit`).
Production build: `npm run build` passed; Vite emitted the existing non-blocking warning for a JavaScript chunk above 500 kB.
Whitespace validation: `git diff --check` passed.
