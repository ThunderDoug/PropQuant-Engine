# R2 · Monte Carlo — Incerteza Estatística, Dispersão & Convergência

> **Escopo:** quantificar a confiabilidade das estimativas econômicas do R1
> (sem alterá-las), caracterizar distribuições, medir convergência e determinar
> se diferenças entre cenários são estatisticamente significativas.
>
> **Restrições declaradas antes de qualquer trabalho:** commits apenas na
> branch da sessão `arena/e669dd13-propquant-engine`; **PR #19 permanece
> ABERTO (não mesclado)**; nenhum tag/release; sem brokers live; goldens do
> R1 preservados byte-a-byte; nenhum recalibro de premissas de trading;
> **R3 não inicia automaticamente**.

---

## 1. Metodologia (§4 — escolhas e rejeições)

| Método | Papel | Justificativa |
|---|---|---|
| **Student-t IC95** na média | **Primário** (superfícies) | Runs são i.i.d. por construção (PRNG sequencial sem reuso), n ≥ 100 (CLT), variância finita (suporte limitado pelo DD). t absorve a assimetria média; críticos exatos (tabela df≤40, expansão de Cornish-Fisher df>40 — erro <1e-4). |
| **Bootstrap percentil** (B=1000–2000, seed fixa) | **Validação cruzada** (testes/relatório) | Não assume normalidade; confere o IC t sob caudas. Custo O(B·n) ≈ 1,1 s — fora do caminho da UI. |
| **Welch** (diferença de médias) | Cenários **independentes** | Não assume variâncias iguais (dispersões diferem por win rate); df de Welch–Satterthwaite. |
| **Pareado + CRN** (`per_run`) | Cenários com **números aleatórios comuns** | Sub-stream por run: mesmo seed ⇒ mesmo início de stream em qualquer cenário; pares independentes entre si (variância da diferença estimada empíricamente — válida com qualquer dependência dentro do par). |
| **Replicação multi-seed** (t sobre K médias, df=K−1) | Estabilidade entre seeds | K seeds independentes = replicação clássica; o IC do grand mean usa a variação REAL entre seeds. |
| **Batch means** | **Rejeitado** | Runs são i.i.d. (não séries temporais correlacionadas) — batching só perderia amostra. |
| **Kaplan–Meier** | **Não introduzido** | Sem estimador de tempo-evento nomeado; lifecycle não tem censura (§5). |

**Cuidados com a distribuição:** jornadas têm massa em valores específicos
(stops) e cauda esquerda rara (outliers de hedge) — por isso (i) o IC t é
sempre cruzado contra bootstrap nos testes, (ii) medianas/quartis são reportados
ao lado da média (robustez), (iii) nenhuma conclusão usa só a média.

## 2. Definições matemáticas

Sobre a população `statNets` = líquidos das **jornadas completas** (lifecycle:
todos os runs; nunca só payouts):

- `mean = (1/n) Σ xᵢ` (= `expectedNetUsd`, incondicional)
- `s² = Σ(xᵢ − mean)² / (n − 1)` (ddof 1) · `SEM = s/√n`
- **IC95 t:** `mean ± t(0.975, n−1) · SEM`
- **Bootstrap percentil:** quantis 2,5%/97,5% das médias de B reamostras
- **Quantis** tipo-7 (interpolação linear) — P10/P25/P50/P75/P90
- **Probabilidades** sobre TODOS os runs (incondicional):
  `P(<0)`, `P(>0)`, `P(=0)` (soma 100% ± arredondamento);
  `P(≥1 payout)` = payoutSuccessRatePct; `P(jornada completa)` =
  completedAtHorizonRatePct
- **Welch:** `(m₁−m₂) ± t·√(s₁²/n₁ + s₂²/n₂)`
- **Pareado:** `d̄ ± t·sd(d)/√n`, `dᵢ = aᵢ − bᵢ`
- **Grand mean (K seeds):** `mean(mₖ) ± t(K−1)·sd(mₖ)/√K`

## 3. IC da média — t vs bootstrap (N=1000, seed 424242, lifecycle)

| Estimativa | Valor |
|---|---|
| média | **−$2.705,36** |
| desvio-padrão / SEM | $3.344,48 / $105,76 |
| **IC95 Student-t** (t*=1,9623, df=999) | **[−$2.912,90 ; −$2.497,82]** (largura $415) |
| **IC95 bootstrap** (B=2000, seed 7) | **[−$2.926,74 ; −$2.514,18]** (largura $413) |

Concordância: mesma ordem e mesma largura; bootstrap fica $14 mais à esquerda
(cauda esquerda rara — comportamento esperado e conservador). **O IC t é
apropriado para esta distribuição em n=1000** (concordância empírica + CLT);
bootstrap permanece como prova independente nos testes.

Mesma execução: P25 −$4.584,96 · P75 +$150 · P(>0)=40,2% · P(<0)=59,8% ·
P(=0)=0% · P(jornada completa)=30,7%.

## 4. Experimento multi-seed (N=1000/seed, seeds fixos do relatório)

| K | Grand mean | SD entre seeds | IC95 grand (t, K−1) | Amplitude médias | CV | Amplitude P(>0) | Amplitude payout% |
|---|---|---|---|---|---|---|---|
| 3 | −2.669,00 | 93,31 | [−2.900,81 ; −2.437,19] | 175,68 | 3,50% | 1,7 p.p. | 2,6 p.p. |
| 5 | −2.626,04 | 102,86 | [−2.753,76 ; −2.498,32] | 251,45 | 3,92% | 5,0 p.p. | 3,7 p.p. |
| 10 | −2.638,35 | 106,66 | [−2.714,66 ; −2.562,05] | 326,55 | 4,04% | 5,0 p.p. | 3,8 p.p. |

**Leitura empírica (não arbitrária):**
- A SD **entre** seeds (≈107 em K=10) coincide com o SEM **dentro** da seed
  (105,76) → as seeds se comportam como replicações independentes corretas
  (consistência interna do estimador).
- O IC do grand mean encolhe 463 → 255 → 153 (K=3→5→10): **K=5 é o ponto
  de retorno** (±$128 ≈ 5% da média); K=10 para leitura de decisão (±$76).
- Médias por seed: −2.487 … −2.814 (amplitude $327 em K=10) — nenhuma seed
  inverte a conclusão econômica (todas negativas, IC's se sobrepõem).
- **Recomendação:** análise padrão **K=5 × N=1000** (~5,3 s); K=10 quando a
  decisão depender de dezenas de dólares.

## 5. Convergência (mesmo seed, prefixos aninhados, ref N=8000)

| N | média | SEM | largura IC95 | Δ vs anterior | rel. | Δ vs ref | P50 | P(<0) |
|---|---|---|---|---|---|---|---|---|
| 250 | −2.531,43 | 186,37 | 734,14 | — | — | +80,04 | −2.408,64 | 58,4% |
| 500 | −2.712,95 | 139,81 | 549,38 | −181,52 | −7,17% | −101,48 | −2.494,02 | 60,2% |
| 1000 | −2.705,36 | 105,76 | 415,08 | +7,59 | +0,28% | −93,89 | −2.494,02 | 59,8% |
| 2000 | −2.623,54 | 74,65 | 292,79 | +81,82 | +3,02% | −12,07 | −2.322,80 | 57,9% |
| 4000 | −2.658,48 | 52,31 | 205,10 | −34,94 | −1,33% | −47,01 | −2.322,80 | 58,5% |
| 8000 (ref) | −2.611,47 | 36,57 | ~143 | — | — | — | — | — |

**Duas lentes (ambas reportadas — uma só enganaria):**
1. **Viés/drift:** critério de igualdade de médias
   `|Δ| ≤ 1,96·√(SEM_N² + SEM_ref²)` — **estável desde N=250**
   (`stableAtSize=250`): as estimativas oscilam SEM tendência (±$100),
   consistentes com ruído amostral; nenhum viés sistemático.
2. **Precisão:** a largura do IC cai ~1/√n (734→205). **N=1000 (default da
   UI) dá IC ±$208** — suficiente para resolver diferenças ≥ $415; as
   diferenças reais entre cenários são ≥ $950 (§7). Exigir estabilidade
   *pontual* a ±$18 (0,5×SEM_ref) exigiria N ≈ 10⁵ — inútil para decisão e
   reportado como limitação, não perseguido.

**Conclusão de convergência:** o estimador converge; adicionar simulações
mudou conclusões em <0,3% relativo de 500→1000 e <3% acima disso. A partir
de N=1000 nenhuma conclusão qualitativa mudou.

## 6. Lifecycle e censuras (§5)

> **R3.5 update:** the `first_payout` bullet below describes the pre-R3.5
> terminal-only policy. Current first-payout statistics use every valid path,
> including explicit interim values; invalid/missing paths are counted separately.
> Lifecycle retains the terminal-only/fallback B-14 policy.

- **Lifecycle: 0 censuras por construção** — verificado (R2-13):
  `incompleteCount=0`, `statSampleSize=numRuns`, identidade
  `stop + concluídas = numRuns` (R1-S8 reafirmado).
- **Populações mantidas separadas:** terminais vs. todos (B-14), payouts vs.
  não-payouts (condicional × incondicional) — nunca misturadas sem disclosure
  (`statDisclosure` + campos nomeados).
- **first_payout:** censuras preservadas com divulgação (identidade
  `payout+stop+incomplete=numRuns` testada). Kaplan–Meier não introduzido.

## 7. Comparação de cenários (win rates 30/50/65/80, N=2000, seed 424242)

### 7.1 Por cenário (incondicional, lifecycle)

| Win rate | Média | IC95 t | SEM | P50 | P(<0) | P(≥1 payout) |
|---|---|---|---|---|---|---|
| **30%** | **−$1.261,80** | [−1.381,89 ; −1.141,71] | 61,23 | +$150 | 30,2% | 22,7% |
| **50%** | **−$2.220,21** | [−2.360,37 ; −2.080,05] | 71,47 | +$150 | 49,5% | 37,9% |
| **65%** | **−$2.913,09** | [−3.059,70 ; −2.766,47] | 74,76 | −$2.666,80 | 64,5% | 49,0% |
| **80%** | **−$3.746,56** | [−3.895,12 ; −3.598,00] | 75,75 | −$3.489,98 | 80,8% | 62,0% |

### 7.2 Diferenças vs baseline 30% (Welch — amostras independentes)

| Comparação | Δ (30 − X) | IC95 da diferença | Significativo? |
|---|---|---|---|
| 30 − 50 | **+958,41** | [773,89 ; 1.142,93] | ✅ exclui 0 |
| 30 − 65 | **+1.651,28** | [1.461,82 ; 1.840,74] | ✅ exclui 0 |
| 30 − 80 | **+2.484,76** | [2.293,78 ; 2.675,73] | ✅ exclui 0 |

**Todas as diferenças são estatisticamente significativas** (IC95 exclui 0,
df≈3.900) — e a direção é a do R1: **maior win rate ⇒ MÉDIA econômica pior
sob estas premissas** (prêmio de hedge cresce com o skill; capture tabelado).
O R2 prova que isso **não é ruído de Monte Carlo**: os intervalos não se
sobrepoem entre 30% e 80%, e cada par consecutivo também é distinto.

### 7.3 CRN / pareado (runSeedStrategy `per_run`, N=2000)

| Par | Δ pareado | IC95 pareado | se² pareado | se² Welch | Ganho |
|---|---|---|---|---|---|
| 30−50 | +918,60 | [827,44 ; 1.009,76] (largura 182) | ~2.161 | 7.914 | **3,7×** |
| 30−65 | +1.656,67 | [1.533,33 ; 1.780,01] (largura 247) | ~3.955 | 8.688 | **2,2×** |
| 30−80 | +2.408,44 | [2.268,37 ; 2.548,51] (largura 280) | ~5.101 | 8.795 | **1,7×** |

CRN **reduz a variância da diferença em 1,7–3,7×** (IC pareado ~metade da
largura do Welch) — mas muda os caminhos (streams distintos do legado), por
isso é opcional e nunca usado em goldens. Welch continua reportado junto
(método independente, mesma conclusão). Amostras pareadas e independentes
estimam a mesma quantidade e concordam dentro dos ICs.

## 8. Performance (§8 — medido, não presumido)

| Operação | Tempo (sandbox) |
|---|---|
| Simulação N=1000 (lifecycle, default UI) | **1.287 ms** (≈1,3 ms/run) |
| Simulação N=4000 | 4.512 ms (linear ✓) |
| Bootstrap B=1000, n=1000 | 1.135 ms (fora do caminho da UI) |
| Multi-seed K=5 × N=1000 | 5.321 ms |
| Convergência [250…4000] + ref 8000 | ~16 s (análise de relatório) |

- Custo marginal do R2 na UI: **≈0** (campos O(n) no aggregate já existente;
  o IC t é uma passagem extra insignificante perto da simulação).
- **Nenhuma otimização implementada** — não há gargalo justificado: streaming,
  aproximação de quantis ou paralelismo só seriam necessários para K·N ≫ 10⁵,
  que não é o caso de uso. Trade-off acurácia×performance: nenhum feito.

## 9. Matriz de validação (§7 — `tests/r2StatisticalInference.test.tsx`, 14 testes)

| # | Item | Como validado (independente do motor) | Resultado |
|---|---|---|---|
| 1 | Média/variancia | Amostra [10..50]: mean=30, var=250 hand-checked | ✅ |
| 2 | Erro padrão | sem=√250/√5 hand-checked | ✅ |
| 3 | Construção do IC | t(1/4/5/30/100) vs tabela; CI [10,368 ; 49,632] hand; n<2→null; bootstrap≈t | ✅ |
| 4 | Quantis | tipo-7: p25=25, p50=50, p75=75 em amostra exata | ✅ |
| 5 | P( resultado ) | [-100,-50,0,25,100] → 40/40/20% exato; soma 100% no motor | ✅ |
| 6 | Reprodutibilidade multi-seed | JSON idêntico; seeds distintos ≠ ; K≥2 obrigatório | ✅ |
| 7 | Convergência | IC/SEM caem com n; prefixo aninhado deep-equal; critério de igualdade hand-computado | ✅ |
| 8 | Comparação pareada | d̄=−2,5; se²=5/12; IC hand-checked vs implementação | ✅ |
| 9 | CRN | per_run determinístico ≠ legado; se²_pareado < se²_Welch (ganho ≥1,5×); sem per_run → pareado=null | ✅ |
| 10 | Caudas pesadas | outlier −$100k: t e bootstrap contêm a média; IC > $10k de largura | ✅ |
| 11 | Sensibilidade a outlier | mediana muda <0,1% do que a média | ✅ |
| 12 | Amostra pequena | n=3: t(2)=4,3027 exato; n=1 → null | ✅ |
| 13 | População lifecycle | 0 censuras; amostra=n; CI contém a média; legado com identidade | ✅ |
| 14 | Consistência UI/IA | displayModel + markup: IC95/Student-t/P25–P75/positivas/âncora mc-uncertainty | ✅ |
| 15 | Preservação R1 | golden B-06 byte-exato (−2.887,10; 74/20/106); runNets ausente por default | ✅ |

**Evidência além do suite:** todos os números deste relatório vêm de
execuções determinísticas reproduzíveis (seeds fixados) e de cálculos
independentes (tabela t, hand-checks, bootstrap separado). Um suite verde
sozinho não bastaria — por isso os hand-checks estão escritos nos testes.

## 10. Limitações e recomendações

1. **IC t é assintótico** — em n=1000 validado contra bootstrap (diferença
   $14 na borda); em n < 30 usar bootstrap (já disponível em `statistics.ts`).
2. **Referência de convergência é ela mesma ruidosa** (±$72 em N=8000) —
   critérios de estabilidade pontual finos são inatingíveis sem N ~ 10⁵;
   usamos igualdade de médias + largura de IC, e dizemos isso.
3. **CRN exige `per_run`** (muda caminhos) — nunca em goldens; comparações
   críticas do relatório usam Welch (independente) e conferem com o pareado.
4. **Multi-seed K=5 não captura caudas de seeds "ruins"** (range em K=10 é
   maior) — para decisões de beira, K=10.
5. **Não há otimização de performance** — se um dia K·N > 10⁵, o caminho é
   streaming + sub-seeds paralelizáveis (design já permite: seeds são
   independentes).
6. **R3 (próxima fronteira, não iniciado):** proveniência de cenários /
   auditoria das premissas de win rate e distribuições — os números do R2
   mostram QUAL a incerteza; o R3 precisa ajudar a julgar se as premissas que
   a produzem estão certas.

## 11. Inventário de mudanças

| Arquivo | Motivo |
|---|---|
| `src/utils/quant/statistics.ts` | **novo** — quantis, média/variância/SEM, t crítico, IC t, bootstrap, Welch, pareado (single source of truth) |
| `src/utils/quant/monteCarloAnalysis.ts` | **novo** — multi-seed, convergência, comparação de cenários |
| `src/utils/quant/monteCarlo.ts` | campos de incerteza/distribuição no aggregate; `runSeedStrategy` (CRN opcional); `collectRunNets` (default off) |
| `src/types/quant.ts` | novos campos documentados no `MonteCarloSummary` |
| `src/components/monteCarlo/displayModel.ts` | `uncertaintyDisclosure` (IC95·SEM·n·seed), P25/P75, P(>0) |
| `src/components/MonteCarloModule.tsx` | linha de incerteza no KPI, quartis, taxa positiva, prompt IA |
| `src/App.tsx` | payload IA: IC95, SEM, SD, distribuição completa, seed/estratégia |
| `tests/r2StatisticalInference.test.tsx` | **novo** — 14 validações (§9) |
| `README.md` | nota de incerteza na semântica das métricas |

**Não alterado:** econômico do R1 (goldens byte-exatos), `arbitrage.ts`,
presets, regras contratuais, `package-lock.json`, Cycle H, PR #19.

## 12. Bateria de regressão

`tsc` 0 · **`npm test` 226/226** (25 arquivos, +14 do R2) · inventory ·
`build` · `audit-data` (49 presets) · `audit-viability` · CI no push.
