# Matriz de Semânticas de Simulação (B-10)

> **Phase 6 · B-10** — entrega principal deste item. Fonte: código commitado
> (leitura em 2026-12-10). Nenhum cálculo foi alterado; a mudança desta B é o
> documento + `tests/simulationConvergence.test.ts`.
> Origem: A2/A4 (Phase 1), Q-03 (payout opportunity — resolvido em B-08),
> backlog **B-10**.

## 1. Os quatro caminhos comparados

1. **`runDailySimulation`** (`quantEngine.ts`) — jornada determinística
   dia-a-dia de 1 conta (Módulos 4/5), com execução automática de payout.
2. **`runMonteCarloSimulation`** (`quantEngine.ts`) — MC de estresse da mesma
   jornada (seeded, amostragem win/loss/TP/SL).
3. **`unifiedPortfolioSimulationEngine`** — **Phase 9**: snapshot de
   caixa/sobrevivência de portfólio por amostragem de cenários.
4. **`pathDependentPortfolioMonteCarloEngine`** — **Phase 11**: por iteração,
   sorteia uma sequência de períodos e faz **replay completo da Phase 10**
   (`runContractualLifecycleSimulation`) com as regras contratuais.

## 2. Matriz comparativa

| Eixo | `runDailySimulation` | `runMonteCarloSimulation` | Phase 9 (`unified…`) | Phase 11 (`pathDependent…` via Phase 10) |
|---|---|---|---|---|
| **Fonte de aleatoriedade** | nenhuma — trades explícitos na entrada | `createSeededPrng` (PRNG próprio do `quantEngine`) | `createJointScenarioPrng` (`jointScenarioEngine`) | `createJointScenarioPrng` (mesma família da Phase 9) |
| **Seed** | n/a (determinístico) | opcional; reprosível (golden `424242`) | `seed` obrigatório; reprosível | `seed` obrigatório; reprosível |
| **Amostragem de dia** | `mesaPnlUsd` + offsets intradiários informados | win/loss por `winRatePct` + RR (sizing modes); funded101 opcional | sorteia 1 cenário da matriz do usuário por período (prob. acumulada) | sorteia 1 cenário **com substituição** por período; `sessionIdByPeriod` controla sessões |
| **Breach — drawdown** | `evaluateFloorBreach` + `computePhaseDrawdownFloor` (**fonte única**) | **idêntico ao daily** (helpers compartilhados — B-01/B-02) | `pnlAcumulado ≤ −maxLossUsd` — **sem piso** (ver D1) | Phase 10 delega a `computePhaseDrawdownFloor` (comentário no código: "same equity level") |
| **Breach — daily loss** | `evaluateDailyBreach` (hard/soft, janela `dayIndex − windowDays`) | `evaluateDailyBreach` (**mesmo helper**) | **não modelado** (D1) | implementação **própria inline** (soft `maxOccurrences`/`windowDays`) — semântica igual, provada no teste (D2) |
| **Ciclo de payout** | executa payout **automaticamente** quando elegível (`payoutNumber`) | elegibilidade gated por `evaluatePayoutEligibility` (inclui ciclo); não paga | **não modelado** ("payout-cycle resets … not inferred") | `payoutCycleElapsedDays` + `realizedPayoutUsd` **explícito** (nunca automático) (D4) |
| **Horizonte / censura** | `totalDays` = nº de entries | até stop/payout ou limite interno → `incompleteCount` (paths censurados) | `horizonPeriods` fixo; breach vira absorbing | `horizonPeriods` fixo; breach absorve (`processedPeriods`) (D6) |
| **Hedge mirror** | espelho `−pnl×F` **com cap** (`slRiskDenominator`) + `protectDoubleLoss` | espelho com `hedgeDuringFunded` / `protectDoubleLoss` / `requireHedgeCoverageForPayout` | razão linear `hedgeRatio × P&L` | razão linear `hedgeRatio × P&L` (+ intraday escalado) (D7) |
| **Cobertura de hedge para sacar** (operacional) | `requireHedgeCoverageForPayout`; saque sem cobertura só com US$ 50 até o piso (`allowsUncoveredPayout`) | **idêntico ao daily** (mesmo helper) | não modelado | não disponível: os cenários não trazem P&L de corretora nem taxas. A Phase 10 direta aceita a regra com esses dados informados, e bloqueia o saque se faltarem |
| **Piso depois do saque** (`<=` encerra) | não precisa: o 1º saque aprovado termina a simulação, e o saque sem cobertura exige US$ 50 de folga | `isClosedByPayout` logo após o débito bruto; a conta encerrada não opera nem recebe | não modelado | `isClosedByPayout` (**mesmo helper**) |
| **Pico depois do saque** | `peakAfterPayout`: não muda, ou volta ao saldo inicial com `resetAfterPayout` (FTMO 1-Step) | **idêntico ao daily** (mesmo helper) | não modelado | `peakAfterPayout` (**mesmo helper**) |
| **Saída de payout opportunity** | não expõe (expõe `payoutEligibility`) | não expõe (expõe `payoutSuccessRate`) | **pico** — `expectedPeakContractualPayoutOpportunityUsd` (alias do `expectedMaximum…`, B-08) | **pico + cumulativa** — `expectedPeak…` / `expectedCumulative…`; campo antigo = alias deprecated (B-08) (D8) |
| **Piso — fonte do cálculo** | `computePhaseDrawdownFloor` | `computePhaseDrawdownFloor` | não modela piso | `computePhaseDrawdownFloor` (delegado) |

## 3. Divergências e vereditos

| ID | Divergência observada | Veredito | Justificativa / ação |
|---|---|---|---|
| **D1** | Phase 9 brecha por P&L acumulado vs `maxLossUsd`; sem daily loss, sem piso, sem ciclo de payout | **intencional** | As `modelingNotes` do próprio engine documentam ("Account loss limits use cumulative scenario P&L, not intraday equity or trailing drawdown"; "phase transitions, payout-cycle resets, withdrawals … not inferred"). Phase 9 = snapshot de caixa/sobrevivência; a semântica contratual completa é a Phase 11. A **visibilidade** dessas notas na UI é o item B-24. |
| **D2** | Soft daily-loss escrito **duas vezes**: `evaluateDailyBreach` (daily/MC) vs lógica inline no lifecycle | **corrigir → B-23** | Semântica atualmente **igual** (teste de convergência soft: mesmo dia de exaustão, 3x/30d), mas duplicação é risco de drift. Extrair o helper para o lifecycle **sem mudança de cálculo**, mantendo o teste verde. |
| **D3** | Breach no mesmo dia com drawdown **e** daily loss: daily reporta só a 1ª causa; lifecycle junta `"a;b"` | **intencional** | Decisão de negócio idêntica (mesmo dia, mesmo status terminal); só o texto do `violationReason` difere — cosmético. |
| **D4** | Pagamento: daily **executa** payout automático; lifecycle exige `realizedPayoutUsd` explícito; MC gateia elegibilidade sem pagar | **intencional** | Semânticas de produto distintas: daily = jornada com caixa real; lifecycle/Phase 11 = replay de **potencial** com fluxos explícitos do usuário ("A payout opportunity is not cash"). |
| **D5** | PRNGs distintos (`createSeededPrng` vs `createJointScenarioPrng`) | **intencional** | Engines independentes com golden fixtures próprias; os streams não precisam ser compartilhados. |
| **D6** | Censura: MC tem `incompleteCount`; daily é fixo; Phase 9/11 têm horizonte fixo | **intencional** | Propósitos diferentes (estresse vs replay). A exibição do censurado é o item **B-14/Q-08**. |
| **D7** | Hedge: daily/MC têm cap anti-lucro-fantasma + proteção double-loss; Phase 9/11 usam razão linear | **intencional** | Fidelidade de mesa (1 conta) vs exposição de portfólio declarada. Basis risk/slippage é o item de produto **B-21**. |
| **D8** | Phase 9 não expõe a **cumulativa** de payout opportunity (só o pico) | **intencional** | A Phase 9 nunca calculou a soma; B-08 alinhou o pico (`expectedPeak…`). Cumulativa só existe onde é calculada (Phase 10/11). |
| **D9** | Piso/breach entre daily, MC e Phase 10 | **sem divergência** (convergido) | Helpers compartilhados (B-01/B-02) + `computePhaseDrawdownFloor` como fonte única — provado pelo teste de convergência. |

## 4. Convergência testada

`tests/simulationConvergence.test.ts` (4 testes, determinísticos):

1. **Piso, breach e saldo idênticos** — daily vs Phase 10, 5 dias
   `[+500, +300, −200, +400, −2100]` com trailing EOD $2.000:
   pisos exatos `[48500, 48800, 48800, 49000, 49000]` nos dois motores,
   breach no dia 5 nos dois, saldo final `48.900` nos dois.
2. **Soft daily loss 3x/30d** — `[-600, +100, -600, +100, -600]`:
   exaustão no **mesmo dia 5** nos dois motores; dias 1–4 sobrevivem nos dois.
3. **Wrapper Phase 11 == replay direto Phase 10** (1 iteração determinística):
   saldo terminal da conta e oportunidade de payout (total e pico) idênticos.
4. **Invariantes estocástico vs determinístico** — vitórias: piso trailing
   monotone não-decrescente e ≥ `inicial − risco`; perdas: breach com o piso
   nunca abaixo de `50.000 − 2.000`.

Complementa: **B-08** (`tests/payoutOpportunityParity.test.ts`) — pico idêntico
Phase 9 = Phase 10 = Phase 11 no mesmo cenário; cumulativa ≥ pico.

## 5. Rastreabilidade

- Itens **"corrigir"** descobertos → backlog `phase-4-prioritized-backlog.md`:
  **B-23** (unificar soft-breach no lifecycle) e **B-24** (renderizar
  `modelingNotes` na UI — a justificativa da D1 hoje é invisível ao usuário).
- Nenhum cálculo alterado nesta B (só documento + teste novo).
