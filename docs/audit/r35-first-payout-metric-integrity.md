> **Historical / superseded:** this report documents the parallel R3.5 implementation. The integrated branch uses the later authorized-branch contract in `docs/audit/r35-first-payout-receipt-correction.md` (including its explicit `terminal_only` versus `all_runs` population label). Use that report as the current specification.

# R3.5 · Integridade da métrica de 1º payout (Monte Carlo)

**Escopo:** correção do modo `journeyMode: 'first_payout'` para que probabilidade
reportada, contagem de sucessos, ledger de payouts e líquido esperado descrevam
a mesma população. Nenhuma regra contratual, premissa de preset, contabilidade
de fechamento (B-2/F-2), intervalo de confiança, validação de entrada, avaliação
terminal ou modelagem de pico intradiário foi alterada.

**Baseline:** `b33960b5af4b6810969a8f1b7c7548ed8dc308d3` (tip de
`arena/44f79cb6-propquant-engine`, sem commits posteriores naquele branch).
Relatório completo com números antes/depois: `R3.5-first-payout-metric-integrity.md`
(raiz do repositório).

---

## 1. Contrato único do 1º payout

| Conceito | Definição no motor |
| --- | --- |
| **Elegibilidade contratual** (`isContractuallyEligible`) | dias lucrativos, alvo, janela de ciclo e teto cumpridos. **Não é recebimento** e **não é sucesso**. |
| **Elegibilidade de payout** (`isEligible`) | contratualmente elegível **e** sem bloqueios (cobertura de hedge+taxas quando o gate está ligado, mínimo de saque, consistência etc.). Ainda não é recebimento. |
| **Recebimento (receipt)** | evento booked no ledger: `payouts[]` do run — debita a conta da mesa (`grossAccountDebitUsd`), credita o trader (`netReceiptUsd`). |
| **Sucesso do 1º payout** | `payoutsCount > 0` ⇔ `payouts.length > 0`. **Só o receipt conta.** |
| **Censurado** | `Em Andamento` no horizonte **sem** payout (não é sucesso, permanece na população). |
| **Terminal** | `Reprovado (Stop)`, `Aprovado para Saque` (`first_payout`) ou `Jornada Concluída` (`lifecycle`, horizonte). |

**Regra de terminação (first_payout):** o run encerra no **primeiro receipt**,
qualquer que tenha sido a rota de aprovação — elegibilidade contratual **ou**
payout sem cobertura permitido por `allowsUncoveredPayout`. Um sucesso em
`first_payout` tem, portanto, **exatamente 1 payout** e o receipt cai no último
dia do run.

**Denominador:** `numRuns`. Taxa de sucesso, média, mediana, percentis,
min/max, histograma, curva diária e IC95 usam **todos os runs**; censurados
entram pelo líquido interim do horizonte (`statPopulation: 'all_runs'`). Em
`lifecycle` nada muda: a população continua sendo os runs terminais
(`statPopulation: 'terminal_only'`, política B-14), e todo run termina por
construção.

## 2. Causa raiz (baseline)

1. `runMonteCarloSimulation` bookava o payout da rota sem cobertura
   (`allowsUncoveredPayout`) e **reiniciava o ciclo** mesmo em `first_payout`:
   o run seguia vivo, recebia de novo (113 runs com ≥2 payouts em 300) e
   terminava como stop censurado — nunca como `Aprovado para Saque`.
2. `aggregateMonteCarloRuns` contava sucesso por **status terminal**
   (`status === 'Aprovado para Saque'`) em `first_payout`, então todo receipt
   dessa rota era invisível: 8 sucessos reportados contra 131 caminhos com
   receipt no ledger (seed 424242, 300 runs).
3. A média/percentis/IC eram calculados sobre os runs terminais (250 de 300),
   população **diferente** da do denominador da taxa (300) — média condicional
   apresentada como resultado do modo.

## 3. Correção

- Motor: helper `terminateAtFirstPayout()` aplicado às **duas** rotas de
  aprovação em `first_payout` (receipt ⇒ `Aprovado para Saque`,
  `terminalReason = 'first_payout_approved'`). `lifecycle` intacto.
- Agregação: `payoutCount` passa a contar **eventos** (runs com ≥1 receipt) em
  `first_payout`; a população estatística passa a ser todos os runs
  (`statPopulation: 'all_runs'`).
- Tipos, KPI (`displayModel`) e texto da UI (`MonteCarloModule`) declaram o novo
  contrato; nenhum número é exibido sem dizer qual população ele descreve.

## 4. Reconciliação (invariantes testados)

Verificado por `tests/r35FirstPayoutMetricIntegrity.test.ts` em todas as
execuções de teste:

```
payoutCount        = #{runs : payouts.length > 0}
payoutSuccessRate  = round(100 · payoutCount / numRuns, 2)
statSampleSize     = numRuns ; statPopulation = 'all_runs'
expectedNetUsd     = round(mean(runNets de TODOS os runs), 2)
avgPayoutNetUsd    = round(mean(runNets dos runs com receipt), 2)
payoutCount + stopInEval + stopInFunded + incompleteCount = numRuns
∀ run com receipt: payouts.length = 1, status = 'Aprovado para Saque',
                   terminalReason = 'first_payout_approved',
                   payouts[0].day = último dia do run ≤ horizonDays
```

## 5. Testes

12 casos novos (`zero payouts`, `exatamente 1`, `múltiplos ciclos elegíveis com
1 receipt via CRN`, `gate de cobertura`, `stop antes do payout`, `todos
terminais`, `misto terminal/censurado`, `payout no último dia`, `matriz de
reconciliação`, `lifecycle congelado`). Suíte completa: **781/781**. Detalhes e
tabelas antes/depois no relatório R3.5.

## 6. Fora de escopo (não alterado)

- `src/utils/quant/daily.ts` (replay determinístico de 1 caminho) mantém a rota
  sem cobertura como saque **intermediário** por desenho declarado no próprio
  arquivo; não produz resumo de MC nem métrica de sucesso.
- Contabilidade de fechamento por payout (B-2/F-2), IC95 Wald/Student-t,
  validação de entradas, avaliação terminal de conta aberta, pico intradiário,
  premissas de preset e regras contratuais: inalterados.
