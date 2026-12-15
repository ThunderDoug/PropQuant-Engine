# R4 · Calibração Baseada em Evidência & Robustez do Modelo

> **Escopo:** transformar o motor de cenário rastreável (R3) em decisão de
> suporte quantitativo mais empíricamente fundamentada — investigando as
> premissas dominantes, modelando custos de execução onde defensável,
> completando evidência contratual e medindo a robustez das conclusões
> econômicas sob alternativas defensáveis.
>
> **Princípio reitor:** *evidência precede calibração. Nenhum parâmetro muda
> para ficar mais attrativo economicamente.*
>
> **Restrições declaradas:** commits apenas em `arena/e669dd13-propquant-engine`;
> **PR #19 permanece ABERTO (não mesclado)**; nenhum tag/release (`v1.0.0`
> proibido); sem brokers live; sem trades com dinheiro real; sem inventar dados
> de mercado ou contratuais; sem recalibração sem evidência suficiente; sem
> otimizar parâmetros para melhorar retorno esperado; definições econômicas R1
> e validação estatística R2 preservadas; proveniência/classificações R3
> preservadas; PropQuant-Engine separado de Options UI e MT5; **R5 não inicia
> automaticamente**.

---

## 1. Método de investigação

| Fonte consultada | Resultado |
|---|---|
| Obsidian (`Documentacao_Obsidian`) | Ausente no sandbox — sem notas externas |
| Instruções/skills do projeto | Roadmap Ciclo H + regras 1–5 + relatórios R1/R2/R3 relidos contra o código |
| GitHub | PR #19 **ABERTO** head `db51ca1` MERGEABLE 0 reviews; main `57dddf7`; branch limpa e sincronizada; CI verde antes do trabalho |
| Implementação R1/R2/R3 | `monteCarlo.ts`, `provenance.ts`, matriz R3 e os **6 configs de sensibilidade R3 rastreados ao código** (L332 rr · L342 hedgeDuringFunded · L343+L459 protectDoubleLoss · L373 funded92 clamp50–99 · L375 offset + L582 `worstDailyLoss` + L516 trailing intradiário — inércia de R:R/offset confirmada nas fontes) |
| Web (busca) | **Disponível** para pesquisa; fetch direto de sites de prop firms bloqueado por política → fontes primárias acessadas via resultados de busca com URL+data; nada foi inventado |

## 2. Achados de pesquisa e qualidade da evidência

### 2.1 Prioridade A — funded win rate (parâmetro dominante)

| Fonte | Escopo | Achado |
|---|---|---|
| **FundedNext, relatório de payout Fev/2026** (via [Tradeloggy, Set/2026](https://www.tradeloggy.com/blog/how-many-prop-firm-traders-actually-succeed)) | recipients de payout (13.712 saques, 10.346 contas, 8.340 traders, US$ 15,19 M) | **win rate por trade** mediano **50,0% CFD / 63,0% futuros**; 41% dos CFDs pagos < 50%; **R:R mediano 1,49**; profit factor 1,47/1,66; **82,1% CFD / 67,4% futuros com ≥ 1 semana perdedora**; mediana 28/9 dias funding→1º pedido |
| **Topstep, divulgação oficial 2025** (via [Thortradecopier, Out/2026](https://thortradecopier.com/blog/prop-firm-challenge-pass-rate)) | Combines e participantes | 16.8% dos Combines concluídos → Funded; 51.8% dos participantes alcancam funded; **33.3% dos funded recebem payout**; 0,71% Express→Live |
| **FTMO (entrevista do CEO no site oficial)** | desafio | **8–10% passam** |
| **FPFX Tech (Finance Magnates, Set/2024)** | 300 mil contas / 100 mil traders / 10 firms | 14% passam; **~45% dos funded pagam** (7% de todos); payout médio 4% do plano; gasto médio US$ 800/3 tentativas; vida média da conta funded "~22 dias" (off-camera — fraco) |
| **Swiset ~10 mil traders** (via FundingPips, Nov/2026) | 1-fase / 2-fase | 20,3% / 11,8% funded |
| **Futures: Topstep 33,3% · Tradeify 28,5% · MFF 39,2%** (Out/2026) | funded → ≥1 payout | **variação firm-level de 28,5% a 45%** |

**Bounding do `fundedWinRate = 92%` (o parâmetro é P(dia vencedor) funded — Bernoulli DIÁRIO; as fontes publicam win rate POR TRADE):**

1. **Lente das semanas perdedoras:** 82,1% dos recipients CFD têm ≥1 semana perdedora em ~28+ dias. Sob modelo iid-dia, isso implica **p_dia ≈ 0,85–0,96** conforme a janela (4 vs 8 semanas) — **abrange 0,92**.
2. **Lente por-trade:** mediana 50% com R:R 1,49 a 2–4 trades/dia ⇒ **p_dia ≈ 0,44–0,69** — muito abaixo de 0,92; mas com frequência alta (≥20–50 trades/dia) a mesma distribuição converge a **p_dia → 0,9+** — o parâmetro é **não identificável** sem a frequência de trades.
3. **Lente de conversão:** o modelo (lucid base) produz payout 45,4% vs observado 28,5–45% entre firms — no topo da faixa observada.

**Decisão (Categoria 2 — evidência incompleta):** **preservar 92%**, mantido
`unverified`/ilustrativo; **nenhuma calibração**. Evidência R4 gravada nas
`limitations` do registro. Dataset necessário: **resultados diários de contas
funded reais por firmante/plano** (ou (trades/dia × win rate por trade) para
mapear para P(dia)). A variação firm-level (28,5–45% payout) é argumento
estrutural de que o default **global** 92% é fraco por construção.

### 2.2 Prioridade B — demais premissas de mercado

| Premissa | Significado econômico | Dados necessários | Fontes possíveis | Identificável? | Decisão |
|---|---|---|---|---|---|
| Win rate 58% (avaliação) | P(dia vencedor) na fase de avaliação | trades diários de avaliação por firmante | relatórios de firms; nenhum publica P(dia) | **Não** | Cat 3 — ilustrativo preservado; dataset anotado |
| R:R 0,75 | TP/SL diário no sizing (não é R:R por trade) | TP/SL reais por conta | FundedNext publica R:R **por trade** (1,49) — semântica diferente; **inerte no modo padrão** (R3 §7.2) | **Não** (semântica divergente) | Cat 3 — preservado; nota R4 no registro |
| Custos = 0 | execução idealizada do espelho | custos por contrato/dia | **faixas publicadas** (Seção 3) | **Parcialmente** (faixas, não o nosso hedge) | **Cat 1 → bandas explícitas modeladas (Seção 3)** |
| Bernoulli diário | estrutura do modelo | validação contra distribuições reais | literatura de day trading (ex.: Chague et al. — maioria perde; Barber/Odean) | estrutural | Cat 3 — estrutura mantida e rotulada (R3) |
| p = 0,52/0,28/0,14 | probabilidades de cenário conjunta do portfólio | frequência de regimes ou elicitação documentada | nenhuma fonte para estes estados exatos | **Não** | Cat 3 — hipotético rotulado; sensibilidade Seção 6 |
| `hedgeDuringFunded` ON | espelho ativo na funded | prática real de hedging em funded | nenhuma fonte pública | **Não** | Cat 3 estrutural — robustez Seção 5 (ΔE +861…+1.145) |
| `protectDoubleLoss` ON | F dinâmico de cobertura | — (decisão de modelo R1, testada B-06) | repo (artefato) | **Sim (design)** | `verified` (design) preservado; custo +US$ 431 medido (R3/R4) |

**Nenhum parâmetro de mercado foi recalibrado.** Nada mudou de valor.

### 2.3 Prioridade C — custos de execução (Categoria 1 para as faixas)

Evidência publicada (2026):

| Componente | Faixa publicada | Fonte |
|---|---|---|
| Tick values CME | NQ US$ 5,00 · MNQ US$ 0,50 · ES US$ 12,50 | especificações CME (Out/2026, via WeCore) |
| Round-turn retail ES/NQ | US$ 3,30–5,30 | estimativas broker desconto 2026 (Damn Prop Firms) |
| Round-turn MES/MNQ | US$ 0,60–1,10 | idem |
| Contas funded (comissionado) | MNQ US$ 1,00 (Lucid) / 1,04 (Apex) / 1,22 (Topstep); NQ 3,50/3,10/3,78 | [Way of the Trader, Nov/2026](https://wayofthetrader.com/education/futures/mnq-commission-futures-trading-fees) |
| Slippage conservador | 1 tick por lado em contrato líquido na sessão principal | consenso prático documentado (WeCore/YMI) |
| All-in "teto" | US$ 5,00 RT padrão / 0,50 micro (FundYourEdge) | página de taxas da corretora |

**Avaliação do modelo:** um modelo **simples, transparente, em USD/dia** é
suficiente — o motor tem resolução diária; um modelo por contrato exigiria
tamanho de posição e tick data ausentes do modelo (complexidade não
justificada). **Cenários explícitos (NUNCA medições do nosso hedge):**

| Banda | USD/dia | Derivação |
|---|---:|---|
| Idealizado (default) | **0** | comportamento legado — bit-idêntico (goldens intactos) |
| MNQ | **2** | RT taxas 0,60–1,10 + slippage 1 tick/lado (1,00) ≈ 1,60–2,10 |
| NQ | **15** | RT taxas 3,30–5,30 + slippage 1 tick/lado (10,00) ≈ 13,30–15,30 |
| Stress | **30** | NQ intradiário: 2 RT (taxas ~10,6) + slippage ~20 |

Implementado como `executionCostPerDayUsd` (default 0), aplicado **apenas em
dias com posição de hedge ativo** (avaliação sempre; funded quando
`hedgeDuringFunded`; inerte em `fee_only`). UI com rótulo de cenário;
entrada no registro R4.

## 3. Resultado econômico dos custos (lucid, N=1000, seed 424242)

| Custo/dia | E (US$) | ΔE | P(neg) | P(payout) | Horizon | Outlay médio |
|---:|---:|---:|---:|---:|---:|---:|
| 0 | −2.705,36 | — | 59,8% | 45,4% | 30,7% | 4.075,22 |
| 2 | −2.749,62 | −44,26 | 59,8% | 45,4% | 30,7% | 4.114,61 |
| 15 | −3.037,30 | −331,94 | 59,8% | 45,4% | 30,7% | 4.375,34 |
| 30 | −3.369,23 | −663,87 | 59,8% | 45,4% | 30,7% | 4.681,19 |

**Leituras:**
1. **Efeito linear** (Δ30 = 2·Δ15 exato) — o custo cai direto do líquido.
2. **P(neg)/payout/horizonte inalterados:** com `protectDoubleLoss` ON, o F
   dinâmico reage a menor `brokerCum` e auto-financia o custo nos dias de
   perda — propriedade do modelo documentada (o custo aparece inteiro em E e
   no outlay, não nas taxas de evento).
3. **Outlay sobe +US$ 39/300/606** — capital necessário cresce com o custo.
4. Sem espelho no funded, o custo cai para ~US$ 15 (só dias de avaliação);
   em `fee_only` é **inerte**. `protectOFF`: −2.605,83 @15 (Δ idêntico).

**Impacto econômico de custos realistas (resposta §14.4):** E cai
US$ 44–664 nas bandas públicas — **moderado vs. estrutural** (win rate
funded move E em milhares); nenhuma conclusão qualitativa inverte (Seção 5).

## 4. Prioridade D — completude de evidência contratual

| Métrica | R3 | R4 |
|---|---:|---:|
| Campos com `sourceUrl` **por campo** | 4 | **14** |
| Presets sem `sourceUrls` | 41/49 | **38/49** |
| Campos `verified` sem fonte | 823 | **759** |

- **Mecanismo nível-campo:** `ContractualValue.sourceUrl` (schema já
  existente) agora é **capturado pelo walker** e reportado pelo audit
  (coluna "URLs por campo").
- **Campos preenchidos (evidência desta auditoria/projetos anteriores):**
  - FundedNext Flex 50K/25K → `helpfutures.fundednext.com/en/articles/17229848`
    (buffer ausente, base `profit`, mínimo US$ 250, cap 50%, ciclo 5 dias)
    + `sourceUrls` do preset;
  - FXIFY Expert 50K → `intercom.help/fxify-futures/en/articles/10236063`
    (buffer zone US$ 1.000, política de payout: 60% 1º saque, ciclo 14 dias)
    + `sourceUrls` do preset.
- **FXIFY tiers 60/70/80/90/100% (§6):** múltiplas fontes secundárias
  (TradersPost Set/2026; propfirmsfinder Abr/2026; futurespropfirms Out/2026)
  confirmam a escada de 5 níveis citando o help center oficial; a página
  oficial de marketing confirma "up to 100%" e splits 80/90. **MAS** review
  Nov/2026 (FundingCodes) relata mudança de planos/rebrand (90% em todo plano,
  anúncio Out/22/2026) → **conflito não resolvido** → **base segue
  `unverified`**; escada exige verificação direta no help center (host
  bloqueado). Marketing × FAQ × binding: exemplo documentado — split
  exibido em marketing pode entregar 60% no 1º saque (duas multiplicadores).
- **Históricos:** 0 em presets vigentes (nunca misturados).
- **Fila restante:** 38 presets (lista no `--matrix`).

## 5. Robustez das conclusões econômicas (§8)

Base: lucid, N=1000, seed 424242, lifecycle, F=1,124 (exceto onde indicado).

### 5.1 Funded win rate — curva U (achado novo)

| funded WR | E | P(neg) | P(payout) | Horizon | Outlay |
|---:|---:|---:|---:|---:|---:|
| 80 | **−1.874,45** | 59,0 | 14,1 | 0,8 | 2.960 |
| 85 | −2.380,47 | 59,2 | 25,5 | 5,3 | 3.402 |
| 90 | −2.665,42 | 57,7 | 38,8 | 19,4 | 3.803 |
| **92** | **−2.705,36** | 59,8 | 45,4 | 30,7 | 4.075 |
| 95 | −2.101,39 | 54,7 | 49,0 | 42,5 | 3.808 |
| 99 | **−1.040,68** | 58,5 | 58,2 | 58,0 | 4.040 |

**A curva é U:** o pior E está em 90–92 (vida média suficiente para sangrar
sem vitórias suficientes); WR baixo morre cedo (perda limitada); WR alto paga.
A leitura R3 ("+1.665 até 99") é uma fatia — **a integral é não monotônica**.
Isso **enfraquece ainda mais** o status do default: não só não calibrado, como
a resposta do modelo a ele é estruturalmente instável na região do default.

### 5.2 Interações custo × políticas

| Config | E |
|---|---:|
| protectOFF, custo 0 | −2.273.89 (proteção custa +431 — R3) |
| protectOFF, custo 15 | −2.605,83 (Δcusto idêntico −331,94) |
| hedgeOFF, custo 0 / 15 | −1.560,58 / −1.575,58 (Δ −15 = só avaliação) |
| fee_only, custo 15 | inerte (≡ custo 0) |

### 5.3 Custos de avaliação/reset e split (±50%)

| Fee eval | E | | Split | E |
|---:|---:|---|---:|---:|
| 49 | −2.594,10 | | 80% | −2.901,98 |
| 98 | −2.705,36 | | 90% | −2.705,36 |
| 147 | −2.816,75 | | 100% | −2.532,52 |

Sensibilidade **moderada e linear** (±US$ 111 por ±US$ 50 de fee; ±~180 por
±10 p.p. de split) — secundária frente a win rates.

### 5.4 Anti-monotonicidade wr→E sob custos (nunca fazer desaparecer)

| Custo | E(wr=30) | E(wr=80) | Sinal negativo preservado |
|---:|---:|---:|---|
| 0 | −1.167,37 | −3.716,00 | **SIM** (lacuna 2.549) |
| 15 | −1.333,20 | −4.152,74 | **SIM** (lacuna 2.819) |
| 30 | −1.499,02 | −4.589,48 | **SIM** (lacuna 3.090) |

A lacuna **amplia** com custos. Junto com as 6 configs do R3, a relação
negativa **persiste em 8 configurações distintas** testadas (base/funded99/
hedgeOFF/protectOFF/R:R1,5/offset200 + custo15 + custo30), com
significância estatística estabelecida no R2.

### 5.5 Multi-seed K=3 (seeds 424242/43/44, N=1000)

| Δ | seed42 | seed43 | seed44 | Direção |
|---|---:|---:|---:|---|
| custo15 − custo0 | −331,94 | −298,58 | −310,26 | estável (−) |
| funded85 − funded92 | +324,89 | +327,72 | +145,97 | estável (+) — U-shape |
| hedgeOFF − hedgeON | +1.144,78 | +860,95 | +937,65 | estável (+) |

### 5.6 Matriz de cenários do portfólio (dependência)

Fixture (1 conta; V = {+350, +40, −500}); EV = Σ p·V é **exato e linear**:

| p (s1/s2/s3) | EV exato | Frequência amostrada (5k, seed 424242) |
|---|---:|---|
| 0,52/0,28/0,20 (base) | **+93,20** | 0,533/0,274/0,193 |
| 0,70/0,20/0,10 | **+203,00** | 0,709/0,197/0,094 |
| 0,30/0,40/0,30 | **−29,00** | 0,298/0,411/0,291 |

Swing de **US$ 232** na EV com mudanças plausíveis de p — a escolha de p
domina o resultado do portfólio; sem evidência empírica, **Cat 3**.

### 5.7 Prioridade E — dependência: veredito

- O "0,52/0,28/0,14" **não é uma matriz de correlação** — é um vetor de
  probabilidade de estados mutuamente exclusivos; **correlação real entre
  contas não é modelada** (gap `sim.crossAccountCorrelation` = `missing`, R3).
- Literatura: correlação entre estratégias **temporalmente variável** (≈1–25%
  entre estratégias distintas; ex.: reversal noturno×intraday ~25% em
  Kosowski/Unigestion; carry×momento baixa em Grant 2014) e **dependência em
  cauda** em crises (fluxos de hedging/Gamma, Gao et al. 2021) — coeficiente
  constante **não captura** o relevante.
- **Suficiente?** Para o uso atual (cenários rotulados do portfólio): **não
  para conclusões de dependência** — suficiente apenas como hipótese
  explícita. Manter rotulado; calibração exige série de retornos entre contas.

## 6. Decisões por categoria (§9)

| Categoria | Parâmetros |
|---|---|
| **1 — evidência disponível → implementado** | Modelo de custo em USD/dia (faixas publicadas; cenários rotulados); URLs por campo nos presets com evidência oficial; mecanismo walker+audit nível-campo |
| **2 — evidência incompleta → pesquisa/documentação, default intacto** | fundedWinRate 92% (bounding + dataset exigido documentado); R:R (semântica divergente); FXIFY tiers (conflito fontes) |
| **3 — evidência indisponível → ilustrativo/assumido preservado** | win rate 58%; p 0,52/0,28/0,14; Bernoulli; hedgeDuringFunded; custos de hedge = 0 como default (bandas são cenários); correlação entre contas; reset |

**Zero recalibrações. Zero valores alterados.**

## 7. Metodologia de calibração (para quando a evidência chegar)

1. **fundedWinRate por firmante/plano:** coleta de resultados DIÁRIOS de
   contas funded (não por trade); separar sobreviventes de pagantes; reportar
   IC por plano; substituir `?? 92` por mapa por plano com fallback
   explicitamente ilustrativo; nunca misturar avaliação com funded.
2. **Win rate de avaliação:** idem na fase de avaliação; nunca assumir
   intercambiabilidade (explícito no §3 do prompt).
3. **Custos:** calibrar a banda com extratos reais do hedge (fills por dia);
   modelo por contrato só se o motor ganhar resolução intradiária.
4. **p do portfólio:** elicitação documentada ou frequência histórica dos
   estados; validar com a linearidade já implementada.
5. Critério de "calibrated": apenas com `calibration.{method,dataset,
   sampleSize}` + fonte (regra R3) — e ainda assim **não** vira `verified`.

## 8. Validação independente (§10) — `tests/r4CalibrationRobustness.test.ts`, 14 testes

| Item §10 | Teste |
|---|---|
| 1 Metodologia funded win rate | T1 (preservação + clamp + bounding documentado) |
| 2 Parâmetros de trading | T2 (58/0,75/p intactos; zero `calibrated`) |
| 3 Custos de execução | T3 (bit-idêntico@0, monótono, linear, fee_only inerte, negativo→0) |
| 4 Completude contratual | T4 (audit limpo) |
| 5 Referências por campo | T5 (flex + fxify + walker) |
| 6 Correlação | T6 (valor/status + nota R4) |
| 7 Reprodutibilidade | T7 (pins: −2705,36 / −1874,45 / −1040,68 / −1333,20 / −4152,74) + T13 (EV 93,20/203,00/−29,00) |
| 8 Multi-seed | T8 (K=3, direções estáveis) |
| 9 Proveniência | T9 (registro `r4-2026-12-10`, validação limpa, roundtrip) |
| 10 Economia R1 | T10 (E = média incondicional de runNets; lifecycle sem censura) |
| 11 Estatísticas R2 | T11 (SEM/IC/estratégia de seed com custo>0) |
| 12 Fail-closed | T12 (`ContractIncompleteError` mesmo com custo) |

**Bateria:** `tsc` = 0 · **253/253 testes** (239 + 14) · inventário 27
arquivos · `build` OK · `audit-data`/`audit-viability` OK ·
`audit-provenance` **OK (registro r4-2026-12-10)** · CI executado no push.

## 9. Limitações

1. Fetch direto de sites de prop firms **bloqueado** (política) — fontes
   primárias via busca com URL+data; verificação final da escada FXIFY e da
   rebrand/report Nov/2026 pendente de acesso manual.
2. Bounding do funded win rate usa **modelos iid-dia** — o mundo tem
   clustering; por isso é bounding, não estimativa.
3. Cenários de custo são **bandas derivadas de faixas públicas**, não
   medições do nosso espelho (que não existe em produção).
4. Robustez executada em **um firmante** (lucid) para as grid; multi-seed K=3
   (K pequeno — direção estável, magnitudes com ruído de seed).
5. U-shape do fundedWR é propriedade **deste** modelo (transições
   payout/stop/outlay) — não é afirmação sobre o mundo real.
6. Correlação entre contas segue **não modelada** (gap R3 preservado).

## 10. Inventário de mudanças

| Arquivo | Mudança |
|---|---|
| `src/utils/quant/monteCarlo.ts` | `executionCostPerDayUsd` (default 0, gate dias ativos/≠fee_only) + eco no summary |
| `src/types/quant.ts` | `MonteCarloSummary.executionCostPerDayUsd` |
| `src/components/MonteCarloModule.tsx` | controle de cenário (0/2/15/30) com rótulo honesto + opção nas runs |
| `src/App.tsx` | payload IA `custoExecucaoDiarioUsd` |
| `src/utils/quant/provenance.ts` | registro `r4-2026-12-10`; notas R4 em5 entradas (valores inalterados); walker captura `sourceUrl`; nota de lacuna mantida para presets com fonte |
| `scripts/audit-provenance.ts` | métrica + coluna "URLs por campo" |
| `src/data/propFirms2026.ts` | +10 `sourceUrl` de campo e +3 `sourceUrls` de preset (flex×2, fxify) — **valores/status intocados** |
| `tests/r4CalibrationRobustness.test.ts` | 14 testes §10 |

**Nenhuma dependência nova. Nenhum dado contratual inventado. Nenhum default
silenciosamente alterado. R1/R2/R3 preservados (253/253).**
