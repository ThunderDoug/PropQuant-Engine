# Stage C — Lucid Trading: Pesquisa Contratual & Catálogo por Tamanho

> **Escopo autorizado:** Lucid Trading APENAS. Sequência: **LucidPro (este documento, commit 1/4)** → LucidFlex → LucidDaily → LucidDirect.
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

**LucidFlex (commit 2/4)** — descobrir tamanhos próprios (não presumir os mesmos), evidência própria, sem herdar regras do LucidPro.
