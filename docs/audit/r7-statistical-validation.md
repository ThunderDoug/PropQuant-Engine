# R7 · Validação Estatística Independente (§3B)

> **Ciclo:** R7 — audit & defect-correction · **Data:** 2026-12-10 · **Branch:** `arena/e669dd13-propquant-engine`
> **Princípio:** não confiar nos testes do próprio impl — recomputar por formas independentes e testar propriedades, não valores internos.
> **Testes:** `tests/r7StatisticalIndependence.test.ts` (7 testes) · `tests/r7IntegrationIntegrity.test.ts` (T1–T8).

## 1 · Wilson — recomputação independente

O Wilson da implementação (`wilsonCi`, privado em `calibrationStats.ts`) é verificado contra a
**forma algébrica alternativa** do intervalo de score (adição de z²/2 ao sucessor), com `z = 1.959963984540054`:

| Caso | p̂ | Wilson (forma alternativa, à mão) | `computeFrequencies().wilsonCi95` | Δ |
|---|---|---|---|---|
| x=15, n=20 | 0.750 | **[0.531299, 0.888138]** | idêntico | < 1e-6 |
| x=80, n=100 | 0.800 | **[0.711171, 0.866633]** | idêntico | < 1e-6 |
| x=1, n=1 | 1.000 | **[0.206549, 1.000000]** | idêntico | < 1e-6 |
| x=0, n=1 | 0.000 | **[0.000000, 0.793451]** | idêntico | < 1e-6 |

Propriedades verificadas: CI contém p̂; limites dentro de [0,1]; bordas degeneram corretamente
(x=0 ⇒ limite inferior 0; x=n ⇒ superior 1). A referência publicada no R6 (80/100 → [0.7112, 0.8666] ±1e-3)
bate com a constante pré-computada.

**Frequências:** `n` conta apenas linhas com `dailyNetPnlUsd ≠ null` — ausência nunca vira zero
(T3: 1 positivo, 1 negativo, 1 zero, 1 null ⇒ n=3, posRate=1/3).

## 2 · Bootstrap por cluster — propriedades (não valores internos)

| Propriedade | Resultado | Teste |
|---|---|---|
| Reprodutibilidade com seed fixo | `deepEqual` entre duas execuções (seed 777, 400 iterações) | T4 |
| DEFF em população heterogênea (2 contas 100% lucrativas × 2 perdedoras) | **DEFF > 1** e `effectiveN < rawN` (200 dias) | T4 |
| 1 conta (1 cluster) | `null` — não estima incerteza com um cluster | T5 |
| Todas lucrativas | point = 1, CI **[1, 1]** (sem variância) | T5 |
| Todas perdedoras | point = 0, CI **[0, 0]** | T5 |
| Dias não-iid | amostragem por CONTA (clusters inteiros sorteados com substituição) — dias da mesma conta nunca embaralhados entre clusters | T4 (mecânica) |
| Comprimentos desiguais | clusters com nº de dias diferentes somam todos os dias da conta sorteada (rawN = total de dias) | T4 |

**Sensibilidade a #iterações:** R6-T9 já fixou 300 vs 1000 iterações ⇒ DEFF > 1 em ambas;
R7-T4 usa 400 e confirma a mesma estrutura. O número de iterações afeta a precisão do IC, não a conclusão
(dependência entre contas existe e reduz o n efetivo).

**Raw vs n efetivo:** `effectiveN = rawN / DEFF` — a amostra bruta nunca é apresentada como se fosse
independente. Constantes R5 preservadas (T6): 114/315/707 · 325 · 12m · DEFF 1,5–2,0.

## 3 · Estabilidade temporal (12 meses)

- Série estável (6 contas, 800 dias alternados, 2025-01→2027-04): `meetsMinPeriod=true`, `unstable=false` (|Δ| ≤ 5pp) — T7.
- Regime change artificial (positivo na 1ª metade, negativo na 2ª): `unstable=true` — o detector acusa
  não-estacionariedade em vez de silenciar (T7).

## 4 · Classificação do estimador (R5 §3 · R6 §21)

| Estimador | Definição | Classificação |
|---|---|---|
| `fundedWinRate` | P(dia funded atinge TP antes do stop) — Bernoulli por dia | **válido** dentro da faixa 50–99 (clamp) — nunca é P(dia líquido > 0) nem win-rate de trades |
| `fundedWinRate = 92%` (default) | constante ilustrativa do registro | **não-suportado como calibrado** — `SCENARIO_INPUTS` segue `status: 'unverified'` (r4-T1; nenhum ciclo o alterou) |
| WR eval vs p funded | populações distintas (estimand ≠ estimand) | nunca intercambiáveis — check `population` do gate |
| P(perda), payout, breach (MC) | eventos da jornada com seed fixa | **válido** como distribuição amostral do modelo; incerteza do IC reportada |

**Nenhum parâmetro foi recalibrado no R7.** A faixa, o clamp e a constante R5 estão intactos.

## 5 · Limitações

1. O bootstrap estima a incerteza da **amostra observada** — não corrige viés de seleção da própria
   coleta (sem dataset público de outcomes diários funded, R5 §2/§7).
2. Wilson assume sucesso/falha por dia; a dependência intra-conta é tratada pelo cluster bootstrap,
   não pelo Wilson (o IC do Wilson é o referencial de largura, o cluster é o corretor de efetividade).
3. `iterations` padrão 1000 dá precisão adequada para decisões de gate (±3pp ⇒ 315 efetivos) —
   não é inferência de publicação.
