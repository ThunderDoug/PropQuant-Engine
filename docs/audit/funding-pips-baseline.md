# Funding Pips — Baseline Pré-Implementação (Estágio A)

**Projeto:** auditoria completa da integração Funding Pips (`firmId: funding-pips`)
**Branch:** `arena/bbe5df26-propquant-engine` (worktree isolada desta sessão, branched from `704d8a64` = HEAD de `main`)
**Data da baseline:** 2026-12-21
**Escopo:** somente leitura. Nenhum dado de produção foi alterado durante o Estágio A.

> Nota de branch: o pedido original previa a branch dedicada
> `audit/funding-pips-complete-integration`. O runtime desta sessão exige que todo
> o trabalho aconteça na branch corrente da sessão (`arena/bbe5df26-propquant-engine`),
> que é igualmente isolada de `main` e de branches de outros agentes. Nenhuma
> outra branch foi criada, mesclada ou tocada.

## 1. Estado do repositório

| Item | Valor |
|---|---|
| Branch | `arena/bbe5df26-propquant-engine` (ativa, limpa) |
| HEAD | `704d8a64` — *Merge PR #20* |
| Remoto | `https://github.com/ThunderDoug/PropQuant-Engine.git` (HEAD remoto = `704d8a64`) |
| Branches existentes | `main`, `arena/bbe5df26-propquant-engine` |
| Commits no histórico citando funding/pips | **nenhum** (integração anterior sem commit próprio) |
| `CURRENT_CATALOG_VERSION` | `2026-nov-contractual-v3` (`src/utils/catalogStorage.ts:18`) |

⚠️ **Discrepância registrada:** o termo de referência do projeto cita
`CURRENT_CATALOG_VERSION = 2026-nov-contractual-v4`; o código de produção
declara `v3`. A regra de imutabilidade vale para o valor que existe no código:
a auditoria **não altera a versão em nenhuma direção**. Registrado em
`funding-pips-uncertainty-audit.md` §R-1.

## 2. Inventário Funding Pips (estado inicial)

5 presets em `src/data/propFirms2026.ts` (bloco Golden49, 49 presets no total):

| preset id | plano | size | fee | targets P1/P2 | DLL | DD | minDays | split | ciclo | refund |
|---|---|---|---|---|---|---|---|---|---|---|
| `funding-pips-std-100k` | std-2step-100k | 100.000 | $399 | 8.000/5.000 | 5.000 equity | 10.000 static balance | 0 | 80% | 7d | 1º payout |
| `funding-pips-pro-100k` | pro-2step-100k | 100.000 | $349 | **8.000/5.000** | 3.000 equity | 6.000 static balance | **2** | 80% | 7d | **1º payout** |
| `funding-pips-std-10k` | std-2step-10k | 10.000 | $59 | 800/500 | 500 equity | 1.000 static balance | 0 | 80% | 7d | 1º payout |
| `funding-pips-std-25k` | std-2step-25k | 25.000 | $139 | 2.000/1.250 | 1.250 equity | 2.500 static balance | 0 | 80% | 7d | 1º payout |
| `funding-pips-pro-10k` | pro-2step-10k | 10.000 | $49 | **800/500** | 300 equity | 600 static balance | **2** | 80% | 7d | **1º payout** |

Status inicial: **todos `verificationStatus: 'verified'`** (injustificado — ver Estágio D).
Fontes: apenas `https://fundingpips.com` (raiz) nos presets 100k; 10k/25k **sem `sourceUrls`**.
Reset time inicial: `17:00 America/New_York` (100k) / default `17:00` (10k/25k).
`maxPayoutUsd`/`maxWithdrawalPct`: `verified(null)` em todos.
`positionLimits`: 40 lots (100k), 10 lots (25k), null (10k) — nota cita "help".
Sem registros Funding Pips em outros firmantes; `scripts/repro-inconsistencies.ts:36`
e `tests/quantEngine.test.ts:953` referenciam `funding-pips-std-100k` (regressão
do motor funded-101, seeds 8/9/13/14/15).

## 3. Verificações da baseline (executadas, sem alterações)

| Verificação | Resultado |
|---|---|
| `npm ci` | OK |
| `tsc --noEmit` | exit 0 |
| `npm test` | 296/296 pass (65 suites, ~117s) |
| `vite build` | OK — 1712 módulos, dist JS 788,44 kB (gzip 191,28 kB), aviso de chunk apenas |
| `audit-data` | NO ISSUES (49 presets) |
| `audit-provenance` | OK — 1.180 campos (verified=1.009, unverified=130, missing=41); 38/49 sem sourceUrls |
| `audit-viability` | OK — funding F: std-100k 1,0399 / pro-100k 1,0582 / std-10k 1,0590 / std-25k 1,0556 / pro-10k 1,0817 |
| `check-test-inventory` | OK (34 arquivos) |
| CI (`.github/workflows/ci.yml`) | roda ci→lint→test→inventory→build→audit-data→audit-viability→audit-provenance em `main`/`arena/**` |

## 4. Arquitetura inspecionada (Estágios E–H existentes)

- **Tipos:** `src/types/quant.ts` (729 linhas) — `PropFirmPreset`, `ContractualValue<T>`
  (`value/status/methodology/effectiveDate/lastVerifiedDate/sourceUrl/missingReason`),
  `DailyLossRule` (`amountUsd` + `methodology` + `resetTime/timezone` + `breachMode`),
  `DrawdownRule` (`amountUsd` + `methodology` + `basis` + `lockOffsetUsd`),
  `FundedAccountRules` (inclui `refundOnPayoutNumber`), `MonteCarloSummary` (com `runNets`).
- **Helpers contratuais:** `src/utils/contractual.ts` (507 linhas) — `buildFirmPreset`,
  `makeVerified/makeUnverified/makeMissing/makeUserAssumed` (notas em
  `missingReason`/`methodology`), `makeDailyLossRule`, `makeDrawdownRule`,
  `makeConsistencyRule`, `validateFirmContract` (fail-closed).
- **Motores:** `quant/drawdown.ts` (piso compartilhado static/trailing/_locked),
  `quant/daily.ts` (`evaluateDailyBreach` com perda assinada ≤ −limite = breach),
  `quant/eligibility.ts` (`evaluatePayoutEligibility` fail-closed: split, buffer,
  dias qualificados, ciclo, caps, mínimo), `quant/monteCarlo.ts` (jornada
  `lifecycle` default, CRN `per_run`, `refundOnPayoutNumber`),
  `quant/arbitrage.ts` (`calculateArbitrage` com `feeRefundPayoutNumber`),
  `contractualLifecycleEngine.ts`, `contractualPayoffEngine.ts`,
  `portfolioSurvivalEngine.ts`, `unifiedPortfolioSimulationEngine.ts`,
  `pathDependentPortfolioMonteCarloEngine.ts`, `quant/provenance.ts`
  (`collectContractEvidence` usa `sourceUrl` por campo sobre `firm.sourceUrls[0]`).
- **UI:** `PropFirmsModule.tsx` (badge `getVerificationBadge`
  verified/user_assumed/historical/calibrated/missing/default-Pendente +
  `operationalAlert` + viabilidade), `MonteCarloModule.tsx`, `PortfolioQuantModule.tsx`,
  `DailySimulationModule.tsx`.
- **D8:** não é marcador de proteção em `src/` — é o gap de *sensitivity sweep*
  documentado em `docs/audit/cycle-h-product-capability-assessment.md:139` e no
  roadmap R4. Nada a contornar em código; a lacuna permanece aberta.
- **Auditorias:** `scripts/audit-data.ts` (IDs duplicados, flat-sync, label DD,
  lock offset, consistência, DLL, sanity de payout), `audit-provenance.ts`,
  `audit-viability.ts`, `repro-inconsistencies.ts`, `check-test-inventory.ts`.
- **Testes:** 34 arquivos / 296 testes; `quantEngine.test.ts` tem regressão
  própria de `funding-pips-std-100k`; nenhum teste justificava os status
  `verified` dos presets Funding Pips.

## 5. Lacunas detectadas na baseline (alimentam Estágios B–D)

1. Pro com metas 8%/5% (idênticas ao Standard) — suspeita de regra cruzada.
2. `refundOnFirstPayout: true` em todos — suspeita de reembolso errado (a doc
   oficial citava reembolso no 4º reward apenas no Standard).
3. `payoutCycleDays: 7` + split 80% fixo — ciclos reais (Weekly/Bi-Weekly/On
   Demand) não refletidos.
4. `minTradingDays` divergente entre presets (0 vs 2) sem fonte.
5. Base do daily loss `equity_based` vs contrato (maior entre saldo/equity).
6. Reset 17:00 America/New_York vs reset oficial 00:00 CEST.
7. Preços sem fonte; reset fee presumida = fee de compra.
8. `maxPayoutUsd/maxWithdrawalPct` `verified(null)` — silêncio tratado como fato.
9. Todos `verified` apesar das lacunas acima.
10. Sem `sourceUrls` em 10k/25k; nenhum campo com `sourceUrl` por campo.

**Fim do Estágio A.** Nenhum dado de produção alterado.
