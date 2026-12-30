# Unified Prop Firm Integration Pipeline (Stage H)

> Estado: **implementado e validado (Stage H)** — checkpoint aguardando
> aprovação explícita para merge/release/tag/deploy/nova integração real.
> Nenhuma firma real foi integrada por este estágio; nenhum dado de produção
> foi alterado (`src/data/**`, registro Stage E, notices Stage F, golden49,
> versão `2026-nov-contractual-v4`, guarda D8 — todos intactos).

## Objetivo

Um pipeline **ponta-a-ponta, reutilizável e determinístico** para integrar
qualquer prop firm — real ou fictícia para teste de readiness — sem fingir
verificação, sem defaults silenciosos e sem misturar hipotético com
contratual.

## Arquitetura (módulos)

```
src/utils/integration/
├── lifecycle.ts          G1 · state machine de18 estágios
├── (schema canônico)     G2 · reutiliza PropFirmPreset/ContractValue
│                          (enum preservado; tiers/scaling/ciclos/DLL já
│                          existentes — NENHUM modelo único forçado)
├── (evidência)           G3 · reutiliza makeEvidence/buildEvidenceIndex/
│                          resolveEvidenceRefs + classificação de fontes
├── uncertainty.ts        G4 · propagação fail-closed (registro Stage E
│                          como fonte única + material gaps do contrato)
├── compatibility.ts      G5 · contrato de compatibilidade econômica
├── economicValidation.ts G6 · framework MC reutilizável (12 métodos)
├── presetGeneration.ts   G7 · geração determinística de presets
├── index.ts              barrel (G1–G6)
src/components/contractual/EconomicCompatibility.tsx   G8 · UI (badge+detalhe)
scripts/audit-integration-pipeline.tsx                 G9 · auditoria
tests/stageHIntegrationPipeline.test.tsx               G9 · suíte principal
tests/stageHSyntheticFirm.test.ts                       G10 · readiness sintético
tests/fixtures/syntheticIntegrationFirm.ts              G10 · firma fictícia
```

### G1 · Lifecycle (`lifecycle.ts`)

- `INTEGRATION_STAGES`:18 estágios, `order`1..18, cada um com inputs,
  outputs, precondições (`requiredPrior`), failure conditions, artefatos,
  completion criteria, resultado final, transições legais.
- Estados: `pending → in_progress → {complete, blocked}`;
  `blocked → {in_progress, complete}` (retomada). Conclusão exige ≥1
  artefato; `blocked` exige nota.
- `advanceIntegrationStage` valida pré-condições e transições
  (fail-closed); `integrationRunStatus` (`not_started|in_progress|
  complete|partial|blocked`); `isReadyForFinalApproval` só quando todos
  os estágios `complete` — **conclusão parcial nunca parece pronta**.

### G2 · Schema canônico

Sem novo modelo único: o pipeline consome `PropFirmPreset` + registros
contratuais (`AccountSizeContractRecord`), que já suportam eval/instant,
DLL por metodologia, tiers (registro/preset), scaling, splits, janelas de
ciclo, reset e transição live via registro Stage E. Presets podem nascer
com **ZERO** campos — nada é inferido.

### G3 · Evidência

Fontes oficiais classificadas (`official_terms|official_program_page|
official_store|official_faq|official_article|…`), índice por URL
(`buildEvidenceIndex`), resolução de `evidenceRefs` fail-closed
(`resolveEvidenceRefs`). Sem maioria, sem cronologia, sem marketing.
Classificação de verificação: `verified|partially_verified|conflicting|
unresolved|not_applicable|technical_default|requires_authorization`
(enum preservado).

### G4 · Incerteza unificada (`uncertainty.ts`)

- **Fonte única**: `UNCERTAINTY_REGISTER` (Stage E,13 entradas) —
  notices Stage F derivam dele; nada é duplicado nem fabricado.
- `propagatePresetUncertainty(preset, compatibilityReport)` devolve:
  `contractBlocked`, `missingCriticalFields`, `compatibilityBlocked`,
  `materialGaps`, `registerEntryIds` (apenas entradas reais que afetam o
  preset), `notices` Stage F curados e `portfolioDisclosureRequired`
  (exposição obrigatória — nunca exclusão silenciosa).
- Invariante: `propagationConsistencyIssues` em TODOS os presets = [].

### G5 · Contrato de compatibilidade econômica (`compatibility.ts`)

- Níveis: `supported | supported_with_limitations | not_implemented |
  blocked_contractual_input | not_applicable` (por capability) e
  `simulation_compatible | compatible_with_limitations | blocked`
  (overall).
- Regras de materialidade (fail-closed):
  - capability **crítica** (DLL, metodologia de DD, breach) ausente ou
    conflitante → `blocked` overall; contratos incompletos
    (`validateFirmContract`) → `blocked`.
  - input **material** ausente (teto, payout, split, ciclo, tiers,
    scaling declarado) → lacuna material (blocked ou
    compatible_with_limitations conforme a capability).
  - valores **não-verificados** (unverified/assumed) com fluxo econômico
    modelado → `supported_with_limitations` material (nunca "compatible").
  - `not_applicable`/técnicos (reset não modelado, assinatura de
    cenário, custos de hedge) → não-bloqueantes, rotulados.
- Registro Stage E com `affectedPresetIds` + campo de payout/teto/tier
  eleva a progressão de tier a lacuna material mesmo sem declaração.
- Invariante: `compatibilityConsistencyIssues` = [] em todos os presets.

**Distribuição atual (60 presets): 16 simulation_compatible /
33 compatible_with_limitations / 11 blocked** (integração unificada, 2026-12-22) — cada blocked com lacuna
material real (ex.: `fff-premier-plus-eod-50k` e `apex-25k-eod` por
activation ausente, `onefunded-1step-*` por cap+consistency).

### G6 · Framework econômico reutilizável (`economicValidation.ts`)

`runEconomicValidationSuite({preset, arbitrage})` — checks: determinism,
numerical_robustness, crn_paths_identical, trading_expectation_monotone,
anti_monotonicity_classified, convergence_{ci,mean_in_ci,se},
cash_flow_identity, lifecycle_terminal_states,
boundary_regressions_delegated, portfolio_joint_sampling.

- Decomposição anti-monotonicidade **preservada**: fee_only (expectativa
  de trading) vs include_dd (com seguro) sob CRN; inversão só é aceita
  como `insurance_premium_nonlinear_effect` com caminhos idênticos,
  lado sem seguro monótono e Δ(w) degradando — senão `unexplained` e
  **check FAIL** (nunca assumido correto).
- Distinção explícita: checks = correção estatística; classificação =
  correção econômica; `calibrationClaimed: false`;
  `externalValidationClaimed: false` — **"tests pass ≠ economic
  calibration"**.

### G7 · Geração determinística (`presetGeneration.ts`)

`generatePresetFromContract({firm, program, account, scope, ctx?})` →
artifact `{ok, issues, preset?, verificationStatus, evidenceMapping,
uncertaintyEntries, compatibility?, productionCollision,
unresolvedEvidenceRefs}`.

- Determinístico (byte-idêntico); sem estado global.
- `ok:false` + issues explícitas quando: cobertura de tamanho ausente,
  conflito (override divergente), campos críticos ausentes,
  `evidenceRefs` não resolvíveis — **gera ZERO presets** em vez de
  escolher silenciosamente.
- `evidenceMapping` cobre o pool COMPLETO do preset com `citedBy` +
  fallback `preset.sourceUrls`; `unresolvedEvidenceRefs` = [].
- `productionCollision:false` garantido; ids sintéticos prefixados.

### G8 · UI (`EconomicCompatibility.tsx`)

- `EconomicCompatibilityBadge`: nível, lacunas materiais, contagem de
  incertezas (`data-testid="economic-compatibility"`,
  `data-level`, `data-material-gaps`, `data-uncertainty-entries`).
- `EconomicCompatibilityDetail`: domínios com nível/motivo/material +
  links do registro Stage E (`data-testid="compatibility-uncertainty-links"`).
- Integrado ao `PropFirmsModule` (badge após o badge de verificação) —
  reutiliza os dados Stage F, **não duplica** a fonte de verdade.
- Hipotéticos nunca aparecem em ranking contratual: presets sintéticos
  existem apenas na suíte G10, fora do catálogo.

### G9 · Auditoria + testes

- `scripts/audit-integration-pipeline.tsx` (rodar com
  `node_modules/.bin/tsx`): dados (60/49/v4/13/D8), contrato, compat +
  propagação invariantes, geração (determinismo/isolamento), lifecycle
  (18 estágios + pré-condição negativa), UI SSR, regressões Stage G
  (cap-governed, DLL methodology-aware, registro linkado).
- `tests/stageHIntegrationPipeline.test.tsx`:18 testes (lifecycle,
  matriz compatibilidade, geração, propagação, framework econômico, UI,
  regressão de catálogo/registro/D8).
- `tests/stageHSyntheticFirm.test.ts`:9 testes G10.

### G10 · Readiness com firma sintética (fixture)

`tests/fixtures/syntheticIntegrationFirm.ts` — **"Zenith Futures
(FICTIONAL)"**, URLs `.invalid`, excerpts marcados
`FICTIONAL SYNTHETIC FIXTURE — hypothetical`, `SYNTHETIC_FIRM_ID`
fora do catálogo. Programas `zenith-eval` (10k não coberto → missing,
25k conflito DLL override unverified,50k limpo) e `zenith-instant`
(50k trailing_eod override verified, cap/% missing → blocked). Os9
passos do briefing são demonstrados em `stageHSyntheticFirm.test.ts`:
lifecycle completo, matrizes ok/falha, compatibilidade honesta,
incerteza propagada, validação econômica (sem alegação de calibração),
evidência resolvida, isolamento da produção, determinismo e gates Stage
G. **A suíte reporta (não esconde) a inversão não-classificável do
preset fictício como FAIL do check `anti_monotonicity_classified`.**

## Integração unificada (Lucid × Funding Pips × Topstep)

- **Precedência:** `phase(size) > size > phase(program) > program > firm`,
  no resolvedor da Lucid (`contractualResolver.ts`). Funding Pips e Topstep
  são presets explícitos por conta, sem herança; os textos por firma e
  programa ficam em `firmPolicies.ts`.
- **Regras de ciclo da funded:** `lockAfterFirstPayout`,
  `requireCycleNetProfit` e `cycleProfitGoalUsd {first, subsequent}`. O
  resolvedor bloqueia o preset se uma delas for declarada sem `verified`.
- **Janela de saque 0** é valor contratual ("no fixed payout window");
  ausente continua bloqueando.
- **`freshAccountPerPhase`** no lifecycle: cada fase aprovada começa em conta
  nova. O portfólio usa `true`; o default `false` preserva o histórico.

## Fluxo de integração (reutilizável)

1. `createIntegrationRun` → avançar os18 estágios com artefatos.
2. Coletar evidência oficial (`makeEvidence` + índice).
3. Materializar registros por conta/tamanho (sem herança).
4. `generatePresetFromContract` por conta — ok ou ZERO com issues.
5. `assessEconomicCompatibility` (+ `CompatibilityContext` explícita).
6. `propagatePresetUncertainty` — fail-closed + divulgação de portfólio.
7. `runEconomicValidationSuite` — sem alegar calibração.
8. UI: badge + detalhe (dados Stage E/F compartilhados).
9. `audit-integration-pipeline` — exit0 antes de qualquer exportação.

## Não-negociáveis (preservados)

- Nunca sacrificar precisão contratual por completude de presets.
- `unknown → default` NUNCA; conflito → falha explícita, nunca
  resolvido por cronologia/inferência.
- Hipotético nunca entra no catálogo/registro oficial.
- Não enfraquecer gates/testes existentes; sem mudanças silenciosas.
- "Tests pass ≠ economic calibration".
