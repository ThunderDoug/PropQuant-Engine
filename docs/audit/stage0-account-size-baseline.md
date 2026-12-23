# Stage 0 — Repository Discovery & Baseline Report
### PropQuant-Engine — Account-Size Catalog Expansion & Contractual Data Architecture

- **Data:** 2026-12-18 · **Stage:** A (Stage 0) · **Escopo:** somente descoberta — **nenhum arquivo-fonte modificado**
- **Baseline:** `main` @ `704d8a64d2afdc37a64125f0474a40c5d32409bc`
- **Machine-readable:** [`stage0-account-size-baseline.json`](./stage0-account-size-baseline.json)

---

## 1. Estado do repositório

| Item | Valor |
|---|---|
| Branch atual | `arena/5021f265-propquant-engine` |
| HEAD | `704d8a64d2afdc37a64125f0474a40c5d32409bc` = **baseline exato** (`main`) |
| Branches locais | `main`, `arena/5021f265-propquant-engine` |
| Branches remotas | `origin/main` = `704d8a6` · `origin/arena/5021f265-propquant-engine` = `5d774f4` (commits da tarefa History anterior, pushados) |
| Working tree | **Suja** — artefatos History da sessão anterior (7 modificados + 5 untracked, listados no JSON). **Não fazem parte do baseline e não foram tocados.** |
| Versão do catálogo | `CURRENT_CATALOG_VERSION = '2026-nov-contractual-v3'` (`src/utils/catalogStorage.ts`) |
| Firms / presets | **23 firmas / 49 presets** (`DEFAULT_PROP_FIRMS_2026`, `src/data/propFirms2026.ts`, 2660 linhas) |
| Comandos | `npm test` (tsx --test, **nunca vitest**) · `npm run lint` (tsc --noEmit) · `npm run build` (vite) · scripts: `audit-data`, `audit-provenance`, `audit-viability`, `check-test-inventory`, `repro-inconsistencies` (todos via `npx tsx scripts/<n>.ts`) |

### Validação local do baseline (commit exato)

Executada em cópia limpa extraída por `git archive 704d8a6` (a árvore de trabalho suja não participa):

| Comando | Exit | Resultado |
|---|---|---|
| `npm run lint` | 0 | 0 erros TypeScript |
| `npm test` | 0 | **296/296** (65 suites) |
| `npm run build` | 0 | ✓ built |
| `audit-data` | 0 | `Audited 49 presets. NO ISSUES FOUND` |
| `audit-provenance` | 0 | OK (registro r4-2026-12-10) — 1180 campos: verified=1009, unverified=130, missing=41; 38/49 presets sem sourceUrls; 759 verified sem fonte por campo; 14 campos com sourceUrl; 0 históricos |
| `audit-viability` | 0 | F=(DD+taxa)/DD + viability por preset |
| `check-test-inventory` | 0 | **34** arquivos de teste cobertos pelo glob |
| `repro-inconsistencies` | 0 | informativo: 4 inconsistências cross-engine conhecidas (ver §7) |

**Nenhuma falha pré-existente.** Nada foi atribuído à expansão — expansão ainda não começou.

---

## 2. Inventário do catálogo (itens 1–5 do §2.3)

**1–2. Presets por firma** (49 ids no JSON; resumo):

| Firma | #presets | Tamanhos ($10k/$15k/$20k/$25k/$50k/$100k) |
|---|---|---|
| funding-pips | 5 | 10k, 25k, 100k (programas std/pro) |
| ftmo | 4 | 10k, 25k, 50k, 100k |
| lucid-trading | 3 | 25k, 50k ×2 (flex vs lucidflex) |
| fundednext | 3 | 15k, 25k, 100k |
| the5ers | 3 | 10k, 20k, 100k |
| apex / tradeify / fundednext-futures / onefunded | 3 cada | 25k/50k (e 10k em onefunded) |
| topstep, funded-futures-family, bulenox, uprofit, take-profit-trader | 2 cada | — |
| demais 9 firmas | 1 cada | 50k |
| **Total** | **49** | **tamanhos existentes: 10k, 15k, 20k, 25k, 50k, 100k** (universo 5K–500K do §4.1 estálargamente não coberto) |

**3. Firmas com múltiplos programas/tamanhos:** 14 firmas com >1 preset; 8 duplicatas `firma+tamanho` (ex.: `lucid-50k-flex` vs `lucid-lucidflex-50k`; `apex-50k` vs `apex-50k-eod-pa`; `ftmo-std-100k` vs `ftmo-1step-50k-cfd`) → **programa distinto para o mesmo tamanho é realidade já presente**.

**4. Status de campos contratuais** (varredura `ContractualValue`): **1131 campos** — `verified=982`, `unverified=114`, `missing=35`. Coletor do audit-provenance: 1180 (1 item extra/preset). `user_assumed=0`, `historical=0`, `calibrated=0` no catálogo. Status preset-level: `verified=27`, `unverified=16`, `missing=6`.
> O modelo `VerificationStatus` **não possui** `conflict` (nem `unknown` — existe `missing`).

**5. URLs oficiais por preset:** **38/49 sem nenhuma URL**; **8 só homepage** (`lucid-50k-flex`, `funding-pips-std-100k`, `funding-pips-pro-100k`, `ftmo-std-100k`, `fundednext-stellar-100k`, `the5ers-high-stakes-100k`, `topstep-50k`, `apex-50k`); **apenas 3 com URL profunda** (página de regras): `fundednext-futures-flex-50k`, `fundednext-futures-flex-25k`, `fxify-futures-expert-50k`. Evidência nível-campo (`sourceUrl` por campo): 14 campos.

---

## 3. Datas, versões e completude (itens 6–9)

- **6. Discrepância effective vs lastVerification:** **0** — todos os 49 presets: `effectiveDate = lastVerificationDate = 2026-11-01`.
- **7–8. Versões contratuais distintas:** **1** — `2026.11` (49/49). `normalizePropFirmPreset` pode gerar `legacy-migrated` só para presets migrados de v1 flat.
- **9. Campos de simulação ausentes/incompletos:** `validateFirmContract` nos 49 → **0 incompletos** (críticos), **26 com warnings** (`unverified` não-crítico: taxas, consistência, buffer, payout…; `blue-guardian-50k` 10 warnings, `plutus`/`onefunded-50k` 8, `goat` 7), **0 user_assumed**. 35 campos `missing` (não-críticos: resetFee, maxPayout, etc.). Output completo por preset no JSON (`validateFirmContract.perPreset`).

---

## 4. Permissões, metodologias, viabilidade (itens 10–12)

**10. Estratégias:** modelo **free-text** — `permittedStrategies: string[]` (23 strings distintas; ex.: `Hedge externo` 25×, `Arbitragem de liquidez`, `NÃO recomendado para arbitragem`) + `newsTradingRestricted: true=3 / false=39 / null=7` + `weekendHoldingRestricted: true=27 / false=15 / null=7`.
> **Não existe** campo estruturado de hedging, arbitrage, copy-trading, EA ou status por termo — copy trading só aparece dentro de texto livre (1 ocorrência FTMO). Presets sem `positionLimits`: 8 (allowlist `SEM_TETO_PUBLICADO` em `tests/positionLimits.test.ts`).

**11. Metodologias:**
- Drawdown (eval): `static=19`, `trailing_eod=20`, `trailing_eod_locked=8`, `trailing_intraday=1`, `trailing_intraday_locked=1` (funded espelha com variações); `lockOffsetUsd` presente em 9, null em 40; `basis: 'balance'|'equity'`.
- Daily loss (eval): `none=26`, `equity_based=16`, `balance_based=7` (funded: 27/16/6); `breachMode soft=4` (goat, blue-guardian — ambos os phases).
- Consistency (funded): `none=28`, `best_day_over_net_profit=15`, `best_day_over_gross_positive=3`, **`unknown=3`**.
- **Reset clock:** 98 regras de daily loss; **apenas 30 com horário explícito** (00:00×12, 16:59×2, 17:00×16) e **26 com fuso explícito** (NY 16, Prague 8, Chicago 2) → **68/98 usam o DEFAULT oculto `17:00/America/New_York` de `makeDailyLossRule`** — o relógio nunca foi pesquisado, mas aparece como dado. **Risco central do §3.7.**

**12. Viabilidade:** `Ideal=15`, `Moderada=29`, `Incompatível=5`. É rótulo **curado à mão** (não derivado de F — F só é exibido por `audit-viability`). Não existe `Não avaliada`.

---

## 4b. Tamanho e storage (item 13)

- `JSON.stringify(DEFAULT_PROP_FIRMS_2026)` = **221 804 bytes (216,6 KiB)**.
- **Nenhum limite de tamanho em código** (grep quota/bytes: nada) — limite externo: cota ~5 MB/localStorage por origem do browser.
- Projeção linear (apenas ordem de grandeza): 150 presets ≈ 663 KiB · 300 presets ≈ 1,30 MiB — **cabe em localStorage**, mas junto com `simulations`, `history` (cap 500) e theme compete pela mesma cota.
- Persistência: catálogo inteiro é serializado em `propquant_firms_2026_v1`; versão em `propquant_firms_catalog_v2`.

---

## 5. Contratos semânticos (§2.4)

| Tipo | Semântica exata hoje |
|---|---|
| `ContractualValue<T>` | `{value: T\|null, status, methodology?, effectiveDate, lastVerifiedDate?, sourceUrl?, missingReason?}` — **sem campo de escopo, sem evidência estruturada, `sourceUrl` opcional** |
| `VerificationStatus` | `verified \| unverified \| historical \| missing \| user_assumed \| calibrated` (**sem `conflict`, sem `unknown`**) |
| `DrawdownRule` | `{amountUsd: CV, methodology: 5 valores, basis: 'balance'\|'equity', lockOffsetUsd: number\|null}` — **sem status de metodologia/basis, sem reset clock** |
| `DailyLossRule` | `{amountUsd: CV, methodology: 4 valores, resetTime: string, timezone: string, breachMode?, softBreach?}` — resetTime/timezone **sem status** e com **default silencioso** |
| `ConsistencyRule` | `{pct: CV, methodology: 5 valores}` — `none` exige pct null (audit-data §8) |
| `ArbitrageViability` | `'Ideal' \| 'Moderada' \| 'Incompatível'` — curado; **sem `Não avaliada`** |
| `PropFirmPreset` | flat + nested: `firmId`, **`planId`** (não é programa: 48/49 únicos; **1 colisão cross-firm `1step-50k-cfd` ftmo↔onefunded**), `accountSize`, `contractVersion`, datas, `sourceUrls[]`, `pricing`, `evaluationRules`, `fundedRules` + **projeções flat** (`phase1TargetUsd`, `maxDrawdownUsd`, `drawdownType`, `evaluationFeeUsd`, …) sincronizadas por `buildFirmPreset` com defaults `?? 0` |
| Fases | `EvaluationRules` e `FundedAccountRules` **estruturas independentes** (dailyLoss/maxDD/consistency próprios por fase) — nunca presumir iguais |
| Payout/split | `FundedAccountRules`: buffer, minProfitableDays, minDailyProfit, minWithdrawal, maxPayout, maxWithdrawalPct (+`maxWithdrawalPctBase` opcional com regra B-04), payoutFrequency, profitSplit, refundOn* |
| Position limits | `positionLimits?` opcional; `maxLots: null` = "fonte afirma não haver teto"; ausente = não publicado (allowlist) |
| Contract version | string livre; defaults `'2026.11'` |

**Mapeamentos exaustivos inspecionados:**
1. `contractual.ts:114` `drawdownMethodologyToUiLabel` — switch exaustivo (5 casos, sem default; TS impõe exhaustividade);
2. `contractual.ts:127` `uiLabelToDrawdownMethodology` — 3 casos;
3. `PropFirmsModule.tsx:267` `getVerificationBadge` — switch com **`default` → 'Pendente'** (tolerante a status novo);
4. `provenance.ts:107` `validateProvenance` — switch por `EvidenceStatus` (= `VerificationStatus`);
5. **Nenhum** `Record<Enum, …>` em `src/`, `scripts/`, `tests/`;
6. `ArbitrageViability` sem switch — ternários em `ContextToolbar.tsx:108` (Ideal/Moderada/**else=vermelho**), `ContextToolbar.tsx:205` (Incompatível), `PortfolioQuantModule.tsx:776` (exclui **apenas** `Incompatível` do pool), `PropFirmsModule.tsx:1166` (**select com 3 `<option>` hardcoded**).

**`validateFirmContract` — requisitos críticos atuais (inalteráveis):**
- **Críticos** (missing → `isCompleteForSimulation=false`): Taxa de Avaliação; Meta Fase 1; Drawdown Máximo (Avaliação); Drawdown Máximo (Funded); Profit Split; Metodologia daily loss `unknown` (ambas fases); valor daily loss ausente quando metodologia ≠ `none`.
- **Warnings:** ativação, consistência (ambas), buffer, minProfitableDays, minDailyProfit, maxPayout, target zero (fallback ao usuário), base do teto de saque (B-04).
- **userAssumed:** lista campos com status `user_assumed`.
- **Output baseline dos 49 presets:** ver JSON `validateFirmContract.perPreset` (0 incompletos; 26 com warnings listados).

**Helpers normalizadores:** `makeVerified` (default `effectiveDate='2026-11-01'`), `makeUnverified`, `makeMissing`, `makeUserAssumed`, `makeDailyLossRule` (**defaults `17:00`/`America/New_York` e `status='verified'` até para `methodology:'none'`**), `makeDrawdownRule`, `makeConsistencyRule`, `buildFirmPreset` (espelha nested→flat com `?? 0`/`?? 80`), `normalizePropFirmPreset` (v1 flat → schema; status `user_assumed` se custom, senão `historical`).

---

## 6. Testes relevantes

- `tests/contractual.test.ts` — IDs únicos (`length >= 30`), missing preservado (fail-closed), migração v1 flat, goat warnings.
- `tests/catalogStorage.test.ts` — migração B-11: oficial→default, custom/user_assumed preservados, idempotência, id oficial removido descartado, versão igual repassa.
- `tests/positionLimits.test.ts` — allowlist fail-closed + **guard de contagem fixa `total === 49`** (fratura deliberada p/ expansão) + `com >= 40`.
- `tests/r6SavedSimulationEvidence.test.ts` — bundle de evidência do SavedSimulation (4 its).
- **`handleLoadSimulation` (App:614) casa SavedSimulation por `name + model` APENAS — `sim.contractVersion` é ignorado** (alvo do §7.2).
- UI de portfolio/toolbar: `tests/displayModel.test.ts`, `tests/uiIntegration.test.tsx` (nenhum teste unitário de `pickInitialFirms`).

---

## 7. Achados de arquitetura

1. **Não há escopo de programa.** `planId` é por-preset na prática (não agrupador) e **não é único** (`1step-50k-cfd` em ftmo e onefunded) → chave contratual atual é apenas `id`. A hierarquia Firm/Program/Account-size do §3 precisa ser **nova**, com chave `firmId+programId+accountSize+contractVersion`.
2. **`buildFirmPreset` materializa flat a partir de nested com defaults silenciosos** (`?? 0`, split `?? 80`) — qualquer registro novo incompleto vira `0` nas projeções flat (audit-data §4 compensa). Risco: preset novo com campo crítico missing passa no flat mas é `missing` no nested.
3. **Reset clock defaultado** (`17:00/America/New_York` em 68/98 regras) — §3.7 exige `resetClockStatus`; hoje o default **mascara a ausência de pesquisa como dado**.
4. **`methodology:'none'` é gravado com `status:'verified'` por default** em `makeDailyLossRule`/`makeConsistencyRule` — o §3.6 exige evidência de inexistência; hoje é default do helper.
5. **Sem `conflict` em nenhum lugar do modelo** (status, auditoria, UI) — estado novo a adicionar aditivamente.
6. **Evidência fraca:** 38/49 sem URL, 8 homepage, 3 profunda; `ContractualValue.sourceUrl` single-valued e opcional; sem excerpt/hash/archive/`appliesToAccountSizes`/coleta vs vigência separados (só `lastVerifiedDate` ≠ `effectiveDate` no tipo, mas iguais em todos os 49).
7. **Permissões de estratégia só em texto livre** (§3.8 precisa de estrutura nova; nada disso pode vazar para os engines).
8. **Viability:** `Não avaliada` inexistente; pontos de fratura: ternário ContextToolbar cairia em vermelho, select hardcoded, pool do PortfolioQuant incluiria como elegível.
9. **`migrateFirmsCatalog`**: versão igual = repassa sem checagem; diferente = descarta oficiais removidos e anexa defaults — comportamento a preservar em §6.1 com nova versão (`v4?`).
10. **Inconsistências cross-engine pré-existentes** (repro-inconsistencies, exit 0): trailing locked quantEngine vs Phase 10; cap de hedge daily vs MC; defaults `hedgeDuringFunded` divergentes — **fora do escopo da expansão, não tocar**.
11. **Fixos que fraturarão na expansão:** `positionLimits.test.ts` `total === 49`; inventário 34 arquivos; `audit-data`/`audit-provenance` assumem shape atual (devem ser **mantidos e estendidos**, nunca enfraquecidos).

---

## 8. Riscos de implementação (lista da Stage 0)

| # | Risco | Mitigação prevista |
|---|---|---|
| R1 | Chave de preset insuficiente (`id`/`planId` não agrupam programa; colisão cross-firm) | Chaves compostas novas `firmId+programId+accountSize+contractVersion` (§3.2/3.3) |
| R2 | Defaults silenciosos de `buildFirmPreset`/`makeDailyLossRule` contaminarem presets novos | Audits strict (§5.1) + fixtures de preset novo; nunca reusar defaults em registro novo |
| R3 | `conflict`/`Não avaliada` quebrarem switches/UI | `getVerificationBadge` já tem default; revisar ternários viability + select hardcoded (§3.9) |
| R4 | Expansão de catálogo fraturar `total === 49` e inventário | Atualização **deliberada e documentada** dos guards (mensagem do próprio teste autoriza) |
| R5 | Projeções flat ≠ nested em presets novos | audit-data §4 (FLAT SYNC) deve ser estendido, não duplicado |
| R6 | Escopo creep de pesquisa (49→300 presets) | Piloto autorizado único por vez (Stage C), allowlist legacy (§5.3) para os 49 atuais |
| R7 | SavedSimulation sem `firmId/planId/accountSize` — matching por name/model é ambíguo (8 pares name+size duplicados) | §7.2: contract-version exato primeiro; preservar dados legados |
| Histórico | `handleSelectFirm`/ContextToolbar não conhecem programa — UI grouped (§7.3) precisa de dados novos sem redemoinho | Derivar agrupamento do registro, sem novo estado global |
| R9 | Storage ~1,3 MiB a 300 presets + histórico/simulações na mesma cota | Monitorar (§8.6); sem micro-otimização sem evidência |
| R10 | **Pilotos não informados** (`<LIST OF FIRMS…>` = placeholder) | **Bloqueio para Stage C** — não pesquisar nem implementar firmas sem a lista |

---

## 9. Estado dos entregáveis da Stage 0

- ✅ Relatório máquina: `docs/audit/stage0-account-size-baseline.json`
- ✅ Relatório humano: este arquivo
- ✅ Achados de arquitetura (§7) e riscos (§8)
- ⛔ **Nenhuma modificação de código-fonte** — a árvore de trabalho permanece exatamente como estava (artefatos History intactos)
- ⏸ **Aguardando revisão antes da Stage B** (arquitetura de dados). Lista de pilotos pendente para Stage C.

### Questões de revisão
1. **Branch:** a sessão está na `arena/5021f265-propquant-engine` (baseline exato) com os artefatos History uncommitted na árvore. Prosseguir com a Stage B aqui, preservando-os intactos?
2. **`CURRENT_CATALOG_VERSION`:** bump para `2026-nov-contractual-v4` na Stage D (convenção existente `…-vN`)?
3. **Guard `total === 49`** em `positionLimits.test.ts`: atualização documentada quando os primeiros presets novos entrarem?
4. **Lista de firmas piloto** necessária antes da Stage C.
