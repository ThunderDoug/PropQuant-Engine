# R7 · Findings & Next Priorities (roadmap)

> **Data:** 2026-12-10 · **Branch:** `arena/e669dd13-propquant-engine` · **Ciclo:** R7 (audit & defect-correction)
> Relatório principal: `docs/audit/r7-independent-integration-audit.md`.

## 1 · Findings → tratamento

| Finding | Classificação | Tratamento no R7 | Estado |
|---|---|---|---|
| D1 · daily re-alavancava brokerCum bruto (divergia do R1 §5) | High | FIX4 + T6 paridade +3 goldens justificados | **fechado** |
| D2/D3 · selo de evidência forjável via snapshot editado | High | FIX3 (strip + registro vivo) + r7-T4 | **fechado** |
| D5 · gate contornável por meta trocada pós-validação | High | FIX2 (`parseAndAnalyze` single-call) + r7-T7/T8 | **fechado** |
| D16 · `normalizeDate` aceitava datas impossíveis (rollover) | Medium | FIX1 (roundtrip) + r7-T1/T2 | **fechado** |
| L1 · matriz user_provided (helper "sozinho" × gate "com método") | Informational | contrato fixado em r7-T3, sem mudança | **fechado** |
| L2 · `Documentacao_Obsidian` ausente | Informational | limitação registrada | **aberto (externo)** |
| L3 · sem harness de interação React | Informational | limitação registrada | **aberto** |

## 2 · Prioridades para R8 (não inicia neste ciclo)

1. **Harness de testes de componentes** (RTL/jsdom ou equivalente) — fecharia a lacuna de L3:
   testar `runAnalysis`/`DatasetModule` no nível do evento de usuário e o payload de AI em render.
   Esforço: médio. Bloqueia: regressões de UI hoje cobertas só na lógica pura.
2. **Obsidian** — quando `Documentacao_Obsidian` for fornecido: auditar docs Obsidian vs audits
   (§1 do R7 ficou Blocked by missing evidence para esse sub-workstream).
3. **Rungs 70–100 da escada de payouts** — exigem acesso live a `fxifyfutures.com/programs/standard`
   (só fonte secundária hoje). Sem isso, mantêm `unverified`.
4. **Conflito DLL Expert** (artigo 2025-11-11 × preset 2026.11) — re-verificar com fonte vigente
   2026.11 quando houver acesso live; preservar conflito até lá.
5. **Field-level provenance** — 759 campos `verified` sem URL por campo (audit-provenance);
   priorizar URL por campo nos presets mais usados (lucid, mffu, apex, tradeify…).
6. **Dataset de outcomes diários funded** — continua inexistente publicamente (R5 §2/§7);
   qualquer calibração de `fundedWinRate` depende de coleta própria → requisito mínimo R5
   (6 contas × 400 dias, 12 meses, DEFF 1,5–2) segue como meta.
7. **Economia de escopo MC × daily** — a diferença declarada (E = livros combinados vs
   finalNet = caixa) pode ganhar um toggle de visualização na UI se usuários confundirem;
   não é defeito (documentado em `r7-mc-daily-reconciliation.md` §3).

## 3 · O que NÃO muda

- `fundedWinRate = 92%` segue ilustrativo/`unverified` até gate passar com dado real (não há).
- Gate de9 checks, constantes R5, estimand R1, contratos2026.11 — inalterados.
- PR #19 permanece OPEN sem merge; sem tags, sem release, sem brokers live.
- Goldens R1–R6 restantes preservados (290/290).

## 4 · Estado dos workstreams (§14)

| Workstream | Classificação |
|---|---|
| A · Pipeline adversarial | Passed after correction (D16) |
| B · Estatística independente | Passed |
| C · Segurança do gate | Passed after correction (D5) |
| D · SavedSimulation | Passed after correction (D2/D3) |
| E · MC × daily | Passed after correction (D1) |
| F · Custos | Passed |
| G · Sensibilidade/banner | Passed |
| H · Evidência contractual | Passed with limitations (rungs/conflito/Obsidian) |
| I · AI/API | Passed with limitations (harness de UI) |
