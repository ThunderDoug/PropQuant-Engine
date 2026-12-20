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
