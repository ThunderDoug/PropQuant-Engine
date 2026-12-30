# R3.10 · Pico intradiário sintético e custo de `formatUsd` na elegibilidade

**Escopo:** (A) o pico intradiário `round(TP × U(0,25; 0,85))` que sobe o piso
trailing das contas `trailing_intraday` passa a ser **premissa declarada** no
resultado, na tela e no cenário salvo — sem ser removido e sem ser "melhorado";
(B) a construção de `Intl.NumberFormat` sai do laço de elegibilidade de saque,
com paridade de string e de decisão provada. TP/SL, taxa de acerto, risco, regras
de saque, intervalos (R3.8), contabilidade de fechamento (R3.6) e valoração no
horizonte (R3.9) **não** mudaram. Relatório com números:
`R3.10-intraday-peak-and-eligibility-performance.md` (raiz).

---

## A. Pico intradiário

### A1. Defeito do baseline

| Sintoma | O que existia |
| --- | --- |
| Fórmula embutida | `Math.round(tpUsd * (0.25 + rand() * 0.6))` no meio do laço da jornada, sem nome e sem limites declarados |
| Caixa-preta no resultado | nada em `MonteCarloSummary` dizia que o piso daquelas mesas subiu por um pico **sorteado** |
| Sem distinção observado × sintético | a simulação diária recebe o pico do dataset (observado) e o MC sorteia — os dois apareciam iguais |
| Sorteio inútil confundido com premissa | o ramo `trailing_eod` também sorteia `TP × U(0,05; 0,20)` e esse valor **nunca** entra no piso (resíduo de PRNG) |

### A2. Contrato publicado

- `src/utils/quant/intradayPeak.ts` é a fonte única: `SYNTHETIC_INTRADAY_PEAK`
  (0,25 / 0,85 / média 0,55 / base = TP), `syntheticIntradayPeakOffsetUsd`,
  `isIntradayDrawdownMethodology`, `IntradayPeakSource`,
  `SYNTHETIC_INTRADAY_PEAK_DISCLOSURE` e `INTRADAY_PEAK_OBSERVED_NOTE`.
- O resumo publica `intradayPeakSource` (`'synthetic_uniform_of_tp'` |
  `'not_applicable'`), `syntheticIntradayPeakDays`,
  `avgSyntheticIntradayPeakOffsetUsd` e `intradayPeakModelDisclosure`.
- A contagem cobre **só os dias em que o pico entra no piso** (o resíduo do ramo
  EOD não conta). `FIELDS` opcionais ⇒ resultados antigos mostram
  "não registrado".
- Distribuição inalterada; o sorteio do ramo EOD mantido para não deslocar o
  PRNG.

### A3. Mesas afetadas e magnitude

6 presets têm drawdown intradiário: `apex-50k` (avaliação+funded),
`elite-trader-1step-50k` (avaliação), `mffu-rapid-intraday-50k`,
`goat-funded-futures-daily-50k`, `tpt-test-pro-50k`, `tpt-test-pro-25k`
(funded). Experimento controlado (pico forçado a 0 **preservando** o fluxo do
PRNG, 500 runs, seed 7, risco fixo $400, 60 d):

| Mesa | Payout % | Stop % | Caixa realizado |
| --- | --- | --- | --- |
| goat | 76,8 → 78,0 (+1,2 pp) | 36,4 → 34,6 | +$15,34 |
| mffu | 76,2 → 79,8 (+3,6 pp) | 33,4 → 26,8 (**−6,6 pp**) | **+$366,77 (+7,3 %)** |
| tpt-50k | 78,2 → 83,2 (**+5,0 pp**) | 73,6 → 72,8 | −$9,22 |
| tpt-25k | 69,0 → 72,8 (+3,8 pp) | 99,6 → 99,2 | +$57,16 |

A direção **não é universal** (o pico sobe o piso *e* limita a perda do dia à
distância até ele): em 8 células medidas, 7 elevam a probabilidade de saque e 1
reduz. Frequência: `apex-50k` 60 d usa o pico em 29 609 dias-runs de 500×60,
média $86,06 — é a regra diária da conta, não um evento raro.

### A4. Mecânica do piso (caminho observado, TP/SL fixos)

`elite-trader-1step-50k` ($50 000, DD $2 000): dia com P&L 0 e pico $600 →
piso **$48 600** (sem pico: $48 000). No dia seguinte, −$1 800 **viola** a conta
que sobreviveria sem o pico. Prova em T3.

### A5. Onde aparece

KPI do Monte Carlo (`mc-intraday-peak`), ressalva do relatório estatístico
(R3.8), card de cenário salvo (`pico intradiário: SINTÉTICO · N dias-runs ·
média $X (premissa, não observação)` / `não se aplica` / `não registrado`) e nota
na simulação diária dizendo que ali o pico é **observado**.

### A6. Limites

- não existe modelo intradiário do usuário; a premissa continua sendo premissa;
- o pico é sorteado **também em dia de perda** (medido a partir do equity de
  abertura) — plausível, não verificado;
- dias independentes, sem autocorrelação nem agrupamento de volatilidade;
- o resíduo de PRNG do ramo EOD permanece por reprodutibilidade.

## B. `formatUsd` no laço de elegibilidade

### B1. Medido antes

| Medida | Valor |
| --- | --- |
| `formatUsd` (constrói `Intl.NumberFormat` por chamada) | **30,06 µs** |
| Formatter reutilizado | 0,57 µs |
| Chamadas numa rodada MC 2 000×120 d | **290 336** |
| Tempo atribuível (290 336 × 30 µs) | **~8,7 s de ~10,2 s** |

### B2. Correção mínima

Só a **construção** foi içada para o módulo (`USD_FORMATTER`), mesma locale e
mesmos limites de casas. Sem memoização por valor, sem caminho rápido com outro
arredondamento, sem mudança de texto.

### B3. Depois

| Cenário | Antes | Depois |
| --- | --- | --- |
| `formatUsd` por chamada | 30,06 µs | 0,57 µs (−98,1 %) |
| MC 100×20 d | 34 ms | 17 ms |
| MC 500×60 d | 1 143 ms | 202 ms |
| MC 2 000×120 d | 10 241 ms | **837 ms (−91,8 %)** |
| `npm test` | ~267 s | ~59 s |

Resultados idênticos (payout, stop, E, mediana, equity, abertas), elegibilidade
idêntica nos limites (meta exata, 1 centavo abaixo, arredondamento de centavo) e
razões de bloqueio com o mesmo texto.

## C. Provas

- `tests/r310IntradayPeak.test.tsx` — 10 testes: distribuição (limites, média,
  um sorteio por dia), piso que sobe com o pico, mesa EOD sem premissa,
  paridade de 6 linhas contra `994ed50`, reprodutibilidade por seed, observado ×
  sintético, KPI/tela/card/relatório e caminho legado.
- `tests/r310EligibilityPerformance.test.ts` — 5 testes: paridade de string
  contra implementação sem cache, microbenchmark (razão ≥ 3×), MC
  pequeno/médio/grande pinado, limites de elegibilidade, texto das razões.
- Suíte completa: **845/845**.

## D. Verificação

`tsc --noEmit` limpo · `npm test` 845/845 · inventário `74 arquivos` ·
`npm run build` ok · `audit-data` sem achados · `audit-viability` e
`audit-provenance` limpos · CI `52407197257` **success** em `6222b6e`.

## E. Limites conhecidos

- `formatUsdJustified` e `formatProportionInterval` ainda constroem formatadores
  por chamada: são caminho de exibição (poucas linhas por render) e não foram
  "otimizados" sem medição.
- O benchmark mede **razão** entre duas formas da mesma função, não tempo
  absoluto — CI não é ambiente de referência.
- A premissa do pico continua sendo uma limitação de modelagem, agora visível;
  corrigi-la exigiria um modelo intradiário (dado observado), que o produto não
  tem.
