# R7 · Reconciliação Monte Carlo × Simulador Diário (§6E)

> **Ciclo:** R7 · **Data:** 2026-12-10 · **Branch:** `arena/e669dd13-propquant-engine`
> **Testes:** `tests/r7IntegrationIntegrity.test.ts` (T5, T6) · `tests/r6CostParity.test.ts` (T1–T6) ·
> `tests/quantEngine.test.ts` (pins atualizados, justificados abaixo).

## 1 · Defeito encontrado (D1 — classificação: **High, corrigido**)

O MonteCarlo aplica o clamp do **R1 §5**:

```
realizedBrokerPnl = max(brokerCumulativePnl, 0)   // perdas realizadas NÃO são re-alavancadas
```

O `runDailySimulation` usava **`brokerCumulativePnl` BRUTO** em `neededBrokerGain` — mesmo
contendo comentário que dizia "− hedge ganho". Consequências:

1. **Divergência econômica MC × daily** para o mesmo cenário: o F diário crescia para recuperar
   perdas já realizadas do hedge (o artefato de "feedback geométrico" que o R1 condenou no MC: −$477k
   antes do clamp);
2. **Violação do estimand R1**: dois modos do mesmo produto modelavam mecânica diferente do mesmo
   contrato, e o usuário não tinha essa distinção declarada em lugar nenhum;
3. O teste R6-T6 **pinhava a divergência** em vez de corrigi-la (limite de escopo do R6: mudar o
   daily exigia ciclo autorizado — o R7 é esse ciclo).

**Decisão (justificativa prévia para mudança de golden, §11):** alinhar o daily ao R1 §5 —
a correção é do próprio R1, não uma premissa nova. Os goldens alterados estão listados na §4.

## 2 · Cenários controlados — efeito demonstrado (mesmos inputs, só o clamp muda)

### Cenário A · `include_dd`, stop no funded (fixture do quantEngine)

| | Pré-R1 (bruto, daily) | Pós-fix (clamp, daily) |
|---|---|---|
| Perdas prévias do hedge antes do stop | −$3.548,63 (re-alavancadas) | −$3.548,63 (realizadas, preservadas) |
| F no dia do stop | maior (cobria DD + perdas prévias) | `pendências / sl` — só o do dia |
| `finalNetOutcomeUsd` | ≥ +$150 (garantia artificial) | **−$3.398,63 = 150 + min(−3548,63, 0)** — identidade exata |
| Double loss no MESMO dia | prevenido | **prevenido** (hedge do stop cobre $2.248 = DD 2000 + taxas 98 + L_adic 150, exato) |

Identidade nova fixada em teste: `finalNet = L_adic + min(hedgeAcumuladoAntesDoStop, 0)` e
`hedgeDoStop ≥ pendênciasDoDia` (T5).

### Cenário B · `fee_only`, payouts intermediários (fixture "user screenshot")

| | Pré-R1 (bruto) | Pós-fix (clamp) |
|---|---|---|
| F nos dias 2–5 | crescendo (re-leveraging: 0,124 → ~0,136+) | **constante 0,124** (custos + L_adic − payouts) |
| Consolidado no payout #1 (D6) | **−$398,51** | **−$144,00** |
| Jornada | **16 dias, 3 payouts** (Aprovado) | **11 dias, 2 payouts** (Aprovado) |
| Sub-cenário: stop no ciclo 2 (D9) | +$150 exato (re-leverage forçava) | **−$144** — F=0 (custos já recuperados pelo payout #1 de $450 > $248), hedge corretamente ocioso, perdas prévias (−$496) visíveis |

**Por que a jornada encurtou:** sem re-leverage, o hedge drena menos o broker; o consolidated atinge
> $0 após o payout #2. Custos, payouts, gating e contrato **idênticos** — só a alavancagem mudou.

### Cenário C · paridade de custo (R6-T6 reescrito)

| | Pré-R1 (T6 antigo) | Pós-fix (T6 novo) |
|---|---|---|
| F(c0) vs F(c30) | divergia (re-leverage) | **idêntico passo a passo** (1,124 → 1,101961…) |
| ΔfinalNet | não reconciliava | **= −custo total exato ($150)** |
| ΔbrokerCum | não reconciliava | **= −custo total exato ($150)** |

## 3 · Comparação item-a-item MC × daily (pós-fix)

> **R3.6 update (2026-12-23):** the R7 scope declaration below is historical, not the current API contract. Since R3.6, `expectedNetUsd` and `finalNetOutcomeUsd` are both economic journey results and can include a genuine trading-stop adjustment. The cash measures are now explicit: `expectedExternalCashNetUsd` / `externalCashNetUsd` exclude that adjustment. A payout-induced `post_payout_drawdown_breached` closure has no such adjustment. See `r36-payout-closure-accounting.md`.

| Mecânica | MonteCarlo | Simulador Diário | Status |
|---|---|---|---|
| **Fator F dinâmico** | `max(brokerCum,0)` (R1 §5) | `max(brokerCum,0)` (fix R7) | **paridade** |
| Clamp / re-leverage | sem re-alavancagem | sem re-alavancagem (fix R7) | **paridade** |
| Exposição inicial vs seguinte | `fees+L_adic` no 1º dia; pendências depois | idem (mesma fórmula) | **paridade** |
| Payout (gating, split, min dias) | contratos `DEFAULT_PROP_FIRMS_2026` | mesmos contratos | **paridade** (R6-T4) |
| Breach / stop / soft breach | espelho no limite | espelho no limite | **paridade** (r6-T5, quantEngine) |
| Custo de execução | gate `!isFeeOnly`, outlay visível (`avgMaxBrokerOutlayUsd`) | gate `!isFeeOnly`, `executionCostTotalUsd` | **paridade** (R6-T2/T3) |
| Efeito do custo em F | invariante (eventos idênticos c0/c15) | invariante (fix R7: F(c0)≡F(c30)) | **paridade** |
| **Fluxo de caixa final (R7 histórico; ver atualização R3.6)** | `expectedNetUsd` = livros combinados (inclui perda MESA no stop) | `finalNetOutcomeUsd` = caixa (payouts + livro hedge − taxas) | **diferença de escopo DECLARADA no R7** — substituída pela separação R3.6 entre resultado econômico e campos de caixa externo |
| **Terminação** | `avgDaysToFinish` / status por iteração | `status` + `totalDays` | mesmas regras; um é amostral, outro determinístico (declarado) |
| Seed / trajetória | semente fixa, trajetórias estocásticas | sequência de entradas determinística | **declarado na UI/docs** |

Nenhuma premissa foi alterada para forçar paridade — apenas o daily passou a usar a fórmula que o
R1 já sancionou. No R7, a diferença de escopo (E vs caixa) era a distinção remanescente. A atualização
R3.6 substitui essa declaração pelo contrato atual: ambos os resultados finais são econômicos;
`expectedExternalCashNetUsd` e `externalCashNetUsd` são as grandezas de caixa externo.

## 4 · Goldens alterados (justificativa prévia — §11)

| Teste | Pin antigo | Pin novo | Justificativa |
|---|---|---|---|
| `quantEngine` T "prevents double loss…" | `finalNet ≥ +150` | identidade `= 150 + min(brokerCum,0)` + cobertura de pendências no dia | invariant pós-R1: double loss do dia prevenido; perdas prévias permanecem (honestidade econômica) |
| `quantEngine` T "multi-cycle payouts" | combined −398,51 · 16 dias · 3 payouts · stop +150 | −144 · 11 dias · 2 payouts · stop −144 | efeito demonstrado do clamp (§2 Cenário B); contrato/payouts inalterados |
| `r6CostParity` T6 | "divergência documentada" (F sobe com custo) | **paridade**: F idêntico + Δ = −custo exato | o fix remove a divergência que o T6 fixava |

Todos os demais goldens R1–R6 permanecem **intocados** (bateria 290/290 sem outro ajuste).

## 5 · Conclusão

- **Defeito D1 corrigido** com demonstração de efeito nos3 cenários controlados.
- MC e daily modelam agora a **mesma mecânica econômica**; as diferenças restantes são de escopo
  (resultado vs caixa) e de amostragem (estocástico vs determinístico), ambas declaradas.
- Nenhuma premissa de modelo foi trocada para fazer números baterem.
