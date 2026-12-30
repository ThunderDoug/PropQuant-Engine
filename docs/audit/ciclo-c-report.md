# Relatório do Ciclo C — Validação quantitativa (estatística)

> **Histórico / R3.5:** this report records the pre-R3.5 B-14 policy. Current
> `first_payout` aggregation includes valid interim paths and counts invalid or
> missing paths explicitly; see `r35-first-payout-receipt-correction.md`.

> Programa Ciclos A–E · regras 1–5 · 10/Dez/2026.
> Escopo aprovado pelo usuário: **B-13, B-14, B-15, B-17** (itens P3 aprovados
> do backlog Phase 5). TDD (RED→GREEN), commits pequenos, regressão total em
> cada item, CI (`verify`) verde em todos.

## 1. Resultado por item

| ID | Origem | Commit | CI | Resultado |
|---|---|---|---|---|
| **B-14** | Q-08 (runs censurados no MC) | `d997f15` | verde | Política: **contagens inclusivas, distribuições exclusivas** |
| **B-13** | Q-06 (hedge perfeito) | `6468836` | verde | Aviso fixo `role=note` no ArbitrageModule |
| **B-15** | Q-10 (defaults otimistas) | `5f5aecc` | verde | Defaults 58/0,75 nos labels + nota "parâmetros estilizados" (92% funded) |
| **B-17** | Q-12 (fluxos pós-falha) | `4663541` | verde | Toggle `stopCashFlowsOnBreach` (default **false**) na Phase 11 |

## 2. B-14 — política de runs censurados (o item mais delicado)

- **Definição**: `aggregateMonteCarloRuns` (função pura exportada) separa:
  - **contagens** (`stopInEval/stopInFunded/payout/incomplete/evalPassed/negativeOutcome`)
    sobre **todos** os runs;
  - **distribuições** (média, mediana, p10/p90, min/max, avgDays, outlay,
    p95, histograma, curva diária) sobre **runs terminais** (payout/stop),
    com **fallback** para todos quando não há terminal (nunca NaN/vazio);
  - `samplePaths` mantém todos (ilustração com rótulo de status).
- **Segurança dos goldens**: toda fixture congelada do MC tem
  `incomplete = 0` → nenhuma assertação numérica congelada muda. Confirmado
  pela suite (179/179) e pelos `run watch` de cada CI.
- **UI**: linha "Em Andamento (censurados)" + nota de política no
  MonteCarloModule exibida somente quando há censurados.
- **Testes**: 2 RED→GREEN com outcomes sintéticos (média exclui extremo
  censurado; fallback sem terminal).

## 3. B-13 — aviso de hedge perfeito

- `HEDGE_PERFECT_MESSAGE` sempre exibida (`hedgePerfect.show = true`
  independente da validação do contrato) — banner `role=note` sky dashed no
  ArbitrageModule após os banners de contrato.
- Sem código de cálculo (correção prevista no Q-06 é "nenhum código").

## 4. B-15 — defaults do MC expostos

- Labels: `Win Rate (% · padrão 58)` e `Risco/Retorno (padrão 0,75)`.
- Nota "Parâmetros estilizados" no card Parâmetros Estocásticos cobre o
  **92% funded** (não exposto em input próprio quando o Funded 10:1 está
  desligado) e declara que os três valores são heurísticas não verificadas.
- **Correção de numeração**: o commit `5f5aecc` menciona "179/179" na
  mensagem, mas o total real naquele commit era **178/178** (B-15 acrescentou
  asserts a testes existentes, não testes novos). 179 só chegou com B-17.

## 5. B-17 — encerrar fluxos ao breach

- `PathDependentMonteCarloConfig.stopCashFlowsOnBreach` (default **false** =
  comportamento histórico preservado, zero mudança silenciosa).
- Quando ativo: o fluxo de caixa de uma conta não é aplicado a partir do
  período em que `accountStatuses[accountId] !== 'active'` no snapshot do
  lifecycle (breached/restricted/terminated).
- Toggle `stop-flows-on-breach` no Controls Strip do PortfolioQuantModule;
  modelingNote reforçada com a instrução da flag.
- Teste de engine com 2 contas (breach no período 1 + outflow $5 × 4
  períodos): default `minimumCash = 80`, com flag `= 100` — números exatos.

## 6. Estado final

- **Testes**: 168 → **179/179** (B-14 +2, B-13 +2, B-15 asserts, B-17 +2).
- **tsc / build / audit-data / audit-viability**: 0 em todos os itens.
- **CI (`verify`)**: verde em `d997f15`, `6468836`, `5f5aecc`, `4663541`.
- **Goldens preservados**: MC, arbitrage, daily, lifecycle, portfolio — zero
  alteração de número congelado.
- Branch `arena/e669dd13-propquant-engine` = `4663541`, pushada, worktree limpa.

## 7. Próximo

- **Ciclo D** — B-18: reavaliação da branch `feature/phase-12a-contract-provenance`
  (3 commits, nunca em PR, base antiga pré-#14): comparar com a arquitetura
  atual, recuperar apenas requisitos ainda necessários, re-projetar Contract
  Readiness sobre o módulo atual. Regra: **não implementar só porque existia**.
