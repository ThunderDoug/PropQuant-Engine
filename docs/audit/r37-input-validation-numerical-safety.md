> **Historical / superseded:** this report documents the parallel R3.7 validation API. The integrated branch uses the authorized-branch validation contract in `docs/audit/r37-validation-matrix.md`, with `QuantInputValidationError` and the shared `validation.ts` implementation. Use that report and `tests/r37ValidationHardening.test.tsx` as the current specification.

# R3.7 · Validação de entrada e segurança numérica

**Escopo:** nenhuma simulação pode rodar com entrada inválida e nenhum valor
válido pode ser trocado por outro em silêncio. Regras de trading, contabilidade
de caixa (R3.6), probabilidades, intervalos de confiança e avaliação de conta
aberta **não** foram alteradas. Relatório com números antes/depois:
`R3.7-input-validation-numerical-safety.md` (raiz do repositório).

---

## 1. Defeito do baseline

`winRatePct: NaN` atravessava o motor: `Math.max(5, Math.min(95, NaN))` = `NaN`,
`rng() < NaN` era sempre falso, todos os dias perdiam e o resultado saía
**E = $0 / SD = $0** — um número plausível ("risco zero") vindo de uma entrada
impossível. O mesmo padrão existia em outras classes:

| Entrada | O que o motor fazia |
| --- | --- |
| `winRatePct` | espremido para 5–95; `NaN`/`Infinity` atravessavam |
| `rewardToRisk` | espremido para 0,1–6 |
| `fundedWinRatePct` | espremido para 50–99 (**piso de 50%** inventado) |
| `numRuns` | arredondado e espremido para 100–10.000 |
| `maxDays` | espremido para 15–120 |
| `baseRiskUsd` | piso de $25 |
| `drawdownUsd` | piso de $50 (avaliação) |
| `payoutGrossProfitUsd` | piso de $100 no alvo de saque |
| taxas (`NaN`/negativo) | trocadas pelo valor do contrato |
| `executionCostPerDayUsd` negativo/`NaN` | trocado por 0 |
| `strikeWarnings` | `-1`, `1,5`, `NaN` chegavam à elegibilidade |
| `seed` `NaN`/negativo/fração | virava semente do relógio (irreproduzível) |
| UI | `Number('')` = `0`: "não informei" virava "informei zero" |

## 2. Contrato novo

`src/utils/quant/inputValidation.ts` — fonte única usada pelo Monte Carlo, pelo
replay diário, pelo gerador de trajetórias e pela UI.

```
ausente-opcional  → padrão DOCUMENTADO, divulgado em `notices` (kind: 'default')
ausente-obrigatório → erro de campo (code: 'missing')
zero explícito    → valor zero, avaliado (nunca confundido com ausência)
inválido          → InputValidationError com TODOS os campos inválidos
piso contratual   → aplicado e divulgado em `notices` (kind: 'contract')
```

- `InputIssue = { field, label, code, message, received, expected }` — código
  (`missing`, `not_a_number`, `not_finite`, `below_minimum`, `above_maximum`,
  `not_integer`, `wrong_type`, `not_allowed`), valor recebido legível e faixa
  aceita.
- `InputValidationError` carrega todos os erros; **nenhum agregado é produzido**
  (fail-closed: média, percentil, IC e histograma não existem para entrada
  inválida).
- `InputNotice = { field, label, message, from?, to?, kind }` — ajuste
  divulgado (`contract` = regra da mesa, `default` = padrão do motor,
  `degenerate` = valor válido porém degenerado, ex.: win rate 0% ou 100%).
- `INPUT_LIMITS` centraliza as faixas com a justificativa de cada uma; a UI, os
  testes e esta nota citam os mesmos números.
- `parseNumericInput(raw)`: `''` → `null` (≠ `0`), aceita vírgula decimal, recusa
  texto, `NaN`, `Infinity` e overflow textual.

### Faixas aceitas (todas divulgadas)

| Campo | Faixa | Justificativa |
| --- | --- | --- |
| `numRuns` | inteiro 1–10.000 | 1 jornada é legítima; 10.000 é teto de recurso |
| `maxDays` | inteiro 1–3.650 | 1 dia é legítimo; 10 anos é teto de recurso |
| `winRatePct` / `fundedWinRatePct` | 0–100 | 0% e 100% são cenários válidos (rotulados) |
| `rewardToRisk` | > 0 até 1.000 | 0 não define alvo; 1.000 é sanidade |
| `baseRiskUsd` | > 0 | risco base negativo não existe |
| `drawdownUsd` | > 0 | limite de drawdown zero não é contrato |
| `profitSplitPct` | > 0 até 100 | 0% não paga nada |
| taxas / custo / excursão adversa / pico | ≥ 0 | magnitudes; zero explícito é válido |
| `seed` | inteiro 0–4.294.967.295 | semente de 32 bits sem sinal |
| `evaluationCycles` | inteiro 1–120 | ciclos de cobrança |
| `refundOnPayoutNumber` | inteiro ≥ 1 | N-ésimo saque |
| `strikeWarnings` | inteiro 0–1.000 | contagem |

## 3. Como cada motor usa

| Motor | Chamada | Efeito |
| --- | --- | --- |
| Monte Carlo | `resolveMonteCarloInputs` → `assertNoInputIssues` | nenhum run começa com entrada inválida; out-of-range não é trazido para dentro da faixa |
| Replay diário | `validateDailyInputs` → `assertNoInputIssues` | dia com `NaN`/`Infinity`/pico negativo/`mesaPnlUsd` ausente bloqueia a sessão |
| Trajetória aleatória | mesmas primitivas (`acceptNumber`, `acceptEnum`) | parâmetros inválidos não geram dias |
| UI (`MonteCarloModule`, `DailySimulationModule`) | `parseNumericInput` + `resolveMonteCarloInputs` | erro por campo, nada é calculado, ajustes divulgados |

## 4. Provas (`tests/r37InputValidation.test.ts`, 17 testes)

| Teste | O que fixa |
| --- | --- |
| R3.7-1/2 | primitivas: ausente ≠ zero ≠ inválido; nenhuma faixa ajusta valor; `parseNumericInput` distingue vazio de zero |
| R3.7-3 | `NaN`/`±Infinity` rejeitados em TODAS as classes (win rate, R:R, risco, dias, runs, funded, seed, custo, excursão, histórico, hedge) |
| R3.7-4 | negativos, frações, enums e tipos errados rejeitados por campo |
| R3.7-5 | arbitragem: DD, taxas, split, ciclos, reembolso, modo de hedge |
| R3.7-6 | regressão do NaN: nenhuma simulação inválida devolve dinheiro plausível; cenário 0% continua válido e é rotulado |
| R3.7-7/8/9/10 | clamps removidos com pinos: `numRuns` 60/20/1, `maxDays` 1/200/3.650, win rate 0–100, funded 20% ≠ 50%, R:R 20 ≠ 6, DD $10 ≠ $50 |
| R3.7-11/12 | padrões e piso contratual divulgados (de/para); arbitragem ausente é erro estrutural |
| R3.7-13/14 | diário e trajetória aleatória fail-closed; entrada válida com números idênticos aos de antes |
| R3.7-15/16/17 | UI: campo vazio é erro visível (≠ zero), painel mostra campo/código/faixa e ajustes, limites consistentes |

## 5. Limites conhecidos

- **Campos monetários do painel de Arbitragem** ainda guardam `Number('')` = `0`
  no estado do app (máscara de input fora do escopo desta tarefa). O valor fica
  visível como `0` e, quando a regra não aceita zero (drawdown, split), a
  simulação é bloqueada com erro de campo — não há substituição silenciosa.
- **`n < 100`**: aceito por ser um pedido legítimo. A confiabilidade dos
  intervalos nesse tamanho é assunto de R3.8 (não desta tarefa).
- **Piso operacional de $100** no alvo de saque (quando o Funded 10:1 está
  desligado) continua existindo — é o menor alvo que produz TP executável no
  passo do motor — mas agora aparece como `notice`.
- **`ENGINE_VERSION` não muda**: todos os goldens congelados (paths, caixa,
  classificação, percentis) permanecem bit-idênticos; só muda o destino de
  entradas que antes eram silenciosamente reescritas.
