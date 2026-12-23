# Stage E · Contractual Resolution & Remaining Blockers — Lucid Trading (relatório)

- **Data:** 2026-12-10
- **Baseline:** `1595309` (Stage D) · catálogo60 · versão `2026-nov-contractual-v4`
- **Release authorization:** **NOT GRANTED** — v4 **NÃO** releaseado; `CURRENT_CATALOG_VERSION` inalterada; guarda D8 intacta.
- **Regra central aplicada:** *"Never sacrifice contractual accuracy to maximize preset completeness"* — resultado parcialmente verificado é aceitável; certeza contratual falsa não é.

---

## 1 · Escopo e autorização

Stage E executada sob autorização de **execução** (não de release): E1 investigação do conflito Daily, E2 estrutura de tiers do Direct, E3 registro central de incerteza, E4 cenários de sensibilidade, E5 auditoria do modelo de status + regressão + suíte completa. **Não autorizado** (e não feito): release v4, alterar `CURRENT_CATALOG_VERSION`, bypass da guarda D8, merge, tag, deploy, arbitrar o Daily, inferir tiers pós-5º, presets especulativos, refatorar simulação. Preservados: golden49, stage0, baseline, `buildStrictFirmPreset`, os60 presets e todos os registros validados.

## 2 · E1 — Conflito de consistência do Daily: **Outcome D**

- **Pesquisa:** buscas `site:support.lucidtrading.com … consistency OR customization OR add-on`, `"LucidDaily" articles` e loja (`search=consistency` → `[]`, `search=add-on` → `[]`) — **nenhuma fonte nova** além das3 já conhecidas (eval `15996664`50% · consistency `15998336`50%/funded sem · customization `16033858` "40% (standard)").
- **Classificação (sem cronologia/votação):** I1 (add-on comercial) não sustentada — fee não publicado; I2 (50% na customization) não sustentada — "40% (standard)" na própria fonte; I3 (config de programa) não sustentada — "purchased"; I4 (estados diferentes sem escopo declarado) **não resolvida**.
- **Outcomes:** A/B não sustentados; **C insuficiente** (aplicabilidade comercial sem preço = suposição); **D adotado** — conflito permanece. Arbitragem a/b/c do checkpoint3 **continua pendente para o usuário**.
- **Efeito:** `consistencyPct=conflict` nos4 re · **0 presets Daily** · min2days `missing` (≥2 publicado só para o baseline50%; perfil40% não publicado, não inferido).
- **Registro:** entrada `unc-luciddaily-eval-consistency` (`ownerStatus: pending_user_decision`) + cenários `scen-daily-consistency-40/50` (`contractual=false`).

## 3 · E2 — Tiers de payout do Direct: **UNRESOLVED-NOT-UNLIMITED**

- **Fontes novas (2):** `16558826-new-live-structure` — "**Payout5 = maximum payout level** … applies to Flex, Pro, and Direct" → move-to-live (estrutura ATUAL, sem6ª); `13425070-luciddirect-live-legacy` — "**sixth and final** payout" com **teto não publicado** (legado).
- **Artefato `LUCID_DIRECT_PAYOUT_TIERS`** (`src/data/stageC/lucidDirect.ts`, dados — não preset):12 linhas (4 tamanhos ×3 intervalos): **[1-3] verified** (tier1:1000/2000/2500/3000) · **[4-5] verified** (tier2:1000/2500/3000/3500) · **[6,∞) unresolved com `capUsd: null`** — nunca "ilimitado". Refs: `12890164` + `16558826` + `13425070`; `collectedAt: 2026-12-10`.
- **Sub-perguntas mantidas abertas (registro):** gross vs withdrawable; split antes/depois do teto; efeito da payout no drawdown; frequência por tier; threshold "significant amount" não quantificado; caps de live funding apenas na estrutura legada; origem do listing "Trading Days:8/10" não publicada.
- **Independência por request:** limites **por solicitação** com reset por ciclo (não cumulativos declarados); semântica cumulativa total não publicada.
- **Nada foi inferido:** nenhum preset carrega cap pós-5º; nenhum `??0`/`??unlimited` introduzido.

## 4 · E3 — Registro central `docs/audit/contractual-uncertainty-register.json`

- **13 entradas** (≥5 exigido) cobrindo os4 programas e os5 status do vocabulário: `conflict`(3) · `missing`(3) · `technical_default`(1) · `unresolved`(5) · `resolved`(1).
- **Schema completo por entrada:** id/firm/program/accountSize/facet/field/currentStatus/question/evidenceRefs/conflictingEvidenceRefs/affectedPresetIds/financialImpact/operationalImpact/resolutionOptions/resolutionDecision/decisionRationale/lastVerifiedAt/nextAction/ownerStatus — validado por teste (E3a).
- **Integridade:** todos os `evidenceRefs` resolvem em evidências reais dos programas; `affectedPresetIds ⊆` catálogo60 (testado em E3b); ids únicos; entradas `resolved` preservam decisão histórica (`unc-luciddirect-25k-mll-listing`: $1.000 verificado, listing descartado).
- **Modelo de status:** vocabulário do registro distinto do enum de código; `not_applicable` do briefing **mapeado** em nota (`statusVocabularyNotes`) — **nenhum enum de código estendido** (E5a).
- **Autorizações pendentes:** `unc-lucidpro-refund` e `unc-lucidflex-refund` = `needs_user_authorization` (aplicar política firm-wide mudaria presets Pro/Flex → fora do escopo Stage E).

## 5 · E4 — Cenários de sensibilidade (fora dos presets)

| Cenário | contractual | Conteúdo |
|---|---|---|
| `scen-daily-consistency-40` | **false** | hipotético; breach mais frequente que o baseline; piso de dias do perfil40% **não publicado** (não inferido); sem números de probabilidade (sem dados de trade) |
| `scen-daily-consistency-50` | **false** | hipotético; piso≥2 publicado; mesmo custo de breach (perda da conta) |
| `scen-direct-tier-a` | **false** | se tier1 valesse pós-5: acumulado máx =5×tier1 →25K$5.000/50K$10.000/100K$12.500/150K$15.000 |
| `scen-direct-tier-b` | **false** | tier3 hipotético T3=tier2 → documentado+T3 =6.000/13.500/16.500/19.500 (limitado, contrafactual) |
| `scen-direct-tier-c` | **false** | **hipotético e explicitamente não contratual**:6+ sem teto = unbounded — demonstra o extremo **proibido** |
| `scen-direct-documented-structure` | **true** | estrutura documentada:3×t1+2×t2 → **$5.000/$11.000/$13.500/$16.000** + move-to-live (discrição); aritmética auditada (E4b) |

Todos declaram `assumption`, `expectedFinancialEffect`, `evidenceLimitations`, `prohibited`; **nenhum tem `affectedPresetIds`** (fora dos presets); nenhum número foi inventado (sem fee de conta, sem probabilidade de breach).

## 6 · E5 — Modelo de status, regressão e suíte

- **Status:** enum de código `VerificationStatus` **inalterado** (sem `not_applicable` silencioso); mapeamento documentado no registro; entradas `technical_default`/`missing` nunca promovidas a `verified`.
- **Regressão cross-program:** Pro11 + Flex9 + Daily11 + Direct12 = **43 evidências** (ids globais únicos); presets Pro3+Flex4+Direct4+Daily0 = **11** (catálogo **60** intacto); Daily `conflict`/0; Direct `verified`.
- **Guardas de release:** `CURRENT_CATALOG_VERSION = '2026-nov-contractual-v4'` (inalterada); nenhum bypass da guarda D8; `buildStrictFirmPreset` intocado; simulação intocada.
- **Suíte completa:** lint **0** · testes **439/439** · build **✓** ·5 audits **✓** · inventário ✓ · CI verde (ver §10).

## 7 · Pesquisa (fontes e buscas — auditáveis)

- **E1:**2 web searches de suporte (consistency/customization/add-on; "LucidDaily") +2 buscas de loja (`consistency`, `add-on`) → **zero fontes novas**; add-on fee não publicado.
- **E2:** web search "LucidDirect payout sixth" → textos completos de `13425070` (legado) e `16558826` (atual, fetch integral); `12890164` reconfirmado.
- Detalhamento: `lucid-stage-c-research.md` §9.10 (Daily) e `lucid-direct-stage-c-research.md` §7.5 (Direct).

## 8 · Mudanças implementadas (diff Stage D → Stage E)

| Arquivo | Mudança |
|---|---|
| `src/data/stageC/lucidDirect.ts` | +2 evidências (`ev-luciddirect-live-new-16558826`, `ev-luciddirect-live-legacy-13425070`); export `LUCID_DIRECT_PAYOUT_TIERS` (12 linhas, tipo `DirectPayoutTierInterval`); alerta refinado (máximo5 atual / legado6ª sem teto) |
| `docs/audit/contractual-uncertainty-register.json` | **novo** —13 entradas +6 cenários + vocabulário + regras |
| `docs/audit/lucid-stage-c-coverage.json` | Direct +2 evidências; openQuestions atualizados com E1 (Outcome D) e E2 (unresolved-not-unlimited) |
| `docs/audit/lucid-stage-c-research.md` | §9.10 (E1 completo) |
| `docs/audit/lucid-direct-stage-c-research.md` | §7.5 (E2 completo) |
| `docs/audit/lucid-stage-c-validation.md` | §10 (checkpoint Stage E) |
| `tests/stageEUncertaintyRegister.test.ts` | **novo** —12 testes E1–E5 |
| `tests/lucidDirectStageC.test.ts` | evidência10→12 |
| `tests/stageDConsolidated.test.ts` | D3: `[11,9,11,12]` · seen **43** |

**NÃO alterado:** `propFirms2026.ts`, `catalogBase.ts` (60), `contractualCatalog/Resolver`, `catalogStorage` (v4), simulação, presets Pro/Flex/Daily, todos os4 Direct presets, golden49, stage0.

## 9 · Testes

- **Novo:** `tests/stageEUncertaintyRegister.test.ts` — **12/12**: E3a schema/ids/vocabulário · E3b refs resolvem+presets ⊆ catálogo · E3c cobertura dos4 programas · E1 Outcome D sem arbitragem (opção D única adotada; proibições verificadas; Daily0/conflict) · E2a artefato12 linhas+[6,∞) null+sem "unlimited" · E2b caps tier1 casam com registros+evidência · E2c entrada unresolved com3 fontes+4 presets · E4a flags contractuais · E4b aritmética A/B/documentado · E5a enum intacto+mapping · E5b regressão (43/60/0/v4) · E5c Pro/Flex intactos.
- **Ajustados:** Direct (12 evidências) e Stage D (43) — contagens coerentes com E2.

## 10 · Validação completa (checkpoint Stage E)

| Check | Resultado |
|---|---|
| `npm run lint` | **0 erros** |
| Testes (inventário completo) | **439/439** (427 +12 novos) |
| `npm run build` | **✓** |
| `audit-validate-golden49` | ✓49 preservados |
| `audit-validate-stage0-baseline` | ✓ baseline preservado |
| `audit-data-contractual-preset-facts` | ✓ **Audited60 presets. NO ISSUES FOUND** |
| `check-test-inventory` / `repro-inconsistencies` | ✓ |
| CI | verde (ver §12) |
| Guards | v4 **sem release**; D8 intacta; simulação intocada |

## 11 · Proteções verificadas (não-negociáveis)

- **Nenhuma** fonte promovida por cronologia/votação; conflito Daily preservado (`conflict`,0 presets, arbitragem pendente).
- **Nenhum** cap pós-5º inferido; `capUsd null` ≠ ilimitado (teste proíbe string "unlimited").
- **Nenhum** preset novo/especulativo; **nenhum** registro existente alterado silenciosamente (Pro/Flex/Daily intocados; Direct mudou apenas evidências+artefato+alerta documental).
- **Nenhum** default silencioso; `verified` só com fonte própria; gates não enfraquecidos; golden49/stage0/baseline preservados.
- **Nenhum** bypass de release: `CURRENT_CATALOG_VERSION` = `2026-nov-contractual-v4` (D8).

## 12 · CI e commits

- Commit: `feat(prop-firms): add contractual uncertainty resolution register` → push `origin/arena/5021f265-propquant-engine` → CI (número registrado após execução).
- Árvore limpa após o commit (regra de branch).

## 13 · Pendências e checkpoint (PARAR AQUI — aprovação necessária)

**Stage E concluída — parando para checkpoint. NÃO release.**

Pendências explícitas (registradas, não resolvidas por suposição):
1. **Arbitragem Daily (a/b/c)** — decisão do usuário; enquanto isso: Outcome D / `conflict` /0 presets.
2. **Tiers6+ do Direct** — aguardando fonte que publique cap legado da6ª ou nova regra; artefato `LUCID_DIRECT_PAYOUT_TIERS` mantém `[6,∞)` unresolved.
3. **Refunds Pro/Flex** — `needs_user_authorization` (aplicar política firm-wide mudaria presets).
4. **Origem do listing "Trading Days:8/10"** e **valores DLL ON do Flex** — monitoramento de fonte.
5. **Release v4** — não autorizado nesta etapa; condições anteriores da Stage D (arbitragem Daily, tiers Direct, UI conflictSources, decisão de release) permanecem.

**Aguardando aprovação do usuário para qualquer próximo passo (inclusive release, se desejado).**
