# Phase 12C — Contract Readiness Evaluator
## Technical Design Specification

- Project: ThunderDoug/PropQuant-Engine
- Phase: 12C
- Status: Design approved for written specification; awaiting user review
- Date: 2026-12-11
- Baseline branch: feature/phase-12a-contract-provenance
- Baseline commit: 0e4849af91217f1329fed8635c1b691d5354a9c0
- Predecessors: Phase 12A provenance model; Phase 12B catalogue migration

## 1. Purpose

Introduce a deterministic, centralized evaluator that decides whether the contractual rules required by a particular simulation are sufficiently evidenced, applicable, usable, and approved for the selected simulation date and contract version.

The evaluator must prevent calculations from silently consuming incomplete or unsupported contractual data. It must also avoid blocking a simulation because of unrelated rules that the simulation does not use.

This is a governance/readiness layer for PropQuant-Engine's contractual economics and lifecycle simulations. It is not a trading-strategy optimizer and does not introduce MetaTrader 5 strategy-validation criteria.

## 2. Goals

1. Establish src/utils/contractReadiness.ts as the single source of truth for simulation-specific contractual readiness.
2. Resolve required rules from the selected simulation's actual scope, phases, and requested outputs.
3. Validate rule-level provenance, evidence dates, contract identity/version, null semantics, and value usability.
4. Support explicit contractually_validated and assumption_based modes.
5. Produce granular diagnostics and dependency-aware blockers.
6. Require explicit, fingerprint-bound approval for each assumption.
7. Generate immutable, versioned snapshots for simulation executions.
8. Preserve historical saved simulations and valid behavior from Phases 1–11.
9. Ensure every engine path that consumes contractual rules receives and respects the same readiness decision.

## 3. Non-goals

- Rewriting Phases 1–11 or changing their underlying financial/economic models.
- Automatically researching, scraping, or verifying prop-firm contracts.
- Promoting catalogue values to verified based on a generic program homepage.
- Automatically switching a simulation into assumption_based mode.
- Treating null as zero, unlimited, or not applicable without explicit semantics.
- Introducing a database or new persistence service.
- Reconstructing historical snapshots from the current catalogue.
- Optimizing trading strategies or importing MT5-specific acceptance thresholds.
- Changing the distinction between trading P&L, payout opportunity/eligibility, realized withdrawals/cash, and external capital requirements.
- Executing implementation merely because this design is approved.

## 4. Existing architecture and constraints

Phase 12A/12B already provide rule-level provenance types and catalogue migration. Phase 12C extends those foundations; it must not replace them.

Relevant modules:
- src/types/quant.ts — contractual types, presets, summaries, SavedSimulation.
- src/utils/contractual.ts — builders, normalization, migration, broad validateFirmContract.
- src/utils/contractualPayoffEngine.ts — payoff calculations; currently performs broad firm validation.
- src/utils/contractualLifecycleEngine.ts — chronological lifecycle, phase transitions, drawdown, payout cycle.
- src/utils/unifiedPortfolioSimulationEngine.ts — multi-account portfolio simulation.
- src/utils/pathDependentPortfolioMonteCarloEngine.ts — Phase 11 path-dependent Monte Carlo.
- src/utils/quantEngine.ts — legacy/daily simulation paths with direct contractual reads and fallbacks.
- src/utils/contractAwareHedgeRatioEngine.ts and src/utils/contractualPayoffOptimizationEngine.ts — downstream payoff consumers.
- src/App.tsx — orchestration, localStorage persistence, existing validation gates.
- src/components/PropFirmsModule.tsx — firm catalogue and rule editing UI.

The existing validateFirmContract checks a broad set of fields at firm level. It is unsuitable as the sole simulation gate because it can require payout or funded rules for an evaluation-only simulation. It may remain for catalogue diagnostics/legacy display, but it must not independently override simulation-specific readiness at execution boundaries.

The legacy quant engine contains fallbacks such as value ?? 0 and synchronized preset projections. Every contractual fallback must be audited. Missing, unknown, or unusable contractual information must never become an executable zero or invented value through a fallback.

## 5. Core architecture

### 5.1 Dedicated pure evaluator

Create src/utils/contractReadiness.ts. It must be deterministic and side-effect free: no UI, browser storage, network, current-time lookup, mutation, or implicit defaults.

Responsibilities:
- Resolve contractual requirements for a simulation request.
- Evaluate each required rule against the supplied preset, contract identity/version, simulation date, provenance, evidence, and approval records.
- Determine rule readiness and calculation-level dependencies.
- Aggregate readiness for an account and portfolio.
- Produce diagnostics for UI review and engine enforcement.
- Produce canonical readiness data for immutable snapshots.

The evaluator must not choose today's date, infer a contract version, fetch evidence, or persist approvals.

### 5.2 Explicit simulation context

Every governed simulation request must carry:
- Explicit simulation date as a strict calendar date.
- Firm and plan identity using stable IDs, not display name alone.
- Explicit contract version.
- Simulation mode: contractually_validated or assumption_based.
- Simulation scope, phases, and requested outputs.
- Account context required to resolve rules.
- Explicit exclusions, where supported, with reason and scope.

Missing date or contract identity/version must not default to current date/current catalogue version. In contractually_validated mode, inability to establish applicability blocks affected calculations. In assumption_based mode, a usable value may proceed only as an explicitly accepted assumption; missing or unusable inputs still block.

### 5.3 Simulation-specific requirements matrix

Requirements are resolved from actual calculations requested. Each resolved requirement records its rule identifier, reason, and dependent calculations.

| Scope | Required rules |
|---|---|
| Evaluation Phase 1 | Phase 1 target; applicable daily-loss amount and methodology; drawdown amount, methodology, basis and lock mechanics; minimum trading days when modeled; consistency only when active and modeled; strategy/news/weekend restrictions only when their impact is modeled. |
| Evaluation Phase 2 | Same categories, independently resolved using Phase 2 target and relevant phase rules. |
| Funded trading | Funded daily-loss and drawdown rules actually used; consistency/restrictions only when modeled. Payout rules are not automatically required merely because the account is funded. |
| Funded payout/eligibility | Applicable payout cycle/frequency; profitable-day and minimum daily-profit rules; profit buffer; consistency; minimum withdrawal; maximum payout/withdrawal limits; profit split; refund mechanics when included in cash flow. |
| Fees/capital requirement | Only fee and cash-commitment values actually included in the requested capital calculation. |
| Portfolio/multi-account | Union of each included account's actual requirements, retaining account- and calculation-specific dependencies. |

Scope rules:
- Evaluation-only calculations must not be blocked by missing funded payout terms.
- Funded trading without payout calculation must not be blocked by payout-only rules.
- A rule is required only if its absence/value could affect a requested output or state transition.
- An explicit exclusion removes a requirement only from the stated calculation scope; it does not silently change the contract or another output's requirements.
- The resolver explains why each rule is required and which calculations depend on it.

### 5.4 Rule-level readiness and evidence

Each required-rule diagnostic identifies:
- Stable rule ID and label.
- Firm/plan and contract version.
- Simulation phase/scope.
- Supplied value and semantic meaning.
- Provenance status and evidence records.
- Source metadata, access date, and applicability interval.
- Whether evidence applies to requested date/version.
- Missing, malformed, expired, or conflicting data.
- Usability in selected mode.
- Approval requirement/current approval status.
- Affected calculation dependencies.

Evidence validation follows Phase 12A/12B structural requirements: valid HTTP(S) source URL, provision, contract version, and strict ISO date fields. Applicability is checked against simulation date and contract version. Evidence access date is distinct from effective date.

Status semantics:
- verified: qualifies only with adequate rule-level evidence that applies to requested date/version.
- historical: qualifies in contractually_validated mode only when evidence proves applicability for the historical simulation date.
- user_assumed: requires explicit rule-level approval in assumption_based mode.
- unverified: requires explicit rule-level approval in assumption_based mode if the value is otherwise usable.
- missing: blocks every calculation requiring the value.

Expired evidence cannot qualify as current verification. A usable value with expired evidence may be considered only as an explicit assumption in assumption_based mode, with staleness disclosed. Conflicting/malformed evidence, unknown applicability, or unusable values are not silently accepted.

### 5.5 Explicit null semantics

Supported meanings remain:
- no_limit
- not_applicable
- unknown

A null without nullMeaning is unknown, never implicitly zero, unlimited, or not applicable.

no_limit requires adequate explicit evidence to qualify as contractually validated. In assumption_based mode, an explicit user assumption may be approved where the calculation can meaningfully use that semantic. not_applicable satisfies a requirement only where the resolver confirms the rule is outside the modeled scope. unknown blocks dependent calculations.

### 5.6 Simulation modes

Default mode: contractually_validated.

**contractually_validated**
- Every calculation-relevant rule has adequate rule-level evidence.
- Evidence is valid, non-conflicting, and applicable to requested contract version and simulation date.
- Historical evidence qualifies only when it proves applicability on the historical simulation date.
- User assumptions and unsupported unverified values do not qualify.
- Missing, invalid, expired as current evidence, conflicting, or inapplicable required rules block dependent calculations.
- The system never silently changes mode.

**assumption_based**
- Explicitly approved user_assumed, unverified, or historical values may be used only when the underlying value/semantics are usable.
- Approval is required for every affected rule.
- Missing values, invalid structures, unresolved conflicts, unknown null semantics, and unusable calculation inputs remain blockers.
- Expired evidence may be disclosed as stale context but never represented as current verification.
- Outputs are visibly identified as assumption-based.
- A portfolio with any included material component using assumptions aggregates to assumption_based.

Mode is a user-selected simulation property. A failed contractually_validated request remains blocked until the user explicitly changes mode or resolves the evidence gap. No automatic fallback is allowed.

### 5.7 Dependency-aware blockers and aggregation

Readiness is evaluated at three levels:
1. Rule level identifies the precise missing, invalid, conflicting, expired, or unapproved rule.
2. Calculation/account level blocks only calculations dependent on that rule.
3. Portfolio level permits independent calculations to continue, but marks the overall result incomplete if an included component/output is blocked.

Readiness states:
- Ready — all required rules contractually validated.
- Ready with assumptions — all required rules usable and every assumption approved.
- Blocked — a required dependency prevents the requested calculation.
- Incomplete — independent outputs were calculated but at least one included component/requested output was blocked.

Partial results must never be presented as complete. Diagnostics distinguish blockers from warnings and identify affected outputs.

### 5.8 Rule-specific approvals and fingerprints

Approvals are individual rule-level records, not blanket acceptance of a preset or portfolio.

Each approval fingerprint binds:
- Firm and plan identity.
- Contract version.
- Stable rule ID.
- Rule value and relevant methodology/semantics.
- Provenance status and evidence identity/state.
- Simulation date or applicability context.

Store approval timestamp and fingerprint. Any fingerprint-relevant change invalidates the approval and requires renewed review.

The UI may provide individual approval and optional bulk approval. Bulk approval creates a separate record/fingerprint for each rule; it is not a global bypass. Approval is not evidence verification; those concepts remain distinct in types, UI, outputs, and snapshots.

### 5.9 Immutable execution snapshots

Every governed execution creates an immutable snapshot, whether or not the user saves it to history.

Snapshot includes:
- Schema version, execution ID, and execution timestamp.
- Simulation date and selected mode.
- Firm/plan identity and contract version for each account.
- Resolved required rules and requirement rationale.
- Values, methodologies, null semantics, provenance statuses, and evidence records used.
- Evidence access dates and applicability intervals.
- Assumption approvals and fingerprints.
- Readiness status, blockers, warnings, and dependency mapping.
- Calculation inputs and explicit exclusions.
- Canonical input information sufficient to audit what the engine was permitted to consume.

Later catalogue/evidence/approval changes must not rewrite prior execution snapshots.

Persistence:
- Extend existing SavedSimulation/localStorage model; no database in Phase 12C.
- Preserve existing localStorage key and backward compatibility.
- Attach exact execution snapshot when user invokes existing save action.
- Do not persist every execution into saved history automatically.
- New snapshots require schema version.
- Legacy records without snapshots remain legacy; never reconstruct them from current catalogue data.
- Loading a legacy record identifies that no historical contract snapshot exists.
- Corrupt/unsupported snapshots are marked invalid/unavailable, never silently rebuilt.
- Preset edits/deletion do not mutate snapshots.
- CSV/JSON export compatibility may be planned separately, but a purported complete simulation record must not silently omit snapshot data.

## 6. Engine integration

Every contractual calculation path uses the same readiness decision. No engine independently reinterprets evidence or accepts a rule rejected by the evaluator.

### 6.1 Payoff engine
Refactor contractualPayoffEngine to remove broad whole-preset validation as an unconditional simulation gate. It receives explicit readiness context/result and enforces only rules required for the requested payoff. Results carry readiness diagnostics and cannot claim completeness when a required dependency is blocked.

### 6.2 Lifecycle engine
Resolve and enforce phase-specific readiness per account and simulation date. Evaluation, funded trading, and payout eligibility have distinct requirements. Payout-only missing rules do not block earlier phases unless payout is requested. Preserve chronological transitions, drawdown behavior, daily-loss resets, payout-cycle timing, and explicit withdrawal accounting.

### 6.3 Unified portfolio
Aggregate readiness per account without allowing one account's unrelated missing rule to block independent calculations for another. Overall portfolio is incomplete if an included account/output is blocked.

### 6.4 Path-dependent Monte Carlo
Use the same context and resolver for every included account and modeled phase. Direct reads of evaluation/funded fields must not bypass readiness. Resolve readiness deterministically before sampling; random paths cannot change readiness or approval state. Preserve Phase 11 seeded reproducibility and joint-sampling/cross-account dependence semantics.

### 6.5 Legacy quant engine
Audit every contractual read and fallback in quantEngine. Remove or guard substitutions that silently turn missing/unknown values into zero or legacy projections. Any intentionally retained non-governed legacy behavior must be separated from contract-aware execution and never presented as contractually validated.

### 6.6 Downstream engines
Contract-aware hedge-ratio and payoff-optimization engines inherit readiness from payoff engine or receive the same explicit context. They must not implement weaker independent checks.

### 6.7 UI orchestration
App.tsx passes explicit date, identity/version, mode, and readiness context into governed execution. Replace or scope the global contractValidation gate so it cannot require every preset field for every simulation.

## 7. UI requirements

Introduce a Contract Readiness Review before governed execution. For each required rule, show value, provenance, evidence/applicability, why required, why not contractually validated, affected calculation/account, approval state, and whether the approval fingerprint remains valid.

Users can approve assumptions individually. Optional bulk approval creates distinct rule approvals. Mode selector defaults to contractually_validated; assumption_based requires explicit user action and a clear explanation. No automatic mode switch after failure.

Execution is disabled for blocked required dependencies. Partial portfolio execution is permitted only if every affected output is clearly labeled incomplete and cannot be mistaken for a complete portfolio result.

## 8. Data model direction

Introduce typed structures for:
- Simulation readiness request/context.
- Simulation scope and phase requirements.
- Stable contractual rule identifiers.
- Rule readiness diagnostics.
- Calculation dependency diagnostics.
- Account/portfolio aggregation.
- Rule-specific approvals and fingerprints.
- Versioned immutable contract snapshots.

Prefer discriminated unions and a centralized stable rule registry over untyped rule strings. Adapt existing PropFirmPreset and Phase 12A/12B provenance types without mutation. Exact public type names may be refined in implementation; behaviors in this specification are normative.

## 9. Determinism and error handling

- Strict timezone-independent calendar-date validation.
- Invalid/ambiguous dates produce explicit diagnostics.
- Contract version matching is exact unless a documented applicability rule exists.
- Conflicting evidence blocks; evaluator never silently selects a preferred source.
- Identical inputs produce identical readiness output.
- No Date.now(), network, localStorage, or mutable global state inside evaluator.
- Snapshot builder receives execution metadata explicitly.
- Fingerprints use canonical stable serialization and a deterministic hash implementation available in project; inputs are documented and tested.
- Diagnostics are actionable and stable enough for tests/audit.

## 10. Testing and acceptance criteria

### Evaluator tests
- Evaluation-only scope does not require funded payout fields.
- Funded trading without payout modeling does not require payout-only fields.
- Funded payout scope requires applicable payout rules.
- Phase 1 and Phase 2 targets resolve independently.
- Consistency is required only when active and modeled.
- Excluded restrictions do not block unrelated calculations.
- Missing date/version fails closed in contractually_validated mode.
- Evidence applies only to matching version and date interval.
- Historical evidence qualifies only within proven applicability.
- Expired evidence cannot qualify as current verification.
- Malformed, missing, and conflicting evidence block dependencies.
- Unknown null semantics block dependent calculations.
- no_limit requires evidence or explicit assumption approval.
- not_applicable accepted only when resolver confirms out-of-scope.
- Fingerprint changes invalidate approvals.
- Bulk approval creates separate rule records.
- Mixed portfolio with material assumptions aggregates to assumption_based.
- Blockers affect only dependent calculations; portfolio remains incomplete if an included output is blocked.
- Identical inputs produce identical evaluator results.

### Snapshot tests
- Every governed execution creates a snapshot.
- Saved simulation persists exact execution snapshot.
- Preset/evidence/approval edits do not mutate prior snapshots.
- Schema version is present.
- Legacy records remain loadable and are not reconstructed.
- Corrupt/unsupported snapshots are visibly rejected, not rebuilt.
- Preset deletion/edit does not mutate snapshots.

### Engine/regression tests
- Payoff, lifecycle, unified portfolio, Monte Carlo, and legacy quant paths cannot bypass readiness.
- Hedge-ratio/optimization paths preserve diagnostics.
- Phase 11 seeded reproducibility and joint-sampling semantics remain unchanged.
- Valid Phase 1–11 scenarios retain intended numerical behavior.
- Trading P&L, payout eligibility, realized withdrawals/cash, and external capital remain distinct.
- No partial output is labeled complete.
- Full suite, lint, and production build pass.

Project verification commands:
- npm test
- npm run lint
- npm run build
- git diff --check

Tests follow existing tests/*.test.ts using node:test through tsx.

## 11. Proposed implementation work packages

Planning boundaries only; not authorization to execute.

1. Types, requirement registry/resolvers, pure evaluator, and evaluator tests.
2. Canonical fingerprints, rule-specific approvals, invalidation, and tests.
3. Payoff/lifecycle integration; remove broad preset gating from governed paths.
4. Portfolio and Monte Carlo aggregation/integration.
5. Legacy quant audit; eliminate fail-open fallback paths.
6. UI readiness review, mode selection, individual/bulk approvals, blocker explanations, execution gating.
7. Immutable snapshots, SavedSimulation extension, localStorage compatibility, legacy/corruption handling.
8. Regression suite, specialist review, and Obsidian semantic documentation.

Split into small, testable commits; avoid unrelated refactors.

## 12. Specialist review requirements

The implementation plan must include:
- Phase dependency planner: verify rule-to-calculation dependency mapping and detect missing/circular dependencies.
- Evidence-driven testing specialist: adversarial tests for stale, conflicting, malformed, version-mismatched evidence, null semantics, and approval invalidation.
- Independent code reviewer: inspect every execution path for bypasses, legacy fallbacks, incorrect aggregation, and snapshot mutation.
- Strategy provenance/governance specialist: review verified vs historical vs assumed evidence and approval auditability.

These are future review instructions, not claims that specialist agents have run.

## 13. Risks and mitigations

| Risk | Mitigation |
|---|---|
| Legacy engine bypasses evaluator | Audit all direct reads/fallbacks; integration tests per path. |
| Overly broad requirements block valid runs | Resolve from requested scope/outputs, not entire preset. |
| Narrow requirements allow unsupported calculations | Explicit requirement registry and dependency map; tests per output. |
| Approval survives rule change | Canonical fingerprint invalidation. |
| Old snapshots silently rewritten | Immutable snapshots; never rebuild from current catalogue. |
| Partial output mistaken as complete | Carry incomplete status through all presentation layers. |
| Phases 1–11 regress | Numerical regression tests and seeded Monte Carlo checks. |
| Assumption presented as verified | Keep provenance and approval distinct everywhere. |

## 14. Implementation details to settle in the plan

These are implementation choices, not unresolved product decisions:
- Exact TypeScript discriminated unions and stable rule registry.
- Canonical serialization/hash mechanism for fingerprints.
- Adapters to pass readiness through existing function signatures.
- Whether the review is embedded in existing panels or a shared step.
- Snapshot size limits and localStorage quota handling.
- Export representation for snapshots.

All choices must preserve this specification. If implementation reveals a conflict with an approved product decision, stop and return to design review rather than silently changing behavior.

## 15. Approval boundary

This document records the approved Phase 12C design. It does not authorize implementation.

Next gates:
1. User reviews and approves this written technical specification.
2. Only then create the detailed implementation plan using the writing-plans workflow.
3. Present the plan for review and execution-method selection.
4. Begin code changes only after separate, explicit implementation authorization.

No implementation, merge, or production activation is authorized by approval of this document alone.
