# Funding Pips — Pesquisa Contratual Oficial (Estágio B)

**Data de pesquisa:** 2026-12-21 · **Método:** fontes oficiais primeiro; secundárias
apenas para localizar informação e nunca para verificar campo contratual.
**Registro de evidências:** arquitetura existente (`src/utils/quant/provenance.ts`),
campos com `effectiveDate`/`missingReason`/`methodology` no preset.

## 1. Fontes oficiais consultadas

| ID | URL | Conteúdo | Status |
|---|---|---|---|
| O-1 | `https://fundingpips.com` (home) | preços de vitrine dos modelos Flex/LABS; alocação máx. $400K | marketing — não é evidência universal |
| O-2 | `https://fundingpips.com/terms-and-conditions` (§§1–11 + Apps. A/B) | **autoridade contratual**: §8a max loss, §8b daily loss, §8c targets, §8d min days, §9a inatividade 30d, §9b práticas proibidas | ✔ verificado 2026-12-21 |
| O-3 | `https://fundingpips.com/2-step-standard` | página do produto Standard | ✔ |
| O-4 | `https://fundingpips.com/2-step-pro` | página do produto Pro | ✔ |
| O-5 | `https://fundingpips.com/trading-objectives` | objetivos 2 Step Flex + regras Master (news ±5min, Swing, On Demand, inatividade, leverage) | ✔ |
| O-6 | `https://fundingpips.com/help-center` | **não recuperado** (fetch falhou; `/trading-rules` também) | ✘ lacuna aberta |
| S-1..S-6 | bestprops, copygram, proptradingvibes, prop-memo, quantvps, investabl, bestprops-consistency, guestinvest (Nov–Dez/2026) | tabela de regras/tamanhos/preços, ciclos de reward, descontos de reset | corroboração apenas |

## 2. Regras contratuais estabelecidas (fonte oficial)

### 2.1 Max Loss (O-2 §8a)
| Modelo | Limite | Metodologia |
|---|---|---|
| 2-Step Standard | **10%** | estático |
| 2-Step Pro | **6%** | estático |
| 2-Step Flex | 12% | estático |
| 1-Step Flex | 12% | estático |
| Labs001 | 3% | trailing EOD (trava no saldo inicial) |
| Zero | 5% | trailing equity (trava no saldo inicial ao atingir 5% de lucro) |

### 2.2 Daily Loss (O-2 §8b) — baseline = **MÁIOR entre saldo e equity de abertura** (00:00 tempo do servidor/CEST)
| Modelo | Limite |
|---|---|
| 2-Step Standard | **3% ou 5%** (configuração de checkout) |
| 2-Step Pro | **3%** |
| 2-Step Flex | 4% |
| 1-Step Flex | 2%/3% |
| Labs001 | 1% |
| Zero | 3% |

### 2.3 Profit Targets (O-2 §8c)
| Modelo | Student (Fase 1) | Practitioner (Fase 2) |
|---|---|---|
| 2-Step Standard | **8%** | **5%** |
| 2-Step Pro | **6%** | **6%** |
| 2-Step Flex | 10% | 6% (⚠️ O-5 diz 8% — ver conflito C-2) |

### 2.4 Minimum Trading Days (O-2 §8d)
- **Standard:** nenhum com daily 3%; **3 dias por fase** com daily 5% (ambas fases).
- **Pro:** **nenhum** (regra vigente; contas antigas tinham 2/1 — ver conflito C-3).
- Flex: 1 dia/fase; Zero: 7 dias lucrativos ≥0,25% por período de 30 dias.

### 2.5 Funded / Payouts (O-2/O-5 + secundárias)
- **Standard:** ciclos Weekly **60%** / Bi-Weekly **80%** / On Demand **100%**
  (On Demand exige 35% consistency + 7 dias lucrativos ≥0,5% + Striking System 1%).
- **Pro:** Weekly **80%** / On Demand **100%** (mesmos gates do On Demand).
- **Reembolso:** somente Standard, no **4º reward** (O-3 "Get Started" + blog oficial).
- **Sem reembolso no Pro** (O-4). Flex/1-Step/Zero têm ciclos próprios.
- **Mínimo de reward:** 1% do tamanho da conta (padrão do painel; confirmar no O-6 — lacuna).
- Sem teto de payout nominal publicado; sem teto percentual publicado.
- Meta conta só com todas as posições fechadas; tocar limite = breach (S-1).
- Reset = recompra com desconto (12% Fase 1 / 10% Fase 2 / 7% Master dentro de 7 dias);
  reset de Fase 2/Master recomeça na Fase 1 (S-4, blog oficial).

### 2.6 Restrições operacionais (O-2 §9b, App. B; O-5)
- **Hedging, arbitragem (inclusive hedge/latency), HFT, tick scalping, copy trading,
  trading proposital de notícias, gap trading, conta-oposta — PROIBIDOS.**
- EA permitido apenas como risk manager (não pode executar estratégia própria).
- News: ±5 min (trades abertos ≥5h antes isentos) — Master/Funded; O-5.
- Overnight/weekend no Master exige add-on Swing (+10%); sem Swing, fechamento
  automático ~20:45–21:00 UTC (verão) / 21:45–22:00 UTC (inverno).
- Inatividade >30 dias sem trade concluído = breach (O-2 §9a).
- Guideline de trading responsável ≤1% de risco por trade/trade idea (App. A — guideline, não cap duro).
- Lot cap 20 lots/ordem (1 lot crypto) — apenas S-1/S-3, **não confirmado oficialmente** (lacuna).
- Alocação máxima $400K (marketing O-1 — não é regra de payout).

## 3. Tamanhos e preços (S-6 + S-7, lista Nov/2026 — não oficiais)

Lista: Standard $36–$652 (3% daily: $36–$544; 5% daily: $44–$652), Pro $33–$919,
Flex $39–$555, 1-Step $52–$529. Referências de tamanho: 100K Standard $652/$544,
Pro $466; 50K Standard $349/$288, Pro $249; 25K Standard $195/$160; 10K Standard
$72/$59, Pro $55. cTrader +$20. Contas compradas antes de 28/Set/2026 seguem
regras legadas. **Os preços dos presets ($399/$349/$59/$139/$49) não batem com a
lista** — tratados como promo/desatualizados, `unverified`, com nota.

## 4. Matriz de conflitos

| ID | Campo | Fonte A | Fonte B | Aplica-se a | Natureza | Resolução |
|---|---|---|---|---|---|---|
| C-1 | Daily loss baseline | O-2 §8b: maior(saldo, equity) 00:00 CEST | presets: equity 17:00 America/New_York | Standard+Pro | conflito contratual real | presets corrigidos p/ 00:00 Europe/Berlin; base fica `unverified` (motor não modela max(bal,eq)) — preservado na nota |
| C-2 | Flex P2 target | O-2 §8c: 6% | O-5: 8% | 2-Step Flex (fora do escopo FP 2-Step) | conflito entre páginas oficiais | **não resolvido** — sem efeito nos presets Standard/Pro; registrado |
| C-3 | Pro min days | O-2 §8d: nenhum (vigente) | S-4: contas ≤28/Set/2026 tinham 2/1 | Pro | mudança temporal de regra | adotado vigente (0); nota de data efetiva; legado fora do preset |
| C-4 | Pro min-days date | S-2: mudança em 26/Ago/2026 | S-4: mudança em 28/Set/2026 | Pro | conflito entre secundárias | irrelevante para o valor vigente (0) — não afeta o preset |
| C-5 | Standard fee 100K | preset $399 | S-6: $652 (5%) / $544 (3%) | Standard 100K | preço de promoção vs lista | `$399` mantido com `unverified` + nota; config 5% do preset ≠ preço de config 3% |
| C-6 | Standard fee 10K | preset $59 = preço da config 3% | preset DLL é 5% ($500) | Standard 10K | mistura de configurações | ambos `unverified` com nota pedindo checkout |
| C-7 | Striking System | O-5 ainda lista Striking 1% no On Demand | S-4: removido em 28/Set/2026 | On Demand (não modelado) | conflito | **não resolvido** — On Demand não modelado nos presets; registrado |
| C-8 | Reset fee | presets: reset = fee cheio | O-3/S-4: recompra com desconto 12/10/7% | todos | conceitual | `resetFee` → `missing` ("recompra com desconto, sem taxa fixa") |
| C-9 | Payout cycle | presets: 7d fixo | S-2/S-3/S-6: Weekly/Bi-Weekly/On Demand | Standard+Pro | modelo de ciclo | preset modela Bi-Weekly 14d (Std) / Weekly 7d (Pro) com `unverified` + alerta dos ciclos não modelados |
| C-10 | Split | presets: 80% fixo | S-2/S-6: 60/80/100 (Std) 80/100 (Pro) | Standard+Pro | tier progressão | 80% = ciclo Bi-Weekly (Std) / Weekly (Pro), `unverified`, escalas não modeladas |
| C-11 | Min withdrawal | presets: $50/$100 fixos | padrão do painel: 1% do tamanho | todos | regra não confirmada oficialmente (O-6 falhou) | adotado 1% ($1.000/$250/$100) `unverified` + nota |
| C-12 | versão do catálogo | termo: v4 | código: `2026-nov-contractual-v3` | metadado | conflito de documento | **código intocado**; registrado em uncertainty §R-1 |

## 5. Registros de evidência (arquitetura existente)

Cada campo corrigido carrega `effectiveDate: '2026-12-21'` (data de extração) e
`missingReason`/`methodology` com o apêndice da fonte (ex.: "T&C §8c"). As
`sourceUrls` dos 5 presets agora listam explicitamente O-2 + página do produto
(O-3/O-4) + O-5. A proveniência por campo (`sourceUrl` no `ContractualValue`) já
é suportada por `collectContractEvidence` e será usada quando o O-6 (help center)
permitir fechar os campos `unverified` remanescentes.

| Evidência | Campo(s) | Fonte | Limite |
|---|---|---|---|
| EV-01 | targets 8/5 e 6/6 | O-2 §8c | cobre os 2 modelos 2-Step |
| EV-02 | max loss 10%/6% static | O-2 §8a | base equity vs balance não especificada além de "loss" |
| EV-03 | daily 5%/3% + baseline maior(saldo,eq) + 00:00 CEST | O-2 §8b | a % exata do Standard depende da config de compra |
| EV-04 | min days 3 (Std 5%) / 0 (Pro) | O-2 §8d | vigente; legado não coberto |
| EV-05 | reembolso 4º reward (Std only) | O-3 + blog oficial | Pro/Flex sem reembolso |
| EV-06 | ciclos Weekly/Bi-Weekly/On Demand + gates 35%/7d/1% | O-5 + S-2/S-6 | datas/timers exatos do On Demand = S apenas |
| EV-07 | proibição de hedging/arbitragem/EAs | O-2 §9b + App. B | alcance de "arbitragem" inclui hedge/latency |
| EV-08 | inatividade 30d, news ±5min, Swing | O-2 §9a, O-5 | — |
| EV-09 | preços de lista | S-6/S-7 | **não oficial** — só para dimensionar conflito C-5/C-6 |
| EV-10 | reset recompra c/ desconto | blog oficial + S-4 | percentuais por fase |

## 6. Lacunas que impedem verificação completa

1. **O-6 (help center/trading rules) indisponível** — bloqueia fonte primária para:
   mínimo de saque (1%), lot caps, teto de payout, detalhes do On Demand.
2. Preço efetivo de checkout por configuração (3% vs 5% daily) — decisões de
   compra não são observáveis por URL pública.
3. Ordem de aplicação de teto percentual vs profit split — **nenhuma fonte
   define**; o motor usa a ordem canônica do engine (caps antes do split) como
   default técnico rotulado (ver economic-compatibility §payout).

**Fim do Estágio B.**
