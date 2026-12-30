# R3.9 · Valuation limitado pelo horizonte (contas abertas)

**Escopo:** o Monte Carlo encerra cada run no stop **ou** no horizonte; a run que
chega viva ao horizonte tem conta **aberta** e passou a ser contada, divulgada e
avaliada em **zero terminal explícito**. Nenhuma regra de trading, saque,
probabilidade, contabilidade de caixa (R3.6), validação (R3.7) ou método de
intervalo (R3.8) mudou. Relatório com números: `R3.9-horizon-bounded-valuation.md`
(raiz).

---

## 1. Defeito do baseline (`f88920a`)

| Sintoma | O que era publicado |
| --- | --- |
| Conta aberta invisível | nada dizia quantos runs terminaram com a conta **aberta** no horizonte |
| Caixa × equity misturados | `avgEndingTradingEquityUsd` média sobre **todos** os runs: o equity da conta aberta entrava num número que o leitor trata como caixa |
| Headline lido como avaliação | `expectedNetUsd` publicado como "resultado", sem dizer que é **realizado até o horizonte** |
| Valor terminal implícito | nenhum campo declarava o que foi atribuído à conta que continua viva (e nada impedia que um modelo futuro entrasse em silêncio) |
| Resultado salvo | não havia como revisitar a fronteira num cenário gravado |

## 2. Rastreio da classificação

| Status terminal | Conta no horizonte | Caixa | Valor terminal |
| --- | --- | --- | --- |
| Falido (eval/funded) | encerrada pelo breach | realizado (saques − taxas + espelho) | n/a |
| `Jornada Concluída` (lifecycle) | **aberta** | só o realizado | **zero** |
| `Em Andamento` (first_payout) | **aberta** | nada realizado | **zero** |
| Encerrada por payout | encerrada pelo próprio saque | realizado | n/a |

Identidade preservada (e agora testada):

```
openAtHorizonCount   = completedAtHorizonCount + incompleteCount
openAtHorizonRatePct = round(openAtHorizonCount / numRuns * 100, 2)
```

## 3. Contrato publicado

`terminalAccountValueUsd = 0` **por construção**;
`terminalValueAssumption = 'none_zero_by_construction'`;
`realizedCashIsHorizonBounded = true`; `avgOpenAccountTradingEquityUsd` é
informativo e **nunca** somado ao caixa; `horizonValuationDisclosure` viaja com o
resultado. Nenhum modelo de liquidação, venda de conta ou continuação existe — e
uma opção inventada (`terminalValuationModel`) é ignorada, com resumo idêntico
(test T6).

## 4. Materialidade (varredura do catálogo)

| Configuração | Combinações com conta aberta | Caixa realizado médio | Equity aberto por run (não caixa) |
| --- | --- | --- | --- |
| padrão do app (`dd_max_meta_dias`, 200 runs, seed 7) | **7/180 (3,9 %)** · pior: `goat-funded-futures-daily-50k` 15 d, 11/200 (5,5 %) | $0,03 | $40,97 (pior caso $2 708,50) |
| risco baixo (`fixed_risk` ≈ 2 % do DD) | **180/180 (100 %)** · 15, 30 e 60 d | $0,00 | **$52 570,91** (pior: `lucid-trading-luciddirect-150k` 60 d, $152 426,20) |

Na segunda linha, todo o "resultado" publicado era `$0,00` — correto como caixa
realizado, enganoso como valor da jornada.

Fixture do relatório (FTMO 1-Step, regras `r9`, `Instant`, seed 7, 200 runs):

| Horizonte | Abertas | Taxa | Equity médio das abertas | Contribuição em `avgEndingTradingEquityUsd` | `expectedNetUsd` |
| --- | --- | --- | --- | --- | --- |
| 5 d | 29 | 14,5 % | $50 500,00 | $7 322,50 (15 %) | $0,00 |
| 10 d | 2 | 1,0 % | $51 000,00 | $510,00 | $0,00 |
| 20 d | 0 | 0 % | — | $0,00 | $6,30 |
| 20 d (risco fixo $400) | 146 | 73,0 % | $53 170,68 | **$38 814,60 de $52 314,60 (74 %)** | $1 666,67 |

## 5. Comparabilidade entre horizontes

A fronteira é dita em todo lugar onde o número aparece (KPI, tabela
estatística, card salvo), com o horizonte em dias e o denominador em runs. O
caixa realizado cresce com o horizonte ($0,00 → $1 666,67 → $4 385,16 na fixture
de risco fixo) enquanto o número de contas abertas cai (200 → 146 → 72): os dois
movimentos ficam visíveis em separado, então comparar `maxDays` diferentes é
declaradamente comparar **estimadores diferentes**, não o mesmo resultado.

## 6. Onde está ligado

`monteCarlo.ts` (contadores + resumo) · `types/quant.ts` (campos opcionais) ·
`savedScenarioEvidence.ts` (`buildKeyOutputs` só grava quando existe) ·
`displayModel.ts` (divulgação + "não registrado") · `MonteCarloModule.tsx`
(`data-testid="mc-horizon-valuation"`) · `statisticalReporting.ts` +
`StatisticalReportPanel` (linha `open_at_horizon` com Clopper–Pearson, média
renomeada para **REALIZADO**) · `PropFirmsModule.tsx`
(`abertas no horizonte: 146 (73.0%) · valor terminal $0,00`).

## 7. Provas (`tests/r39HorizonBoundedValuation.test.tsx`, 12 testes)

Invariantes (T1), pins 29/2/0 nos dois modos (T2), caixa não recebe equity (T3),
saque + conta aberta ao mesmo tempo (T4), **paridade de 16 linhas contra o
worktree de `f88920a`** (T5), valor terminal zero e modelo opcional inativo (T6),
reprodutibilidade por seed (T7), textos de UI e caminho legado (T8), relatório
estatístico e ausência de linha no legado (T9), render do módulo (T10),
`keyOutputs` sem invenção (T11), card de cenário salvo (T12).

## 8. Mudanças visíveis

- surge o bloco "Caixa REALIZADO até o horizonte" no KPI e a linha
  `open_at_horizon` na tabela estatística;
- a média passa a se chamar "Caixa líquido REALIZADO até o horizonte (média)";
- cenários salvos mostram `abertas no horizonte … valor terminal $0,00` — ou
  `não registrado` se foram gravados antes da R3.9;
- **nenhum** valor de trading, saque, probabilidade ou caixa mudou (tabela de
  paridade T5, 16 linhas idênticas).

## 9. Limites conhecidos

- Zero é **escolha de modelagem**, não medição: não existe mercado de liquidação
  nem modelo de continuação nos presets. Quem pretende seguir operando depois do
  horizonte está vendo um **limite inferior**, não o valor esperado — e é isso
  que a divulgação diz.
- O equity publicado é o *trading equity* ao fim do último dia simulado, não um
  valor de mercado da conta.
- `avgEndingTradingEquityUsd` continua sendo média sobre todos os runs; está
  rotulado como não-caixa, mas quebrá-lo por status terminal é tarefa futura.
- A varredura usa uma seed por combinação: dá ordem de grandeza, não intervalo.
  Os contadores por run são exatos dada a seed.
