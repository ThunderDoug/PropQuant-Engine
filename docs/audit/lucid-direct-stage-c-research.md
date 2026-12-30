# Stage C — LucidDirect: Pesquisa Contratual Independente (4/4)

> Programa: **LucidDirect** · Firm: Lucid Trading (`lucid-trading`) · `contractVersion` **2026.11** ·
> `effectiveDate` 2026-11-01 · Coleta **2026-12-10** · Status: **parcialmente verificado** (termos abertos em §7).
> Somente LucidDirect foi pesquisado/registrado nesta etapa. Pro/Flex/Daily/golden49/v4 não foram modificados.
> Companheiro de série: `lucid-stage-c-research.md` (§1–9 = Pro/Flex/Daily).

## 1. Escopo e descoberta de tamanhos

Conta **Instant sem avaliação** ("straight-to-funded … does not have an evaluation phase" — `12890148`).

- **Oferecidos (4):** $25K, $50K, $100K, $150K — coleção oficial do help center, store (TDV/NT + Rithmic) e tabelas de regras concordam.
- **Não oferecidos (11):** 5k/10k/15k/20k/75k/125k/200k/250k/300k/400k/500k (`LUCID_DIRECT_SIZES_NOT_OFFERED`).
- **Fora de escopo:** `LucidXDirect` 25k/50k/150k = OUTRA LINHA de produto (store; "LucidMaxx/Black/X = fora de escopo" — sem presumps). `LucidDirect Live (Legacy)` (`13425070`) = legado, não coletado.
- **Sem resets:** store não lista SKUs de reset Direct (FAQ: "resets are available for evaluation accounts, but not funded accounts").

## 2. Fontes oficiais coletadas (10 — todas com escopo próprio Direct)

| # | Fonte | URL | Papel |
|---|---|---|---|
| 1 | `12890148` LucidDirect Funded Account | support…/12890148-luciddirect-funded-account | MLL, Fixed DLL, Scaling DLL, Max Size, "no evaluation phase" |
| 2 | `12890164` LucidDirect Payout Objectives | …/12890164-luciddirect-payout-objectives | Metas de payout, caps por tier, $500, split90, sem janela, lista fechada |
| 3 | `12890178` Consistency Percentage | …/12890178-luciddirect-consistency-percentage | 20% funded-only, fórmula, reset por payout |
| 4 | `12890185` Daily Loss Limit | …/12890185-luciddirect-daily-loss-limit | Fixed DLL → LucidScale (60%×maior lucro EOD), trails, soft, On-Demand, "no add-ons" |
| 5 | `12890192` Drawdown | …/12890192-luciddirect-drawdown | EOD, tabelas MLL/trail/lock, trava initial+$100 |
| 6 | General FAQ | lucidtrading.com/general-faq/ | Escopada "LucidPro, LucidFlex, and LucidDirect" — horários, overnight, news, hedging, EA/copy, one-time fees, resets eval-only, payout Direto, split |
| 7 | Allowed Trading Times `11404729` | …/11404729-allowed-trading-times | Seção "LucidPro, LucidFlex and LucidDirect" — base do clock `evidenced` |
| 8 | Other Trading Activities `11404728` | …/11404728-other-trading-activities | "Allowed on Flex, Pro and Direct" (news), EA/copy, scalping/DCA/flipping |
| 9 | Refund Policy (at. 11-nov-2026) | lucidtrading.com/disclaimer-of-liability-refunds-and-chargeback-policy/ | Não reembolsável após negociação → refund `false` |
| 10 | Store API `search=direct` | lucidtrading.com/wp-json/wc/store/v1/products?search=direct | Preços329/515/700/836 + listing terms + divergências |

Proveniência: `makeEvidence` gera `contentHash` por (url+excerpt); `collectedAt=2026-12-10`; `appliesToAccountSizes=[25K,50K,100K,150K]`; escopo `program`. **Zero refs `ev-lucidpro-*`/`ev-lucidflex-*`/`ev-luciddaily-*`** (teste anti-contaminação).

## 3. Matriz A–F

| Faceta | 25K | 50K | 100K | 150K | Status | Evidência |
|---|---|---|---|---|---|---|
| **A** Fee (one-time) | $329 | $515 | $700 | $836 | verified | Store (TDV/NT = Rithmic ✓ cross-check) |
| **A** Reset fee | — | — | — | — | missing (sem produto; conta funded-only) | Store + FAQ (resets só eval) |
| **A** Ativação / mensal | $0 / $0 | idem | idem | idem | verified | FAQ (one-time) + funded (sem upgrade) |
| **A** Add-ons | **nenhum** ("no add-ons; DLL set by size") | idem | idem | idem | verified | `12890185` |
| **B** Metodologia | EOD trailing **locked**, basis **balance**, trava **+$100** | idem | idem | idem | verified | `12890192` ("highest closing balance") |
| **B** MLL | $1.000 | $2.000 | $3.500 | $5.000 | verified | `12890192` + `12890148` (duas tabelas) |
| **B** Trail / MLL travada | 26.100 / 25.100 | 52.100 / 50.100 | **103.600 / 100.100** | **155.100 / 150.100** | verified | `12890192` (= inicial+MLL+100 / inicial+100) |
| **B** Diferenças por tamanho | MLLs **próprios** (100K=3.500 e150K=5.000 ≠ Pro/Flex/Daily) | | | | verified | fontes próprias |
| **C** DLL | **None** (nenhuma fase) | Fixed $1.200 | Fixed $2.100 | Fixed $3.000 | verified | `12890185` + `12890148` |
| **C** LucidScale | não (25K sem DLL) | 60%×maior lucro EOD **dinâmico** (após trail $52.100) | idem ($103.600) | idem ($155.100) | verified (fórmula) — **não modelado em preset** | `12890185` (exemplo $4.000×0.60=$2.400) |
| **C** Metodologia/basis | `balance_based` (25K override `none`) | balance_based | balance_based | balance_based | verified | `12890185` ("Highest end-of-day account profit") |
| **C** Clock | **18:00 America/New_York `evidenced`** | idem | idem | idem | evidenced | FAQ Q01 + `11404729` (nomeiam Direct) |
| **C** Breach | **soft** (ambas fases) | idem | idem | idem | verified | `12890185` ("All DLLs … soft breaches") |
| **D** Consistência eval | — (sem avaliação) `none`/pct null verified | idem | idem | idem | verified | `12890148` + `12890178` ("only during funded stage") |
| **D** Consistência funded | **20%** best_day, reset por payout | idem | idem | idem | verified | `12890178` + `12890164` |
| **D** Min/max dias | 0 / sem teto (`null`) | idem | idem | idem | verified | lista fechada `12890164` (sem requisito de dias) + "no evaluation phase" |
| **D** Position limits | 2 mini/20 µ | 4/40 | 6/60 | 10/100 | verified | `12890148` (acesso máximo imediato) |
| **D** Notícias | **permitida** (`false`) | idem | idem | idem | verified | `11404728` "Allowed on Flex, Pro and Direct" |
| **D** Weekend/overnight | restrito `true` | idem | idem | idem | verified | FAQ Q02 "(Pro/Flex/Direct)" + `11404729` |
| **D** Estratégias | futuros + EA + copy | idem | idem | idem | verified | FAQ Q05/Q07 + `11404728` |
| **D** Hedging / microscalping / HFT | proibidos (anotado — sem faceta) | idem | idem | idem | verified (relatório) | FAQ Q04/Q05/Q06 |
| **E** Split / min / janela | 90% / $500 / **0 (sem janela fixa)** | idem | idem | idem | verified | `12890164` |
| **E** Buffer / min dias / min diário | **0 / 0 / 0** (lista fechada) | idem | idem | idem | verified | `12890164` ("All of the following requirements") |
| **E** Teto por request | **$1.000** (tier "Payouts 1-3") | $2.000 | $2.500 | $3.000 | verified (tier1) | `12890164` — tier "Payouts 4-5": 1.000/2.500/3.000/3.500 documentado; **payouts 6+ não publicados (aberto)** |
| **E** Metas de payout | GP1 $1.500 / GP2+ $1.250 | $3.000/$2.500 | $6.000/$3.500 | $9.000/$4.500 | verified (**evidência/alerta — não é campo de preset**) | `12890164` + listing store |
| **E** MaxDailyProfit→live | não publicado (≠ Daily) | idem | idem | idem | missing | — |
| **E** Refund | **false** | idem | idem | idem | verified | política 11-nov-2026 |
| **F** On-Demand payouts | não (25K sem DLL → schedule EOD) | sessão 6:00 PM–3:45 PM ET | idem | idem | verified (operacional) | `12890185` |
| **F** Breach classification | soft (DLL) / hard (MLL → breach) | idem | idem | idem | verified | `12890185` + `12890192` |

## 4. Evaluation vs Funded

| Conceito | Avaliação | Funded |
|---|---|---|
| Fase | **NÃO EXISTE** ("does not have an evaluation phase") | conta única Instant |
| `phase1TargetUsd` | **0 + verified** (audit-data: Instant ≤0; builder exige não-null — precedente phase2=0) | metas GP1/GP2+ são de ciclo de payout (§3-E) |
| Consistência | `none` / pct `null verified` | **20%** best_day, reset por payout |
| Drawdown/DLL/clock | mesmos termos da conta única (sem distinção de fase) | idem |
| Ativação | não há upgrade → $0 | — |

## 5. Configuração comercial

**Única configuração** (sem add-ons): EOD + Fixed DLL por tamanho + consistência20% funded. Preços por tamanho idênticos entre provedores. Listing store é canal de preço/cópia — divergências em §7.

## 6. Presets registrados e rejeitados

- **Registrados:4** — `lucid-trading-luciddirect-{25k,50k,100k,150k}` (`evaluationType:'Instant'`, `viability:'Moderada'`),0 falhas de materialização, completude estrita `isCompleteForSimulation=true` (audit-data sem issues).
- **Rejeitados:0** · `BASE_CATALOG` = **60** (49+3+4+0+4) — golden49 intacto; guards de contagem dos testes Pro/Flex/Daily atualizados relativamente (motivo documentado nos próprios testes).
- Daily continua com **0 presets** (conflito de consistência NÃO resolvido nesta etapa — mandato).

## 7. Termos abertos, divergências e perguntas (registro único)

1. **Tiers de max payout:** tabela publica "Payouts 1-3" e "Payouts 4-5" ("Each payout cycle resets these thresholds"); **payouts 6+ não publicados** e a semântica exata dos tiers (lifetime vs ciclo) não esclarecida → preset registra o **tier1 (mais conservador)**; tier2 documentado no excerpt/alerta. Pergunta: qual teto aplica-se a partir da6ª solicitação?
2. **"Trading Days: 8/10" nos listings vs lista fechada de critérios de payout (`12890164` sem requisito de dias):** precedência help center → `minTradingDays=0`; listing = cópia possivelmente legada (Direct já teve avaliação?). Pergunta: os "Trading Days" do listing referem-se a algo publicado em outra fonte?
3. **Listing 25K TDV/NT MLL $1.500** vs **$1.000** (help center `12890148`+`12890192` e listing Rithmic): divergência de cópia de listagem — contrato = $1.000 (duas tabelas oficiais). Não resolvido por cronologia; canal de regra > canal de preço.
4. **LucidScale dinâmico** (60%×maior lucro EOD) não expressível em `dailyLossAmountUsd` fixo do preset — documentado no `operationalAlert` de todos os registros; motor não reproduz a escala.
5. **Metas de payout (GP1/GP2+)** não têm campo no preset (`phase1Target=0` por ser Instant) — valores preservados em evidência + alerta; motor não modela goal recorrente de ciclo.
6. **MaxDailyProfit→live** não é regra do Daily aqui — não publicado para Direct (`missing`).
7. `LucidDirect Live (Legacy)` `13425070` não coletado (legado). Homepage com cards Direct não coletada (tabs JS) — store cobre preços.
8. Viabilidade curada = **`Moderada`** (fee/MLL pior que Pro/Flex — ex.:329/1.000 vs117/1.000 — consistência20% mais apertada, EOD trailing) — julgamento curado, não fato contratual.

## 8. Resultado da materialização

`LUCID_DIRECT_PRESETS = 4` · `LUCID_DIRECT_MATERIALIZE_FAILURES = 0` · `BASE_CATALOG = 60` · registries = **4 programas** · coverage = **partial** (programa +4 tamanhos) · audit-data **"Audited60 presets. NO ISSUES FOUND"**.

---

## 7.5 · Stage E — estrutura de tiers de payout (2026-12-10) · UNRESOLVED-NOT-UNLIMITED

**Escopo:** E2 do briefing — tiers de payout (1-3,4-5,6+, gross vs withdrawable, split vs cap, frequência, drawdown, escala, independência por request) representados como estrutura com evidências e intervalos NÃO resolvidos; **ausência nunca vira ilimitado**. Release NÃO concedido.

### Fontes novas coletadas (2)

1. **`16558826-new-live-structure`** (estrutura ATUAL): "**Payout5 represents the maximum payout level** … applies to Flex, Pro, and Direct plans"; "After receiving the **final payout (Payout5)** → live review pool"; "Each funded account must have received at least one payout"; Daily MaxDailyProfit → live; cashout50% do saldo live (split90/10); cooldown2 sem.
2. **`13425070-luciddirect-live-legacy`** (estrutura LEGADA, cutoff1/18): "After completing their **sixth and final** LucidDirect payout" ou discricionariamente antes; move-to-live caps ($4.000/$8.000/$16.000 por tamanho); escrow (10 dias + $10k); legacy alternativo2.500/5.000/15.000.

### Estrutura resolvida por intervalo (`LUCID_DIRECT_PAYOUT_TIERS` — artefato de dados, não preset)

| Intervalo | Status | capUsd | Fonte |
|---|---|---|---|
| Solicitações1-3 | verified | tier1 (1000/2000/2500/3000) | `12890164` (tabela "Payouts1-3") |
| Solicitações4-5 | verified | tier2 (1000/2500/3000/3500) | `12890164` (tabela "Payouts4-5") |
| Solicitações **[6,∞)** | **unresolved** | **null (NUNCA "ilimitado")** | `12890164` + `16558826` (atual: máximo5 → move-to-live, sem6ª) + `13425070` (legado:6ª "final" com **teto não publicado**) |

### Respostas por sub-pergunta

- **Cap máximo além da5ª:** estrutura atual = **não existe** (Payout5 é o máximo); legado =6ª existia e era final, **cap não publicado** → intervalo `[6,∞)` = `unresolved`, `capUsd: null`. **Proibido** converter null em ilimitado (cenário C é hipotético e marcado `contractual=false`).
- **Gross vs withdrawable:** não publicado por tier (apenas split geral90/10 no cashout live50%) → permanece sub-aberto no registro.
- **Split vs cap:** split publicado (90/10); se aplica antes/depois do teto **não publicado** → sub-aberto.
- **Frequência entre solicitações:** não publicada (min500 e critérios por solicitação; sem janela/piso de dias) → sub-aberto.
- **Drawdown:** balance-based EOD (initial + $100) inalterado; efeito de cada pagamento sobre o drawdown não publicado → sub-aberto.
- **Escala:** "60% × maior lucro EOD" (LucidScale) inalterado; relação com tiers não publicada.
- **Independência por request:** a tabela declara limites **por solicitação** ("For payouts of $1,000 or more") com reset por ciclo ("Each payout cycle resets these thresholds") → caps NÃO são cumulativos por solicitação; semântica cumulativa total não declarada (sub-aberto).

### Resultado no registro

Entrada `unc-luciddirect-payout-tier-6plus` = `unresolved` + `UNRESOLVED-NOT-UNLIMITED`; entradas `unc-luciddirect-live-structure-terms` (threshold de transição não quantificado) e `unc-luciddirect-trading-days-listing` (origem do "8/10" não publicada) complementam. Cenários A/B/C + documentado em `sensitivityScenarios` (apenas o documentado tem `contractual=true`; aritmética auditada:3×t1+2×t2 =5.000/11.000/13.500/16.000).
