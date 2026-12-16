# R7 · Independent Integration & Quantitative Integrity Audit (relatório principal)

> **Ciclo:** R7 — audit & defect-correction cycle (não expansão de features) · **Data:** 2026-12-10
> **Branch:** `arena/e669dd13-propquant-engine` (base `6b1e093`) · **PR:** #19 (OPEN, **não mergeado**)
> **Escopo entregue:** 4 defeitos corrigidos · 6 docs · bateria 290/290 · tsc 0 · build OK · audits exit 0

## 1 · Veredito

**R6 é estruturalmente consistente INTEGRADAMENTE após4 correções de defeitos reais encontrados
neste ciclo.** Nenhum achado bloqueia a prontidão de R6 para revisão humana; nenhum parâmetro foi
recalibrado, nenhum estimand mudou, 92% segue intacto e ilustrativo. O pipeline prova a consistência
integrada exigida (UI → engine → API → persistence → export → AI) com testes independentes — não
apenas com os testes do próprio impl.

**Workstreams:** A (pipeline) *Passed after correction* · B (estatística) *Passed* · C (gate)
*Passed after correction* · D (SavedSimulation) *Passed after correction* · E (MC×daily)
*Passed after correction* · F (custos) *Passed* · G (sensibilidade) *Passed* · H (evidência)
*Passed with limitations* · I (AI/API) *Passed with limitations*.

## 2 · Metodologia

1. **Discovery (§1):** Obsidian verificado primeiro — `Documentacao_Obsidian` **não existe** no
   repositório (limitação registrada, nada fabricado); inventário do repo/PR#19/CI/histórico;
   commit real do R6 localizado (`cf371b0`+`131fb6d`+`fc1ccf6`); audits R1–R6 lidos; traçado
   UI→engine→API→persistence→export→AI; gaps mapeados antes de escrever testes.
2. **Pipeline adversarial (§2):** 10 famílias de regra, 4 status, datas/ciclo de vida, dedup
   account-day, fingerprint SHA-256, classificação de fonte — com casos adversariais novos
   (data impossível, meta trocada, selo forjado).
3. **Estatística independente (§3):** Wilson recomputado por forma algébrica alternativa;
   bootstrap testado por propriedades (seed, DEFF, n efetivo, bordas); constantes R5 fixadas.
4. **Segurança do gate (§4):** matriz de 9 checks × vetores de bypass; invariantes
   `ready ≠ calibrated` e "nada vira calibrated por caminho alternativo".
5. **MC × daily (§6):** cenários controlados idênticos; diferença legítima separada de defeito.
6. **Correções com regressão (§11):** cada fix tem teste; mudança de golden justificada **antes**
   em `r7-mc-daily-reconciliation.md` §4.

## 3 · Achados (classificação §14)

| ID | Achado | Classificação | Estado |
|---|---|---|---|
| **D1** | `runDailySimulation` usava `brokerCumulativePnl` **bruto** em `neededBrokerGain` — re-alavancava perdas realizadas do hedge, divergindo do clamp do R1 §5 aplicado no MC. O R6-T6 **pinhava** a divergência. Usuário comparando Simulador Diário × Monte Carlo decidiria com economias diferentes para o mesmo contrato. | **High** | **Corrigido** (clamp + T6 reescrito como paridade + goldens justificados) · testes r7-T5, quantEngine atualizados |
| **D2/D3** | Snapshot de calibração editável via JSON permitia forjar `params` com status `calibrated` — selo derivava do snapshot salvo, não do registro. | **High** | **Corrigido** (`isValidCalibrationSnapshot` strip estrutural + `deriveEvidenceBadge` lê registro vivo) · teste r7-T4 |
| **D5** | Gate recebia `meta` do formulário e `report` da importação — trocar `sourceClass` pós-validação contornava o check de fonte (composição cruzada). | **High** | **Corrigido** (`parseAndAnalyze` single-call; componente re-parseia com meta vivo) · testes r7-T7/T8 |
| **D16** | `normalizeDate` aceitava datas impossíveis: `2026-02-31` → `2026-03-03` (rollover do `Date` do JS) — linha inválida virava registro válido com fingerprint errado. | **Medium** | **Corrigido** (validação por roundtrip `toISOString`) · teste r7-T1 |
| **L1** | Helper da UI (`sourceClassAllowsCalibration`) responde o gate "sozinho"; o gate R6 aceita `user_provided` **com** metodologia+aprovação (design documentado). Rótulo literalmente coerente ("NÃO elegível **sozinho**"), mas sem teste fixando a matriz. | **Informational** | Contrato fixado em teste r7-T3; nenhuma mudança de comportamento |
| **L2** | `Documentacao_Obsidian` ausente no repositório. | **Informational (limitação)** | Registrada; nada fabricado |
| **L3** | Sem harness de interação para componentes React — fix D5 coberto no nível da lógica pura. | **Informational (limitação)** | Registrada no roadmap |

Nenhum achado **Critical**. Nenhum achado **Failed/Blocked**.

## 4 · Correções aplicadas (4)

| Fix | Arquivo | Mecanismo | Regressão |
|---|---|---|---|
| **FIX1 · D16** | `src/utils/dataset/intake.ts` | roundtrip canônico: `new Date(candidate).toISOString().slice(0,10) === candidate` | r7-T1 (02-31, 04-31, 02-29 bissexto, BR, ISO-hora) |
| **FIX2 · D5** | `intake.ts` (`parseAndAnalyze`) + `DatasetModule.tsx` | parse+análise composados num call com o mesmo meta; re-parse com meta vivo no "Analisar"; `DatasetRef` nasce do report do mesmo call | r7-T7 (invariante) + r7-T8 (vetor legado reproduzido) |
| **FIX3 · D2/D3** | `savedScenarioEvidence.ts` | `isValidCalibrationSnapshot` (strip estrutural ⇒ downgrade `unknown_legacy`); `deriveEvidenceBadge` relê `buildCalibrationSnapshot()` | r7-T4 (3 vetores de forja) |
| **FIX4 · D1** | `src/utils/quant/daily.ts` | `realizedBrokerPnl = max(brokerCum, 0)` em `neededBrokerGain` (R1 §5) | r7-T5 (identidade + prova de clamp) · T6 reescrito · 3 goldens justificados |

**Goldens alterados (justificativa prévia em `r7-mc-daily-reconciliation.md` §4):** 3 pins do
`quantEngine` (semântica pós-R1 do daily) e o T6 do `r6CostParity` (divergência → paridade).
Demais goldens R1–R6 **intocados**.

## 5 · Testes e CI

- **Bateria: 290/290** (275 R6 + 15 novos R7:7 estatística + 8 integridade) · **tsc 0** ·
  **build OK** · inventário **33 arquivos** · `audit-data` NO ISSUES · `audit-provenance` exit 0 ·
  `audit-viability` executa.
- **CI:** commit da rodada → workflow (hash registrado no push).
- **Testes independentes por defeito real:** D16→r7-T1/T2 · D5→r7-T7/T8 · D2/D3→r7-T4 ·
  D1→r7-T5 + T6-paridade + quantEngine atualizado · estatística→r7-T1..T7 (Wilson forma alternativa,
  bootstrap por propriedades).

## 6 · Rastreabilidade (requirement → localização → teste → resultado → limitação)

| Requirement | Localização | Teste | Resultado | Limitação |
|---|---|---|---|---|
| §2 datas/ciclo de vida | `intake.normalizeDate` | r7-T1 | ✅ impossíveis rejeitadas | — |
| §2 fingerprint ±1/reordenação | `quality.fingerprintRecords` | r7-T2 | ✅ | — |
| §2 dedup account-day | `intake.buildRecords` | r6-T2 | ✅ mantidas | — |
| §3 Wilson independente | `calibrationStats.wilsonCi` | r7-T1/T2 | ✅ Δ<1e-6 | — |
| §3 bootstrap cluster/DEFF/seed | `clusteredBootstrapPositiveRate` | r7-T4/T5, r6-T9 | ✅ | 1 cluster ⇒ null |
| §3 constantes R5 | `R5_SAMPLE_TARGETS` | r7-T6 | ✅ 114/315/707/325/12m | — |
| §3 estabilidade 12m | `temporalStability` | r7-T7 | ✅ | — |
| §4 9 checks + bypass | `calibrationGate` | r7-T3/T7/T8, r6-T10/11 | ✅ | gate puro não detecta meta cruzada (proteção estrutural, r7-T8) |
| §4 ready≠calibrated | grep + badge | r7-T4 | ✅ zero escritores | — |
| §5 SavedSimulation lifecycle | `savedScenarioEvidence` | r6-T1..T4, r7-T4 | ✅ | sem harness de DOM |
| §5 legado `unknown_legacy` | migração | r6-T2, r7-T4 | ✅ | — |
| §6E MC×daily mecânica | `daily.monteCarlo` | r7-T5/T6, r6-T1..T6 | ✅ paridade | diferença de escopo declarada |
| §7 custos Δ=−total | daily+MC | r6-T2/T3, r7-T6 | ✅ exato | — |
| §8 92% intacto | `SCENARIO_INPUTS` | r4-T1, r7-T4 | ✅ | — |
| §9 rungs 70–100 unverified | preset docs | r6 §20 | ✅ preservado | sem acesso live |
| §10 9 superfícies AI/API | `App.workspaceContext` | docs + r6/r7 | ✅ dataset nunca sai | sem teste de render do payload |
| §11 goldens preservados | bateria | 290/290 | ✅ 3 justificados | — |

## 7 · Limitações

1. `Documentacao_Obsidian` ausente — verificação Obsidian não executável.
2. Sem harness de interação React — fixes de UI cobertos na lógica pura.
3. Sem brokers live, sem tags/release, sem merge do PR #19, sem recalibração (restrições §13 cumpridas).
4. Rungs 70–100 e conflito DLL Expert permanecem unverified — exigem acesso live (R8).
5. Bateria executa via `tsx --test` (node:test) — nenhum teste usa vitest (histórico do repo).

## 8 · §14 · Respostas às 12 perguntas de avaliação

1. **O que foi auditado e veredito?** R6 integrado (pipeline→estatística→gate→persistência→MC×daily→custos→AI); veredito §1.
2. **Achados críticos?** Nenhum Critical;3 High (D1, D2/D3, D5) +1 Medium (D16), todos corrigidos.
3. **Cada defeito tem teste de regressão?** Sim — tabela §5 (r7-T1/T4/T5/T7/T8 + T6 reescrito).
4. **Goldens alterados? Justificativa prévia?** Sim,3+1 pins; justificativa escrita em `r7-mc-daily-reconciliation.md` §4 **antes** das mudanças de teste.
5. **Pipeline adversarial preserva informação?** Sim — duplicatas mantidas, issues explícitas, `unknown_legacy` explícito, ausência ≠ zero (r6-T2/T5, r7-T1/T2).
6. **Estatísticas válidas sob dependência?** Sim — Wilson correto + cluster bootstrap com DEFF/n efetivo (r7-T4..T6); iid nunca assumido silenciosamente.
7. **Gate é contornável?** Vetor D5 fechado (single-call); demais vetores bloqueados (r7-T3); `ready ≠ calibrated` por construção.
8. **SavedSimulation preserva evidência/legado/clone?** Sim — r6-T1..T4 + r7-T4 (forja e clone imutável).
9. **MC e daily consistentes economicamente?** Sim após FIX4 — paridade de F/clamp/custo; diferença de escopo declarada (§6E doc).
10. **Custos reconciliam?** Sim — `ΔNet = −ΔTotalCosts` exato nos dois engines (r6-T2/T3, r7-T6).
11. **9 superfícies AI/API concordam?** Sim — tabela `r7-evidence-and-persistence-audit.md` §3; dataset nunca vai à AI.
12. **Pronto para R8?** R6 pronto para revisão/merge humano (PR #19 segue aberto, sem merge); R8 **não inicia** neste ciclo — restrições §13 cumpridas; pendências de R8 no roadmap.

## 9 · Prontidão

- [x] Bateria 290/290 · tsc 0 · build OK · inventário 33 · audits exit 0
- [x] 4 fixes com regressão · goldens justificados · estimand inalterado · 92% intacto
- [x] 6 docs §12 entregues · §13 cumprida · §14 respondida
- [ ] CI verde no commit da rodada (atualizado no push)
- [ ] Revisão humana no PR #19 (sem merge automático)
