# R7 · Evidência, Persistência e Superfícies (§5D · §9 · §10)

> **R3.5 note:** the engine version quoted below is historical. Current saved
> evidence uses `r35-2026-12-23` and also preserves receipt/population metadata;
> see `r35-first-payout-receipt-correction.md`.

> **Ciclo:** R7 · **Data:** 2026-12-10 · **Branch:** `arena/e669dd13-propquant-engine`
> **Testes:** `tests/r7IntegrationIntegrity.test.ts` (T4) · `tests/r6SavedSimulationEvidence.test.ts` (T1–T4) ·
> `tests/r6DatasetIntake.test.ts` (T4–T6) · `tests/r3Provenance.test.ts`.

## 1 · Ciclo de vida do SavedSimulation (§5D)

| Etapa | Comportamento verificado | Teste |
|---|---|---|
| **Save** | bundle completo: `mcContext`, `keyOutputs`, `calibrationSnapshot`, `datasetRef`, `evidenceStatus='captured'`, `engineVersion`, `registryVersion`, custos, incerteza | r6-T1 |
| **Load** | campos restaurados; aviso condicional preservado | r6-T1/T4 |
| **Clone** | `cloneWithProvenance` preserva snapshot/evidência; **cópia mutável não afeta o original** | r6-T4 + **r7-T4** (mutar clone ⇒ selo inalterado) |
| **Export/Import** | JSON canônico roundtrip: `datasetRef`, `registryVersion`, `engineVersion` idênticos | r6-T4 |
| **Legado (schema antigo, sem/partial/unknown fields)** | `evidenceStatus` migra para **`unknown_legacy` explícito** — nunca inferido dos valores; selo = `missing` (slate) | r6-T2/T3, **r7-T4** |
| **DatasetRef faltando / fingerprint inválido** | selo nunca sobe para verde: `deriveEvidenceBadge` exige `captured` + snapshot presente; classe vem do report do mesmo call (single-call) | **r7-T4**, r7-T7 |
| **JSON editado forjando `calibrated`** | **FIX D2/D3:** `params` do snapshot são ignorados; selo relê o registro vivo (`buildCalibrationSnapshot`); status fora do domínio não produz `calibrated` | **r7-T4** (3 vetores) |
| **Classificação preservada** | `DatasetRef.sourceClass` nasce do `report` do `parseAndAnalyze` (mesmo meta do gate) | **r7-T7** |

`ENGINE_VERSION = 'r6-2026-12-10'` — versão do engine ecoada no bundle; bump apenas com mudança de
engine (nenhuma mudança de engine neste R7 além do clamp do daily, que é correção de bug com
justificativa — versão mantida pois o formato não mudou).

## 2 · Evidência contractual (§9) — estado preservado, nada promovido

| Item | Estado no R7 | Observação |
|---|---|---|
| Expert 2026.11 · 38 presets / 759 campos | audit-provenance: **49 presets auditados, exit 0**; 1.180 campos contratuais (1009 verified / 130 unverified / 41 missing); 759 verified sem URL por campo; 14 com sourceUrl por campo | inalterado |
| Escada de payouts 70–100 | **unverified** (só fonte secundária — propfirmmap, "verified 2026-08-17") | r6 §20.2 — **não promovida** |
| Split 90→100 (add-on) | verified com URL oficial (intercom 10670377) | r6 §20.1 |
| Reset Flex eval $89/$149/$209; funded sem reset | verified (URL oficial funded-parameters-overview 2026-09-28) | r6 §20.1 |
| **Conflito Expert DLL** (artigo 2025-11-11: 3% soft × preset 2026.11: none/hard) | **preservado como conflito de vigência** — não resolvido, não promovido, não fabricado | r6 §20.3, inalterado |
| Re-verificação manual pendente | 38 presets listados no provenance (nenhum ciclo a executou — sem acesso live) | inalterado |
| Observação: nenhum verificador de "review nunca promove" disparou | `describeSourceClass` + badge só exibem; nenhum caminho grava status | r7 §4 invariante |

## 3 · Superfícies AI/API (§10) — 9 superfícies e onde concordam

| # | Superfície | Fonte | Concordância |
|---|---|---|---|
| 1 | Estimand (E / estimand R1) | `MonteCarloModule` / `savedScenarioEvidence.keyOutputs` | mesmo `expectedNetUsd` do summary — r6-T1, r7-T6 |
| 2 | Intervalos de incerteza | MC `meanCi95` + cluster bootstrap | CI reportado nos dois painéis — r6-T9 |
| 3 | Amostra (n, efetivos, DEFF) | `DatasetModule` report/clustered | mesmos `rawN/effectiveN/deff` — r7-T4 |
| 4 | Calibração (status) | `deriveEvidenceBadge` (registro vivo) | selo único para save/export/AI — **r7-T4** |
| 5 | Dataset (fingerprint) | `DatasetRef.fingerprint` | mesmo hash no report e no ref (single-call) — r7-T7 |
| 6 | Proveniência | `registryVersion` + `SCENARIO_INPUTS` | audit-provenance exit 0 |
| 7 | Custos | `executionCostTotalUsd` / `expectedNetUsd` | identidade Δ = −custo nos dois engines — r6-T2, r7-T6 |
| 8 | Hedge | `appliedHedgeFactor` / `hedgeFactor` | paridade MC×daily pós-fix — r7-T5 |
| 9 | Aviso condicional | labels `Ilustrativo (não calibrado)` / `unknown_legacy` | mesmo badge em UI e bundle — r6-T3, r7-T4 |

**AI (`App.tsx` · `workspaceContext`):** payload = `monteCarlo` + `simulacaoDiaria` (+ opções de
cenário) — **dataset account-day NUNCA é enviado ao consultor IA** (grep de fluxos: nenhum caminho
leva `parsed.records` ao payload). O contexto não contém nada que afirme `ilustrativo = calibrado`
nem `condicional = forecast`: os status vêm do registro (`unverified`) e do selo (`missing`/
`illustrative`).

**Metadata missing/incomplete/contradictory:** `unknown_legacy` explícito para bundle antigo;
conflito de vigência preservado e rotulado; ausências de campo reportadas como `missing` (nunca 0).

## 4 · Limitações

1. **`Documentacao_Obsidian` não existe no repositório** (§1 do R7: tentar primeiro) — verificação
   de documentos Obsidian registrada como **limitação**, não fabricada.
2. Testes de componentes React seguem sem harness de interação (só `renderToStaticMarkup`); o fix D5
   é coberto no nível da lógica pura (`parseAndAnalyze`) — ver roadmap.
3. Roundtrip de importação de arquivo real (FileReader) não é exercitado em teste (sem DOM) —
   a lógica pura de parse é coberta; o caminho de leitura é trivial e revisado.

## 5 · Conclusão

- **Workstream D (SavedSimulation): Passed after correction** (selo forjável corrigido + clone/legado fixados).
- **Workstream I (AI/API): Passed with limitations** (9 superfícies concordam; limitação de harness de UI).
- **Workstream H (Evidência): Passed with limitations** (fontes oficiais preservadas; rungs 70–100 e
  conflito DLL permanecem unverified/declarados; Obsidian ausente).
