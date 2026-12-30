# Funding Pips — Reconciliação Campo-a-Campo dos Presets (Estágio C)

**Data:** 2026-12-21 · **Base:** pesquisa oficial (`docs/research/funding-pips-contractual-research.md`)
**Legenda:** ✔ correto · ✘ incorreto/outdated · ➕ missing→preenchido · ⚠ unverified · ⛔ conflito preservado

## 1. Matriz de reconciliação (todos os 5 presets)

| Campo | Preset (antes) | Evidência oficial | Classe | Ação aplicada |
|---|---|---|---|---|
| P1/P2 Std | 8.000/5.000 · 800/500 · 2.000/1.250 | 8%/5% (EV-01) | ✔ | mantido, fonte citada |
| P1/P2 Pro | 8.000/5.000 · 800/500 | **6%/6%** (EV-01) | ✘ | **corrigido** p/ 6.000/6.000 · 600/600 |
| DLL Std | 5%/5%/5% `equity_based` 17:00 NY | 5% (config) + baseline maior(saldo,eq) 00:00 CEST (EV-03) | ✘ parcial | reset → `00:00 Europe/Berlin`; base → ⚠ `equity_based` com nota da limitação |
| DLL Pro | 3% | 3% (EV-03) | ✔ (valor) | idem acima |
| DD Std | 10% static `balance` | 10% static (EV-02) | ✘ base | `basis: balance → equity` (loss = equity) |
| DD Pro | 6% static `balance` | 6% static (EV-02) | ✘ base | idem |
| minDays Std | 0 | 3 por fase na config 5% (EV-04) | ✘ | **corrigido** p/ 3 (com nota da alternativa 0/3%) |
| minDays Pro | 2 | 0 vigente (EV-04) | ✘ outdated | **corrigido** p/ 0 |
| consistency eval | none | none | ✔ | mantido |
| consistency funded | none | none nos ciclos Weekly/Bi-Weekly; 35% no On Demand (EV-06) | ⚠ parcial | `unverified` + nota do On Demand não modelado |
| profitBuffer | 0 | sem buffer publicado | ✔ | mantido |
| minProfitableDays | 1 (Std) / 2 (Pro) | 0 nos ciclos modelados; 7×0,5% só no On Demand (EV-06) | ✘ | **corrigido** p/ 0 ⚠ com nota |
| minDailyProfit | 0 | 0 | ✔ | mantido |
| minWithdrawal | $50/$100 | 1% do tamanho (painel; O-6 falhou) | ⚠ | corrigido p/ $1.000/$250/$100 ⚠ + nota |
| maxPayoutUsd | verified(null) | sem teto publicado | ✘ status | `unverified(null)` + nota "silêncio ≠ garantia" |
| maxWithdrawalPct | verified(null) | sem teto publicado | ✘ status | idem |
| payoutFrequency | "Semanal / Bi-weekly" + 7d | Weekly/Bi-Weekly/On Demand (EV-06) | ✘ | rotulo nomeia o ciclo modelado; Std 14d ⚠ / Pro 7d ⚠ |
| payoutCycleDays | 7 (todos) | Bi-Weekly=14 (Std) / Weekly=7 (Pro) | ✘ | Std → 14 ⚠ |
| profitSplitPct | 80 (todos) | Std 60/80/100 · Pro 80/100 (EV-06) | ⚠ parcial | 80 = ciclo modelado, ⚠ + nota dos tiers |
| refundOnFirstPayout | **true** | reembolso só no **4º reward** (EV-05) | ✘ | **corrigido** p/ `false` (todos) |
| refundOnPayoutNumber | ausente | Std=4; Pro=nenhum (EV-05) | ➕ | **adicionado** `4` (Std) |
| evaluationFee | verified | diverge da lista (C-5/C-6) | ✘ status | `unverified` + nota da divergência |
| resetFee | = fee (verified/unverified) | recompra com desconto (EV-10) | ✘ | `missing` + nota |
| activationFee | 0 verified | sem taxa de ativação | ✔ | mantido |
| monthlySubscription | 0 | — | ✔ | mantido |
| permittedStrategies | "Hedge externo" | hedging/arbitragem PROIBIDOS (EV-07) | ✘ | **corrigido** p/ texto do T&C §9b |
| news/weekend flags | false | ±5min Master; Swing +10% | ⚠ | mantido false (sem restrição nominal na avaliação) + alerta |
| positionLimits | 40/10/null lots | cap 20/ordem só em S | ⚠ | mantido + nota "confirmar no help" |
| verificationStatus | verified | — | ✘ | **rebaixado** p/ `unverified` (regra do mais fraco) |
| sourceUrls | raiz / nenhuma | T&C + produto + objetivos | ✘ | 3 URLs oficiais por preset |
| viability | Ideal | hedge proibido | ✘ | `Incompatível` + `operationalAlert` |

## 2. Isolamento Standard × Pro (4.1)

Cada programa tem evidência e identidade próprias: metas (8/5 × 6/6), daily
(5% × 3%), max loss (10% × 6%), min days (3 × 0), ciclos (Bi-Weekly × Weekly),
reembolso (4º × nenhum). Nenhuma regra do Standard foi aplicada ao Pro; a
correção das metas do Pro é exatamente a remoção de uma herança indevida que
existia na baseline. Campos compartilhados por evidência explícita: baseline do
daily loss (O-2 §8b cobre os dois modelos), proibição de hedge (O-2 §9b),
inatividade 30d (O-2 §9a).

## 3. Scaling por tamanho (4.2)

- **Escala documentada (% do tamanho):** targets, DLL, DD — a % é fixa por
  modelo em O-2 e os valores USD dos presets batem com a % em cada size
  (testado em `fundingPipsContract.test.ts`).
- **Escala de painel (1%, ⚠):** minWithdrawal ($1.000/$250/$100).
- **Não escalado / sem teto publicado:** positionLimits (40/10/null por faixa de
  size, help não re-verificado), maxPayout, maxWithdrawalPct.
- **Preços:** cada size tem preço próprio (sem proportionalidade) — todos ⚠.

## 4. Geração de presets (4.3)

- IDs e planIds existentes mantidos; **nenhum preset criado, removido ou duplicado**.
- Programas pesquisados sem preset no catálogo (1-Step Flex, Zero, Labs001, e o
  2-Step Flex cujo P2 está em conflito C-2) **não foram adicionados** — fora da
  aprovação de escopo e com campos materiais em aberto.
- Nenhum preset possui campo crítico material `missing` (resetFee `missing` não é
  crítico para simulação e está registrado).

## 5. Verificação (4.4)

Regra do mais fraco aplicada: os 5 presets ficaram `unverified` porque
daily-loss base, ciclos, split, preços e caps permanecem sem fonte
campo-a-campo. O caminho para `verified` exige fechar o O-6 (help center) +
checkout; até lá, `Pendente` na UI e alertas visíveis.

**Fim do Estágio C.**
