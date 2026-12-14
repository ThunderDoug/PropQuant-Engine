# Phase 3 — Baseline de Testes, Verificação e Regressão

> Ambiente: branch `arena/e669dd13-propquant-engine`, árvore == `origin/main` @ `2f32055`.
> Data da execução: 2026-12-10. **Todos os números abaixo foram executados agora**
> (nenhum assumido de relatórios anteriores). Nota de ambiente: o sandbox perdeu
> `node_modules` entre turnos → `npm install` refeito (182 pacotes, ~5 s) antes dos comandos.

## 1. Comandos e resultados (exit codes sem pipe/máscara)

| Verificação | Comando | Exit | Detalhe |
|---|---|---|---|
| TypeScript | `node_modules/.bin/tsc --noEmit` | **0** | sem erros |
| Lint | `npm run lint` (= `tsc --noEmit`) | **0** | sem ESLint/Prettier configurados no repo |
| Testes | `npm test` (`tsx --test tests/*.test.ts`) | **0** | **130/130 pass, 0 fail** (16 arquivos, 13 suítes), ~4,1 s |
| Build | `npm run build` (Vite) | **0** | gerou em ~345 ms (warning de chunk size apenas) |
| Audit data | `npx tsx scripts/audit-data.ts` | **0** | 49 presets auditados, **NO ISSUES FOUND** |
| Audit viability | `npx tsx scripts/audit-viability.ts` | **0** | saída consistente com baseline conhecida (ex.: `apex-25k-eod F=1.0193`) |
| Coverage | `node --import tsx --experimental-test-coverage --test tests/*.test.ts` | **0** | ver §3 |

Baseline de regressão: **tsc 0 · 130/130 · build 0 · audit-data 0 · audit-viability 0**.
(Não assumido: o número 130 é idêntico ao histórico, mas foi re-derivado nesta execução.)

## 2. Reprodutibilidade com seed fixo

| Verificação | Estado |
|---|---|
| PRNG único (`createSeededPrng` mulberry32) em todos os MC | ✅ verificado na Phase 2 |
| Seed reportada ao usuário (`seedUsed`) nos MCs | ✅ `runMonteCarloSimulation`, `runMonteCarloSingleFirm`, `runPathDependentPortfolioMonteCarloSimulation` |
| Testes de determinismo com seed fixa | ✅ presentes em **5 arquivos**: `quantEngine.test.ts` ("seeded replay is deterministic" + "REGRESSION: random trajectory … seeds 8/9/13/14/15"), `pathDependent…test.ts`, `portfolioSurvivalEngine.test.ts`, `jointScenarioEngine.test.ts`, `unifiedPortfolioSimulationEngine.test.ts` |
| Resultados conhecidos como testes | ✅ valores exatos fixados (ex.: sessionCalendar `2026-10-05 16:00Z` → 06/10 00:00; `total===49` presets; F do viability conferido contra saída conhecida) |

## 3. Cobertura (node:test coverage)

**Global: 96,95% linhas · 75,15% branches · 97,30% funções** (só `src/` é coberto — ver §4).

| Arquivo (src) | Linhas | Branch | Funções |
|---|---|---|---|
| data/propFirms2026.ts | 100,00 | 100,00 | 100,00 |
| utils/contractualPayoffEngine.ts | 99,14 | 87,50 | 92,86 |
| utils/portfolioSurvivalEngine.ts | 98,50 | 84,95 | 100,00 |
| utils/contractual.ts | 97,29 | 61,29 | 92,86 |
| utils/sessionCalendar.ts | 97,94 | 80,00 | 100,00 |
| utils/paretoFrontierEngine.ts | 97,48 | 78,13 | 100,00 |
| utils/unifiedPortfolioSimulationEngine.ts | 95,65 | 57,32 | 100,00 |
| utils/pathDependentPortfolioMonteCarloEngine.ts | 95,05 | 69,16 | 100,00 |
| utils/externalCapitalRequirementEngine.ts | 95,33 | 75,76 | 100,00 |
| utils/quantEngine.ts | **94,87** | **74,21** | 90,57 |
| utils/contractAwareHedgeRatioEngine.ts | 93,66 | 68,13 | 93,75 |
| utils/contractualPayoffOptimizationEngine.ts | 92,41 | 64,52 | 100,00 |
| utils/contractualLifecycleEngine.ts | 92,24 | 65,93 | 100,00 |
| utils/multiFirmCapitalAllocationEngine.ts | 92,08 | 64,55 | 93,33 |
| utils/security.ts | 92,22 | 80,95 | 90,91 |
| utils/jointScenarioEngine.ts | **87,13** | **60,71** | 85,71 |

## 4. Caminhos críticos SEM teste (gaps)

| Gap | Detalhe | Risco |
|---|---|---|
| **`src/components/` inteiro (~11k LOC, 14 módulos)** | nenhum teste de componente (sem Vitest/RTL no repo) | bugs de UI que exibem número errado passam despercebidos; divergência entre o que o motor calcula e o que a tela mostra |
| **`src/server/` (423 LOC)** | apenas `security.ts` (util) tem teste; endpoints (`simulationRoutes.ts` 322 LOC) não | falhas de rota/persistência sem cobertura (mitigado: dados são locais) |
| **`quantEngine.runDailySimulation` — bloco soft-breach (L1064–1078)** | linhas **sem cobertura**: o `breachMode: 'soft'` do MC/daily só é exercitado via `contractualLifecycleEngine.test.ts` (variante própria), não pelo `runDailySimulation` | os dois P0 da Phase 2 (Q-01/Q-02) vivem exatamente nesse trecho não coberto — cobrir é pré-requisito para corrigi-los |
| Trajetórias `generateApprovalTrajectory`/`generateStopOutTrajectory`/`generateRandomTrajectory` (L1111–1135, 1213–1262) | parcialmente descobertos | heurísticas de UI sem verificação completa |
| `calculateFundedMethod101` (L1581–1597) | parcialmente descoberto | método do funded sem teste completo |
| `jointScenarioEngine` branches (60,71%) | validação happy-path coberta; ramos de erro parciais | matriz inválida pode passar em formatos não testados |
| Branches dos engines de portfólio (57–69% branch) | caminhos de constraint/edge não exercitados | resultados de otimização em edge-cases sem verificação |

## 5. Matriz de regressão (16 arquivos de teste — status atual)

| Arquivo | Foco | Status |
|---|---|---|
| contractAwareHedgeRatioEngine.test.ts | otimizador de hedge | ✅ 100% |
| contractual.test.ts | tipos/factories/validação de contrato | ✅ |
| contractualLifecycleEngine.test.ts | lifecycle: soft breach, payout ≤ oportunidade, pós-saque, resets | ✅ 100% funções |
| contractualPayoffEngine.test.ts | Cenário B one-step (split/buffer/caps) | ✅ |
| contractualPayoffOptimizationEngine.test.ts | otimização de conta + constraints | ✅ |
| externalCapitalRequirementEngine.test.ts | capital externo por escala | ✅ 100% |
| jointScenarioEngine.test.ts | matriz joint + PRNG | ✅ 100% (branch 60,7%) |
| multiFirmCapitalAllocationEngine.test.ts | alocação com mínimos/máximos | ✅ 100% |
| paretoFrontierEngine.test.ts | pareto por score | ✅ 100% |
| pathDependentPortfolioMonteCarloEngine.test.ts | MC portfolio Phase 11 | ✅ 100% funções |
| portfolioSurvivalEngine.test.ts | sobrevivência por capital | ✅ 100% |
| positionLimits.test.ts | presets positionLimits + allowlist de ausentes | ✅ |
| quantEngine.test.ts | sizing, floor, arbitrage, daily sim, MC, step preview | ✅ 100% linhas (74% branch) |
| security.test.ts | rate limiting/token/hashing | ✅ 100% |
| sessionCalendar.test.ts | dia de sessão 00:00Z | ✅ 100% |
| unifiedPortfolioSimulationEngine.test.ts | Phase 9 baseline | ✅ 100% funções |

**Ausentes da matriz (candidatos Phase 4):** componentes de UI; endpoints do servidor;
bloco soft-breach do `runDailySimulation`; geradores de trajetória.

## 6. Conclusão da baseline

- Verde total em todas as verificações automatizadas; nenhum teste novo quebrado
  (nada foi modificado — árvore idêntica a `main`).
- Cobertura forte nos motores (≥87% linhas em todos os 16 utils) mas **o risco
  concentra-se onde não há teste: UI inteira + os dois P0 do MC**.
- Próxima fase (4) usa a baseline acima como referência de regressão obrigatória
  para qualquer alteração futura.
