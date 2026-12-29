# Phase 2 — Quantitative Risk Register

> **R3.5 supersession:** Q-08's historical exclude-censored recommendation was
> superseded for `first_payout`; valid interim paths are now included and
> invalid/missing paths are explicit. See `r35-first-payout-receipt-correction.md`.

> Auditoria do código real em `origin/main` @ `2f32055`. Cada achado traz: severidade
> (P0–P4), probabilidade, impacto, módulos afetados e correção proposta.
> Escopo lido integralmente: `quantEngine.ts` (2.438 l.), `contractualPayoffEngine`,
> `contractualLifecycleEngine`, `pathDependentPortfolioMonteCarloEngine`,
> `unifiedPortfolioSimulationEngine`, `jointScenarioEngine` (validação), inspeção
> direcionada em otimização/hedge/allocation/survival.

## Achados

### Q-01 — Monte Carlo single-firm ignora `breachMode: 'soft'` 🔴 P0 (resultados incorretos, direção conservadora)

> **✅ CORRIGIDO (Phase 6 / B-01, commit `a66c1be`)** — helper compartilhado
> `evaluateDailyBreach` agora é usado por daily sim E MC; testes de paridade
> same-seed (hard/soft3/soft∞) + characterização do braço hard congelada.

- **Problema:** `runMonteCarloSimulation` trata **todo** estouro de daily loss como parada
  irreversível (`violatedDaily = mesaPnlUsd <= -activeDailyLoss`), sem checar
  `dailyRule.breachMode` nem a janela `maxOccurrences/windowDays`. `runDailySimulation`
  (mesmo arquivo, L1064–1091) e o lifecycle engine (L… `softBreachDays`) implementam corretamente
  goat (3×/30d mata na 3ª) e blue-guardian (ilimitado, nunca mata).
- **Probabilidade:** certa (código verificado; `breachMode`/`softBreach` só ocorrem em
  `runDailySimulation` — grep confirma ausência no loop do MC).
- **Impacto:** para presets soft (goat, blue-guardian, e qualquer futuro preset soft), o tab
  **Monte Carlo superestima `stopOutRatePct`** e subestima `payoutSuccessRatePct` em relação
  à aba Simulação Diária do mesmo contrato — números contraditórios para o usuário.
  Exemplo material: fase Funded de goat, perda de −$1.500 com piso ainda distante — daily sim
  sobrevive (1/3), MC mata.
- **Módulos:** `src/utils/quantEngine.ts` (loop do MC), `src/components/MonteCarloModule.tsx`.
- **Correção:** extrair a lógica de avaliação de daily-loss (hard/soft + janela) para função
  compartilhada usada por `runDailySimulation`, `runMonteCarloSimulation` e o gerador de
  trajetórias; testes: MC seedado com goat soft **nunca** morre no 1º–2º estouro; comparação
  de taxas daily-sim × MC no mesmo seed.

### Q-02 — Monte Carlo não amostra excursão adversa intradiária 🔴 P0 (resultados incorretos, direção anti-conservadora)

> **✅ CORRIGIDO (Phase 6 / B-02, commit `717fd1d`)** — opção
> `intradayAdverseOffsetUsd` no MC (default 0 = golden idêntico) + helpers
> compartilhados `computeIntradayWorstEquity`/`evaluateFloorBreach` com paridade
> daily×MC. Exposição na UI **adiada**: nenhum módulo preenche o campo nem no
> daily (dormiente nos dois) — expor só no MC criaria divergência; follow-up.
> A investigação revelou e corrigiu junto o **Q-15** abaixo.

- **Problema:** o MC só gera `intradayPeakOffsetUsd` (pico) e o P&L de fechamento. Não gera
  `intradayAdverseOffsetUsd`, e os testes de violação são apenas `nextEquity <= floor` e
  daily-loss sobre o P&L líquido. A simulação diária avalia
  `intradayWorstEquity <= floor` e `worstDailyLoss = min(net, −adverse)` (L1038, L1065).
- **Probabilidade:** certa (não há variável adverse no MC).
- **Impacto:** **subestima** falhas de drawdown intradiário e daily-loss intradiário em
  presets `trailing_intraday*` (ex.: TPT intraday) — dias que tocam o piso/piso diário e
  recuperam antes do fechamento passam despercebidos. Direção perigosa (risco real > risco reportado).
- **Módulos:** `quantEngine.ts` (MC), presets com methodology intraday.
- **Correção:** amostrar adverse (e impor invariantes peak ≥ max(close, adverse)) OU
  declarar explicitamente no UI que o MC é close-to-close e não cobre intradiário —
  preferível corrigir; teste com dia que fura o piso intradiariamente e fecha acima.

### Q-03 — Semântica divergente de "contractual payout opportunity" 🟠 P2

- **Problema:** Phase 10 (`contractualLifecycleEngine`) **soma** o payout oportunidade
  elegível a cada dia elegível (`totalContractualPayoutOpportunityUsd += payoutOpportunity`,
  L… do loop) — contagem diária repetida do mesmo (e crescente) valor; Phase 9
  (`unifiedPortfolioSimulationEngine`) usa o **pico** (`peakPayoutOpportunity = max`);
  Phase 11 expõe a **soma** como `expectedContractualPayoutOpportunityUsd`.
- **Probabilidade:** certa (código conferido nos 3 engines).
- **Impacto:** métrica inflada no path-dependent MC (soma de oportunidades sobrepostas);
  comparação entre abas/portfolio engines enganosa.
- **Módulos:** `contractualLifecycleEngine.ts`, `pathDependentPortfolioMonteCarloEngine.ts`,
  `unifiedPortfolioSimulationEngine.ts`, UI do PortfolioQuant.
- **Correção:** padronizar (ex.: máximo por ciclo de saque, ou valor no último dia do
  horizonte) + teste de regressão cruzando Phase 9 × Phase 10/11 no mesmo cenário.

### Q-04 — Otimização/hedge/survival ignoram drawdown e daily-loss path-dependent 🟠 P2

- **Problema:** `contractualPayoffOptimizationEngine` e `contractualPayoffOptimization`
  e `optimizeContractAwareHedgeRatios` usam o avaliador one-step
  (`calculateContractualPayoff`, Phase 2) — sem piso de drawdown, sem sessões, sem
  ciclo de payout; breach depende **apenas** do `accountStatus` já embutido na matriz de
  cenários do usuário.
- **Probabilidade:** certa (imports verificados).
- **Impacto:** se a matriz do usuário não codificar eventos de stop, a otimização de
  alocação/hedge atribui pesos a contas que, na prática, seriam encerradas — otimismo
  condicional à fidelidade da matriz.
- **Módulos:** `contractualPayoffOptimizationEngine.ts`, `contractAwareHedgeRatioEngine.ts`,
  (survival/allocation herdam o mesmo insumo).
- **Correção:** documentação obrigatória no UI ("condicional à matriz; sem simulação de
  drawdown"); opcional: rotear pelo `runContractualLifecycleSimulation` para matrizes com
  períodos.

### Q-05 — Position sizing não respeita `positionLimits` (decisão aceita, manter explícito) 🟠 P2 (aceito)

- **Problema:** `calculateTradeSizing` não aplica clamp aos limites dos presets (41/49
  preenchidos no PR #16); decisão registrada: apenas aviso na UI (`ContextToolbar` ⚠).
- **Impacto:** simulações podem assumir lotes que o firmante rejeitaria (ex.: 8 minis em
  conta de 4) — superestima viabilidade de execução.
- **Correção:** mantido como advisory por decisão do usuário; garantir que o aviso seja
  visível em todas as telas de sizing (verificado no ContextToolbar).

### Q-06 — Pressuposto de hedge perfeito (espelho −mesa×F) 🟠 P2 (documentado)

- **Problema:** `brokerDailyPnl = −mirroredMesaPnl × appliedHedgeFactor` assume correlação
  1:1, execução idêntica (TP no stop), sem slippage/basis risk entre mesa e corretora.
- **Impacto:** todo o "arbitrage" depende disso; perda do hedge real > modelada reduz
  `combinedNetCashflow` e pode invalidar F.
- **Correção:** já há modelingNotes; acrescentar aviso explícito no módulo Arbitragem
  (fase de UI); nenhum código.

### Q-07 — Refund em payout N>1 não modelado no Módulo 1 (arbitrage) 🟡 P3

- **Problema:** `calculateArbitrage` credita `feeRefund` apenas quando
  `refundAtPayout === 1`; com `refundOnPayoutNumber = 3` (onefunded) o reembolso nunca
  aparece em `scenarioB` (diário/MC modelam via `pendingFeeRefund`).
- **Impacto:** subestima valor do Cenário B para refund tardio; inconsistência entre módulos.
- **Correção:** campo `refundPayoutNumber`/`feeRefundUsd` no output do Cenário B ou nota
  "reembolso não representado aqui — ver Simulação Diária".

### Q-08 — Runs censurados (`incompleteCount`) entram em médias/percentis do MC 🟡 P3

- **Problema:** paths que não terminam em `maxDays` são reportados em `incompleteCount`,
  mas seus `finalNetUsd` parciais participam de `expectedNetUsd`, p10/p90 e histograma.
- **Impacto:** média/percentis misturam estados intermediários com terminais (pode
  subestimar cauda negativa se censurados estão em recuperação, ou superestimar se em queda).
- **Correção:** nota no UI ("percentis incluem N runs censurados") ou excluir com
  contagem explícita; decidir na fase de specs.

### Q-09 — Base do `maxWithdrawalPct` (lucro acima do buffer) pode divergir por firma ✅ Phase 6 (B-04)

- **Problema:** `grossEligible = (profit − buffer) × maxPct/100`; contratos que dizem
  "% do lucro total" (sem subtrair buffer) seriam modelados com saque menor.
- **Impacto:** subestima saques em presets com buffer + teto percentual.
- **Correção (Phase 6, B-04):** campo `maxWithdrawalPctBase?: ContractualValue<
  'profit' | 'profit_above_buffer'>` em `FundedAccountRules`; motor usa o default
  documentado `profit_above_buffer` quando ausente; `validateFirmContract` emite
  warning quando pct>0 ∧ buffer>0 ∧ base não-verificada (nunca premissa silenciosa),
  warning de buffer=0 suprimido (bases equivalentes) e warning de fallback de target.
  Dados: fxify-expert → base `unverified` (tiers só em reviews, sem página oficial);
  fundednext-flex ×2 → buffer corrigido 500→0 `verified` (help oficial "no buffer
  rule") + base `profit` `verified`; demais 8 presets pct>0 têm buffer 0 → sem
  aviso. Invariante testada: pct+buffer>0 nunca silencioso. 146/146.

### Q-10 — Defaults otimistas do MC (fundedWinRate 92%, eval 58%) 🟡 P3

- **Problema:** defaults puxam resultados para cima se o usuário não ajustar.
- **Correção:** expor defaults claramente na UI (confirmar) + nota "parâmetro estilizado".

### Q-11 — Target ausente no preset é substituído por input do usuário nos engines 🟡 P3

- **Problema:** `phase1Target`/`fundedTarget` caem para `arbitrageInputs.totalTargetUsd` /
  `payoutGrossProfitUsd` quando o preset não tem valor — visível na UI, mas não é
  fail-closed como os campos de payout.
- **Correção:** banner âmbar dedicado (já existe sistema de unverifiedWarnings — estender
  para esse fallback) ou falhar fechado quando `target` status = missing.

### Q-12 — Phase 11: cash flows continuam após falha de conta (armadilha documentada) 🟡 P3

- **Problema:** modelingNotes já avisam ("set future flows to zero"), mas um usuário pode
  inserir taxas recorrentes por período e superestimar déficit de capital.
- **Correção:** helper/UI para "encerrar fluxos ao breach" (fase de UX).

### Q-13 — Resultados de portfólio/otimização condicionais à matriz do usuário; períodos i.i.d. 🟠 P2 (documentado)

- **Problema:** dependência cross-account preservada **dentro** do período, mas sorteios
  i.i.d. estacionários entre períodos (sem regime/serial dependence — declarado em
  modelingNotes); sobrevivência/otimização são condicionais à matriz.
- **Impacto:** matriz enviesada → resultados enviesados; não é bug de código.
- **Correção:** manter notas; reforçar no UI; nenhum código nesta fase.

### Q-14 — Sem CI (herança da Phase 0) 🟠 P2 (engenharia)

- **Problema:** 0 workflows — regressões quantitativas só falham sob execução manual.
- **Correção:** GitHub Actions (tsc + npm test + audits) na fase de release readiness.

### Q-15 — Falso positivo de piso trailing: vitória ≥ drawdown parava a conta 🔴 P0 (descoberto na Phase 6, corrigido)

- **Problema:** o check intradiário de piso comparava a **abertura do dia** contra
  o piso **pós-fecho** (`floorUsd` com `effectiveHwm` já incluindo o fecho). Em
  metodologias trailing, qualquer dia vencedored cujo lucro ≥ drawdown elevava o
  piso acima da abertura e disparava "breach" — a conta morria após um ganho.
  Reproduzido empiricamente: MC em trailing com `tp ≥ dd` → **200/200 stops dia 1**
  (mesmo em runs de vitória); o `runDailySimulation` tinha o mesmo defeito
  (pré-existente, não introduzido pela Phase 6).
- **Probabilidade:** certa no código; acionamento requer `trailing*` + vitória
  ≥ drawdown do dia (ex.: `sizingMode meta_dias_rr` com `target/divisor ≥ dd`).
- **Impacto:** parada indevida = resultados contratuais errados (superestima
  stop-out, subestima aprovação) em presets intraday.
- **Módulos:** `quantEngine.ts` (daily + MC).
- **Correção (commit `717fd1d`):** helper compartilhado `evaluateFloorBreach` —
  sem adverse, a base é o **piso do início do dia** (`floorBeforeUsd`, que só
  existia de fato no momento da abertura); com adverse observado, base = piso do
  dia (inclui pico). Teste de regressão congelado.

## Verificações OK (evidência negativa — sem achado)

| Área | Evidência |
|---|---|
| Piso de drawdown unificado | `computePhaseDrawdownFloor` única fonte; daily e lifecycle delegam (L570, lifecycle `drawdownFloor`) |
| Fail-closed de payout | split/buffer/dias/ciclo/consistency/caps missing → `blockedReasons` (L588–760) |
| Soft breach (fora do MC) | daily sim L1064–1091 + lifecycle `softBreachDays` com janela idêntica (30 dias inclusivos) |
| Refund na 1ª | `refundAtPayoutNumber` em daily e MC (`pendingFeeRefund`) ✓ |
| Assinatura | `monthlySubscriptionUsd × (cycles−1)` em arbitrage, daily e MC ✓ (viability cycles=1 = piso declarado) |
| Probabilidades da matriz | soma = 1 ± 1e-9, ids únicos, outcomes completos (`validateJointScenarioMatrix`) |
| PRNG | implementação única (`createSeededPrng` mulberry32), seed reportada em todos os MC |
| Hedge anti-dupla-conta | espelho limita ganho do hedge ao stop do dia (daily + MC) |
| Payout ≤ oportunidade | lifecycle lança erro se `realizedPayout > contractualTraderPayoutUsd` |
| Pós-saque | checagem de piso após saque (`post_payout_drawdown_breached`) |
| Otimizador hedge | busca exaustiva com teto de nós e erro explícito quando não há ótimo ("no optimality claim") |
| Honestidade de modelagem | 13 modelingNotes no Phase 11, 11 no Phase 10, 9 no Phase 9 |

## Resumo

| Pri | Achados | Núcleo |
|---|---|---|
| **P0** | Q-01 ✅, Q-02 ✅, Q-15 ✅ | MC divergia em soft-breach e intradiário; falso positivo trailing (os três **corrigidos na Phase 6**: `a66c1be`, `717fd1d`) |
| **P2** | Q-03, Q-04, Q-05, Q-06, Q-13, Q-14 | métricas divergentes entre engines, otimização condicional à matriz, hedge perfeito, sem CI |
| **P3** | Q-07 … Q-12 | refinamentos de reportagem/fallbacks documentados |

**Nenhum achado P0 nos motores de lifecycle/payoff/diário** (corações contratuais estão
corretos e fail-closed). Os dois P0 estão no **Monte Carlo single-firm**, que diverge dos
outros motores do mesmo repositório — prioridade máxima para a Phase 6.
