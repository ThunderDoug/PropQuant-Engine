# R6 · FXIFY & Contractual Evidence Update (Workstream E)

> **Acesso às fontes:** 2026-12-10 · **Nenhum status promovido sem match exato** ·
> conflitos preservados · lacunas 38 presets/759 campos **registradas, não ocultadas**.

## 1 · Evidência OFICIAL localizada (prioridade 1–2 do backlog R5)

| # | URL oficial | Dono | Data da página | Conteúdo exato (regras) |
|---|---|---|---|---|
| 1 | `fxifyfutures.com/faqs/general-rules/funded-account-parameters-overview/` | FXIFY Futures | atualizado **2026-09-28** | **Flex Funded:** MDD EOD trailing $50k 3,5% ($1.750) / $100k 3,25% / $150k 3%; DLL 2% **soft breach**; consistency 40%; payout a cada **5 winning days** (thresholds $150/$200/$250); split **90/10** (add-on 100%); min payout $500/$1.000/$1.500; cap 50% dos retornos → $2k/$2,5k/$3k; **reset: eval Flex $89/$149/$209; FUNDED sem reset (hard breach ⇒ conta desativada)**; Direct: sem reset ⇒ recompra |
| 2 | `intercom.help/fxify-futures/en/articles/10236063-funded-account-parameters` | FXIFY Futures (help oficial) | **2025-11-11** | **Standard:** MDD 4%, DLL 2%, consistency 30%, payout 14d após 1º trade e depois cada 14d. **Expert:** MDD 4–5%, DLL 3%, consistency 40% (**só funded**), payout 14d. **Sim Live:** consistency 20%, DLL 2,5%. **Funded não pode ser resetado** |
| 3 | `intercom.help/fxify-futures/en/articles/10670377-how-do-fxify-futures-add-ons-work` | FXIFY Futures | 2025-11-11 | Split: Standard 80→90; **Expert 90→100**; add-on remove DLL (Expert); preço 10% |
| 4 | `fxifyfutures.com/faqs/flex-plan/flex-plan-payout-policy/` | FXIFY Futures | 2026-09-28 | (já no R5) política Flex completa |
| 5 | `fxifyfutures.com/faqs/direct-plan/direct-plan-payout-policy/` | FXIFY Futures | 2026-09-28 | Direct: 90/10, consistency 25%, caps $1k–3,5k, profit goals $1,5k–9k |
| 6 | `intercom.help/fxify/en/articles/14834571-the-2-phase-standard-account` | FXIFY (forex) | 2026-05-06 | (já no R5) 2-Phase Standard |

## 2 · Conflito escada 60→100 × split 90→100 — RESOLVIDO CONCEITUALMENTE / parcialmente verificado

**Achado:** são **dois conceitos distintos coexistindo**:
- **Profit split** (fatia da reta): Expert **90% → 100% com add-on** — oficial (fonte 3).
- **Escada de saque** (% do lucro ACIMA do buffer liberado por payout): 1º saque **60%** já está
  **verificado no preset** `fxify-futures-expert-50k` campo `fundedRules.maxWithdrawalPct = 60`
  com `sourceUrl` do help oficial (10236063) desde o R4. Rungs 70/80/90/100 aparecem apenas em
  **secundário** (PropFirmMap review 2026-08-17, citando `fxifyfutures.com/programs/standard` —
  página não recuperável neste ambiente: `fetch_page` restrito a github/npm/pypi).

**Decisão (regra §6):** conflito **preservado como parcialmente resolvido** — 60% oficial ✓;
rungs 2–5 **permanecem `unverified`/secundários**; reviews não promovem nada. Página oficial
`/programs/standard` é o próximo alvo de verificação (fila T1).

### 2.1 Conflito novo detectado (preservado, sem mudança)

Preset `fxify-futures-expert-50k` (contractVersion **2026.11**, effectiveDate 2026-11-01) diz:
`dailyLossLimit = none/hard` e `consistency eval = 40%`. O artigo oficial #2 (2025-11-11) diz:
Expert **DLL 3% soft** e consistency 40% **só no funded**. → Provável mudança de plano
(Nov/2026) vs artigo (Nov/2025); **período efetivo divergente registrado**; preset mantém status
atual (verificado com fonte mais nova); artigo antigo fica como evidência datada — **não
rebaixar nem promover** sem página do plano 2026.11.

## 3 · Backlog 38 presets / 759 campos (prioridade 4–5)

Estado auditado em 2026-12-10 (`audit-provenance`): inalterado — **38/49 presets sem
`sourceUrls`; 759 verified sem URL por campo; 14 URLs por campo; registro `r4-2026-12-10`**.

Priorização mantida (R5 §1.1) + regra de promoção (R5 §4): T1 (presets em teste + caminho
crítico) → T2 (11 já com URLs) → T3 (demais; datasets abertos PropFirmVS/Zenodo e PropLumio
servem SÓ como corroboração — a verificação final exige fonte oficial do firmante).

**Regras contractuais mais influentes** (impacto direto no E do motor) — ordem de ataque T1:
1. `profitSplitPct` (sensibilidade R4: split 80/90/100 → E −2902/−2705/−2533);
2. `evaluationFeeUsd` (49/98/147 → −2594/−2705/−2817);
3. `maxDrawdown` (funded/eval) e `dailyLossLimit` (parametrizam stop/F);
4. `phase1/2Target` + `minTradingDays` (horizonte);
5. `consistency` (bloqueio de payout);
6. payout buffers/caps/thresholds (eligibility).

**Nenhum campo alterado nesta rodada** (não houve match campo-a-campo concluído com período
efetivo idêntico — ver 2.1). URLs+datas registradas acima alimentam a fila T1.

## 4 · Lacunas restantes (§10 avaliação)

- FXIFY: rungs 70–100 da escada; página `/programs/standard`; DLL/consistency do plano
  Expert 2026.11.
- 38 presets / 759 campos: integrais (fila T1–T3).
- Dados de desempenho funded: nenhum (R5 §2 segue válido — Workstream A/B agora RECEBERIAM o
  dado quando existir).
