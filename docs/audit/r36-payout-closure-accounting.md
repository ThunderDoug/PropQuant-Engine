# R3.6 · Contabilidade do encerramento causado pelo saque

**Escopo:** corrigir o caixa consolidado quando o débito do próprio saque leva a
conta ao piso de drawdown e o run termina. Nenhuma regra contratual (piso,
trava, ciclo de saque, tetos), probabilidade de 1º payout, intervalo de
confiança, validação de entrada, avaliação terminal ou pico intradiário foi
alterado. Relatório com números antes/depois:
`R3.6-payout-closure-accounting.md` (raiz do repositório).

---

## 1. Identidade única do caixa

Implementada em `src/utils/quant/cashIdentity.ts` — usada pelo Monte Carlo e
pelo replay diário, exibida por `payoutCash.ts`.

```
caixa líquido = recebimentos LÍQUIDOS de saques
              + reembolso de taxa recebido
              − taxas pagas (avaliação, ativação, resets)
              + P&L do hedge espelho (com o próprio sinal)
              − perda de TRADING cobrada no encerramento
```

| Termo | O que é | O que NÃO é |
| --- | --- | --- |
| Recebimento líquido | dinheiro que chega ao trader após split/tarifa | não é o débito bruto |
| Débito bruto | saída do equity de **trading** da conta da mesa | não entra no caixa do trader |
| Hedge espelho | P&L do leg de bolsa (segura a perda da mesa) | não é receita garantida |
| Perda de trading | buffer consumido pelo **mercado** no stop (`include_dd`) | não existe em `fee_only`, nem em encerramento por saque |

**Invariância do encerramento.** Encerrar não tem P&L próprio. Para os mesmos
eventos até o dia do saque:

```
caixa(saque que encerra) == caixa(saque que não encerra) == caixa do 1º payout
```

## 2. Causa raiz

`monteCarlo.ts` cobrava `activeDdLimit` em **todo** `Reprovado (Stop)` do modo
`include_dd`, inclusive no `post_payout_drawdown_breached`. Esse termo existe
para anular o ganho do hedge quando a **mesma** perda de buffer foi causada pelo
mercado. No encerramento pelo saque não houve perda: o lucro foi retirado
(débito bruto) e o trader recebeu o líquido; o P&L negativo do espelho é
exatamente o espelho desse lucro. Cobrar o drawdown ali lança uma perda sem
contraparte — no caminho reportado, **−$5.000** sobre eventos que valem
**−$501,20**.

O guarda existente (`isFeeOnly`) já revelava a regra: em `fee_only` o hedge não
segura a perda da mesa, então nada é cobrado. A condição estava incompleta —
faltava o encerramento por transferência.

## 3. Correção

`chargedTradingLossUsd({ isStop, payoutInducedClosure, feeOnlyHedge, drawdownLimitUsd })`:

```
isStop && !payoutInducedClosure && !feeOnlyHedge  → drawdownLimitUsd
caso contrário                                    → 0
```

- `monteCarlo.ts`: usa a identidade; `netAtFirstPayoutUsd` passa a ser o próprio
  caixa do dia (o saque só é booked em dia sem breach de trading).
- `daily.ts`: passa a usar a mesma identidade nos dois pontos (passo e
  desfecho). `payoutInducedClosure` é sempre `false` nesse motor — a rota
  elegível é terminal (`Aprovado para Saque`) e a rota sem cobertura exige
  ≥ $50 de sala acima do piso, logo não há encerramento por saque ali.
- Nada mais muda: `bookPayout`, `isClosedByPayout`, `computePhaseDrawdownFloor`,
  `peakAfterPayout`, classificação `closedByPayoutCount`, métricas de 1º payout
  e ICs ficam intactos.

## 4. Provas (tests/r36PayoutClosureAccounting.test.ts)

| Teste | O que fixa |
| --- | --- |
| R3.6-1 | identidade: −5.501,20 com cobrança vs −501,20 sem; hedge positivo; matriz da cobrança |
| R3.6-2 | fixture determinística do caminho reportado, reconciliação linha a linha e agregado |
| R3.6-3 | só o líquido entra no caixa; o bruto é débito de equity; equity não recebe o saque |
| R3.6-4 | stop de trading continua pagando exatamente o drawdown (contraste `include_dd` × `fee_only` = 5.000; no encerramento por saque = 0) |
| R3.6-5 | saque que não encerra não cobra nada e o run continua |
| R3.6-6 | hedge ligado/desligado/F = 0 e espelho positivo |
| R3.6-7 | equity $0,01 acima do piso continua; no piso e abaixo encerram sem cobrança |
| R3.6-8 | paridade diário × lifecycle × first_payout nos mesmos eventos; stop de trading −4.000 nos dois |

## 5. Limites conhecidos

- `contractualLifecycleEngine.ts` classifica o estado `post_payout_drawdown_breached`
  e **não** calcula caixa consolidado — não há o que corrigir ali; a paridade de
  classificação segue testada em `monteCarloPayoutClosure.test.ts`.
- Um encerramento por saque com espelho **positivo** não é alcançável com fator
  de hedge fixo (o saque exige lucro acumulado, então o espelho é ≤ 0). O sinal
  está coberto na identidade e nos casos sem hedge.
- Sob entradas padrão dos 60 presets, o encerramento por saque ocorreu **0 vezes
  em 6.000 runs** (censo R3.6): o headline publicado não mudou. O defeito é
  alcançável quando o saque retira todo o lucro acima do piso (ex.: buffer zero
  com 100% de retirada, pisos apertados).
