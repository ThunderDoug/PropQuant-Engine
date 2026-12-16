# R6 · Calibration-Readiness Integration (Workstream B)

> **Estado: COMPLETO (camada analítica)** — `src/utils/dataset/calibrationStats.ts`.
> **NENHUM parâmetro de produção alterado.** `fundedWinRate = 92%` segue ilustrativo/`unverified`.

## 1 · O que a camada calcula

| Função | Saída |
|---|---|
| `computeFrequencies` | n, positivos/negativos/zeros, taxas, **IC95 de Wilson** para a taxa positiva |
| `stratumEstimates` | estimativas **por firmante × plano** (n, taxa, IC, período, meses) |
| `clusteredBootstrapPositiveRate` | bootstrap **por cluster=conta** (reamostra contas com substituição, mantém todos os dias), seed mulberry32 → IC95 reprodutível, **DEFF** = var(bootstrap)/var(iid), **n efetivo** = n/DEFF |
| `temporalStability` | 1ª vs 2ª metade: taxas, Δ, span em meses, `meetsMinPeriod` (≥12m), `unstable` (\|Δ\|>5pp) |
| `calibrationGate` | 9 verificações → `readyForCalibration` + razões de bloqueio |
| `describeSourceClass` | rótulo honesto da fonte para a UI |

**Independência tratada:** dias da mesma conta NÃO são iid — o bootstrap reamostra CONTAS
(teste T9: fixture com ICC alto → DEFF>1,5, n efetivo < bruto, IC cluster mais largo que o iid
ingênuo; mesma seed ⇒ mesmo IC). Relatório mostra **n bruto e n efetivo** lado a lado.

## 2 · Gate de calibração (§3 do R6) — 9 verificações

1. **Validação** — 0 erros e 0 revisões pendentes no dataset.
2. **Fonte + metodologia** — `official`/`independently_verified`, ou `user_provided` COM
   metodologia declarada; `synthetic_test` sempre reprovado.
3. **População = estimand** — declaração explícita do revisor (default: NÃO declarado).
4. **Contas falhas incluídas** — sem suspeita de sobrevivência e ≥1 falha contada.
5. **Amostra** — raw ≥ **114** (±5pp) e efetivo ≥ **315** (±3pp) — constantes R5 preservadas
   (teste T7: 114/315/707/325/12m/DEFF 1,5–2,0 exatos).
6. **Período** ≥ 12 meses.
7. **Incerteza quantificada** — IC95 + cluster bootstrap disponíveis.
8. **Reprodutível** — fingerprint + versão do dataset.
9. **Aprovação explícita** — `evidenceApproved` (nunca automático).

**Comportamento:** qualquer falha → `readyForCalibration=false` com razões exibidas; a UI
declara "GATE BLOQUEADO" e reafirma a manutenção do 92%. Mesmo `ready=true` **não altera
produção** — exige ciclo de implementação autorizado com teste independente (regra R5/R6).

Testes: T10 (synthetic bloqueado; user sem método bloqueado; sem aprovação bloqueado; fixture
qualificada 6 contas × 400 dias × 13 meses com 3 falhas → **PRONTO**), T11 (amostra pequena +
período curto → bloqueado), T8 (Wilson bate com a referência publicada [0,7113; 0,8668] para
80/100), T12 (estratos firmA 50% vs firmB 75%; estabilidade detecta 100%→0%).

## 3 · Amostra mínima (preservada do R5, §3)

| Precisão | conta-dias | ×DEFF 1,5 | ×DEFF 2,0 |
|---|---|---|---|
| ±5pp | 114 | 171 | 228 |
| ±3pp | 315 | 473 | 630 |
| ±2pp | 707 | — | — |
| 92% vs 85% (alvo confiança 85%) | 325/plano | 488 | 650 |

**Aviso preservado:** contagens NÃO são suficientes sozinhas quando há cluster/enviesamento —
por isso o gate usa n **efetivo** (DEFF) e as checagens 1/3/4.

## 4 · O que ficou FORA (por evidência)

- **Nenhum valor calibrado.** Nenhuma produção tocou em `fundedWinRatePct`/`winRatePct`/R:R.
- Hierarquia beta-binomial intra-firmante (R5 §1.10): especificada no plano R5, não
  implementada — sem dado real não há o que estimar (evita código morto disfarçado de capacidade).
- Comparação de janelas móveis contínuas (CUSUM): a metade/metade cobre o requisito mínimo R6;
  refinamento fica para quando existir dataset real.
