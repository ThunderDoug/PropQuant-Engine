# R6 · SavedSimulation Evidence Preservation (Workstream C)

> **Estado: COMPLETO** — `src/utils/quant/savedScenarioEvidence.ts` + extensão de
> `SavedSimulation` + UI de selo. Compatibilidade legado garantida; nada inferido.

## 1 · Arquitetura existente (inspeção antes de criar)

- `SavedSimulation` (`src/types/quant.ts`) já preservava de R3: `contractVersion`,
  `evidenceSnapshot` (status/URL/data por campo via `buildScenarioEvidence`),
  `unverifiedWarningCount`, `arbitrageInputs` e métricas do cenário arbitragem.
- Storage: `STORAGE_KEYS.simulations` (localStorage) via `loadStoredJson`; clone/export via
  `cloneWithProvenance` (JSON canônico). **Nenhum sistema paralelo criado** — apenas campos
  opcionais acrescentados ao mesmo registro.

## 2 · Campos novos (§4 do R6)

| Campo | Conteúdo |
|---|---|
| `evidenceStatus` | `'captured'` (salvamento R6) \| `'unknown_legacy'` (pré-R6) |
| `engineVersion` | ex.: `r6-2026-12-10` |
| `registryVersion` | versão do registro de proveniência no salvamento (`r4-2026-12-10`) |
| `calibrationSnapshot` | `{registryVersion, params[{id,value,status,origin}]}` — 6 parâmetros estocásticos lidos **do registro** (`sim.fundedWinRatePct`, `trading.winRatePct`, `trading.rewardToRisk`, `hedge.executionCosts`, `hedge.hedgeDuringFundedDefault`, `hedge.protectDoubleLossDefault`) |
| `mcContext` | opções efetivas do MC (numRuns, seed, journeyMode, sizingMode, winRate, R:R, fundedWinRate, custo/dia, modo hedge, flags…) capturadas via novo callback `onOptionsChange` |
| `keyOutputs` | E, IC95, payout%, neg%, breach%, horizonte, outlay, custo/dia |
| `datasetRef` | id/nome/versão/**fingerprint**/período/n/contas/fonte do dataset ativo (quando houver) |

## 3 · Captura (fluxo)

1. `MonteCarloModule` emite `onOptionsChange` (igualdade por JSON no App — sem loop) →
   estado `monteCarloContext`.
2. Resumo do MC já fluía para o App (`onSummaryChange` → `monteCarloSummary`).
3. Seção "Dados" valida/análisa dataset → `onDatasetReady(datasetRef)` → anexado ao próximo save.
4. `handleSaveSimulation` chama `captureSavedEvidence({mcContext, summary, datasetRef})` e grava
   tudo no MESMO registro (sem store paralelo).

## 4 · Migração de legado (§ compatibilidade)

`migrateSavedSimulations` roda no initializer do estado (leitura do storage):
- Sem campos R6 ⇒ `evidenceStatus: 'unknown_legacy'` — **evidência explicitamente desconhecida**;
  `calibrationSnapshot`/`engineVersion` ficam `undefined` (nunca inferidos dos valores).
- Com `captured` ⇒ preservado; registro corrompido (sem `id`) ⇒ **lança** (nunca reescrito).
- Teste T2 fixa: legado → `unknown_legacy`, zero campos inventados, `migrate(null/string)=[]`.

## 5 · Paridade de operações (§4)

| Operação | Evidência preservada | Teste |
|---|---|---|
| Save | bundle completo | T1 |
| Load | mesmos campos (init migra; load atual só lê arbitrage inputs — campos intactos) | T1/T2 |
| Clone (`cloneWithProvenance`) | JSON canônico profundo | T4 |
| Export/Import (JSON round-trip) | deep-equal | T1/T4 |
| API/AI payload | `workspaceContext` NÃO inclui dataset nem dados de conta (paridade por omissão — privacidade) | T6 do intake |
| Storage serialize | efeito `JSON.stringify` do App | T1 |

## 6 · UI (§4 UI)

Selo por cenário salvo na tabela "Mesas & Histórico" (`PropFirmsModule`):
`Calibrado` (verde — somente se registro aprovar), `Verificado` (azul), `Pressuposto do usuário`,
**`Ilustrativo (não calibrado)` âmbar**, `Evidência desconhecida (cenário legado)` cinza.
**Ilustrativo nunca recebe verde** (teste T3). Tooltip: versão do registro + engine.

## 7 · Limitações

- `mcContext` é `Record<string, unknown>` (desacoplado do tipo interno do MC) — um rename de
  opção do MC não quebra o tipo, mas exige cuidado ao consumir.
- Cenário salvo antes de rodar o MC salva `mcContext`/`keyOutputs` ausentes (honesto: nada
  capturado ≠ zero).
- Datasets só entram via `datasetRef` do save — não há histórico de múltiplos datasets por cenário.
