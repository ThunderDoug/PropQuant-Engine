# R3.8 · Confiabilidade estatística e intervalos de confiança

**Escopo:** toda saída estatística passa a declarar estimando, população,
denominador, n, nível e método — e a existir apenas quando há um intervalo
defensável. Premissas de trading, definições de probabilidade, contabilidade de
caixa (R3.6), validação de entrada (R3.7) e desfechos **não** mudaram.
Relatório com números: `R3.8-statistical-reliability-and-cis.md` (raiz).

---

## 1. Defeito do baseline

| Sintoma | O que era publicado |
| --- | --- |
| Sem IC em probabilidades | "43,3%" com n=300 e nada mais |
| Wald nos extremos | `p ± 1,96·√(p(1−p)/n)` → **`[0,0]`** com 0 sucessos e **`[1,1]`** com n sucessos (certeza falsa) |
| Cobertura real | sonda semeada: nominal 95%, Wald entrega **49,8%** em p=2%, n=30; **40,8%** em p=98%, n=30 |
| Precisão monetária | IC da média em **centavos** com semi-intervalo de milhares de dólares |
| Métricas sem dispersão | saques/jornada e dias até o desfecho exibidos como se tivessem IC |
| Portfólio | sobrevivência 100% publicada como IC `[1,1]` |

## 2. Contrato publicado

`src/utils/quant/statisticalReporting.ts`:

| Tipo de métrica | Intervalo | Por quê |
| --- | --- | --- |
| Probabilidade | **Clopper–Pearson exato** | definido em 0 e em n sucessos; nunca mais estreito que o nominal |
| Média monetária / contagem | **Student-t sobre a média amostral** | intervalo de média, nunca intervalo de proporção; recusa n < 2 |
| Sem dispersão no resumo | **sem IC, rotulado** | melhor dizer "sem IC" do que inventar precisão |

- Nível único e declarado: **95%** (`CONFIDENCE_LEVEL`).
- Wilson é exposto para comparação; **Wald só existe para documentar o defeito**
  (`waldInterval`, com teste de cobertura).
- Toda linha (`StatisticalRow`) carrega: `label`, `estimand`, `population`, `n`,
  `point`, `interval {lower, upper, level, method}` e, quando não há intervalo,
  `unsupportedReason`.
- `describeRow` produz uma linha única: ponto · IC · n · método.
- Precisão publicada é limitada pelo semi-intervalo
  (`precisionForHalfWidth`: ≥ $1.000 → centena, ≥ $100 → dezena, ≥ $1 → dólar,
  < $1 → centavos). Percentuais: 1 casa quando o intervalo permite; **0 casas
  com n < 100**.
- Nenhum intervalo é chamado de intervalo de predição — nem na UI, nem na
  documentação, nem nos textos da IA (`statisticalMethodDisclosure`).

## 3. Métricas auditadas

| Métrica | Estimando | População / denominador | Intervalo |
| --- | --- | --- | --- |
| 1º payout | P(≥1 recebimento) | todos os runs | exato |
| qualquer payout | P(run com ≥1 payout) | todos os runs (idêntico ao 1º em `first_payout` por construção) | exato |
| aprovação na avaliação | P(aprovar) | todos os runs | exato |
| stop | P(encerrar por regra) | todos os runs | exato |
| encerrado pelo próprio saque | P(encerrado por saque) | todos os runs, com fração entre os stops na funded | exato |
| jornada concluída | P(chegar ao horizonte sem stop) | todos os runs (`lifecycle`) | exato |
| < $0 / = $0 / > $0 | P(resultado) | população estatística divulgada | exato |
| caixa líquido médio | E[caixa de UMA jornada] | população estatística divulgada | Student-t |
| caixa no 1º payout | E[caixa \| ≥1 saque] | runs com ≥1 recebimento | **sem IC** (desvio condicional não é exposto) |
| saques por jornada | E[nº de payouts] | todos os runs | **sem IC** (variância das contagens não é exposta) |
| dias até o desfecho | E[dias] | população estatística | **sem IC** |
| portfólio: sobrevivência | P(sobreviver) | iterações do gerador conjunto | exato |
| portfólio: conta / mesa (todas, ≥1) | P(...) | iterações | exato |
| portfólio: períodos sobrevividos | E[períodos] | iterações | **sem IC** |

## 4. Regra explícita para caminhos mistos

`monteCarloPathAccounting(summary)`:

```
total = stops (avaliação + funded) + concluídos no horizonte + incompletos
```

- **Todos** os runs entram no denominador das probabilidades.
- A média e os percentis usam a população divulgada (`terminal_only` em
  `lifecycle`; `all_runs` em `first_payout`, com censurados pelo valor
  interim).
- Caminhos **inválidos** não existem: R3.7 bloqueia a simulação inteira.
- Se as contagens não fecharem com o total, o relatório emite uma ressalva
  explícita em vez de publicar IC.

Limitações declaradas junto aos números: (a) os intervalos são incerteza
amostral do simulador, **não** predição; (b) runs de `shared_stream` vêm de um
único PRNG — independentes sob a hipótese de gerador válido, `per_run` torna a
independência explícita; (c) o IC de média supõe simetria aproximada (bootstrap
percentil disponível para caudas pesadas); (d) no portfólio, contas dentro de
uma iteração compartilham cenário — o IC vale para a marginal, não para a
conjunta.

## 5. Cobertura empírica (sonda semeada)

400 réplicas por célula, PRNG dedicado (`createSeededPrng`), p e n conhecidos:

| p | n | Clopper–Pearson | Wald |
| --- | --- | --- | --- |
| 0,02 | 30 | **96,8%** | 49,8% |
| 0,05 | 60 | **99,5%** | 81,3% |
| 0,43 | 300 | **95,8%** | 95,3% |
| 0,90 | 60 | **97,3%** | 95,5% |
| 0,98 | 30 | **97,8%** | 40,8% |
| 0,02 | 100 | **98,0%** | 88,0% |
| 0,50 | 10 | **97,3%** | 89,8% |

Limitação da sonda: mede a cobertura do **intervalo binomial** sob amostragem
i.i.d.; não mede a estrutura de dependência dos caminhos do motor (que é
declarada à parte).

## 6. Provas (`tests/r38StatisticalReliability.test.ts`, 12 testes)

| Teste | O que fixa |
| --- | --- |
| R3.8-1 | valores tabelados de Clopper–Pearson (0/10, 10/10, 13/30, 0/300, 300/300); contagens inválidas são erro |
| R3.8-2 | Wald colapsa nos extremos, o exato não; Wilson sobrevive e é mais estreito no centro |
| R3.8-3 | cobertura empírica semeada: exato ≥ nominal e nunca pior que Wald; Wald falha na fronteira |
| R3.8-4 | beta incompleta e seu quantil são inversos (1e-6) |
| R3.8-5 | toda probabilidade publicada tem IC exato, n, população e estimando |
| R3.8-6 | 0 e n sucessos: IC existe e não finge certeza |
| R3.8-7 | média por Student-t, precisão justificada, amostra constante rotulada, n=1 sem IC, resumo inconsistente não derruba a UI |
| R3.8-8 | métricas sem dispersão são rotuladas "sem IC" |
| R3.8-9 | regra de caminhos mistos e ressalvas (não-predição, `shared_stream`) |
| R3.8-10 | portfólio: 100% de sobrevivência publica IC exato; Wald antigo `[1,1]` fica só para auditoria |
| R3.8-11 | display: probabilidades com IC e n; média sem centavos falsos; n<100 sem casa decimal |
| R3.8-12 | painel renderiza linhas, método, métricas sem IC e ressalvas |

## 7. Mudanças de comportamento visíveis

- IC da sobrevivência de portfólio deixa de ser Wald: em 100% de sobrevivência
  passa de `[1,1]` para `[0,98…, 1]` (com 200 iterações).
- O texto do IC da média no MC perde centavos quando o semi-intervalo é grande
  e passa a declarar nível, n, método e "não predição".
- Nenhuma probabilidade, média, percentil, classificação ou fluxo de caixa mudou.

## 8. Limites conhecidos

- Métricas de contagem/tempo e a média condicional do 1º payout continuam sem
  IC porque o resumo do motor não expõe a dispersão correspondente; expor isso
  exigiria mudar o resumo (fora do escopo) — e inventar um IC seria pior.
- O nível é único (95%). Níveis alternativos existem nas primitivas
  (`clopperPearsonInterval(k, n, level)`), mas não são publicados na UI.
- Resultados salvos antigos não têm os campos novos de intervalo do portfólio:
  a UI trata como opcionais (compatibilidade preservada).
