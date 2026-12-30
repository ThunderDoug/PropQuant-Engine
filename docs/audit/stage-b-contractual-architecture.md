# Stage B · Arquitetura contratual por escopo (Firm / Program / Account size)

**Status:** implementada e validada · **Data:** 2026-12-10 · **Branch:** `arena/5021f265-propquant-engine`
**Baseline:** `704d8a6` (main) · **Stage A:** `docs/audit/stage0-account-size-baseline.{md,json}` (aprovada)

---

## 1 · Escopo executado

**DO (executado):**
- Tipos contratuais novos (`src/types/contractualCatalog.ts`).
- Registro normalizado de programa (`PropFirmProgram`) + registro por tamanho (`AccountSizeContractRecord`), com registro inicial VAZIO (`src/data/propFirmPrograms.ts` — populado só na Stage C).
- Evidência estruturada (`ContractualEvidence`), cobertura e histórico append-only.
- Resolver puro determinístico + materializador de preset (`src/utils/contractualResolver.ts`).
- Testes de arquitetura focados (`tests/contractualArchitecture.test.ts`, 43 asserts em 11 blocos) + golden de regressão dos 49 (`tests/fixtures/stage0ValidateGolden.ts`).
- Doc de implicações de migração (este arquivo).

**DON'T (verificado — nada foi feito):**
- Nenhuma pesquisa/adicao de preset de firma real (lista de pilotos continua pendente).
- Nenhum dos 49 registros existentes modificado (golden Stage 0 idêntico; `audit-data` = NO ISSUES).
- Nenhuma alteracao de economia de simulacao (equivalência de engine testada).
- Nenhuma correcao das 4 divergencias cross-engine pre-existentes (`repro-inconsistencies` inalterado).
- Sem merge/deploy/tag/PR.

---

## 2 · As 4 decisões obrigatorias — como foram resolvidas

### Decisão 1 · reset-clock nunca parece informacao contratual verificada
- `DailyLossRule.resetClockStatus?: FacetEvidenceStatus` e `DrawdownRule.basisStatus?: FacetEvidenceStatus`
  (`'evidenced' | 'technical_default' | 'unevidenced' | 'conflict'`) em `src/types/quant.ts`.
- Fábrica `makeDailyLossRule`: **sem argumento de relógio (4º/5º) ⇒ `technical_default`** (fallback técnico,
  `17:00 America/New_York` preservado para os 49); **relógio explícito sem evidência ⇒ `unevidenced`**.
  Mesma semântica para o `basis` do drawdown (`makeDrawdownRule`).
- `ContextToolbar` anota o relógio exibido: sem sufixo quando `evidenced`,
  `· padrão técnico (não verificado)` quando `technical_default`, `· não verificado` nos demais
  (ausência de status = registro pré-Stage-B ⇒ tratado como não verificado).
- **Compatibilidade:** os 49 continuam com os mesmos `resetTime`/`timezone` e nenhum teste de
  comportamento mudou (368/368).

### Decisão 2 · `methodology: 'none'` não nasce `verified`
- `makeDailyLossRule(null, 'none')` e `makeConsistencyRule(null, 'none')` **sem status explícito**
  passam a `status: 'unverified'` (não `verified`). Evidência de inexistência = status declarado
  explicitamente na chamada (as 53+ chamadas legadas que declaram status continuam idênticas).
- Status explícito sempre vence (regra de compatibilidade testada).

### Decisão 3 · sem `?? 0`/`?? 80` silenciosos em registros NOVOS
- Novo `buildStrictFirmPreset(spec)` (`src/utils/contractual.ts`):
  1. valida valores críticos **direto no spec** (fee, meta, drawdowns, split, daily loss) — valor
     ausente vira `issue` **antes** de qualquer default;
  2. roda `validateFirmContract` (sem enfraquecer a validação existente);
  3. só materializa `PropFirmPreset` quando completo.
- Incompletude permanece **visivelmente incompleta**: `{ ok: false, issues }`, sem preset.
- `buildFirmPreset` legado permanece **inalterado** para os 49 e para a migração v1
  (pinado em teste: fee ausente ⇒ `evaluationFeeUsd === 0` apenas no caminho legado).
- `runDailySimulation` já lança `ContractIncompleteError` para preset incompleto — o gate do
  materializador impede que registros novos cheguem lá.

### Decisão 4 · identidade de programa sem `planId`
- Chave canônica: `firmId::programId::accountSize::contractVersion`
  (`contractualRecordKeyString`), versão de programa: `firmId::programId::contractVersion`.
- **`planId` não participa da identidade.** A colisão real do Stage 0
  (`1step-50k-cfd` em FTMO e OneFunded) é impossível porque `firmId` está em todos os níveis —
  teste de regressão cobre o caso.
- `findDuplicateRecordKeys` detecta chaves duplicadas; o storage legado v1 (que usa `planId`
  como chave) recebe `planId = id` anticollision `{firmId}-{programId}-{size}` nos presets novos.
- Cobertura por tamanho usa a MESMA identidade (proteção cross-firm).

---

## 3 · Arquitetura

```
┌──────────────────────────────────────────────────────────────────────┐
│ src/types/contractualCatalog.ts (NOVO)                               │
│  ContractualScope · ContractualRecordKey · ProgramVersionKey         │
│  ContractualEvidence · ScopedRuleValue<T> · SharedContractualRules   │
│  FirmScopeRules · PropFirmProgram · AccountSizeContractRecord        │
│  ResolvedRule<T> · ResolvedContractualRecord · CoverageEntry         │
│  ContractualHistoryEntry (append-only) · ResetClockSpec              │
├──────────────────────────────────────────────────────────────────────┤
│ src/data/propFirmPrograms.ts (NOVO — vazio na Stage B)               │
│  PROP_FIRM_PROGRAMS · FIRM_SCOPE_RULES · ACCOUNT_SIZE_CONTRACT_RECORDS│
│  findProgram · findAccountSizeRecord                                 │
├──────────────────────────────────────────────────────────────────────┤
│ src/utils/contractualCatalog.ts (NOVO)                               │
│  keys anti-colisão · makeEvidence (hash SHA-256) · isSpecificSourceUrl│
│  buildEvidenceIndex/resolveEvidenceRefs · coverage · appendHistory    │
├──────────────────────────────────────────────────────────────────────┤
│ src/utils/contractualResolver.ts (NOVO)                              │
│  SHARED_RULE_FACETS (8) · programAppliesTo · resolveContractualRecord │
│  materializePreset → buildStrictFirmPreset → PropFirmPreset           │
├──────────────────────────────────────────────────────────────────────┤
│ MODIFICADOS (aditivo)                                                │
│  quant.ts ········ 'conflict' ∈ VerificationStatus;                  │
│                    'Não avaliada' ∈ ArbitrageViability;              │
│                    FacetEvidenceStatus; resetClockStatus/basisStatus;│
│                    ContractualValue.evidenceRefs? (§3.6)             │
│  contractual.ts ·· fábricas (decisões 1–2) + buildStrictFirmPreset   │
│  PropFirmsModule · badge 'Conflito' + opção 'Não avaliada'           │
│  ContextToolbar · viabilidade neutra + nota do relógio               │
└──────────────────────────────────────────────────────────────────────┘

Camada legada (INALTERADA): DEFAULT_PROP_FIRMS_2026 (49) + PropFirmPreset
como registro RUNTIME que os engines consomem. A camada nova materializa
PRESETS NOVOS no mesmo formato — engines não mudam.
```

**Diagrama de escopos e fluxo:**

```
             ┌──────────────── Firm (universal) ────────────────┐
             │ sharedRules APENAS quando status = 'verified'    │
             │ evidence[] própria (URLs de termos/política)     │
             └───────────────┬──────────────────────────────────┘
                             │ aplica se verified
┌──────────────── Program (firmId+programId+contractVersion) ───┴─────────┐
│ sharedRules (genuínas: p.ex. EOD) · coveredAccountSizes[] explícito     │
│ evidence[] ÚNICA — referenciada por todos os tamanhos cobertos          │
└───────────────┬─────────────────────────────────────────────────────────┘
                │ herda SOMENTE se accountSize ∈ coveredAccountSizes
┌──────────────── Account size (firmId+programId+size+version) ───────────┐
│ valores específicos (pricing, metas, montantes, payouts) + overrides     │
│ de sharedRules (verified vence; divergente não-verificado ⇒ conflict)    │
│ dailyLossResetClock com clockStatus OBRIGATÓRIO                         │
└───────────────┬─────────────────────────────────────────────────────────┘
                │ resolveContractualRecord (puro) → ResolvedContractualRecord
                ▼
        materializePreset → buildStrictFirmPreset → PropFirmPreset (runtime)
```

---

## 4 · Semântica do resolver (§3.4)

| Situação | Resultado |
|---|---|
| Override do tamanho `verified` | vence (qualquer escopo) — `source: 'account_size'` |
| Override do tamanho `missing` explícito | retém `missing` (regra 7 — nunca preenche) |
| Override não-verificado **igual** às demais | vence a fonte de maior status; evidência = união das fontes que apoiam o valor |
| Override não-verificado **divergente** | `status: 'conflict'`, `value: null`, `conflictSources` com todas as fontes — **nunca seleção silenciosa** |
| Sem override; programa coberto + firma verified **divergentes** | `conflict` com fontes program/firm |
| Sem override; só programa (coberto) | `source: 'program'`, `inheritedFrom` preenchido |
| Sem override; só firma verified | `source: 'firm'`, `inheritedFrom` |
| Firma não-verificada | **não participa** (universalidade exige evidência) |
| Programa de outra firma / versão divergente / tamanho não coberto | **não participa** (`programAppliesTo = false`) |
| Nenhuma fonte | `missing` / `source: 'none'` — nunca valor inferido |

- `evidenceRefs` = união das fontes cujo valor sustenta o resultado; evidência é **referenciada**,
  nunca copiada (`resolveEvidenceRefs` devolve os mesmos objetos).
- Comparação de valores é canônica (JSON) e determinística; ordenação de `permittedStrategies` importa.
- Função **pura**: sem `Date.now()`, sem mutação de `firm`/`program`/`account`; resoluções
  repetidas são `deepEqual` (testado).

---

## 5 · Demonstração obrigatória — EOD do programa herdado sem duplicar evidência

Fixture de teste (`acme`/`pro-1step`, covered `[50000, 100000]`):

1. `program.sharedRules.dailyLossMethodology = 'balance_based'` com **uma única**
   `ContractualEvidence` (`e-prog-eod`, escopo `program`);
2. resolver 50k e 100k ⇒ ambos `source: 'program'` com `evidenceRefs: ['e-prog-eod']` —
   **a lista `program.evidence` continua com 1 elemento** e as refs resolvem para o **mesmo objeto**
   (identidade, não cópia);
3. materializar os dois presets ⇒ `dailyLossLimit.methodology === 'balance_based'` nos dois,
   com o relógio `00:00 America/New_York` e `resetClockStatus: 'evidenced'` declarado no registro;
4. 10k (**não coberto**) sem override ⇒ `missing`/`'none'` e materialização **falha visivelmente**
   com `issues` citando `daily loss` — nada é inferido entre tamanhos;
5. 10k **com override explícito** `balance_based` (evidência própria) ⇒ materializa completo;
6. **Engines:** o preset materializado e o preset flat legado com os mesmos valores produzem
   `deepEqual` em `runDailySimulation` completo e nos mesmos campos de drawdown/reset —
   a camada nova **não altera nenhum cálculo existente**.

---

## 6 · Evidência (§3.5) — o que a Stage C deve preencher

- `makeEvidence` monta SEM fabricar: `archiveUrl`/`effectiveDate`/`sourceExcerpt` só existem se
  fornecidos; `contentHash` = SHA-256 de `sourceUrl + '\n' + excerpt.trim()` (reprodutível — testado).
- `collectedAt` (coleta) ≠ `effectiveDate` (vigência) — sempre distinguíveis.
- `appliesToAccountSizes` declara quais tamanhos a evidência cobre.
- `sourceType` distingue fonte oficial de `third_party_lead` (lead nunca estabelece regra sozinho).
- `isSpecificSourceUrl` rejeita homepage como página contratual (auditoria Stage D).
- `ContractualValue.evidenceRefs?` (aditivo, §3.6) carrega as refs nos presets materializados.

## 7 · Cobertura e histórico (§3.10)

- `CoverageStatus`: `not_investigated | partial | complete | conflict | blocked`.
- Identidade da cobertura = identidade do nível (`coverageEntryId` — account-size inclui
  `firmId::programId::size::version`); `coverageEntryIssues` valida os identificadores do nível.
- `appendContractualHistory` é puro e **append-only**: não muta o array, congela a entrada,
  recusa `id` reutilizado (nunca reescrito) e entradas sem `changeSummary`/`recordedAt`.
  O histórico fica **fora do catálogo selecionável**.

## 8 · UI mínima (escopo Stage E antecipado só para coerência de estado)

- `getVerificationBadge`: caso `conflict` ⇒ selo **Conflito** (vermelho) — nunca `verified`.
- Select de viabilidade: opção **`Não avaliada`**; badge/tabela usam cinza (nem verde, nem vermelho
  de proibido) — `ContextToolbar` idem.
- **Decisão pendente (Stage E/C):** `PortfolioQuantModule` hoje exclui apenas `Incompatível` do pool
  (registros `Não avaliada` entrariam). Nenhum preset real usa o estado — decisão de UX fica para
  a Stage E, documentada aqui.

---

## 9 · Validacao (2026-12-10)

| Checkpoint | Resultado |
|---|---|
| `npm run lint` (tsc --noEmit) | **0 erros** |
| `npm test` | **368/368** (78 suites) — 325 baseline + **43 novos** |
| `npm run build` | **exit 0** |
| `scripts/check-test-inventory.ts` | exit 0 — 37 arquivos cobertos |
| `scripts/audit-data.ts` | exit 0 — **49 presets, NO ISSUES** (golden Stage 0 idêntico) |
| `scripts/audit-viability.ts` | exit 0 |
| `scripts/audit-provenance.ts` | exit 0 |
| `scripts/repro-inconsistencies.ts` | exit 0 — **4 divergências pré-existentes, intocadas** |
| Escala | 180 presets sintéticos resolvidos+materializados (faixa 150–300) |

**Golden de regressão:** `tests/fixtures/stage0ValidateGolden.ts` embute a saída de
`validateFirmContract` dos 49 capturada na Stage 0 — qualquer drift de status/completude/validação
dos registros legados falha `tests/contractualArchitecture.test.ts`.

## 10 · Próximos passos (Stage C bloqueada)

1. **Usuário fornece a lista de firmas piloto autorizadas** (1 firm por commit).
2. Stage C: pesquisa com evidência (`makeEvidence`), registro de programa com
   `coveredAccountSizes` explícitos, registros por tamanho, cobertura e histórico —
   preenchendo `src/data/propFirmPrograms.ts`.
3. Stage D: `auditContractRecord(firm, { asOf })` + `auditCatalog`, `asOf` explícito,
   sem `Date.now()`; legado via allowlist preservando `validateFirmContract`.
4. Stage E: decisões de UX pendentes (pool `Não avaliada`, exibição de `conflictSources`).

## 11 · Arquivos alterados (Stage B)

**Novos:** `src/types/contractualCatalog.ts` · `src/utils/contractualCatalog.ts` ·
`src/utils/contractualResolver.ts` · `src/data/propFirmPrograms.ts` ·
`tests/contractualArchitecture.test.ts` · `tests/fixtures/stage0ValidateGolden.ts`

**Modificados (aditivo):** `src/types/quant.ts` · `src/utils/contractual.ts` ·
`src/components/PropFirmsModule.tsx` · `src/components/ContextToolbar.tsx`

**Intocados:** `src/data/propFirms2026.ts` (49) · simulações/engines · audits ·
artefatos do Histórico (arquivos do módulo Histórico permanecem no working tree como estavam).
