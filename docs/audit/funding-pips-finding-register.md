# Funding Pips — Registro de Achados da Auditoria Independente (Estágio J)

**Data:** 2026-12-21 · **Método:** segunda passada independente (verificação dos
resultados da implementação contra as fontes e o código, não repetição do relatório).

## 1. Verificações independentes (10 itens do Estágio J)

1. **Evidência oficial por campo material** ✔ — targets/DDL/DD/minDays/refund
   citam T&C §§8a–8d/Get Started; restantes explicitamente `unverified`/`missing`.
2. **A fonte suporta o campo exato** ✔ — cada nota cita o parágrafo; nenhum
   campo usa fonte que não fala dele (preços usam S apenas como nota de conflito).
3. **Programa correto** ✔ — regras do Standard nunca aplicadas ao Pro pós-correção
   (metas 6/6, minDays 0, sem refund, ciclo 7d — testes de isolamento).
4. **Scaling por tamanho** ✔ — só % documentadas escalam; 1% do minWithdrawal
   marcado ⚠; positionLimits não escalado por inferência.
5. **Preset = contrato** ✔ com ressalvas U-01/U-05 (rotuladas no preset).
6. **Engine implementa a regra** ✔ — estático/equity, DLL assinada + fronteira,
   ciclo/mínimo fail-closed (testes hand-checked).
7. **Sequência de payout** ✔ — caps→mínimo→split, ordem rotulada como default
   técnico (não evidenciada).
8. **Propagação de incerteza** ✔ — badge `Pendente`, `missingReason` em todo
   campo não verificado, `operationalAlert` em todos os 5.
9. **UI comunica limitações** ✔ — testes de render contêm alerta de hedge,
   viabilidade `Incompatível`, badge Pendente.
10. **Portfólio/correlação** ✔ — joint ≠ produto das marginais (teste).

## 2. Registro de achados

| ID | Sev | Descrição | Evidência | Arquivos | Impacto econômico | Resolução | Teste | Risco residual |
|---|---|---|---|---|---|---|---|---|
| FP-01 | **Critical** | Metas do Pro erradas (8/5 herdadas do Standard) | T&C §8c vs baseline | `propFirms2026.ts` | avaliação falsa de dificuldade; ranking invertido | **corrigido** 6/6 (100k e 10k) | `fundingPipsContract` isolamento/size | nenhum |
| FP-02 | **Critical** | `refundOnFirstPayout: true` em todos (reembolso real: 4º reward, Std only) | Get Started + blog | `propFirms2026.ts`, reflete em MC/arbitrage | infla 1º payout em $fee; break-even errado | **corrigido**: `false` + `refundOnPayoutNumber: 4` no Std | arbitrage hand-check N=1/N=4 | nenhum |
| FP-03 | **High** | minDays Pro=2 e Std=0 (vigente: Pro 0; Std 3 na config 5%) | T&C §8d | `propFirms2026.ts` | gate de fase errado nos dois sentidos | **corrigido** 0/3 | contract minDays | config 3% do Std (0 dias) fica fora — U-08 |
| FP-04 | **High** | `verified` injustificado em ~30 campos materiais | Estágio B/D | `propFirms2026.ts` | aprovação incorreta de presets | **rebaixado** p/ `unverified`; só evidência primária mantém `verified` | status/notes tests | help center (O-6) pendente |
| FP-05 | **High** | DLL reset 17:00 America/New_York (contrato: 00:00 CEST) | T&C §8b | `propFirms2026.ts` | sessões de perda diária deslocadas 6–7h | **corrigido** `00:00 Europe/Berlin` | DLL reset test | baseline maior(saldo,eq) não modelada (U-01, conservador) |
| FP-06 | **Medium** | `payoutCycleDays: 7` + split fixo 80 sem nomear o ciclo | S-2/S-3/S-6 | `propFirms2026.ts` | elegibilidade e caixa errados em ±1 ciclo | **corrigido**: Std Bi-Weekly 14d/80, Pro Weekly 7d/80, ambos ⚠ + alerta dos ciclos não modelados | payout cycle test | datas exatas de ciclo = S (U-02) |
| FP-07 | **Medium** | `maxPayoutUsd/maxWithdrawalPct` `verified(null)` = silêncio tratado como fato | termo §16 | `propFirms2026.ts` | payout sem teto na matemática | `unverified(null)` + nota "silêncio ≠ garantia" | caps test | teto oculto possível (U-05) |
| FP-08 | **Medium** | `resetFee = fee` verificado (conceito errado) | blog oficial | `propFirms2026.ts` | custo de ciclo errado | `missing` + nota recompra 12/10/7% | resetFee test | preço de recompra por size (U-07) |
| FP-09 | **Medium** | Preços divergem da lista Nov/2026 (C-5/C-6) | S-6/S-7 | `propFirms2026.ts` | F do hedge e break-even | `unverified` + nota por preset | notes test | checkout (U-06) |
| FP-10 | **Medium** | `permittedStrategies: 'Hedge externo'/'Arbitragem…'` contradiz §9b | T&C §9b | `propFirms2026.ts` | usuário pode achar que hedge é permitido | **corrigido** texto do §9b + `viability: 'Incompatível'` + `operationalAlert` | strategies/UI tests | nenhum |
| FP-11 | **Low** | minProfitableDays 1/2 sem base nos ciclos modelados | S-2/S-6 | `propFirms2026.ts` | gate extra que não existe | **corrigido** 0 ⚠ (7×0,5% só no On Demand) | payout gate test | On Demand não modelado (U-10) |
| FP-12 | **Low** | minWithdrawal $50/$100 fixos vs 1% do tamanho | painel (S) | `propFirms2026.ts` | gate mínimo errado em 25k/100k | **corrigido** $1.000/$250/$100 ⚠ | min withdrawal test | fonte primária pendente (U-04) |
| FP-13 | **Low** | 10k/25k sem `sourceUrls` | baseline | `propFirms2026.ts` | rastreabilidade | adicionadas 3 URLs oficiais | sources test | nenhum |
| FP-14 | **Info** | Anti-monotonicidade WR×consolidado no mirror-arbitrage | §E.8.5 | motor (comportamento) | ranking por passagem ≠ caixa | **decomposta e documentada**; teste pina o mecanismo | CRN test | decisão de usuário (objetivo) |
| FP-15 | **Info** | Discrepância v3 (código) vs v4 (termo) na versão do catálogo | `catalogStorage.ts:18` | — | nenhum | **intocado**; registrado (R-1) | version pin test | decisão de usuário |
| FP-16 | **Info** | Help center (O-6) inacessível no fetch | §B | — | bloqueia U-02/04/05/09 | tentativas encerradas sem sucesso; lacuna explícita | — | re-tentar com URL correta depois |

**Critical/High:** FP-01..FP-05 — todos **corrigidos** e cobertos por teste.
Nenhum Critical/High permanece aberto; os itens abertos são Medium/Low/Info com
dono e resolução definidos (§uncertainty).

## 3. Testes não enfraquecidos

`git diff` confirma que **nenhum teste existente foi alterado ou removido**;
apenas `tests/fundingPipsContract.test.ts` (18) e
`tests/fundingPipsEconomic.test.tsx` (22) foram adicionados.

**Fim do Estágio J.**
