# R1 · Monte Carlo — Semântica do Resultado Econômico & Correção

> **R3.5 supersession (2026-12-23):** the reproductions, goldens and censorship
> policy below are historical. For current `first_payout` behavior, see
> `r35-first-payout-receipt-correction.md`: booked receipts define success and
> valid interim paths remain in the statistical population. Lifecycle behavior
> is unchanged.

> **Escopo:** resolver o achado crítico do Ciclo H §4.1 (headline `expectedNet`
> anti-monotônico em relação ao win rate) investigando a causa raiz **antes** de
> alterar código, definindo o estimador com precisão matemática e corrigindo o
> cálculo — sem otimizar para um número "bonito".
>
> **Restrições de branch/PR declaradas antes de tocar no trabalho existente:**
> commits apenas na branch da sessão `arena/e669dd13-propquant-engine`;
> **PR #19 permanece ABERTO (não mesclado)**; nenhum tag/release criado;
> nenhum módulo quantitativo não relacionado alterado; Cycle H entregues
> (`docs/audit/cycle-h-product-capability-assessment.md`,
> `docs/roadmap/cycle-h-quantitative-development-roadmap.md`) preservados.

---

## 1. Reprodução (independente do diagnóstico do H)

Reproduzido com `journeyMode` legado (`first_payout`), mesmo seed (424242),
3.000 runs, preset `lucid-50k-flex`, F=1.049 (config add0/payout1500):

| win rate | `expectedNetUsd` (legado) |
|---|---|
| 30% | **−1.160,51** |
| 80% | **−3.231,40** |

Confirmado: melhor performance de trading ⇒ pior resultado econômico médio.
As **taxas** (aprovação, payout) são monotônicas corretas; só a média de
caixa ia contra a intuição. O rótulo exibido era "Resultado Econômico
Esperado" (Ciclo H) / depois "Média do Líquido (runs terminais)" — nunca
dizia **qual** estimativa representava.

## 2. Causas raiz (três, encadeadas)

### 2.1 Curto-corte no 1º payout (estimador errado)
O modo legado **encerra** a jornada no primeiro payout e descarta todos os
pagamentos seguintes; runs sem payout viram censura excluída das médias.
"Lucro no 1º payout" ≠ "rentabilidade da jornada" — o headline respondia uma
pergunta de curto prazo com cara de resultado de vida inteira.

### 2.2 Artefato de alavancagem dinâmica (o −$477k)
Com o modo de jornada completo (`lifecycle`), o `F` dinâmico expôs um bug de
economia: o numerador de `protectDoubleLoss` subtraía `brokerCum` **acumulado**
— incluindo perdas já realizadas do hedge. Um perdedor do hedge diminui o
saldo e **aumenta** a obrigação → `F` sobe → o próximo dia de vitória custa
`F × lucro` cada vez maior → feedback geométrico.

Prova numérica (run id 155, seed 424242):
- dia 1 (vitória de +$600, daily loss $400): `F = (2.000+98)/400 = 5,245` →
  hedge perde `−600 × 5,245 − 98 = −3.245` (bate exato com a série);
- sequência de vitórias: −3.245 → −3.769 → … → **−477.647,11** (~10%/dia);
- o mínimo era **idêntico** nos dois win rates (o PRNG compartilhado avança
  igual quando os draws iniciais passam no limiar) — assinatura de artefato.

Máscara do modo legado: jornadas terminam cedo (~−5k), então o artefato nunca
aparecia no headline — mas ele existia em qualquer jornada longa.

### 2.3 Confusão de estimativas na superfície
Um único número ("Resultado Econômico Esperado") misturava: média
incondicional, líquido condicional no 1º payout, e populações diferentes
(terminais vs. todos), com rótulo que não nomeava nenhuma das três.

## 3. Estimador escolhido (§3 — antes de codificar)

Retidos **dois** modos nomeados (o mission proíbe escolher métrica por
monotonicidade; por isso nada foi "ajustado" para fazer a curva subir):

**A. Headline — `expectedNetUsd`, modo `journeyMode: 'lifecycle'` (default):**
`E[ N ]` com `N` = líquido consolidado de **caixa** de UMA jornada completa,
**incondicional** (todos os runs entram, inclusive falhas), horizonte =
`horizonDays` reportado (50 default; stop ⇒ terminal; horizonte ⇒ desfecho
"Jornada Concluída", nunca censura silenciosa).

**B. `avgNetAtFirstPayoutUsd` — líquido NO 1º payout (condicional):**
`E[ N₁ | N₁ existe ]`, só runs que pagaram; mede se o 1º saque cobre
hedge + taxas (o cenário B do arbitrage). Nunca substitui A.

Complementos nomeados: `avgPayoutsPerRun`, `avgGrossPayoutsReceivedUsd`,
`avgPayoutNetUsd` (= B, compat), medianas/p10/p90/min/max sobre a população
divulgada (`statDisclosure`), `completedAtHorizonCount`, `avgStopNetUsd`.

**R3.6 — identidade do caixa (fonte única):** `N = recebimentos líquidos +
reembolso de taxa − taxas pagas + P&L do hedge espelho − perda de trading
cobrada no encerramento`. A perda de trading só é cobrada quando o MERCADO
consumiu o drawdown (stop de trading no modo `include_dd`); um saque que deixa a
conta no piso não é perda de trading e não paga drawdown. Implementação e
provas: `src/utils/quant/cashIdentity.ts` e
`docs/audit/r36-payout-closure-accounting.md`.

**Por que A como headline:** é a única que agrega TODOS os fluxos de caixa
(payouts, taxas, hedge, stop) sobre TODAS as tentativas com horizonte
declarado — a pergunta de decisão ("quanto vale tentar?"). B continua
reportada porque A sozinha esconde o custo do 1º saque.

**Tratamento de censuras:** em `lifecycle` não existem (horizonte é
desfecho); em `first_payout` continuam contando na identidade
`payout + stop + incomplete == numRuns` e são divulgados no KPI — nunca
excluídos sem rótulo (Kaplan–Meier não se aplica: sem estimador de sobrevivência
nomeado, não foi introduzido).

## 4. Reconciliação com o golden do arbitrage (B-08)

Golden intocado: 1º payout **−$1.670**, subsequentes **+$1.800**,
break-even $3.855,56 (mesmo contrato no R1: F=1.124 → 1º −$1.670 ✓).

MC (200 runs, mesma seed, conta config B-06): 1º payout **−$4.518,65**.

**São consistentes? Mesma direção e mesma economia, magnitudes diferentes por
motivos nomeáveis:**
1. O arbitrage precifica **uma vez** o hedge do alvo de avaliação
   (`target × F`) — o MC espelha **também** os lucros funded até o 1º payout
   (`hedgeDuringFunded`), acrescentando ~`F × lucro funded pré-saque`;
2. o MC soma caminhos (stop cedo/cedo, dias diferentes) — o arbitrage é
   cenário fechado;
3. subsequentes: arbitrage puro (`gross × split`); MC expõe
   payout-por-evento > 0 e o 1º payout negativo (S2) — mesma estrutura
   "primeiro carrega o seguro, depois é puro split".

Nenhuma premissa contratual foi alterada — apenas a contabilidade do hedge
dinâmico foi corrigida (§5).

## 5. Correção implementada (§5)

**Única mudança de cálculo (documentada, não silenciosa):** em
`protectDoubleLoss`, o numerador de `neededBrokerGain` passa a subtrair
apenas `max(brokerCum, 0)` — **perdas já realizadas do hedge não são
re-alavancadas**; ganhos já realizados reduzem a exposição pendente.

Efeitos provados:
- stop cobre as **pendências** (DD + taxas − payouts − reembolsos) — mantém o
  teste de regressão do espelho (`combined == 0` no stop sem perdas prévias);
- perdas realizadas aparecem como prejuízo real (economia honesta) em vez de
  serem recicladas com alavancagem crescente;
- artefato −$477k eliminado: cauda agora limitada (mín. −$16,7k em 3.000
  runs na config do golden; p10 ≥ −$6k no sweep de win rates);
- **classificações idênticas às pré-R1** (74/20/106, 63/53/47): caminhos não
  mudaram (stop/pagamento dependem do equity da mesa, não do hedge).

**Não alterado:** `arbitrage.ts` (goldens B-08 byte-idênticos), regras de
contrato/payout, presets, `hedgeDuringFunded` (default do usuário —
recalibrar exigiria evidência separada), clamp 5–95% do win rate
(pré-existente), contabilidade "stop deduz DD contratual" (documentada no B).

**Superfícies (§5):**
- `displayModel`: rótulo por modo —
  `"Resultado da Jornada (incondicional · stop ou horizonte)"` vs
  `"Média do Líquido (1º Payout · runs terminais)"` + `statDisclosure` com
  horizonte/população;
- `MonteCarloModule`: linhas da tabela "1º Payout · Líquido acumulado",
  "Payouts da Jornada (por evento)", "Jornada Concluída (horizonte)"; prompt
  de IA com as duas estimativas nomeadas;
- `App.tsx` payload IA: `mediaLiquida_estimativa` + bloco `jornada{modo,
  horizonteDias, liquidoMedio_ao1Payout_USD, payoutsPorJornada, …}`;
- `README.md`: definições e limitações das métricas; `quant.ts` documenta
  cada campo.

## 6. Matriz de validação (§6 — 10 cenários, `tests/r1EconomicSemantics.test.ts`)

| # | Cenário | Comportamento financeiro esperado | Resultado |
|---|---|---|---|
| S1 | Performance de trading | Taxas (aprovação/payout) sobem com win rate; médias finitas ∈ [min,max]; caudas limitadas | ✅ (direção da média analisada na §8) |
| S2 | 1º vs subsequentes | 1º payout líquido < payout por evento; mesmo sinal do arbitrage (1º negativo, subsequentes positivos) | ✅ |
| S3 | Custo de reprovação | Win rate no piso ⇒ maioria reprova; hedge cobre DD; E ≈ taxas (−$123 em 600 runs) | ✅ |
| S4 | Breach sem fluxos futuros | Nenhum payout sem passar na avaliação; toda jornada termina em exatamente 1 desfecho | ✅ |
| S5 | Direção do custo do hedge | Proteção ATIVA ⇒ desembolso maior ($3.028 vs $2.510) e cauda mais funda (prêmio realizado) | ✅ |
| S6 | Payout % por modo | Lifecycle conta eventos além do 1º; legado preserva identidade `payout+stop+incomplete==N` | ✅ |
| S7 | Horizonte fixo | `avgDays ≤ maxDays`; horizonte menor termina antes; truncamento vira desfecho | ✅ |
| S8 | Runs censurados | Lifecycle: 0 censuras + identidade terminal; legado: censurados contam e são divulgados | ✅ |
| S9 | Reprodutibilidade + cálculo independente | Mesmo seed ⇒ resumo byte-idêntico; direção do 1º payout confere com fórmula fechada do arbitrage | ✅ |
| S10 | Goldens preservados | Arbitrage −1.670/+1.800 intacto; classificações MC 74/20/106 idênticas (correção só de caixa) | ✅ |

## 7. Rebaseline documentado de valores (§9 — antes/depois)

Correção de contabilidade (não de caminhos) alterou valores monetários em
testes congelados — rebaseline **comentado** (nunca silencioso):

| Golden (200 runs, seed 424242) | Pré-R1 | Pós-R1 |
|---|---|---|
| `negativeOutcomeRatePct` | 38 | 63 |
| `expectedNetUsd` | −2.540,08 | −2.887,10 |
| `medianNetUsd` | 150 | −4.518,65 |
| `p10 / p90` | −7.908,11 / 2.604,50 | −5.321 / 150 |
| `avgMaxBrokerOutlayUsd` | 4.436,69 | 3.406,62 |
| `min / max` | −7.908,11 / 2.645 | −13.253,11 / 150 |
| classificações (stopEval/stopFund/payout) | 74/20/106 | **74/20/106** |
| rótulo KPI (modo legado) | "Média do Líquido (runs terminais)" | "Média do Líquido (1º Payout · runs terminais)" |

## 8. Resultado final e leitura econômica (§11/§12)

Sweep `lifecycle` (3.000 runs, seed 424242, add0/payout1500, H=50):

| win rate | E (jornada) | p10 | 1º payout | payouts/jornada | % horizonte |
|---|---|---|---|---|---|
| 30% | −1.239,54 | −4.514 | −4.525 | 0,91 | 15,4% |
| 50% | −2.096,87 | −5.467 | −4.525 | 1,47 | 24,7% |
| 58% | −2.489,47 | −5.653 | −4.525 | 1,73 | 28,9% |
| 80% | −3.426,76 | −6.027 | −4.525 | 2,36 | 40,4% |

**A direção residual da média (melhor win rate ⇒ média pior) NÃO é artefato —
é propriedade econômica das premissas especificadas, agora auditável:**
1. reprovar na avaliação é **barato** (hedge cobre o DD ⇒ ≈ −$123);
2. passar e parar depois é **caro** (realiza o hedge acumulado + book do DD);
3. o prêmio do seguro (`F × lucros espelhados`, pago só pela via vencedora)
   cresce com o skill, enquanto o capture é tabelado (50% × split) e o
   break-even raramente cabe em 50 dias.

O estimador está correto; o **modelo de seguro especificado** tem EV negativo
nesta parametrização. Fazer a média subir com o skill exige mudar regras
documentadas (book do DD no stop, escopo do hedge funded, capture) —
**recalibração que exige evidência/separada decisão, fora do R1** (o mission
proíbe selecionar métrica por monotonicidade e recalibrar defaults sem
evidência). O H perguntava "é econômico?"; a resposta agora é **derivável e
testável**, não escondida num rótulo.

## 9. Limitações (documentadas)

- Hedge idealizado: espelho diário sem slippage/spread/taxas de corretagem;
  "ganho do hedge" ≠ P&L realizável em mercado real — **não há afirmação de
  lucratividade real**.
- Win rate do usuário dirige a avaliação; funded usa `fundedWinRatePct` (92%);
  win rate estilizado com clamp 5–95% (pré-existente).
- Uma jornada = uma tentativa (sem reset/recompra após stop; sem
  Kaplan–Meier — nenhum estimador de sobrevivência foi introduzido).
- F pode ficar grande em janelas com daily loss pequeno (cobertura total das
  pendências no stop é invariant testado) — cauda limitada mas assimétrica.
- PRNG compartilhado: caminhos NÃO são alinhados entre modos (terminar cedo
  desloca draws) — comparações entre modos são ordens de grandeza.
- Modo legado mantido por compatibilidade e congelado em goldens.

## 10. Inventário de mudanças

| Arquivo | Motivo |
|---|---|
| `src/types/quant.ts` | `journeyMode`, `JourneyStatus += 'Jornada Concluída'`, campos do resumo (modo/horizonte/1º payout/payouts/jornadas concluídas) documentados |
| `src/utils/quant/monteCarlo.ts` | default `lifecycle`; continuação pós-payout com reset de ciclo; fechamento pós-loop; agregação por modo (legado bit-exato); `fix2` do F dinâmico; campos por run (payouts, gross, net@1º) |
| `src/components/monteCarlo/displayModel.ts` | rótulo e divulgação por modo |
| `src/components/MonteCarloModule.tsx` | linhas da tabela por modo, prompt IA com estimativas nomeadas |
| `src/App.tsx` | payload IA com `mediaLiquida_estimativa` + `jornada{…}` |
| `tests/r1EconomicSemantics.test.ts` | **novo** — 10 cenários S1–S10 |
| `tests/quantEngine.test.ts` | goldens legados fixados em `first_payout`; rebaseline de valores comentado |
| `tests/displayModel.test.ts` | idem + rótulo nomeado |
| `tests/uiIntegration.test.tsx` | default lifecycle: rótulos/divulgação novos |
| `README.md` | semântica das métricas + correção do F dinâmico |
| `docs/audit/r1-economic-result-semantics-and-correction.md` | este relatório |

**Não alterado:** `arbitrage.ts`, `eligibility.ts`, `contractual.ts`,
presets, `package-lock.json`, Cycle H entregues, PR #19.

## 11. Bateria de regressão (§8)

` tsc --noEmit` ✅ · **`npm test` 212/212 (24 arquivos, +10 do R1)** ✅ ·
`check-test-inventory` ✅ · `npm run build` ✅ · `audit-data` (49 presets,
sem issues) ✅ · `audit-viability` ✅ · CI no push.

## 12. Conclusão

1. **Reproduzido** (§1) — anti-monotonia confirmada de forma independente.
2. **Causa raiz corrigida** (§2): curto-corte (modo nomeado + jornada
   completa), artefato −$477k (re-leverage de perdas realizadas) e estimador
   não nomeado (rótulos por modo).
3. **Headline agora significa:** média incondicional de caixa da jornada
   completa até stop/horizonte reportado — com o 1º payout exposto à parte.
4. **Coerência:** identidades de caixa verificadas por cenário determinístico
   (S1–S10); reconciliado com o arbitrage (mesma direção, magnitudes
   nomeadas); direção residual da média explicada pelas premissas — não
   escondida.
5. **R1 completo.** **R2 (incerteza/dispersão) NÃO foi iniciado** — próximo
   passo de fronteira, por decisão do usuário.
