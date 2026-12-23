# Funding Pips — Análise de Portfólio e Eficiência de Capital (Estágio G)

**Data:** 2026-12-21 · **Método:** motores reais (`portfolioSurvivalEngine.ts`
com amostragem conjunta de cenários; `runMonteCarloSimulation` CRN `per_run`).
Testes: `tests/fundingPipsEconomic.test.tsx` §portfólio.

## 1. Amostragem conjunta (nunca produto de marginais)

Teste determinístico (seed 20261221, 400 iterações): std-100k + pro-100k no mesmo
choque (`commonShockId`), cenários 50/50. Marginais ≈0,50; **falha conjunta ≈0,50**
(mesmo choque) e **não 0,25** (produto de independentes). O engine registra
`pairwiseFailures.jointFailureProbability` e probabilidades condicionais —
correlação capturada corretamente. Assertivas com tolerância de amostragem
(SE ≈ 0,025 com 400 iterações).

## 2. Standard × Pro no portfólio

Dois eixos conflitantes (CRN seed 99, 1.000 runs):

| Eixo | std-100k | pro-100k | leitura |
|---|---|---|---|
| Sobrevivência operacional | stopOut 96% | 67,9% | Pro sobrevive mais (DD 6% mas metas 6/6) |
| Consolidação de caixa | −7.341 | −13.526 | Pro piora o caixa do mirror-arbitrage (§E.8.5) |
| Outlay p95 | 24.314 | 43.441 | Pro exige ~1,8× de capital externo no pior caso |

**Conclusão:** os dois modelos não são substitutos. Num portfólio de
mirror-arbitrage o Standard domina em caixa; num portfólio orientado a
sobrevivência de avaliação o Pro domina. O ranking por lucro bruto seria
enganoso (proibido pelo termo de referência) — a decisão exige o objetivo
(caixa consolidado × taxa de passagem).

## 3. Tamanhos

std-25k + std-10k (teste): falhas são absorventes por conta e a sobrevivência
marginal é independente por conta dentro do mesmo firmante (`firmSurvival`
agrega `accountCount=2`, `allAccountsSurvivalProbability`). Tamanhos menores
reduzem outlay linearmente (F ~1,05 constante: (DD+fee)/DD ≈ constante pois fee/DD
≈ 0,04–0,06 por size) — eficiência de capital por dólar de fee é semelhante entre
sizes; o que muda é o custo absoluto de entrada.

## 4. Correlação e falhas simultâneas

- Choques comuns via `commonShockId` — falhas simultâneas contabilizadas
  conjuntamente (teste §1).
- **Aviso cross-firm:** proibir hedge/arbitragem é regra da Funding Pips (T&C
  §9b); não assumir que outras firmas do catálogo permitem as mesmas práticas.
  Portfólios mistos FP+X devem tratar o hedge externo como restrição de cada
  firmante individualmente (a UI já sinaliza `Incompatível` para FP).
- Concentração: 5 presets FP = 2 produtos (Std/Pro) × sizes; correlação entre
  eles é altíssima (mesmo contrato) — não há diversificação real dentro de FP;
  a diversificação relevante é cross-firm e foi avaliada nos motores
  `unifiedPortfolioSimulationEngine`/`pathDependentPortfolioMonteCarloEngine`
  já cobertos pelos testes de integração existentes (167–172 do suite).

## 5. Caixa e timing

- Fees entram no fluxo na compra (e no F do hedge); refund só no 4º reward (Std).
- Ciclo 14d (Std) / 7d (Pro) + mínimo 1% atrasam o primeiro caixa real.
- `externalCapitalRequirementEngine` (testes 65–69 do suite) trata os déficits
  de caixa via orçamento externo — alinhado ao p95 outlay do §2.

## 6. Limitações

- Amostragem conjunta usa cenários sintéticos do engine de sobrevivência, não
  dados históricos de correlação FP×X.
- O anti-monotonicidade §E.8.5 significa que maximizar taxa de passagem não
  maximiza caixa consolidado — recomendação não é dada como "melhor plano",
  apenas como trade-off documentado.

**Fim do Estágio G.**
