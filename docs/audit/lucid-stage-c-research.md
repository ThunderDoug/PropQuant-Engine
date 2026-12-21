# Stage C — Lucid Trading: Pesquisa Contratual & Catálogo por Tamanho

> **Escopo autorizado:** Lucid Trading APENAS. Sequência: **LucidPro (commit 1/4)** → **LucidFlex (commit 2/4, §8)** → LucidDaily → LucidDirect.
> **Ponto de partida:** `d44245c` (Stage B). **Regras:** fontes oficiais primeiro; terceiros só geram leads; sem inventar; conflito oficial → `conflict`; sem evidência → `unknown`/`partial`.
> **Coleta:** 2026-12-10 · **Vigência do contrato:** `2026.11` (efetiva 2026-11-01) · **Coletores:** `lucidtrading.com` + `support.lucidtrading.com`.

---

## 1. Descoberta de tamanhos (LucidPro)

| Tamanho | Status | Evidência |
|---|---|---|
| $25K / $50K / $100K / $150K | **verificado (4/4)** — tabelas completas | Homepage (cards oficiais) + artigo de avaliação `12890029` |
| 5K/10K/15K/20K/75K/125K/200K/250K/300K/400K/500K | **não oferecido** — ausentes das tabelas oficiais COMPLETAS (não é inferência proporcional) | Homepage + `12890029` |
| Outros programas (LucidFlex/Daily/Direct) | **não investigado neste commit** — sequência da Stage C | — |
| LucidMaxx (invite-only), LucidBlack, LucidX | **fora do escopo** — são OUTRAS linhas de produto, não um dos 4 programas autorizados | `lucidtrading.com/registration/`, sitemap |

Nenhum tamanho descontinuado conhecido. **Não há presets para tamanhos não estabelecidos.**

## 2. Arquitetura — descoberta obrigatória do LucidPro (checkpoint)

A pesquisa revelou que regras compartilhadas entre tamanhos podem **variar por fase** (avaliação × funded):

- **LucidPro:** consistência = `none` na avaliação ("applies only during the funded account stage") × `best_day_over_net_profit` 40% na funded; daily loss 25K = ausente na avaliação × **conflito** na funded.
- Isso não cabia nas 8 facetas single-valor do Stage B.

**Extensão aditiva implementada (mesmo módulo, sem arquitetura paralela):**

| Camada | Onde | Exemplo |
|---|---|---|
| `sharedRulesByPhase?: { evaluation?, funded? }` | `PropFirmProgram` | consistência LucidPro por fase |
| `phaseSharedRuleOverrides?: { evaluation?, funded? }` | `AccountSizeContractRecord` | 25K: DLL ausente (eval) × conflito (funded) |
| `resolved.phases.{evaluation,funded}` | `ResolvedContractualRecord` | resolução por fase; `resolved.sharedRules` (base) preservado → testes Stage B verdes |

**Precedência por faceta:** fase do tamanho > tamanho (ambas as fases) > fase do programa > programa > firma (só `verified`).
O materializador consome `phases.*`; `buildStrictFirmPreset` continua como gate final.

## 3. Evidências oficiais (11 — todas com URL, título, excerpt, escopo, cobertura, coleta)

| Id | Fonte | Tipo | Uso principal |
|---|---|---|---|
| `ev-lucid-home-2026-12` | lucidtrading.com (cards PRO) | program page | fees, reset fees, targets, MLL, "pass in one day" |
| `ev-lucid-fees-11404620` | Simulated Account Fees | help center | one-time fee, sem mensalidade, sem activation |
| `ev-lucidpro-eval-12890029` | LucidPro Evaluation Account | help center | tabela targets/MLL/DLL, 1 dia, "take as long as you need" |
| `ev-lucidpro-dd-12890136` | LucidPro Drawdown Rules | help center | EOD trailing, highest closing balance, trava initial+$100 |
| `ev-lucidpro-dll-12890122` | LucidPro Daily Loss Limit Rules | help center | DLL eval/funded, soft breach, LucidScale 60% |
| `ev-lucidpro-funded-12890069` | LucidPro Funded Account | help center | funded table (**conflito 25K**), sem escala, sem caps |
| `ev-lucidpro-payouts-12890092` | LucidPro Payout Rules | payout policy | goals, buffer MLL+100, caps, $500 min, split 90/10 |
| `ev-lucidpro-consist-12890109` | LucidPro Consistency Rules | help center | 40% funded-only, fórmula, efetivo 2025-11-28 |
| `ev-lucidpro-custom-16226068` | LucidPro Customization Options | help center | DLL on/off fixo, on-demand 6:00PM–3:45PM ET |
| `ev-lucid-faq-general` | General FAQ | FAQ | **reset 4:45→6:00 PM EST**, overnight proibido, news/EAs/copy OK, hedging proibido, split 90/10 |
| `ev-lucid-hedging-11404734` | Prohibited Hedging | help center | hedging proibido, consequências |

Escopo: todas `program` + `appliesToAccountSizes: [25000,50000,100000,150000]`. Escopo FIRM vazio nesta etapa (nenhuma regra universal **estabelecida** — a FAQ não cobre Daily).

## 4. Matriz por tamanho (A–F) — status

| Faceta | 25K | 50K | 100K | 150K | Notas |
|---|---|---|---|---|---|
| Fee one-time / reset / activation / mensal | verified | verified | verified | verified | 117.43/181.43/280.16/375.96 · resets 82/127/196.11/263.17 · 0/0 |
| Targets (1-Step) / MLL / DLL eval | verified | verified | verified | verified | 1250–9000 · 1000–4500 · DLL eval None/1.2/1.8/2.7k |
| Drawdown (as duas fases) | verified | verified | verified | verified | `trailing_eod_locked` + lock **$100** + basis `balance` ("highest closing balance") |
| Reset clock | verified `evidenced` | idem | idem | idem | **18:00 America/New_York** — cadeia FAQ (retomada 6:00 PM EST) + DLL ("restricted until the next trading session"). **Nunca** o default 17:00 |
| Daily loss funded | **CONFLICT** | verified | verified | verified | 25K: `$600` (Funded) vs `None` (DLL) → `conflict`, sem resolução por cronologia |
| Consistency eval / funded | verified / verified | idem | idem | idem | eval `none` (pct null) · funded 40% `best_day_over_net_profit` (efetivo 2025-11-28) |
| Payouts (buffer/caps/min/ciclo/split) | verified (no preset) | verified | verified | verified | buffer MLL+100 = 1100/2100/3100/**4600** · cap1 1k/2k/2.5k/3k · min $500 · ciclo 0 ("no fixed window") · split 90 |
| `maxWithdrawalPct` | missing (documentado) | idem | idem | idem | sem teto percentual declarado — **nunca** defaultado |
| `refundOnFirstPayout` | **unverified** | idem | idem | idem | política de reembolso do Pro não localizada (a do help center é do Daily) |
| Limites de contratos | **conflict (unidades)** | idem | idem | idem | homepage "micro/nano" vs artigo "mini/micro" → **presets sem `positionLimits`** (não escolher unidade silenciosamente) |
| Notícias / overnight / EAs / copy / hedging | verified | verified | verified | verified | news **permitido**, overnight **proibido**, EAs/copy **permitidos**, hedging **proibido** (FAQ + `11404734`) |

Programa: `verificationStatus: verified` · cobertura: program `partial` (25K + itens abertos) · 25K `conflict` · demais `partial`.

## 5. Presets materializados (gate estrito `buildStrictFirmPreset`)

| Preset | Resultado |
|---|---|
| `lucid-trading-lucidpro-50k` | ✅ completo (`validateFirmContract.isCompleteForSimulation = true`) |
| `lucid-trading-lucidpro-100k` | ✅ completo |
| `lucid-trading-lucidpro-150k` | ✅ completo |
| `lucid-trading-lucidpro-25k` | ❌ **bloqueado**: `"Metodologia de daily loss (funded): regra em conflito entre fontes"` — fica FORA do catálogo ativo; registro permanece com `verificationStatus: conflict` e cobertura `conflict` |

Config registrada: **DLL ON** (o card oficial lista "On Demand Payouts", que exige DLL) — DLL OFF documentado em `rulesSummary`/`operationalAlert`.
`viability: 'Ideal'` (curadoria, não herdada), `category: 'Futuros'`, `evaluationType: '1-Step'`, `model: 'LucidPro XK (2026.11)'`.

**Catálogo ativo:** `BASE_CATALOG` = 49 Stage 0 (imutáveis) + 3 LucidPro = **52 únicos**; `CURRENT_CATALOG_VERSION` bumpado `v3 → v4` (motivo documentado: presets novos entram na base; Stage D usará v5). Guards `total===49` permanecem sobre `DEFAULT_PROP_FIRMS_2026` (golden intacto).

## 6. Perguntas não resolvidas (Stage C · LucidPro)

1. **Conflito 25K DLL funded** — `$600` (Funded article) vs `None` (DLL article): manter `conflict` até fonte oficial arbitrar. Pré-requisito para preset 25K.
2. **Unidades de limite de contratos** — "micro/nano" (homepage) vs "mini/micro" (artigo de avaliação). Presets publicados SEM `positionLimits` até resolução.
3. **`refundOnFirstPayout`** — política de reembolso do LucidPro não localizada (`unverified`, sem valor).
4. **`maxWithdrawalPct`** — sem teto percentual declarado (`missing` documentado); caps são em USD por saque.
5. Reset clock: cadeia 6:00 PM EST → `18:00 America/New_York` **propõe-se como `evidenced`** (checkpoint Stage C §reset). "EST" literal interpretado como fuso do mercado (EST/EDT).

## 7. Próximo passo

**LucidFlex (commit 2/4)** — ver §8.

---

## 8. LucidFlex (commit 2/4) — 2026-12-10

### 8.1 Descoberta de tamanhos

$25K/$50K/$100K/$150K **verificados** por TRÊS fontes independentes (tabela do artigo de avaliação, tabela do artigo funded "$25K–$150K", SKUs da loja). Demais tamanhos do universo: **não oferecido** (11 classificados, sem presets).

### 8.2 Evidências próprias (9 — nenhuma copiada do Pro)

`ev-lucidflex-eval-12945790` · `ev-lucidflex-funded-12945795` · `ev-lucidflex-dd-12945815` · `ev-lucidflex-consist-12945805` · `ev-lucidflex-payouts-12945796` · `ev-lucidflex-custom-16226050` · `ev-lucidflex-store-2026-12` (Store API) · `ev-lucid-faq-general-flex` · `ev-lucid-hedging-11404734-flex`.

### 8.3 Decisão de configuração (uma das quatro oficiais)

**Registrada: DLL OFF + consistência 40% (standard)** — única cujos termos estão completos no help center:
- **DLL OFF** ⇒ `dailyLossMethodology: 'none'` em ambas as fases (evidência: "No Daily Loss Limit is applied during either the evaluation or funded phase") + `breachMode: 'soft'` (a feature é soft) + payouts **EOD**.
- **DLL ON** (alternativa) ⇒ valores por tamanho **não publicados** no help center (a listagem da loja traz $1.800 só no 100K) + On Demand 6:00 PM–3:45 PM ET → **aberto**, documentado em `operationalAlert`/cobertura.
- **50% consistency add-on** (alternativa) ⇒ piso de 2 dias; registrada a config standard 40% (piso **3 dias**, artigo de avaliação).

### 8.4 Matriz (A–F) — status

| Faceta | Status | Valor/nota |
|---|---|---|
| Fee / reset (loja) | verified | 77.43/128.43/221.46/332.69 · resets 54/89/155/232 — cross-validados entre SKUs TDV/NT e Rithmic |
| Activation / mensal | verified | 0 / 0 |
| Targets / MLL | verified | 1250–9000 / 1000–4500 (idênticos em valor ao Pro — **fontes próprias**, não herança) |
| Drawdown (fases) | verified | `trailing_eod_locked` + balance + trava $100 (tabela 26.1/52.1/103.1/154.6k) — nota: no Flex, **o MLL ajusta para a Locked Balance após cada payout** |
| Daily loss (config) | verified `none` | ausência explícita em ambas fases (DLL OFF) |
| Reset clock | evidenced | 18:00 America/New_York (FAQ — cadeia idêntica ao Pro, evidência própria) |
| Consistency eval / funded | verified | eval 40% `best_day_over_net_profit` × funded **`none`/null** ("no consistency rule") — inverso do Pro |
| Payouts | verified | buffer **0** ("no buffer balance") · 5 dias × $100/150/200/250 · $500 min · cap 1k/2k/2.5k/3k · 50% do lucro · ciclo 0 ("no fixed window") · split 90 |
| `maxWithdrawalPct` | verified **50** | "50% of their account balance up to…" (o Pro não tinha teto %) |
| positionLimits | verified | 2/20 · 4/40 · 6/60 · 10/100 **mini/micro** — três fontes concordam (avaliação, funded, loja) |
| refund | unverified | política não localizada |
| Min days / max days | verified | **3** dias (config 40%) / null ("take as long as you need") |

### 8.5 Divergência mantida (documentada, NÃO facet conflict)

O `short_description` dos SKUs da loja traz **"Consistency Rule: None"**, contradizendo os artigos de regra (40% padrão; artigos de 2026-10-19). Decisão explícita: **a loja é canal de preço/SKU** (contém artefatos de teste nas imagens e descrições vazias em50K/150K) e **as regras vêm do help center** (canal de regras, dois artigos concordando). Divergência registrada em `verificationNotes` da evidência da loja + cobertura + aqui. Não é silenciosa.

### 8.6 Resultado

- **4 presets** `lucid-trading-lucidflex-{25k,50k,100k,150k}` — gate estrito OK, **zero falhas**.
- Cobertura: program +4 sizes `partial` (DLL-ON, scaling, refund, divergência de listagem em aberto).
- **Base do catálogo: 49 + 3 Pro + 4 Flex = 56 únicos** (versão v4 mantida — v4 ainda não foi liberada em nenhuma release; cobre as duas unidades).
- Testes: +11 (`lucidFlexStageC`) — inclui **não-contaminação cross-program** (nenhum ref `ev-lucidpro-*`, fees/consistency distintos do Pro).

### 8.7 Perguntas não resolvidas (Flex)

1. Valores DLL-ON por tamanho (apenas store 100K $1.800; 25K/50K/150K sem publicação).
2. Termos do Scaling Plan ("Yes" sem detalhes no artigo funded).
3. Preço final por configuração de checkout (listagem = preço de SKU; customização altera).
4. `refundOnFirstPayout` não localizado.
5. Divergência de listagem "Consistency None" (§8.5).

### 8.8 Próximo passo

**LucidDaily (commit 3/4)** — artigos próprios já localizados (`15996664` eval, `15997244` funded, `15998425` drawdown, `15998336` consistency, `15997266` payouts, `16033858` customization, `16085900` DLL); **tamanho próprio, config própria (drawdown intraday/EOD configurável), sem herança**.


## 9. LucidDaily — programa 3/4

**Escopo:** somente LucidDaily. Pro/Flex/golden49/v4 **não modificados** (guard: BASE segue56;0 presets novos). **Resultado: registros entregues, presets bloqueados por conflito oficial de consistência — "parcialmente verificado", não "auditado".**

### 9.1 Tamanhos descobertos (16 SKUs, dois canais)

Universo testado: $5k–$500k + tamanhos intermediários. **Oferecidos:25K, 50K, 100K, 150K** (avaliação + store + funded + drawdown + DLL). Não oferecidos (11):5k/10k/15k/20k/75k/125k/200k/250k/300k/400k/500k. Store: SKUs rotulados **por config de drawdown** (Intraday/EOD) e por provedor (TDV/NT, Rithmic) — preços idênticos entre provedores (cross-check25K/100K/150K ✓); **50K ausente do search=p1** (encontrado na página2).

### 9.2 Config de termos registrada (preços + regras completas publicadas)

**Intraday nas duas fases + DLL ON** ("Cheapest version of LucidDaily", opção1 do artigo de customização `16033858`; DLL ON = "termos publicados completos" — fixa nas duas fases). Alternativas documentadas: EOD (add-on mais caro; funded EOD configurável), DLL OFF, consistências30/40/50.

### 9.3 Matriz A–F (config Intraday + DLL ON)

| Faceta | 25K | 50K | 100K | 150K | Status | Evidência |
|---|---|---|---|---|---|---|
| A · Fee eval (Intraday) | $74.86 | $99.71 | $162.74 | $235.87 | verified | Store API (`ev-luciddaily-store-2026-12`) |
| A · Reset (Intraday) | $52.00 | $69.00 | $113.00 | $165.00 | verified | Store API |
| A · Fee EOD (alternativa) | $90.29 | $129.14 | $208.86 | $297.44 | verified (documentada) | Store API + customização (preço mais alto) |
| B · Meta fase1 / fase2 | $1.250 / 0 | $3.000 / 0 | $6.000 / 0 | $9.000 / 0 | verified | Avaliação `15996664` |
| C · MLL eval+fund | $1.000 | $2.000 | $3.000 | $4.500 | verified | Avaliação + drawdown + funded |
| C · Drawdown (base) | Intraday locked, basis equity, trava +$100, trail = inicial+MLL+100 | idem | idem | idem | verified | Drawdown `15998425` + customização (`unrealized included` → equity) |
| C · Trail/MLL travada | $26.100/$25.100 | $52.100/$50.100 | $103.100/$100.100 | $154.600/$150.100 | verified | Tabela drawdown |
| D · DLL (ON, ambas fases) | $600 | $1.200 | $1.800 | $2.700 | verified | DLL `16085900` (soft, não traila, restritiva se MLL acima) |
| E · Notícias | **Proibido em Daily** (não-USD ou ≠High: fora do texto da regra) | idem | idem | idem | verified **true** | Atividades `11404728` + funded (hard breach USD High ±1min;30 dias sem On-Demand) |
| E · Overnight/weekend | — | — | — | — | **missing** (FAQ+artigo de horários excluem Daily) | sem fonte Daily |
| E · Estratégias | Futuros + EA + copy | idem | idem | idem | verified | Atividades `11404728` |
| E · Consistência **eval** | **CONFLITO:50% vs40%** | idem | idem | idem | **conflict** | `15996664`+`15998336` (50%) vs `16033858` (40% standard) |
| F · Min days / max | **2** / take-as-long | idem | idem | idem | verified / verified | Avaliação ("pass in two days" com cushion50%) |
| F · Buffer | $1.100 | $2.100 | $3.100 | $4.600 | verified | Payouts (MLL+$100; Buffer Balance26.1k…154.6k = Inicial Trail) |
| F · Min profit days / min dia |0 / $0 | idem | idem | idem | verified | Payouts (lista fechada: buffer + net positivo ≥$1) |
| F · Min request / teto por request | $500 / **null** | idem | idem | idem | verified | Payouts ("não segue estrito teto por request") |
| F · MaxDailyProfit → live | $6.000 | $8.000 | $10.000 | $12.000 | verified (alerta) | Payouts (automático ao live; não é teto de request) |
| F · Split / ciclo / refund |90 /0 (sem janela fixa) / **false** | idem | idem | idem | verified | Payouts + **política de reembolso** `disclaimer…refunds-and-chargeback-policy` (at.11-nov-2026: não reembolsável após negociação) |
| F · Max daily loss (reset) | **0** (ausência confirmada) | idem | idem | idem | verified | Payouts (lista fechada) |
| · Position limits | mini2 / micro20 |4/40 |6/60 |10/100 | verified | Avaliação + funded |
| · Reset clock | **17:00 America/New_York — `technical_default`** | idem | idem | idem | **sem fonte oficial** | Artigo de horários `11404729` = "LucidPro, LucidFlex and LucidDirect" (evidência negativa) + FAQ escopada |
| · Consistency funded | **none** (null verified) | idem | idem | idem | verified | Funded + consistência ("applies only during evaluation") |

### 9.4 CONFLITO BLOQUEANTE (nunca resolvido por cronologia)

| Fonte | Afirmação |
|---|---|
| Avaliação `15996664` | coluna **"Consistency %" =50%** (todas as linhas) + "evaluation50% consistency has cushion … pass in two days" |
| Consistência `15998336` | "you must have Consistency Percentage of **50% or less**" + tabela de cushion |
| Customização `16033858` | "Consistency:30%,40% or50%" + "**40% (standard)**: … Mid tier price" +50% é "add-on … small fee" |

**Decisão:** `evaluation.consistencyPct = conflict` (value null,3 refs) em todos os4 registros → materialização estrita falha ("methodology best_day_over_net_profit exige pct") → **0 presets LucidDaily**. As2 regras dedicadas (50%) e a lista de opções (40% standard) são incompatíveis sobre o requisito padrão; cronologia não arbitra. **Arbitragens possíveis (checkpoint3):** (a) manter `conflict` até correção oficial; (b) autorizar registro explícito da **config50%** (duas regras dedicadas + cushion oficial; add-on com fee não itemizado na store); (c) autorizar **config40%** (fonte mais nova; perde piso oficial de2 dias). Qualquer (b)/(c) seria decisão documentada do usuário, não precedência silenciosa.

### 9.5 Reset clock — sem fonte oficial (nunca17:00 como evidência)

- General FAQ: escopada a **LucidPro, LucidFlex, LucidDirect** (título + Q01 de horários + Q02 overnight).
- Artigo `11404729` (Allowed Trading Times): seções apenas para **Pro/Flex/Direct** e **LucidLive** — **nenhuma seção Daily**.
- Registro: `clockStatus: 'technical_default'` com o fallback do motor (`17:00 America/New_York`) rotulado **explicitamente como NÃO contratual** — nunca `evidenced`/`verified`. Evidência negativa própria (`ev-lucid-times-11404729-daily-excluded`) + nota no `rulesSummary` e `operationalAlert` de cada registro.
- Proibido: copiar18:00 (Pro/Flex) ou promover17:00; nenhum dos dois é evidência do Daily.

### 9.6 Notícias — restrição program-level (dif de Pro/Flex)

`11404728`: "**Not allowed on Daily** — Trading red folder news on the LucidDaily is a hard breach; … not eligible for On-Demand payouts for **30 calendar days** — Allowed on Flex, Pro and Direct." → `newsTradingRestricted = true` **ambas as fases** (funded com detalhe de breach em `15997244`: Impact=High AND USD, flat ±1min). Pro/Flex continuam `false` (fontes próprias) — sem contaminação.

### 9.7 Payouts Daily (fechados por lista)

Split90/10 · buffer = MLL+$100 · **2º requisito: net profit positivo desde o último payout (sem contagem de dias)** · min request $500 · **sem teto por request** ("não segue estrito") · **sem janela fixa** (cycle0, payout a qualquer dia, desembolso ≤2 dias úteis) · Max Daily Profit $6k/$8k/$10k/$12k → **live automático** (não é teto; anotado no alerta) · **refund false verified** (política firm-wide, registrada no escopo Daily nesta etapa para não alterar a saída Pro/Flex) · Múltiplos requests por sessão só com DLL ON; violação de news/hedging barra On-Demand.

### 9.8 Outros achados

- Store Daily =16 SKUs (25K/50K/100K/150K × eval/reset × Intraday/EOD × provedor) — **nenhum preço de consistency/DLL add-on itemizado**.
- Atividades permitidas (`11404728`): scalping genuíno, DCA, flipping, EA/copy — permitidos (geral); **microscalping/HFT proibidos** (FAQ, escopo Pro/Flex/Direct — anotado, não é facet de preset Daily).
- Inatividade30 dias / resets só de eval / limites10 eval+5 funded — regras firm-wide (FAQ escopada; sem faceta).
- **Não coletado/aberto:** FAQ refund policy Daily (política firm-wide cobre), horário de sessão Daily (não publicado), preços de add-ons de consistency/DLL, config EOD como preset (add-on, opcional).

### 9.9 Resultado da materialização

`LUCID_DAILY_PRESETS = []` · `LUCID_DAILY_MATERIALIZE_FAILURES =4` (uma issue cada: `Consistência na Avaliação: methodology best_day_over_net_profit exige pct`) · `BASE_CATALOG = 56` (inalterado:49+3+4) · registries =3 programas · coverage =1 conflito de programa +4 de tamanhos.

---

## 9.10 · Stage E — investigação do conflito (2026-12-10) · Outcome D

**Escopo:** E1 do briefing Stage E — investigar as3 fontes com Outcomes A/B/C/D, sem cronologia/votação/suposição. Release NÃO concedido; arbitragem do checkpoint3 permanece pendente (Stage E NÃO arbitra).

### Pesquisas executadas (todas em2026-12-10)

1. `web_search site:support.lucidtrading.com luciddaily consistency OR customization OR add-on` → nenhum artigo novo: resultados = eval `15996664` (50%), consistency `15998336` (50% eval / "No Consistency Percentage" funded), customization `16033858` ("40% (standard)", opções30/40/50).
2. `web_search "LucidDaily" articles` → mesmas fontes (eval/consistency/customization); sem seção Daily no FAQ (FAQ cobre Pro/Flex/Direct).
3. Store `wp-json/wc/store/v1/products?search=consistency` → `[]`.
4. Store `wp-json/wc/store/v1/products?search=add-on` → `[]` — **o fee do add-on de consistência não é publicado como produto.**

### Classificação das interpretações

| # | Interpretação | Status | Razão |
|---|---|---|---|
| I1 | customization "40% standard" = add-on comercial | **não sustentada** | fee do add-on não publicado na loja; "standard" na página = configuração padrão do aditivo, não do contrato; aplicabilidade comercial não estabelecida → **Outcome C insustentável** |
| I2 | customization documenta50% padrão | **não sustentada** | a própria fonte diz "40% (standard)" |
| I3 | consistência é configuração do programa | **não sustentada** | customization usa "purchased"/config (definida na compra); nenhuma fonte declara mudança de configuração de programa |
| I4 | fontes referem-se a configurações/estados diferentes sem declaração de escopo | **NÃO RESOLVIDA** | nenhuma fonte declara `supersededBy`/`superseded`/`obsolete`, nem escopo de configuração no artigo de eval |

### Resultado: **Outcome D — conflito permanece sem arbitragem**

- **A** (só eval): não sustentado (não há declaração de que a customization está fora de escopo).
- **B** (só customization): não sustentado ("standard" ≠ default do contrato; I2 rejeitada).
- **C** (estados diferentes = add-on): insuficiente — a página de customização usa linguagem de compra ("purchased"), mas o **fee não é publicado** (buscas de loja vazias) → aplicabilidade comercial não comprovada; sem preço/config por checkout, "configuração comercial" é suposição.
- **D**: adotado — sem fonte de desempate, sem escopo declarado; **cronologia não é mecanismo de resolução** (regra central).

### Efeito no preset e min2days

- `evaluation.consistencyPct = conflict` nos4 re Daily; **0 presets**; `evaluation.consistencyMinDays = missing`.
- Piso **≥2 days** publicado APENAS para o baseline50% (artigo de eval). O piso do perfil40% **não é publicado no Daily** — não inferido (Flex40%:≥2 e Pro50%:≥2 são de OUTROS programas e proibidos como analogia).
- A customização altera o risco de breach (critério "maior dia vs percentual") e é definida **na compra** (purchased) — impacto é do preset escolhido, não resolve qual fonte é contratual.

### Cenários de sensibilidade (fora dos presets)

Registrados em `contractual-uncertainty-register.json` → `sensitivityScenarios`:
`scen-daily-consistency-40` (hipotético, breach mais frequente, sem piso de dias publicado) e `scen-daily-consistency-50` (hipotético, piso≥2) — ambos `contractual=false`, sem números inventados (sem dados de trade/preço de conta).

### O que NÃO foi feito (proteções)

Não se escolheu fonte "mais recente"; não se promoveu40% nem50%; não se criou preset Daily; não se alterou `CURRENT_CATALOG_VERSION`; a arbitragem a/b/c do checkpoint3 permanece **aberta para o usuário**.
