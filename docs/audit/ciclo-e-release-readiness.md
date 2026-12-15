# Relatório do Ciclo E — Release readiness (regressão, auditoria, compatibilidade, RC)

> Programa Ciclos A–E · regras 1–5 · 10/Dez/2026.
> HEAD avaliado: `45ac479` (idêntico em código ao `4663541` — os commits
> seguintes são docs). Branch `arena/e669dd13-propquant-engine`.

## 1. Regressão total

| Verificação | Resultado |
|---|---|
| `tsc --noEmit` (noUnusedLocals/Parameters) | **0 erros** |
| `npm test` (22 arquivos, glob `.ts` + `.tsx`) | **179/179** |
| `npm run build` (vite + tipos) | **0** |
| `scripts/audit-data.ts` | **0** — "Audited 49 presets / NO ISSUES FOUND" |
| `scripts/audit-viability.ts` | **0** |
| CI `verify` no push (`45ac479`) | **verde** |
| Goldens congelados (MC, arbitrage, daily, lifecycle, portfolio, convergence, soft-breach) | **inalterados** — nenhum commit deste programa mexeu em número congelado |

Evolução da suite no programa: 168 → 171 (B-24) → 175 (Ciclo B UI) →
177 (B-14) → 178 (B-13) → **179** (B-17).

## 2. Auditoria quantitativa independente

Revisão direta das fórmulas no código (não apenas via testes), confrontadas
com as regras congeladas dos relatórios anteriores:

| # | Fórmula/mecanismo | Evidência | Veredito |
|---|---|---|---|
| 1 | Floor: `static` = initial−dd; trailing = hwm−dd; `_locked` = min(initial+offset, hwm−dd) | `src/utils/quant/drawdown.ts` `computePhaseDrawdownFloor` | ✓ confere com a regra de floor unificada (B-01) |
| 2 | Percentis MC: interpolação linear `pos=(n−1)·q`, guarda `length 0 → 0` | `monteCarlo.ts` `getQuantile` | ✓ R-7, determinístico, sem NaN |
| 3 | Runs censurados: contagens inclusivas; médias/percentis/histograma/curva diária só terminais; fallback para todos | `monteCarlo.ts` `aggregateMonteCarloRuns` (B-14) | ✓ política testada; goldens com incomplete=0 inalterados |
| 4 | Piso intradiário: fecho vs `floorUsd` (pico+fecho no effectiveHwm); sem adverse usa `floorBeforeUsd` (corrige falso positivo em vitória ≥ dd) | `daily.ts` `evaluateFloorBreach` (B-02/Q-15) | ✓ comportamento congelado nos testes hard/soft |
| 5 | Hedge factor F: `include_dd` = (DD+T_eval+L_adic)/DD; `fee_only` = (T_eval+L_adic)/DD | `arbitrage.ts` L70-78 | ✓ confere com Key arbitrage |
| 6 | Assinatura: `subscriptionFeePaid = monthly × (cycles−1)`; ciclo extra **não** reembolsável | `arbitrage.ts` L66-70 | ✓ confere com regra de billing aprovada |
| 7 | Reembolso: `refundAtPayout = refundOnPayoutNumber ?? (first ? 1 : null)`; `feeRefund = fee cheio quando número definido` | `arbitrage.ts` L92-102 | ✓ N=3 → fee cheio (B-03); N=1 byte-idêntico |
| 8 | Break-even = max(0, (hedgeLoss+taxas+ativação−refund)/split) — **inclui** refund | `arbitrage.ts` L113-118 | ✓ não subestima o break-even |
| 9 | Fail-closed: `ContractIncompleteError` em criticals; `isCompleteForSimulation` é o gate de UI | `contractual.ts` + engines | ✓ fail-closed preservado; **gap de escopo do gate** registrado no Ciclo D (R1) |
| 10 | Soft-breach: lifecycle delega a `evaluateDailyBreach` (fonte única) | `contractualLifecycleEngine.ts` (B-23) | ✓ sem duplicação de regra |

### Achados (não bloqueantes para RC)

- **A1** — `viability` (`Ideal/Moderada/Incompatível`) é **dado estático** do
  preset; não é recalculado quando dd/fee mudam na UI. O `audit-data` valida
  flat-sync de targets/fees/etc., mas não deriva viability do F. *Ação
  futura*: só com regra F→label documentada (não inventar limiar).
- **A2** — `audit-viability.ts` é impressão (7 linhas, sem assert); não
  bloqueia CI por impossibilidade de semântica de limiar (ver A1). Mantido
  como ferramenta de inspeção.
- **A3** — ~50 ocorrências de `?? 0` em `contractual.ts` são **projeções de
  builder** (flat↔contractual), não caminhos de execução; execução passa por
  fail-closed. Coberto pelo `audit-data` (flat sync) e audit-viability.

## 3. Compatibilidade

| Superfície | Estado | Evidência |
|---|---|---|
| Migração de catálogo (`migrateFirmsCatalog`) | versionado + idempotente | `tests/catalogStorage.test.ts` (B-11, 5 testes) |
| Export CSV | neutralização de injeção de fórmula | `quantEngine.test.ts` L529 |
| Facade `quantEngine.ts` | 62 LOC, exports estabilizados por testes | B-12 + suite |
| SavedSimulation / localStorage | preservado; sem mudança de schema neste programa | B-11 (não reescreve registros legados) |
| Branch provenance 12A/12B/12C | **não mesclada** — requisitos R1–R5 em `ciclo-d-report.md` | decisão documentada |
| UI render | 4 testes de integração (MC, arbitrage, daily, portfolio) | `tests/uiIntegration.test.tsx` |

## 4. Release candidate

- Programa **Ciclos A–E executado por completo**:
  - Ciclo A: B-02, B-23, B-24 (`31188df`, `2cbfdc2`, `69733af`)
  - Ciclo B: lockfile/npm-ci, testes de UI, relatório (`c0ae450`, `5c3801f`, `26f7d8a`)
  - Ciclo C: B-14, B-13, B-15, B-17 (`d997f15`, `6468836`, `5f5aecc`, `4663541`)
  - Ciclo D: reavaliação 12A/12B/12C + redesign (`45ac479`)
  - Ciclo E: este relatório
- **Tag**: `v1.0.0-rc.2` (successor de `v1.0.0-rc.1` da Phase 8) aponta para
  este HEAD; empurrada junto com este commit.
- **Portões restantes (exigem autorização do usuário)**: promover a
  `v1.0.0` final, abrir PR para `main` e merge (regra "ask before merge").
