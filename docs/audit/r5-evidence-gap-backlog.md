# R5 · Backlog de Lacunas de Evidência (contratual + dependência + cenários salvos)

> **Acesso às fontes:** 2026-12-10 · Regras: **nunca promover status sem suporte adequado;
> preservar a lacuna quando não houver verificação.** Nenhum campo/valor alterado nesta rodada.

## 1 · §7 · Backlog contratual (estado R4 intacto)

Estado verificado em R4 (registro `r4-2026-12-10`, audit-provenance): **1.180 campos**
(1.009 verified / 130 unverified / 41 missing); **38 de 49 presets sem `sourceUrls`**;
**759 campos verified sem URL/campo-fonte**; 14 campos com URL por campo. Zero alterações desde.

### 1.1 Priorização (Tier = valor para defensibilidade)

| Tier | Escopo | Por quê | Ação |
|---|---|---|---|
| **T1** | Presets usados em testes/goldens (`lucid-50k-flex`, `fundednext-*`, `topstep-*`, `fxify*`, `ftmo-*`, `apex-*`) + campos do caminho crítico do MC (evaluationFee, phase targets, DDs, minDays, profitSplit, consistency) | Qualquer calibração futura e qualquer auditoria passam por aqui primeiro | Completar `sourceUrls` campo-a-campo com domínio oficial; subir unverified→verified só com URL+data+escopo exato |
| **T2** | Os 11 presets que JÁ têm `sourceUrls` parciais (flex-50k/flex-25k/fxify-expert-50k etc. — 14 URLs por campo em R4) | Trabalho iniciado; fechar os campos restantes do mesmo plano | Estender o padrão R4 (`sourceUrl` na 4ª posição de `makeVerified`) |
| **T3** | Demais 27 presets sem URL e os 759 verified sem fonte | Volume; risco contratual menor para a análise atual | Fila; usar datasets abertos Cat 2 (PropFirmVS/PropLumio) apenas como CORROBORAÇÃO — a verificação final exige fonte oficial do firmante |

### 1.2 Evidência oficial localizada em 2026-12-10 (§7) — **registrada, não aplicada**

| URL oficial | Escopo exato | Campos que PODEM suportar (após match campo-a-campo) | Conflito |
|---|---|---|---|
| `intercom.help/fxify/en/articles/14834571-the-2-phase-standard-account` (2026-05-06) | FXIFY 2-Phase **Standard (forex)**: alvo 10/5%, DLL 4%, MDD 10% HWM, min 5d/fase, split 80→90, refund 100% c/ 1º payout | preset FXIFY 2-phase: profitSplit, phase targets, dd, minTradingDays, feeRefund | nenhum conhecido |
| `intercom.help/fxify-futures/en/articles/10670377-…add-ons-work` (2025-11-11) | FXIFY Futures add-ons: split Standard 80→90, Expert 90→100; DLL removível (Expert); preço 10% | presets FXIFY Futures Expert/Standard: profitSplit + add-on notes | reviews alegam "escada 60→100%" — conceito (saque vs split) divergente → **conflito aberto** |
| `fxifyfutures.com/faqs/flex-plan/flex-plan-payout-policy/` (2026-09-28) | FXIFY **Flex**: 5 winning days ($150/$200/$250), min payout $500–1500, ciclo 50% c/ cap $2k–3k, consistency 40%, split 90/10 (add-on 100%), MDD trava no inicial pós-saque | preset FXIFY Flex: winningDays, thresholds, caps, consistency, split, payout rules | reviews TradersPost/propfarmsfinder/futurespropfirms (escada 60→100 citando help center) — não achada página oficial da escada |
| `blog.traderspost.io/article/prop-firm-profit-split` (2026-09-16) | Secundário: descreve escada 60→100 (5 saques) citando ajuda oficial ^1 | só como pista de URL oficial a caçar | secundário × (ausência de) oficial |

**Decisão:** valores/status **intocados**. Próximo passo (fila T1): abrir cada URL oficial, comparar
valor-por-valor com o preset, e só então promover com `makeVerified(v, eff, methodology, sourceUrl)`
— match exato obrigatório; divergência ⇒ manter `unverified` + nota de conflito (padrão R3/R4).

### 1.3 Datasets abertos como apoio (Cat 2 — nunca sozinhos para `verified`)

- PropFirmVS (Zenodo 10.5281/zenodo.24008179, CC BY) — 1.272 programas, regras; vazios = unverified.
- PropLumio (`last_verified` por linha + log de mudanças) — bom para DATAS de vigência.
- PropSim Index — exige (a) n de firmas/contas publicado e (b) definição do win rate, antes de
  qualquer uso quantitativo.

## 2 · §8 · Dependência entre contas + estado de reset (dados necessários)

### 2.1 Por que `0,52 / 0,28 / 0,14` NÃO é correlação empírica

Esses números são o **vetor de probabilidade de estados mutuamente exclusivos** de um cenário
(`outcomeType` soma 1 em `jointScenarioEngine`) — uma distribuição de probabilidade de 3 categorias,
não uma medida de co-movimento entre contas. **Correlação empírica exige pares de outcomes
sincrizados no tempo** (retornos diários de conta A × conta B no mesmo dia) e o motor sequencial
atual não modela dependência entre contas (`sim.crossAccountCorrelation` = campo `missing` no
registro de proveniência). Qualquer número de correlação hoje seria inventado.

### 2.2 Dados necessários para estimar dependência (aquisição futura)

1. **Painel conta-dia pareado:** mesmo dia, ≥2 contas do mesmo trader (ou mesmo firmante) com net
   diário → correlação de Pearson/Spearman dos retornos + matriz de co-breach (P(ambas breach no
   mesmo dia/sem)).
2. **Cauda:** contas em stress simultâneo (regime de alta volatilidade) — exigir janela que inclua
   ao menos 1 evento de mercado adverso documentado; métrica de co-exceedance (percentil 5%).
3. **Temporal:** estabilidade da correlação (janelas móveis 30/60 dias) — literatura R4 (0,01–0,25,
   variável no tempo, caudas em stress) serve apenas como PRIOR, nunca como valor calibrado.
4. **Exposição compartilhada:** mesmo trader alavancado em N contas do mesmo firmante = fator comum
   (mesmo fluxo de ordens) — dado necessário: identidade pseudonimizada de trader ↔ contas.

### 2.3 Estados de vida e fluxos de caixa de reset/tentativas (modelo futuro, sem número arbitrário)

Estados mínimos por conta: `ativo` → {`falhou_eval`, `breach_funded`, `pago`} →
{`reset_comprado`, `nova_tentativa`, `terminado`}. Fluxos de caixa observáveis em dados:
`resetFee` (se existir no plano), `novoEvaluationFee`, `refund` (regra), `payouts`, `custo de
capital parado`. **Proibido** (regra R5): atribuir probabilidade de reset ou custo de reset sem
dado — o backlog apenas define O QUE medir. Dado mínimo: contas com múltiplas tentativas
(agregado "83.8% compram outra tentativa" do PropSim é Cat 2 e insuficiente: sem n, sem
firmante/plano, sem custo).

## 3 · §9 · Qualidade de evidência dos cenários salvos (estado atual + plano de melhoria)

### 3.1 O que `SavedSimulation` preserva HOJE (verificado em código)

| Item | Estado | Evidência |
|---|---|---|
| Versão do contrato | ✅ `contractVersion` | `src/types/quant.ts` SavedSimulation |
| Proveniência de campos | ✅ `evidenceSnapshot` = `buildScenarioEvidence(firm)` (status/URL/data por campo, R3) | `App.tsx handleSaveSimulation` |
| Contagem de avisos | ✅ `unverifiedWarningCount` | idem |
| Inputs do cenário | ✅ `arbitrageInputs` (clone) | idem |
| **Opções e resumo do Monte Carlo** (modo, N, seed, custo/dia, `fundedWinRatePct`, E, IC95, payout, neg, breach, horizonte) | ❌ NÃO salvos — estado do MC vive em `MonteCarloModule` (useState local), fora do registro | leitura de `MonteCarloModule.tsx` |
| **Status de calibração dos parâmetros estocásticos** (92/58/0.75 → `unverified`, registro `r4-2026-12-10`) | ❌ não snapshotado no registro salvo | registro só em `provenance.ts` |
| Dataset/versão/período/amostra/IC de origem | ❌ não existem (não há dataset — §2) | — |

### 3.2 Plano de melhoria (definido aqui; implementação só com evidência + testes independentes)

1. **F1 (curto):** estender `SavedSimulation` com `mcContext` {mode, numRuns, seed,
   executionCostPerDayUsd, fundedWinRatePct, winRatePct, hedgeFactorMode, runSeedStrategy} +
   `keyOutputs` {expectedNetUsd, ci95, payoutSuccessRatePct, negativeOutcomeRatePct,
   stopOutRatePct, avgDaysToFinish} + `calibrationSnapshot`
   [{param, value, status:'unverified', registry:'r4-2026-12-10'}].
   Teste: roundtrip save/load preserva campos; status sempre ≠ `calibrated`.
2. **F2:** exibir no card do cenário salvo o selo "ilustrativo (não calibrado)" quando
   qualquer parâmetro estocástico estiver no snapshot.
3. **F3:** quando existir dataset real (§2), gravar `datasetRef` {nome, versão, período, n,
   IC} — bloquear exportação como "validado" sem ele (gate de evidência).
4. **Ordem:** F1 → F2 → F3; nenhum altera resultados numéricos (apenas persistência/apresentação);
   nenhum promove status.

## 4 · Regras de promoção de status (resumo executivo do backlog)

| Situação | Ação |
|---|---|
| URL oficial + match exato de valor + data + escopo do plano | `unverified→verified` via `makeVerified` + nota |
| Só dataset aberto Cat 2 / review / agregado | manter status; registrar URL+data como corroborativa |
| Divergência oficial × secundário | manter `unverified` + nota de conflito (ex.: FXIFY escada) |
| Campo sem verificação | preservar lacuna (41 missing intactos) |
| `calibrated` | **exige** dataset reprodutível + método + IC — proibido nesta rodada |
