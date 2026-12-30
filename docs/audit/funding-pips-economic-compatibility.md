# Funding Pips — Compatibilidade Econômica e Motor (Estágios E + F)

**Data:** 2026-12-21 · Motores auditados por traçado de execução completo
(`quant/drawdown.ts`, `quant/daily.ts`, `quant/eligibility.ts`, `quant/arbitrage.ts`,
`quant/monteCarlo.ts`, `contractualLifecycleEngine.ts`). Testes que validam cada
afirmão: `tests/fundingPipsEconomic.test.tsx` (22 testes, todos contra o motor real).

## 1. Drawdown (6.1)

- **Static sobre equity**: `computePhaseDrawdownFloor(size, dd, static) = size − dd`,
  independente de HWM (testado: 100K Std → piso 90.000; Pro → 94.000; HWM não
  move o piso). `basis: 'equity'` aplicado na correção (a baseline dizia `balance`).
- Fronteira exata: violação avaliada por fecho vs piso do dia; brechas em
  trailing usam o piso compartilhado — o mesmo piso do daily sim e do MC
  (single source of truth), então não há divergência entre módulos.
- Pós-payout: `evaluatePayoutEligibility` recalcula o piso com o saldo retido
  (`postPayoutDrawdownRemainingUsd`) — sem reajuste contratual de piso no static.
- Comportamento terminal: breach no lifecycle é absorvente (`ACCOUNT_FAILURE_STATES`),
  conta terminada não volta a ficar elegível (testado no `contractualLifecycle`).

## 2. Daily loss (6.2)

- **Assinatura do motor**: `evaluateDailyBreach` recebe a perda com sinal negativo;
  `worstDailyLossUsd <= −limit` = breach; **tocar o limite já reprova** (testado
  ±$0,01 na fronteira). Hard mode → terminal imediato; soft mode usa
  `softBreach.maxOccurrences/windowDays` (FP usa hard).
- **Base**: o contrato define **maior(saldo, equity)** de abertura (00:00 CEST);
  o motor usa base `equity_based` (fecho do dia). Divergência registrada como
  U-01 (não é possível afirmar paridade exata em dias em que saldo > equity —
  nesses dias o limite real é MAIOR, logo o motor é conservador).
- **Reset**: `resetTime: '00:00'`, `timezone: 'Europe/Berlin'` (CEST) via
  `sessionCalendar.ts` (DST resolvido pela timezone IANA). Substitui o
  17:00 America/New_York incorreto da baseline.
- Limite zero/ausente: `makeDailyLossRule(…, 'none')` zera o valor; FP não usa.

## 3. Lifecycle avaliativo (6.3)

Metas por fase (Std 8/5, Pro 6/6), minDays 3/0, sem limite de tempo, sem
consistência na avaliação. Passagem de fase exige meta + minDays + sem breach;
qualquer breach encerra a jornada de vez. `getFundedContractMinDays` usa
`max(1, minProfitableDays, payoutCycleDays)` como piso de dias ativos — para FP
resulta em 14 (Std Bi-Weekly) / 7 (Pro Weekly), alinhado ao ciclo modelado.

## 4. Lifecycle funded (6.4)

Elegibilidade por `evaluatePayoutEligibility` (fail-closed): split → buffer →
dias qualificados → **ciclo mínimo (14/7)** → lucro positivo acima do buffer →
consistência (none nos ciclos modelados) → caps (só `missing` bloqueia) →
**mínimo de saque (1%)**. Nenhuma transição inventada: sem gate de "dias
lucrativos" nos ciclos Weekly/Bi-Weekly (minProfitableDays=0 corrigido, era 1/2).

## 5. Cálculo de payout — sequência (6.5)

Ordem canônica do engine (verificada no código e em teste hand-checked):

1. lucro bruto (`currentProfitUsd = equity − accountSize`)
2. elegibilidade contratual (gates acima)
3. base do teto percentual (`profit_above_buffer` default rotulado)
4. teto percentual (`maxWithdrawalPct`; null = 100)
5. teto nominal (`maxPayoutUsd`; null = sem teto na matemática)
6. **mínimo de saque** bloqueia abaixo do piso
7. **profit split** aplicado por último: `net = gross × split`
8. saldo retido = size + (lucro − bruto sacado)

⚠️ **A ordem caps-antes-do-split é default técnico do engine** — nenhuma fonte
da Funding Pips define se o teto é bruto ou líquido do split (lacuna do Estágio B).
Hand-check (std-100k, lucro 2.000, 14 passos, sem caps): bruto 2.000 → líquido
1.600 (=2.000×0,80), retido 100.000 — testado.

## 6. Identidade de caixa (6.6)

`finalNet = payouts + refunds − fees − hedgeLoss` (modo arbitrage `include_dd`):
testado que a taxa entra **uma única vez**; `feeRefund` só no payout N=4
(`refundOnPayoutNumber`), portanto `firstPayoutNet` NÃO contém o reembolso; o
break-even `=(hedgeLoss + fees − refund)/split` o contabiliza no ciclo. Hand-check:
F=(10.000+399)/10.000=1,0399; 1º payout = 1.600 − 399 − 13.518,70; refund N=1 vs
N=4 difere exatamente $399 no 1º payout, break-even idêntico (testado).

## 7. Regras não suportadas (6.7)

| Regra | Bloqueia simulação? | Tratamento |
|---|---|---|
| base max(saldo, equity) | não (conservador) | U-01 registrado |
| tiers de split / On Demand | não (preset modela 1 ciclo) | U-03/U-10 + alerta |
| teto oculto de payout | não (null na matemática) | U-05 + `unverified` |
| ordem teto×split | não | default técnico rotulado (§5) |
| hedge proibido | não (mas invalida uso real) | `Incompatível` + alerta |

Nenhum deles promovido a regra verificada; nenhum escondido.

## 8. Monte Carlo e sensibilidade (Estágio F)

Execuções com o motor real (`runMonteCarloSimulation`, modo `lifecycle`):

**8.1 Determinismo** — mesma seed ⇒ JSON byte-idêntico (testado, seed 20261221).

**8.2 Convergência** (std-100k, seed 20261221, referência N=10.000):

| N | média (USD) | SEM | largura IC95 | Δ vs ref |
|---|---|---|---|---|
| 1.000 | −7.169,39 | 289,36 | 1.135,64 | −329,40 |
| 5.000 | −6.816,17 | 127,59 | 500,25 | +23,82 |
| 10.000 | −6.839,99 | 90,20 | 353,61 | 0 |

SEM e IC95 caem monotonicamente (~1/√n: 289→127→90 ≈ razões 2,27 e 1,41);
`stableAtSize=1000` pelo critério |Δ|≤1,96·√(SEM²+SEM_ref²). **Limite
computacional:** o motor capa `numRuns` em 10.000 por chamada; N=50.000 exigiria
5 chamadas com agregação própria — fora do que o análise embutida oferece
(documentado em vez de fingir convergência).

**8.3 Estabilidade multi-seed** (5 seeds × 1.000 runs): médias −6.732 a −7.126
(desvio entre seeds ~±3%), mediana −5.476,84 idêntica em todas, taxa negativa
58–60%, payout 1,7–2,4% — consistente.

**8.4 CRN Standard × Pro** (per_run, seed 99, 1.000 runs, 60d):

| | std-100k | pro-100k |
|---|---|---|
| evalPass | 4,0% | 35,7% |
| payout rate | 2,8% | 30,7% |
| stopOut | 96,0% | 67,9% |
| média consolidada | −7.341 | −13.526 |
| p95 outlay broker | 24.314 | 43.441 |

Pro passa avaliação muito mais (metas 6/6 menores), mas o consolidado é pior:
mais lucro na mesa ⇒ mais liquidação diária no espelho (F=1,0549 > split 0,8).
Anti-monotonicidade real, decomposta abaixo.

**8.5 Decomposição da anti-monotonicidade** (testado, seed 777, 300 runs):
win rate 40→70 com CRN: `payoutSuccessRatePct` 0,67→8,67 (canal da mesa ↑),
`avgPayoutsPerRun` ↑, **mas** `expectedNetUsd` −3.636→−10.807 (consolidado ↓).
Mecanismo: cada dólar de lucro na mesa rende 0,80 apenas quando sai como payout
elegível (gates de ciclo/mínimo), enquanto o espelho liquida 1,0549 por dólar
todo dia; breach terminal ainda descarta ganhos não sacados. **Não é defeito do
estimador nem prêmio de seguro** — é a estrutura de payoff do mirror-arbitrage
(split < F). Modo `fee_only` (F=0,0549) amplifica o mesmo canal (−40 vs −287).

**8.6 Stress tests** (assumptions rotulados, não regras oficiais): win rate
40/58/70, R:R default 0,75, excursão adversa 0, custo de execução 0 (idealizado).
Gap/slippage, long losing streaks e payout imediatamente antes de desempenho
adverso são cobertos pelas seeds extremas do engine; hipotéticos nunca
promovidos.

**8.7 Interpretação econômica** — probabilidades por preset (seed 99, 60d):
prob. passar avaliação 4% (Std) / 35,7% (Pro); prob. 1º payout 2,8% / 30,7%;
média consolidada e p95 de outlay na tabela §8.4. Nenhuma configuração é
"melhor" por lucro bruto: o ranking depende do canal (mesa vs consolidado) e
está explicitamente decomposto. **Nada disso é calibração econômica** — são
simulações com parâmetros estilizados do próprio motor.

**Fim dos Estágios E/F.**


## R2 cap-safety scope note (2026-12-23)

FundingPips reward caps remain unpublished and represented as `null`/`unverified`, not unlimited. R2 fails payout eligibility closed for unknown caps, so current simulated payout receipts are not generated for those configurations. Previously committed convergence/CRN outputs (including the Pro 100K pair, explained in R3) are retained as historical results under the former modeled assumptions; they are not reproduced or presented as current R2 outputs, and this change is not an economic recalibration. The exact account-size cap question remains open for Standard 10K/25K/100K and Pro 10K/100K.

## R3 · Pro 100K do §8.4 (2026-12-23)

Os números do §8.4 (−13.526 / 43.441) estão certos para as entradas do próprio Pro (drawdown 6.000, taxa 349, meta 12.000). A repetição que deu −21.390,04 / 59.871 aplicou as entradas do Standard (10.000 / 399 / 13.000) ao preset Pro. Tabela e teste de regressão em `unified-economic-validation.md`.
