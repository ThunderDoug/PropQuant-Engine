# R6 · Daily Execution-Cost Parity (Workstream D)

> **Estado: COMPLETO** — paridade implementada no módulo daily + verificação independente em
> todos os modos. Bandas **0/2/15/30 intactas**; nenhum resultado foi reorientado.

## 1 · Inventário de modos e caminhos de custo (§ investigação)

| Modo / caminho | Custo aplicado? | Onde |
|---|---|---|
| MC `journeyMode: lifecycle` | ✅ | `monteCarlo.ts` L557-561: `cost > 0 && isHedgeActiveToday && !isFeeOnly` → debita de `brokerCumulativePnl` (1×/dia) |
| MC `journeyMode: first_payout` | ✅ | mesmo caminho |
| MC `runSeedStrategy: per_run` | ✅ | idem (caminhos idênticos c0 vs cN ⇒ eventos idênticos) |
| MC `hedgeFactorMode: fee_only` | ✅ **inerte (0)** | gate `!isFeeOnly` |
| MC eval (hedge desligado no dia) | ✅ inerte (0) | gate `isHedgeActiveToday` |
| **Módulo daily (novo)** | ✅ **R6** | `daily.ts`: gate **espelhado byte a byte** do MC; novo parâmetro opcional `executionCostPerDayUsd = 0` + `executionCostTotalUsd` no summary |
| Simulador diário UI (App) | ✅ | App elevou `executionCostPerDayUsd` para estado compartilhado MC↔daily (1 fonte de verdade) |
| Arbitragem (single-shot) | n/a | sem componente diário (modelo de custo único já embutido) — explicado, não alterado |
| Exports/AI payloads | ✅ sem duplicação | custo vai em `summary.executionCostPerDayUsd` (MC) e `workspaceContext` não o repete |

**Aplicação única:** daily cobra exatamente `1×/dia elegível` — teste T2:
`total % 15 === 0` e `total/15 ≤ steps.length`, além de `ΔfinalNet = −total` e
`ΔbrokerCum = −total` (F fixo) — reconciliação EXATA, sem dupla contagem.

## 2 · Cenários de custo (§ required scenarios) — todos verificados em testes

| Cenário | Resultado (teste) |
|---|---|
| $0/day | baseline idêntico ao legado (default 0) |
| $2/day | E(2) < E(0) |
| $15/day | E(15) < E(2); ΔE ≈ −15 × avgDays (reconciliação) |
| $30/day | E(30) < E(15) |
| fee_only × qualquer banda | E idêntico (inerte) |
| first_payout vs lifecycle | ambos <0 Δ; \|Δ fp\| < \|Δ life\| (dias proporcionais) |
| per_run | Δ < 0 |
| daily + include_dd | total = 75 para 5 dias elegíveis |
| daily + fee_only | total = 0 |

## 3 · Exposição de hedge e capital (§ acceptance)

- **MC:** payout%, breach%, P(perda) **idênticos** entre custos (caminhos independentes);
  `avgMaxBrokerOutlay` e `p95Outlay` **crescem** com o custo (capital adicional VISÍVEL);
  R5 instrumentado: `maxF` 44,96 ≡ c0/c15 (nenhuma re-alavancagem oculta).
- **Daily (F fixo):** `appliedHedgeFactor` e `brokerDailyPnl` **passo a passo idênticos**
  c0 vs c30 (teste T3).
- **Divergência documentada e FIXADA em teste (T6):** com `protectDoubleLoss=true`, o **daily
  usa `brokerCum` BRUTO** na fórmula do F (re-alavanca perdas) enquanto o **MC usa
  `max(brokerCum,0)`** (clamp R1, sem re-alavancar). Com custo, brokerCum cai ⇒ F do daily sobe
  nos dias seguintes. **Comportamento pré-existente preservado** (R1–R5 goldens intocados;
  alterar o daily exige ciclo autorizado). O MC — modo usado nas análises — permanece sem
  exposição sensível ao custo.
- Net economics: `finalNet`/`expectedNetUsd` saem líquidos do custo (R1 intacto — estimand não
  mudou; custo nunca toca `mesaPnl`/estimand).

## 4 · Consistência engine ↔ UI ↔ export ↔ AI

- UI: um único controlador (App) alimenta o select do MC e o `runDailySimulation` — não há
  como a UI mostrar custo A e rodar custo B.
- Summary do daily ecoa `executionCostPerDayUsd` + `executionCostTotalUsd` (novo) — visível.
- AI payload: contém os números já computed (não duplica o custo); nenhum caminho recalcula custo.

## 5 · Limitações

- daily cobra por ENTRY registrada (dia presente na lista) — sem entries não há dias (diferente
  do MC que gera a jornada); paridade é de GATE e reconciliação, não de geração de caminho.
- A divergência F daily(bruto) × MC(clamp) permanece até ciclo autorizado (T6 documenta o
  contrato atual).
- Bandas continuam sendo CENÁRIOS rotulados (nunca "observado") — medição exige dataset de
  custos reais (R5 §6).
