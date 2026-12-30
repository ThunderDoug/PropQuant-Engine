# Funding Pips — Registro de Incertezas e Completude Contratual (Estágio D)

**Data:** 2026-12-21 · **Arquitetura:** Stage E (uncertainty) + `provenance.ts`
**Princípio:** fail-closed — incerteza que pode causar aprovação incorreta bloqueia
a aprovação (verificação do preset), nunca é escondida.

## 1. Classificação de incertezas usada

`contractual conflict` · `missing information` · `technical default` ·
`unsupported economic functionality` · `user authorization required` · `not applicable`

## 2. Registro (todos os campos abertos dos 5 presets)

| ID | Campo(s) | Presets afetados | Valor atual | Status | Classe | Impacto econômico | Impacto UI | Resolução necessária | Revisado |
|---|---|---|---|---|---|---|---|---|---|
| U-01 | daily-loss base (maior saldo/equity) | 5 | equity fixo no motor | unverified | unsupported economic functionality | motor superestima/estima o limite em dias de saldo>equity; breach pode ocorrer antes do que o motor prevê | badge Pendente + nota no campo | modelar max(bal,eq) no engine (extensão compartilhada) OU confirmar com dados reais de mesa | 2026-12-21 |
| U-02 | payoutCycleDays 14d (Std) / 7d (Pro) | 5 | 14 / 7 | unverified | missing information (fonte primária) | atrasa/garante elegibilidade; gates de ciclo no engine | nota + operationalAlert | Help Center (O-6) ou dashboard | 2026-12-21 |
| U-03 | profitSplitPct 80 + tiers 60/100 (Std) 100 (Pro) | 5 | 80 | unverified | missing information | subestima payout em On Demand; superestima em Weekly Std | alerta dos ciclos não modelados | O-6; opcional: modelar tiers | 2026-12-21 |
| U-04 | minWithdrawal 1% | 5 | 1.000/250/100 | unverified | missing information | gate de payout no limite mínimo | nota | O-6 | 2026-12-21 |
| U-05 | maxPayoutUsd / maxWithdrawalPct null | 5 | null | unverified | missing information (silêncio) | motor trata como sem teto na matemática (só status `missing` bloqueia) — risco de superestimar payouts se existir teto oculto | badge + nota "silêncio ≠ garantia" | O-6 | 2026-12-21 |
| U-06 | preços ($399/$349/$59/$139/$49) | 5 | — | unverified | missing information (promo vs lista) | taxa entra no F do hedge e no break-even | nota por preset | checkout oficial | 2026-12-21 |
| U-07 | resetFee | 5 | recompra c/ desconto | missing | missing information | reset não é custo fixo no ciclo | campo marcado missing | política de reset é pública (12/10/7%) mas o preço depende do size/checkout | 2026-12-21 |
| U-08 | config do Standard (3% vs 5% daily) | 3 Std | 5% | unverified | missing information | minDays 3 vs 0 depende da config | nota C-6 | checkout | 2026-12-21 |
| U-09 | lot caps (20/ordem, 1 crypto; 40/10/null simultâneos) | 5 | — | unverified | missing information | sizing em MC usa caps? (positionLimits expostos) | notes | O-6 | 2026-12-21 |
| U-10 | On Demand (100%, 35%, 7×0,5%, Striking) | 5 | não modelado | — | unsupported economic functionality | ciclo mais vantajoso fica de fora do ranking | operationalAlert | modelar 3º ciclo quando resolvido C-7 | 2026-12-21 |
| U-11 | Flex P2 6% vs 8% (C-2) | nenhum (Flex sem preset) | — | — | contractual conflict | nenhum (fora de escopo) | — | reconciliar páginas oficiais antes de qualquer preset Flex | 2026-12-21 |
| U-12 | Pro legacy rules (≤28/Set/2026) | 2 Pro | vigente=0 | — | not applicable (legado) | contas antigas fora do preset | — | se necessário, preset histórico separado (nunca misturado) | 2026-12-21 |
| R-1 | versão do catálogo (v3 código vs v4 termo) | metadado | `2026-nov-contractual-v3` | — | user authorization required | nenhum | — | **versão intocada**; decisão do usuário sobre qual rótulo vale | 2026-12-21 |
| R-2 | D8 (sensitivity sweep) | motor MC | gap aberto no roadmap | — | unsupported economic functionality (produto) | varredura de sensibilidade não existe como gate | — | fora do escopo desta auditoria; preservado | 2026-12-21 |
| R-3 | hedge proibido vs `viability` do engine | 5 | Incompatível | — | unsupported economic functionality | toda simulação com hedge é **hipotética** | operationalAlert + viabilidade | usuário deve operar sem hedge para uso contratual | 2026-12-21 |

## 3. Verificações `verified` injustificadas (corrigidas)

A baseline marcava `verified` em ~30 campos materiais sem fonte campo-a-campo.
Correções aplicadas (regra do mais fraco → preset inteiro `unverified`):

1. `evaluationFee` (5 presets) → `unverified` com a divergência de lista.
2. `dailyLossLimit` (5×2 fases) → `unverified` (base C-1).
3. `payoutCycleDays`/`profitSplitPct`/`minProfitableDays`/`minWithdrawalUsd` → `unverified`.
4. `maxPayoutUsd`/`maxWithdrawalPct` de `verified(null)` → `unverified(null)`.
5. `resetFee` verified (=fee) → `missing` (conceito errado de "taxa").
6. `refundOnFirstPayout: verified(true)` → `verified(false)` **com evidência** (O-3/O-5) + `refundOnPayoutNumber: verified(4)`.
7. Metas do Pro e minDays — corrigidos com evidência (§8c/§8d), status `verified` mantido só onde a fonte primária cobre o valor exato.

Campos que **permanecem `verified` com evidência primária**: targets, DD amounts
+ methodology static, minDays, refund flags (Std), activationFee, monthlySubscription.

## 4. Fail-closed — comportamentos verificados

- `validateFirmContract` bloqueia simulação com split/buffer/caps em `missing`
  (testado em `fundingPipsContract.test.ts`).
- `evaluatePayoutEligibility` bloqueia ciclo curto, mínimo de saque, dias
  qualificados e consistência violada (testado).
- Presets incompletos **não somem**: continuam no catálogo, na UI e nas
  simulações de portfólio, com badges e alertas.
- Hipotéticos nunca viram contratos: cenários com hedge ficam rotulados
  (`operationalAlert`), `viability: 'Incompatível'`.

## 5. Campos não suportados pelo motor (não promovidos a regra)

- Consistency 35% + 7 dias ≥0,5% do On Demand → **não aplicado** ao preset.
- Striking System 1% → **não aplicado**.
- Escala de split 60→80→100 → **não aplicada** (80 fixo rotulado).
- Swing +10%, news ±5min, ≤1% risk guideline → documentados, fora do modelo.

**Fim do Estágio D.**
