# Phase 1 — Architecture Map + Dependency Graph

> Baseado na inspeção do código em `origin/main` @ `2f32055` (não em memória de conversas).

## 1. Visão em camadas

```
┌────────────────────────────────────────────────────────────────────┐
│ UI  src/App.tsx (743) + components/ (9 módulos, ~9.8k LOC)        │
├────────────────────────────────────────────────────────────────────┤
│ Servidor  server.ts (344): Express — /api/health,                  │
│   /api/quant/consult (IA), estático + Vite dev; security.ts (257)  │
├────────────────────────────────────────────────────────────────────┤
│ Engines  src/utils/ (16 módulos, ~8.4k LOC)                        │
├────────────────────────────────────────────────────────────────────┤
│ Domínio  contractual.ts (480): factories, normalização,            │
│   validateFirmContract (gate fail-closed)                          │
├────────────────────────────────────────────────────────────────────┤
│ Tipos  types/quant.ts (549)   Dados  data/propFirms2026.ts (2650)  │
│   49 presets + specs de instrumentos (construídos via buildFirmPreset)│
└────────────────────────────────────────────────────────────────────┘
Persistência: localStorage (firms, simulations, theme, catalogVersion)
              + migração legada v1 (normalizePropFirmPreset) + CSV export
```

## 2. Mapa por área (os 12 tópicos pedidos)

| # | Área | Módulo(s) | Notas |
|---|---|---|---|
| 1 | Definições de contrato e presets | `data/propFirms2026.ts`, `types/quant.ts` | 49 presets; `positionLimits` em 41; campos de assinatura/refund |
| 2 | Regras contratuais e validação | `contractual.ts` | `makeVerified/Unverified/Missing/UserAssumed`, `makeDailyLossRule/DrawdownRule/ConsistencyRule`, `buildFirmPreset`, `normalizePropFirmPreset` (migração legada), `validateFirmContract` → `isCompleteForSimulation` + `unverifiedWarnings` |
| 3 | Lifecycle eval→funded | `contractualLifecycleEngine.ts` (554) | Path-dependent, ciente de soft breach; importa payoff + jointScenario + quantEngine |
| 4 | Payoff e reembolso | `contractualPayoffEngine.ts` (347) | Curvas de payoff; refund (`refundAtPayout`, `refundOnPayoutNumber`) |
| 5 | Drawdown e breach | `quantEngine.ts` (`computePhaseDrawdownFloor`, `evaluatePayoutEligibility`, `runDailySimulation`) + `contractual.ts` (`makeDrawdownRule`) | Semântica de piso: static / non-locked (hwm−dd) / locked (min(initial+offset, hwm−dd)); soft breach em lifecycle + daily |
| 6 | Position sizing | `quantEngine.ts`: `calculateTradeSizing`, `calculateTradeSizingSensitivityMatrix`; `positionLimits` em presets; UI `TradeSizingModule` + `ContextToolbar` | Clamp NÃO aplicado (advisory: aviso na UI) |
| 7 | Alocação de portfólio | `multiFirmCapitalAllocationEngine.ts` (379), `externalCapitalRequirementEngine.ts` (257) | |
| 8 | Cross-hedging | `contractAwareHedgeRatioEngine.ts` (363) | Importa payoff + jointScenario |
| 9 | Monte Carlo | `quantEngine.ts::runMonteCarloSimulation` (MC single-firm/daily) **e** `pathDependentPortfolioMonteCarloEngine.ts` (505, portfólio) | **2 implementações de MC** — ver §5 |
| 10 | Otimização | `contractualPayoffOptimizationEngine.ts` (553), `paretoFrontierEngine.ts` (238), `portfolioSurvivalEngine.ts` (399) | Família "payoff + jointScenario" |
| 11 | Persistência | `App.tsx` (localStorage: `firms`, `simulations`, `theme`, `firmsCatalogVersion`), `exportSimulationsToCsv` (quantEngine), migração v1 em `contractual.ts` | Sem backend de dados; servidor só serve IA/estático |
| 12 | UI e relatórios | `App.tsx` + `PropFirmsModule` (1204), `PortfolioQuantModule` (3090), `DailySimulationModule` (1814), `MonteCarloModule` (1026), `ArbitrageModule` (695), `TradeSizingModule` (368), `CapitalBonusModule` (367), `ContextToolbar` (266), `AiConsultantDrawer` (525), `Header` (95) | Relatórios: banners âmbar, CSV `Insumos_Nao_Verificados`, resumo diário |

## 3. Grafo de dependências (DAG, imports reais)

```
types/quant ◄── data/propFirms2026 ◄── contractual ◄── quantEngine ◄── security
                     │                    │               │
                     │                    │               ├── UI: Arbitrage, Daily, MC,
                     │                    │               │    TradeSizing, CapitalBonus,
                     │                    │               │    ContextToolbar, PropFirms,
                     │                    │               └── (payoff e lifecycle importam)
                     │                    │
                     │                    ├── contractualPayoffEngine ◄── jointScenario
                     │                    │        │
                     │                    │        ├── contractualLifecycleEngine ◄── quantEngine
     jointScenario ──┤                    │        │        │
      (hub de tipos  │                    │        │        └── pathDependentPortfolioMC
       e validação)  │                    │        ├── contractAwareHedgeRatioEngine
       │             │                    │        ├── contractualPayoffOptimizationEngine
       │             │                    │        └── unifiedPortfolioSimulationEngine
       │             │                    │
       │             │                    ├── portfolioSurvivalEngine
       │             │                    ├── multiFirmCapitalAllocationEngine
       │             │                    ├── paretoFrontierEngine
       │             │                    └── externalCapitalRequirementEngine
       │             │
       └─────────────┴── usado por todos os engines de portfólio (hub)

App.tsx ──► todos os components ──► engines (PortfolioQuantModule importa 11 engines)
server.ts ──► security.ts (CORS/origem, rate-limit, headers)
```

Regras de dependência observadas:
- `types/` e `data/` não importam engines (folhas).
- `contractual.ts` é o único que constrói presets a partir de specs.
- `quantEngine.ts` é importado por 6 components **e** por payoff/lifecycle (acoplamento amplo).
- `jointScenarioEngine` é o hub compartilhado de todos os engines de portfólio.

## 4. Validação e portões de integridade

- **Load**: `normalizePropFirmPreset` (migração v1→v2 de localStorage) → `validateFirmContract`.
- **UI**: `App.tsx` computa `validateFirmContract(activeFirm)`; simulação exige
  `isCompleteForSimulation`; `PropFirmsModule` mostra status por preset.
- **Dados**: `scripts/audit-data.ts` (49 presets) e `scripts/audit-viability.ts` — execução manual.
- **Fail-closed**: campos críticos ausentes lançam `ContractIncompleteError` (PR #13);
  `profitBufferUsd` é não-crítico.

## 5. Gargalos, duplicações e riscos arquiteturais (candidatos a Phase 2/4)

| # | Achado | Evidência | Risco |
|---|---|---|---|
| A1 | **`quantEngine.ts` é um "god module"** — 2.437 LOC, 21 exports (PRNG, formatação, arbitrage, sizing, bonus, CSV, consistência, piso de drawdown, elegibilidade, daily, trajetórias, method101, MC) | `grep '^export'` | Qualquer mudança toca 6+ módulos; teste único (1.119 LOC) cobre mas não isola |
| A2 | **2 implementações de Monte Carlo** — `runMonteCarloSimulation` (quantEngine) vs `pathDependentPortfolioMonteCarloEngine` | ambos citados em MC/PortfolioQuant | Semânticas podem divergir (seeds, amostragem, payout) — verificar consistência |
| A3 | **Lógica de drawdown/trailing espalhada em 6 módulos** | grep `floor/trailing` em quantEngine, contractual, lifecycle, survival, unified, pathMC | PR #13 unificou o piso — confirmar que não há resíduo divergente |
| A4 | **3 caminhos de simulação de portfólio** — `unifiedPortfolioSimulationEngine`, `pathDependentPortfolioMonteCarloEngine`, mais o MC do quantEngine | imports no PortfolioQuantModule | Sobreposição de responsabilidades; resultados podem divergir entre telas |
| A5 | **`PortfolioQuantModule.tsx` = 3.090 LOC** orquestrando 11 engines, sem testes de componente | `wc -l` | Regressão de UI não detectada pelos testes (só engines) |
| A6 | **Sem CI** (Phase 0 §4) | 0 workflows | evidência de regressão depende de disciplina manual |
| A7 | **Persistência só em localStorage** com migração por versão de catálogo | `App.tsx` STORAGE_KEYS + `CURRENT_CATALOG_VERSION` | Quebras de versão silenciosas se a migração não cobrir novo campo |
| A8 | Duplicação menor de helpers centralizada? | `createSeededPrng` só existe em quantEngine ✓ (bom) | PRNG único = bom; manter |

## 6. Cobertura de testes (estado)

- 16 arquivos de teste, 3.375 LOC; **todo `src/utils/*.ts` tem `.test.ts`**.
- Sem testes de componente/UI; sem testes de `server.ts` (security.ts tem).
- Testes = node:test via `npm test` (não vitest).

## 7. Resumo executivo Phase 1

Arquitetura em camadas clara (tipos → dados → domínio → engines → UI) com dois hubs
(`quantEngine`, `jointScenario`) e portões de integridade bem definidos
(`validateFirmContract` + auditorias). Os riscos principais são a concentração em
`quantEngine`, a existência de caminhos de simulação paralelos (A2/A4) e a ausência
de CI + testes de UI (A5/A6). Estes alimentam diretamente o Quantitative Risk Register
da Phase 2.
