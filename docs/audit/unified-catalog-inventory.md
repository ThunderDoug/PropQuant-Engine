# Integração unificada · inventário do catálogo

Gerado a partir de `BASE_CATALOG` em 2026-12-22 (versão `2026-nov-contractual-v4`).

**60 presets, 23 firmas.** 49 registros legados e 11 da Lucid por tamanho. Nenhum ID foi criado, removido ou renomeado nesta integração, e nenhum status de verificação foi promovido.

| Compatibilidade | Antes (3c94bb6) | Agora |
|---|---:|---:|
| Compatível | 19 | 16 |
| Com limitações | 31 | 33 |
| Bloqueado | 10 | 11 |

A mudança vem só da Lucid: os presets passaram a declarar as próprias lacunas (hedge, Scaling Plan, LucidScale, limite de saques) e `lucid-50k-flex` passou a bloqueado. "Bloqueado" é um aviso de compatibilidade; não impede abrir o preset.

## Programas das três firmas

| Firma | Programa | Presets | Tamanhos | Fora do catálogo |
|---|---|---:|---|---|
| Lucid Trading | LucidFlex | 4 | 25K 50K 100K 150K | opção DLL On (valores não publicados) |
| Lucid Trading | LucidPro | 3 | 50K 100K 150K | 25K: conflito de daily loss |
| Lucid Trading | LucidDirect | 4 | 25K 50K 100K 150K | — |
| Lucid Trading | LucidDaily | 0 | — | os 4 tamanhos: conflito 40% × 50% |
| Lucid Trading | legados | 3 | 25K 50K 50K | — |
| Funding Pips | 2-Step Standard | 3 | 10K 25K 100K | demais tamanhos |
| Funding Pips | 2-Step Pro | 2 | 10K 100K | demais tamanhos |
| Topstep | Combine + XFA Standard | 1 | 50K | 100K e 150K |
| Topstep | Combine + XFA Consistency | 1 | 50K | 100K e 150K |

Tamanhos não cadastrados ficaram de fora por falta de registro completo; nada foi extrapolado.

## Comparação com as três frentes

Cada frente contém a anterior, então o conjunto final de IDs é igual ao da Topstep (60). Todos os 49 IDs do Stage 0 e os 11 da Lucid estão presentes.

Campos com valor alterado em relação a `3c94bb6`:

| Presets | Campo | Antes → agora |
|---|---|---|
| LucidFlex (4) e `lucid-lucidflex-25k/50k` | piso após saque; lucro líquido do ciclo | ausentes → aplicados |
| LucidPro (3), LucidDirect (4) | meta de lucro e consistência do ciclo | ausentes → aplicados |
| `lucid-50k-flex`, `lucid-lucidflex-25k/50k` | estratégias permitidas | citavam hedge/arbitragem → vazio |
| `lucid-50k-flex` | alerta | ausente → divergência descrita |
| Funding Pips (5) | restrição de notícias; texto do alerta | `false` → `true`; texto desatualizado corrigido |

## Inventário completo

Origem "legado (49)" = conjunto do Stage 0. A coluna Registro aponta para `contractual-uncertainty-register.json`.

| Firma | Programa / modelo | ID | Tamanho | Origem | Verificação | Viabilidade | Compatibilidade | Pendências de verificação | Registro |
|---|---|---|---:|---|---|---|---|---|---|
| Lucid Trading | Futuros $50K Flex | `lucid-50k-flex` | $50K | legado (49) | verified | Ideal | bloqueado | — | — |
| Funding Pips | Standard 2-Step ($100K) | `funding-pips-std-100k` | $100K | legado (49) | unverified | Incompatível | com limitações | Taxa de Avaliação (T); Profit Split (%); Consistência (Funded); Mín. Dias Lucrativos (Payout); Teto de Payout | unc-fp-daily-loss-basis, unc-fp-daily-loss-limits, unc-fp-pro-mindays-date, unc-fp-std-pricing-by-config, unc-fp-on-demand-35, unc-fp-on-demand-striking, unc-fp-weekly-60-tier, unc-fp-caps-and-minimums, unc-fp-refund-policy, unc-fp-prohibited-strategies, unc-fp-evidence-reproducibility |
| Funding Pips | Pro Model ($100K) | `funding-pips-pro-100k` | $100K | legado (49) | unverified | Incompatível | com limitações | Taxa de Avaliação (T); Profit Split (%); Consistência (Funded); Mín. Dias Lucrativos (Payout); Teto de Payout | unc-fp-daily-loss-basis, unc-fp-daily-loss-limits, unc-fp-pro-mindays-date, unc-fp-std-pricing-by-config, unc-fp-on-demand-35, unc-fp-on-demand-striking, unc-fp-weekly-60-tier, unc-fp-caps-and-minimums, unc-fp-refund-policy, unc-fp-prohibited-strategies, unc-fp-evidence-reproducibility, unc-fp-economic-crn-pro-mean |
| FTMO | Standard 2-Step ($100K) | `ftmo-std-100k` | $100K | legado (49) | verified | Ideal | compatível | — | — |
| FundedNext | Stellar 2-Step ($100K) | `fundednext-stellar-100k` | $100K | legado (49) | verified | Moderada | compatível | — | — |
| The 5%ers | High Stakes ($100K) | `the5ers-high-stakes-100k` | $100K | legado (49) | verified | Ideal | compatível | — | — |
| Topstep | Trading Combine ($50K) | `topstep-50k` | $50K | legado (49) | verified | Moderada | com limitações | — | — |
| Apex Trader Funding | Full 50K ($50K) | `apex-50k` | $50K | legado (49) | verified | Incompatível | com limitações | Taxa de Ativação Funded | — |
| Tradeify | Select Flex 50K (Nov/2026) | `tradeify-select-flex-50k` | $50K | legado (49) | verified | Moderada | compatível | — | — |
| Lucid Trading | LucidFlex 50K (Nov/2026) | `lucid-lucidflex-50k` | $50K | legado (49) | verified | Ideal | com limitações | — | — |
| Topstep | Combine 50K · XFA Consistency (Nov/2026) | `topstep-combine-50k-xfa` | $50K | legado (49) | unverified | Moderada | com limitações | Consistência (Avaliação) | — |
| Tradeify | Select Daily 50K (Nov/2026) | `tradeify-select-daily-50k` | $50K | legado (49) | verified | Moderada | compatível | — | — |
| MyFundedFutures | Rapid Intraday 50K (Nov/2026) | `mffu-rapid-intraday-50k` | $50K | legado (49) | verified | Incompatível | compatível | Teto de Payout | — |
| Alpha Futures | Zero 50K (Nov/2026) | `alpha-futures-zero-50k` | $50K | legado (49) | unverified | Moderada | com limitações | Taxa de Avaliação (T) | — |
| Funded Futures Family | Premier+ EOD 50K (Nov/2026) | `fff-premier-plus-eod-50k` | $50K | legado (49) | unverified | Moderada | com limitações | Drawdown Máximo (Avaliação); Drawdown Máximo (Funded) | — |
| Funded Futures Family | Prime 50K (Nov/2026) | `fff-prime-50k` | $50K | legado (49) | unverified | Moderada | com limitações | Taxa de Avaliação (T) | — |
| Goat Funded Futures | Daily Payouts 50K (Nov/2026) | `goat-funded-futures-daily-50k` | $50K | legado (49) | missing | Moderada | bloqueado | Taxa de Avaliação (T); Taxa de Ativação Funded ausente (Taxa de ativação não confirmada no relatório); Drawdown Máximo (Avaliação); Drawdown Máximo (Funded); Consistência (Avaliação); Buffer de Lucro (Funded); Teto de Payout | — |
| Bulenox | Momentum 50K (Nov/2026) | `bulenox-momentum-50k` | $50K | legado (49) | verified | Moderada | com limitações | Taxa de Ativação Funded; Buffer de Lucro (Funded) | — |
| FundedNext Futures | Rapid Daily 50K (Nov/2026) | `fundednext-futures-rapid-daily-50k` | $50K | legado (49) | unverified | Ideal | com limitações | Taxa de Avaliação (T) | — |
| TradeDay | Quick Pay 50K (Nov/2026) | `tradeday-quick-pay-50k` | $50K | legado (49) | unverified | Moderada | bloqueado | Taxa de Ativação Funded ausente (Taxa de ativação em branco no relatório Nov/2026); Drawdown Máximo (Avaliação); Drawdown Máximo (Funded); Buffer de Lucro (Funded); Teto de Payout ausente (Cap não detalhado) | — |
| UProfit | Day EOD 50K (Nov/2026) | `uprofit-day-eod-50k` | $50K | legado (49) | verified | Moderada | compatível | Buffer de Lucro (Funded); Teto de Payout | — |
| Apex Trader Funding | 50K EOD PA (Nov/2026) | `apex-50k-eod-pa` | $50K | legado (49) | unverified | Moderada | bloqueado | Taxa de Ativação Funded ausente (Ativação/mensalidade PA não incluída no promo $35) | — |
| Take Profit Trader | Test+PRO 50K (Nov/2026) | `tpt-test-pro-50k` | $50K | legado (49) | verified | Incompatível | compatível | — | — |
| FundedNext Futures | Flex 50K (Nov/2026) | `fundednext-futures-flex-50k` | $50K | legado (49) | unverified | Moderada | compatível | — | — |
| FTMO | 1-Step 50K CFD (Nov/2026) | `ftmo-1step-50k-cfd` | $50K | legado (49) | missing | Moderada | com limitações | Taxa de Avaliação (T) | — |
| Plutus Trade Base | Lightning / Freedom CFD (Nov/2026) | `plutus-lightning-freedom-50k` | $50K | legado (49) | missing | Moderada | bloqueado | Taxa de Avaliação (T); Meta Fase 1; Drawdown Máximo (Avaliação); Drawdown Máximo (Funded); Consistência (Avaliação) ausente (Regra Best Day varia por plano); Consistência (Funded) ausente (Regra de consistência funded não documentada na fonte deste plano — preencher na re-verificação); Buffer de Lucro (Funded) ausente (N/C); Teto de Payout ausente (N/C) | — |
| FXIFY Futures | Expert 50K (Nov/2026) | `fxify-futures-expert-50k` | $50K | legado (49) | unverified | Moderada | com limitações | Base do teto de saque não verificada — o motor usa o lucro acima do buffer; confirme se o firmante aplica o percentual sobre o lucro total | — |
| FundingTraders | Instant Funding 50K CFD (Nov/2026) | `fundingtraders-instant-50k` | $50K | legado (49) | missing | Moderada | bloqueado | Taxa de Avaliação (T); Teto de Payout ausente (N/C); Target do preset ausente — a simulação usa o valor informado pelo usuário | — |
| OneFunded | 1-Step 50K CFD (Nov/2026) | `onefunded-1step-50k-cfd` | $50K | legado (49) | missing | Moderada | bloqueado | Taxa de Avaliação (T); Meta Fase 1; Drawdown Máximo (Avaliação); Drawdown Máximo (Funded); Consistência (Avaliação); Consistência (Funded); Buffer de Lucro (Funded) ausente (N/C); Teto de Payout ausente (N/C) | — |
| Elite Trader Funding | 1-Step 50K (Nov/2026) | `elite-trader-1step-50k` | $50K | legado (49) | unverified | Incompatível | com limitações | Taxa de Avaliação (T) | — |
| Blue Guardian | Futures / Challenge 50K (Nov/2026) | `blue-guardian-50k` | $50K | legado (49) | missing | Moderada | bloqueado | Taxa de Avaliação (T); Taxa de Ativação Funded ausente (N/C); Drawdown Máximo (Avaliação); Drawdown Máximo (Funded); Consistência (Avaliação); Consistência (Funded); Buffer de Lucro (Funded); Mín. Dias Lucrativos (Payout) ausente (N/C); Lucro Mínimo Diário (Payout) ausente (N/C); Teto de Payout | — |
| FTMO | Standard 2-Step ($10K) | `ftmo-std-10k` | $10K | legado (49) | verified | Ideal | compatível | — | — |
| FTMO | Standard 2-Step ($25K) | `ftmo-std-25k` | $25K | legado (49) | verified | Ideal | compatível | — | — |
| Funding Pips | Standard 2-Step ($10K) | `funding-pips-std-10k` | $10K | legado (49) | unverified | Incompatível | com limitações | Taxa de Avaliação (T); Profit Split (%); Consistência (Funded); Mín. Dias Lucrativos (Payout); Teto de Payout | unc-fp-daily-loss-basis, unc-fp-daily-loss-limits, unc-fp-pro-mindays-date, unc-fp-std-pricing-by-config, unc-fp-on-demand-35, unc-fp-on-demand-striking, unc-fp-weekly-60-tier, unc-fp-caps-and-minimums, unc-fp-refund-policy, unc-fp-prohibited-strategies, unc-fp-evidence-reproducibility |
| Funding Pips | Standard 2-Step ($25K) | `funding-pips-std-25k` | $25K | legado (49) | unverified | Incompatível | com limitações | Taxa de Avaliação (T); Profit Split (%); Consistência (Funded); Mín. Dias Lucrativos (Payout); Teto de Payout | unc-fp-daily-loss-basis, unc-fp-daily-loss-limits, unc-fp-pro-mindays-date, unc-fp-std-pricing-by-config, unc-fp-on-demand-35, unc-fp-on-demand-striking, unc-fp-weekly-60-tier, unc-fp-caps-and-minimums, unc-fp-refund-policy, unc-fp-prohibited-strategies, unc-fp-evidence-reproducibility |
| Funding Pips | Pro Model ($10K) | `funding-pips-pro-10k` | $10K | legado (49) | unverified | Incompatível | com limitações | Taxa de Avaliação (T); Profit Split (%); Consistência (Funded); Mín. Dias Lucrativos (Payout); Teto de Payout | unc-fp-daily-loss-basis, unc-fp-daily-loss-limits, unc-fp-pro-mindays-date, unc-fp-std-pricing-by-config, unc-fp-on-demand-35, unc-fp-on-demand-striking, unc-fp-weekly-60-tier, unc-fp-caps-and-minimums, unc-fp-refund-policy, unc-fp-prohibited-strategies, unc-fp-evidence-reproducibility, unc-fp-economic-crn-pro-mean |
| FundedNext | Stellar 2-Step ($15K) | `fundednext-stellar-15k` | $15K | legado (49) | verified | Moderada | compatível | — | — |
| FundedNext | Stellar 2-Step ($25K) | `fundednext-stellar-25k` | $25K | legado (49) | verified | Moderada | compatível | — | — |
| The 5%ers | High Stakes ($10K) | `the5ers-high-stakes-10k` | $10K | legado (49) | verified | Ideal | compatível | — | — |
| The 5%ers | High Stakes ($20K) | `the5ers-high-stakes-20k` | $20K | legado (49) | verified | Ideal | compatível | — | — |
| OneFunded | 1-Step 10K CFD | `onefunded-1step-10k-cfd` | $10K | legado (49) | unverified | Moderada | bloqueado | Taxa de Avaliação (T); Meta Fase 1; Consistência (Avaliação); Consistência (Funded); Teto de Payout ausente (Cap N/C) | — |
| OneFunded | 1-Step 25K CFD | `onefunded-1step-25k-cfd` | $25K | legado (49) | unverified | Moderada | bloqueado | Taxa de Avaliação (T); Meta Fase 1; Consistência (Avaliação); Consistência (Funded); Teto de Payout ausente (Cap N/C) | — |
| Lucid Trading | LucidFlex 25K | `lucid-lucidflex-25k` | $25K | legado (49) | verified | Ideal | com limitações | — | — |
| Tradeify | Select Flex 25K | `tradeify-select-flex-25k` | $25K | legado (49) | unverified | Moderada | com limitações | Taxa de Avaliação (T); Teto de Payout | — |
| FundedNext Futures | Flex 25K | `fundednext-futures-flex-25k` | $25K | legado (49) | unverified | Moderada | com limitações | Taxa de Avaliação (T); Teto de Payout | — |
| Bulenox | Momentum 25K | `bulenox-momentum-25k` | $25K | legado (49) | verified | Moderada | com limitações | Taxa de Ativação Funded; Buffer de Lucro (Funded) | — |
| UProfit | Day EOD 25K | `uprofit-25k-eod` | $25K | legado (49) | unverified | Moderada | com limitações | Taxa de Ativação Funded; Buffer de Lucro (Funded); Teto de Payout | — |
| Take Profit Trader | Test+PRO 25K | `tpt-test-pro-25k` | $25K | legado (49) | verified | Incompatível | compatível | — | — |
| Apex Trader Funding | 25K EOD PA | `apex-25k-eod` | $25K | legado (49) | unverified | Moderada | bloqueado | Taxa de Ativação Funded ausente (Taxa PA não incluída no promo $29) | — |
| Lucid Trading | LucidPro 50K (2026.11) | `lucid-trading-lucidpro-50k` | $50K | Lucid por tamanho | verified | Ideal | com limitações | — | unc-lucidpro-position-limits-units, unc-lucidpro-refund |
| Lucid Trading | LucidPro 100K (2026.11) | `lucid-trading-lucidpro-100k` | $100K | Lucid por tamanho | verified | Ideal | com limitações | — | unc-lucidpro-position-limits-units, unc-lucidpro-refund |
| Lucid Trading | LucidPro 150K (2026.11) | `lucid-trading-lucidpro-150k` | $150K | Lucid por tamanho | verified | Ideal | com limitações | — | unc-lucidpro-position-limits-units, unc-lucidpro-refund |
| Lucid Trading | LucidFlex 25K (2026.11) | `lucid-trading-lucidflex-25k` | $25K | Lucid por tamanho | verified | Ideal | com limitações | — | unc-lucidflex-refund, unc-lucidflex-dll-on-amounts |
| Lucid Trading | LucidFlex 50K (2026.11) | `lucid-trading-lucidflex-50k` | $50K | Lucid por tamanho | verified | Ideal | com limitações | — | unc-lucidflex-refund, unc-lucidflex-dll-on-amounts |
| Lucid Trading | LucidFlex 100K (2026.11) | `lucid-trading-lucidflex-100k` | $100K | Lucid por tamanho | verified | Ideal | com limitações | — | unc-lucidflex-refund, unc-lucidflex-dll-on-amounts |
| Lucid Trading | LucidFlex 150K (2026.11) | `lucid-trading-lucidflex-150k` | $150K | Lucid por tamanho | verified | Ideal | com limitações | — | unc-lucidflex-refund, unc-lucidflex-dll-on-amounts |
| Lucid Trading | LucidDirect 25K (2026.11) | `lucid-trading-luciddirect-25k` | $25K | Lucid por tamanho | verified | Moderada | com limitações | Target do preset ausente — a simulação usa o valor informado pelo usuário | unc-luciddirect-payout-tier-6plus, unc-luciddirect-25k-mll-listing, unc-luciddirect-trading-days-listing, unc-luciddirect-live-structure-terms |
| Lucid Trading | LucidDirect 50K (2026.11) | `lucid-trading-luciddirect-50k` | $50K | Lucid por tamanho | verified | Moderada | com limitações | Target do preset ausente — a simulação usa o valor informado pelo usuário | unc-luciddirect-payout-tier-6plus, unc-luciddirect-trading-days-listing, unc-luciddirect-live-structure-terms |
| Lucid Trading | LucidDirect 100K (2026.11) | `lucid-trading-luciddirect-100k` | $100K | Lucid por tamanho | verified | Moderada | com limitações | Target do preset ausente — a simulação usa o valor informado pelo usuário | unc-luciddirect-payout-tier-6plus, unc-luciddirect-trading-days-listing, unc-luciddirect-live-structure-terms |
| Lucid Trading | LucidDirect 150K (2026.11) | `lucid-trading-luciddirect-150k` | $150K | Lucid por tamanho | verified | Moderada | com limitações | Target do preset ausente — a simulação usa o valor informado pelo usuário | unc-luciddirect-payout-tier-6plus, unc-luciddirect-trading-days-listing, unc-luciddirect-live-structure-terms |
