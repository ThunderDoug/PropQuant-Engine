# Phase 5 — Technical Specifications & Implementation Plans

> Escopo aprovado pelo usuário: **P0 + P1 + P2 completos (B-01 … B-12)** do backlog.
> Cada spec segue o template: Problema · Módulos · Comportamento esperado ·
> Dados/Interfaces · Compatibilidade retroativa · Critérios de aceite · Testes ·
> Riscos de regressão.
>
> **Fatos de projeto que as specs pressupõem** (verificados no código):
> - `runDailySimulation(entries, firm, …)` é **função pura das `entries`** → testes
>   determinísticos criando sequências de trades à mão (sem PRNG interno).
> - `runMonteCarloSimulation` aceita **seed** → testes determinísticos por seed fixa.
> - Migração de catálogo vive em `App.tsx` (L48–97, `CURRENT_CATALOG_VERSION`);
>   migração v1 legacy está em `contractual.ts` (já testada).
> - Ordem de implementação (TDD, commits pequenos): **B-06 → B-01 → B-02 → B-03 →
>   B-04 → B-05 → B-07 … B-12** (B-06 primeiro porque é pré-requisito de verificação
>   dos P0; o resto da sequência P0→P1→P2 com CI cedo para proteger tudo).

---

## B-06 (P2, PRÉ-REQUISITO) — Cobertura dos caminhos críticos descobertos

- **Problema:** o bloco soft-breach de `runDailySimulation` (L1064–1078), os geradores
  de trajetória (L1111–1135, L1213–1262), `calculateFundedMethod101` (L1581–1597) e os
  ramos de erro de `jointScenarioEngine` (branch 60,7%) não têm teste — exatamente onde
  os P0 serão corrigidos.
- **Módulos:** `quantEngine.test.ts`, `jointScenarioEngine.test.ts`.
- **Comportamento esperado:** testes determinísticos (entries crafted p/ daily; seed fixa
  p/ MC) que fixam o comportamento **atual** antes de qualquer correção (characterization
  tests) — servem de rede de segurança para B-01/B-02.
- **Dados/interfaces:** sem mudança de API.
- **Compatibilidade:** 100% — só adiciona testes.
- **Critérios de aceite:**
  1. Daily sim: sequência com 2 estouros soft na janela → continua; 3º estouro → stop
     (goat); blue-guardian ilimitado → nunca stop por daily; preset hard → stop no 1º
     (hoje já funciona — fixar com teste).
  2. `generateApprovalTrajectory` com `consistencyPct=40` → caminho aprovado;
     `generateStopOutTrajectory` → bate stop; `generateRandomTrajectory` cobre os ramos
     restantes (com/sem coverage, seeds 8/9/13/14/15 já existentes preservados).
  3. `calculateFundedMethod101`: acerto no target, dias flat, dias de perda.
  4. `jointScenarioEngine`: matriz com prob negativa, soma ≠ 1, ids duplicados,
     conta faltando, matriz vazia — todos rejeitados com mensagem específica.
  5. Branch coverage: `quantEngine` ≥ 85%, `jointScenarioEngine` ≥ 80%.
- **Testes:** unitários apenas (nenhuma mudança de código de produção).
- **Riscos de regressão:** nenhum (só adições); executar 130+ atuais deve continuar verde.

### B-06 — Implementado (Phase 6)

- **Commit `4fc0fdf`** (test-only): rede de characterization — stop-out
  trajectories (static + trailing intraday), `createSeededPrng` edge cases,
  guard fail-closed do `calculateFundedMethod101`, **golden MC seedado**
  (lucid, seed 424242) + erros de `jointScenarioEngine`.
- Nenhuma mudança de código de produção; suíte 130 verde antes dos P0.

## B-01 (P0) — Monte Carlo single-firm respeita `breachMode: 'soft'`

- **Problema:** o loop de `runMarcaCarloSimulation` marca `violatedDaily` para **qualquer**
  perda ≤ −limite, sem consultar `dailyRule.breachMode` nem a janela `maxOccurrences/
  windowDays`. Presets soft (goat: 3×/30d; blue-guardian: ilimitado) morrem no 1º estouro
  no MC, enquanto `runDailySimulation` (L1064–1091) sobrevive até a Nª ocorrência —
  a aba Monte Carlo contradiz a Simulação Diária do mesmo contrato.
- **Módulos:** `quantEngine.ts` (helper novo + loop do MC), `quantEngine.test.ts`.
  UI inalterada (mesmo schema de saída).
- **Comportamento esperado:**
  1. Extrair helper puro compartilhado, usado por daily **e** MC (elimina deriva futura):
     ```ts
     type SoftBreachTracker = { softBreachDays: number[] };
     function evaluateDailyBreach(input: {
       dayIndex: number; netPnlUsd: number; dailyLossLimitUsd: number;
       breachMode: 'hard' | 'soft'; maxOccurrences: number; windowDays: number;
       tracker: SoftBreachTracker;
     }): { tracker: SoftBreachTracker; isTerminalDailyBreach: boolean; softTriggered: boolean }
     ```
     Semântica idêntica à atual do daily: filtro `dayIndex > i+1 − windowDays`;
     contagem ≥ `maxOccurrences` → terminal; senão segue. `hard` → terminal no 1º.
  2. No MC, `violatedDaily` passa a virar do helper; demais condições (piso, saldo,
     dias, ciclo, caps) inalteradas.
- **Dados/interfaces:** nenhum campo novo de entrada/saída — só o helper interno
  (exportado para teste).
- **Compatibilidade:** presets **hard** produzem resultados **idênticos** (mesma seed →
  mesmo output; golden test garante). Presets soft mudam de propósito.
- **Critérios de aceite:**
  1. MC seedado, goat-like (soft 3/30): 1º e 2º estouro NÃO param; 3º na janela para.
  2. blue-guardian-like (soft ∞): perdas diárias nunca param por daily loss.
  3. Preset hard: golden idêntico ao baseline pré-mudança (capturar antes/depois).
  4. Paridade daily×MC: mesma sequência de perdas (entries craftadas no daily; no MC via
     seed que reproduz a mesma sequência de dias loss — ou teste do helper com as mesmas
     entradas nos dois caminhos) → mesma decisão de stop.
- **Testes:** unit do helper (matriz de casos: hard, soft 1/2/3, janela expirada,
  dayIndex na borda `i+1−windowDays`); integração diária (entries crafted); MC seedado
  (dois cenários: 2 estouros vs 3 estouros); golden hard inalterado.
- **Riscos de regressão:** tocar o daily sim (agora delega ao helper) — mitigar com os
  characterization tests do B-06 **antes** da refatoração; rodar suíte completa por commit.

### B-01 — Implementado (Phase 6)

- **Commit `a66c1be`**: helper compartilhado `evaluateDailyBreach` (janela
  `dayIndex − windowDays`, hard/soft) consumido por `runDailySimulation` e pelo
  MC single-firm (soft 3/30 e soft ∞ respeitados; hard byte-idêntico ao golden).
- Registro no risk-register: **Q-01 ✅**. Testes: matriz do helper + MC seedado
  (2 estouros vs 3 estouros) + paridade daily×MC + golden inalterado.

## B-02 (P0) — Monte Carlo amostra excursão adversa intradiária

- **Problema:** o MC só gera P&L de fechamento + `intradayPeakOffsetUsd`; não gera
  `intradayAdverseOffsetUsd` e não avalia `intradayWorstEquity <= floor` nem
  `worstDailyLoss = min(net, −adverse)`. Dias que furam o piso/piso diário
  intradiariamente e recuperam até o fechamento passam → **subestima risco**
  (direção perigosa), especialmente em `trailing_intraday*`.
- **Módulos:** `quantEngine.ts` (inputs MC + loop), `MonteCarloModule.tsx` (passa o
  adverse derivado do preset), `quantEngine.test.ts`.
- **Comportamento esperado:**
  1. Novo campo opcional no config do MC: `intradayAdverseOffsetUsd?: number`
     (default `0` — ver compatibilidade).
  2. Por dia no MC:
     - `intradayWorstEquity = equityReferência − adverse` com a **mesma definição de
       referência** de `runDailySimulation` (L1035–1041) — extraída para helper
       compartilhado `computeIntradayWorstEquity(...)` para garantir paridade;
     - violação de piso: `intradayWorstEquity <= floor` (além do check por fechamento);
     - daily loss: `dailyLossUsd = min(net, −adverse)` alimenta o helper do B-01
       (hard/soft);
     - invariante: `intradayPeak = max(peakAmostrado, close, adverse)` (nunca abaixo).
  3. ~~UI: `MonteCarloModule` deriva `intradayAdverseOffsetUsd` do preset…~~
     **ADIADO na implementação (decisão registrada):** a investigação mostrou que
     **nenhum** módulo preenche `intradayAdverseOffsetUsd` hoje — nem o daily
     (campo dormiente nos dois motores, UI só expõe P&L e pico). Expor a fonte só
     no MC criaria divergência daily×MC; a exposição será feita **para os dois
     módulos juntos** como follow-up. A engine está pronta (opção existe, default 0).
- **Dados/interfaces:**
  - `MCConfig`/input do MC: `+ intradayAdverseOffsetUsd?: number` (default 0).
  - Saída: opcional `+ intradayOnlyBreachCount?: number` (dias que só o intradiário
    estourou — diagnóstico; default omitido quando 0 para não poluir).
- **Compatibilidade:** com `intradayAdverseOffsetUsd` ausente/0 e o invariante de peak
  já verdadeiro (`peak = close + offset ≥ close`), os outputs são **bit-identicos** ao
  baseline (golden test). Presets intraday só mudam quando a UI passa o adverse.
- **Critérios de aceite:**
  1. Seed fixa + adverse que cruza o piso com fechamento acima → MC conta breach
     (daily sim, mesmos números, conta também — teste cruzado).
  2. Mesmo caso com adverse 0 → output idêntico ao golden.
  3. `worstDailyLoss` com adverse > perda de fechamento alimenta o daily-breach
     (hard e soft) corretamente.
  4. UI: mesmo preset → mesmo `adverse` nos dois módulos (teste do derivador).
- **Testes:** unit do helper de paridade (daily × MC com os mesmos valores); MC
  seedado com adverse (caso que só estoura intradiariamente); golden de regressão
  (adverse 0 inalterado); teste do derivador da UI (função pura extraída para
  `src/utils/` ou testada via import direto do módulo).
- **Riscos de regressão:** piso/daily-loss do MC mais restritivo **com adverse > 0**
  (comportamento desejado); invariantes podem rejeitar entradas malformadas — decidir
  entre clamp (`max(...)`) e `throw`; **decisão: clamp + warning** (compatível com a
  tolerância já usada no MC: "adverse maior que a perda é truncado").

### B-02 — Implementado (Phase 6)

- **Commits `717fd1d` + `22788cb`**: MC amostra `intradayAdverseOffsetUsd`
  (excursão adversa) e avalia `intradayWorstEquity ≤ floor` via
  `computeIntradayWorstEquity`/`evaluateFloorBreach` — paridade com o daily;
  **Q-15** (falso positivo de piso trailing: vitória ≥ drawdown parava a conta)
  corrigido junto. `worstDailyLoss = min(net, −adverse)` alimenta o helper B-01.
- Registro no risk-register: **Q-02 ✅, Q-15 ✅**. Golden hard inalterado
  (`{80,113,7,0,60}`); exposição da fonte `intradayAdverseOffsetUsd` na UI
  **ADIADO** com decisão registrada no Q-02 (nenhum módulo preenche o campo
  hoje — expor só no MC criaria divergência daily×MC; follow-up para os dois
  juntos).

## B-03 (P1) — Refund em payout N>1 no Cenário B (arbitrage)

- **Problema:** `calculateArbitrage` só credita `feeRefund` quando
  `refundAtPayoutNumber === 1` (`scenarioBfeeRefund`). Presets com reembolso tardio
  (onefunded, N=3) nunca veem o crédito no Cenário B, embora o daily/MC modelem
  (`pendingFeeRefund = refundAtPayoutNumber === payoutsCount+1`).
- **Módulos:** `quantEngine.ts` (`calculateArbitrage`), testes de arbitrage.
- **Comportamento esperado:**
  1. Sempre calcular: `feeRefundContractUsd` (valor) + `feeRefundPayoutDay` via
     `getPayoutDayForContract({ payoutNumber: N, … })` (mesma engenharia do daily).
  2. Crédito em `scenarioBfeeRefund = (N dentro do horizonte de `subsequentCycles`) ?
     feeRefund : 0`, com `feeRefundOutsideHorizon: boolean` explícito quando N >
     `subsequentCycles` (sem crédito e com aviso — honestidade, não silêncio).
  3. Dia do crédito exposto (`feeRefundDay`) — o valor nominal entra nos totais do
     Cenário B no mesmo padrão do N=1 (sem desconto a valor presente — consistente com
     o daily, que credita nominal no payout).
- **Dados/interfaces:** `ArbitrageResult` **+** campos opcionais:
  `feeRefundPayoutDay: number | null`, `feeRefundOutsideHorizon: boolean`,
  `feeRefundContractUsd: number` (renomear/documentar o atual `feeRefund` como
  contrato). Campos novos = backward-compatível por construção.
- **Compatibilidade:** N=1 → idêntico (golden preservado). N>1 dentro do horizonte →
  totais do Cenário B **aumentam** (correção — atualizar goldens afetados com
  justificativa no commit). N>1 fora do horizonte → totais inalterados + flag.
- **Critérios de aceite:**
  1. onefunded (refund N=3), `subsequentCycles ≥ 3`: crédito aparece, dia = dia do 3º
     payout, totais incluem.
  2. Mesmo caso com `subsequentCycles = 1`: sem crédito + `feeRefundOutsideHorizon=true`.
  3. N=1: output byte-idêntico ao baseline.
  4. Preset sem refund: campos nulos/false, totais inalterados.
- **Testes:** tabela N=1/N=3×dentro/fora/sem-refund; integração com
  `getPayoutDayForContract` para N>1; atualização documentada dos goldens.
- **Riscos de regressão:** mudança em totais do Cenário B para presets N>1 — é a
  correção, mas exige: rodar `audit-viability` antes/depois e anotar diffs (evidência
  de regressão na Phase 8); UI usa `scenarioBfeeRefund` — sem mudança de schema.

### B-03 — Implementado (Phase 6)

- **Commit `24faf5d`**: refund em payout N>1 creditado no Cenario B —
  `feeRefundPayoutNumber = N` (só o payout N credita; total inclui o refund);
  N=1 byte-idêntico ao baseline; preset sem refund → campos nulos/false.
- Evidência de regressão: `audit-viability` 0 antes/depois; goldens do
  arbitrage display atualizados e documentados na spec do B-04.

## B-04 (P1) — Base do `maxWithdrawalPct` e fallback de target: verificação + avisos

- **Problema:** (a) `grossEligible = (profit − buffer) × pct` assume que a base do
  percentual é o lucro **acima do buffer** — contratos que dizem "% do lucro total"
  seriam modelados com saque menor (premissa financeira silenciosa); (b) quando o
  preset não tem `phase1TargetUsd`, os engines caem no input do usuário
  (`arbitrageInputs.totalTargetUsd`) sem aviso dedicado.
- **Módulos:** `src/types/quant.ts` (regra), `src/utils/quantEngine.ts`
  (`evaluatePayoutEligibility`), `src/data/propFirms2026.ts` (proveniência),
  warnings UI, `scripts/audit-data.ts` (opcional: checar base).
- **Comportamento esperado:**
  1. Novo campo opcional em `WithdrawalRulePct` (espelha o padrão de proveniência do
     `positionLimits`):
     ```ts
     withdrawalBase: { value: 'profit' | 'profit_above_buffer'; status: FieldStatus; notes?: string } | null
     ```
  2. Motor: `value === 'profit'` → base = lucro total; `'profit_above_buffer'` →
     atual; `null` → comportamento atual **+ warning âmbar**
     ("base do percentual de saque não verificada — usando lucro-acima-do-buffer").
  3. Auditoria de dados: para os presets com `maximumWithdrawalPct` preenchido,
     pesquisa fonte-oficial → `withdrawalBase` com `status:'verified'` + `notes`
     (URL/data) ou `unverified` explícito. Presets sem pct → permanecem sem regra.
  4. Target: estender `unverifiedWarnings` para o caso "target do preset ausente →
     usando valor informado pelo usuário" (só dispara quando o fallback ocorre).
- **Dados/interfaces:** schema novo acima (opcional, default `null` = status
  `unverified` quando pct existir); nenhum campo removido.
- **Compatibilidade:** presets sem o campo → warning + semântica atual (nenhum número
  muda silenciosamente); com `'profit_above_buffer'` verificado → idêntico ao atual;
  `'profit'` → saques maiores (correção, goldens atualizados com justificativa).
- **Critérios de aceite:**
  1. Tabela de auditoria cobre **todos** os presets com pct (cada um com status e
     notes); nenhum `verified` sem URL/data.
  2. Teste: regra com `'profit'` → base lucro total; com `null` → warning emitido e
     resultado igual ao atual; sem pct → inalterado.
  3. Fallback de target → warning visível na UI (padrão `unverifiedWarnings`).
  4. Regra 5 do usuário respeitada: **zero premissas financeiras silenciosas**.
- **Testes:** unit do motor (3 casos de base), validação de schema (como
  `positionLimits.test.ts`), inspeção de dados (preset aleatório com proveniência
  obrigatória — mesmo padrão do allowlist do PR #16).
- **Riscos de regressão:** pesquisa factual grande (49 presets — parar nos que têm
  pct); se a pesquisa não achar fonte → `unverified` + warning (nunca `verified`).

### B-04 — Implementado (Phase 6)

- **Campo final:** `maxWithdrawalPctBase?: ContractualValue<WithdrawalPctBase>` em
  `FundedAccountRules` (o `withdrawalBase` do design inicial em `WithdrawalRulePct`
  não se aplicou — a regra pertence às funded rules). Default documentado =
  `profit_above_buffer` (ausente ⇒ nenhum número muda nos presets sem divergência).
- **Motor:** `evaluatePayoutEligibility` aplica a base escolhida; `generateApprovalTrajectory`
  usa `minProfit = ceil(minW/(pct/100))` quando base = `profit` (sem buffer) e mantém
  `buffer + …` para a base `profit_above_buffer`.
- **Warnings (`validateFirmContract`):** (a) pct>0 ∧ buffer>0 ∧ base ausente/null/
  `status ≠ verified` → warning âmbar; (b) buffer = 0 → silêncio (bases equivalentes,
  zero consequência numérica); (c) target do preset ausente/zero → "simulação usa o
  valor informado pelo usuário" (fallback dos engines, antes silencioso).
- **Tabela de auditoria — 11 presets com `maxWithdrawalPct > 0`:**

| Preset(s) | Buffer | Base | Status |
|---|---|---|---|
| lucid-50k-flex, lucid-lucidflex-50k, lucid-lucidflex-25k | 0 | equivalente | n/a (sem aviso) |
| topstep-50k, topstep-combine-50k-xfa | 0 | equivalente | n/a |
| tradeify-select-flex-50k, tradeify-select-flex-25k | 0 | equivalente | n/a |
| fff-premier-plus-eod-50k | 0 | equivalente | n/a |
| fxify-futures-expert-50k | 1000 | `profit_above_buffer` | **unverified** (tiers 60→100% só em reviews; sem página oficial) → warning |
| fundednext-futures-flex-50k | **0** (corrigido: era 500 `unverified`) | `profit` | **verified** — help oficial: "Flex does not use a buffer rule" |
| fundednext-futures-flex-25k | **0** (idem) | `profit` | **verified** — idem (25K = stand-in do Legacy) |

- **Testes:** matriz de bases (default / `profit_above_buffer` / `profit`), warning
  matrix (ausente → avisa; verificado → silêncio; buffer 0 → silêncio), invariante
  "pct+buffer>0 nunca silencioso" sobre os 49 presets, fallback de target.

## B-05 (P2) — CI no GitHub Actions

- **Problema:** 0 workflows; regressões só falham sob execução manual (A6/Q-14).
- **Módulos:** `.github/workflows/ci.yml` (novo).
- **Comportamento esperado:** em `push` e `pull_request` (branches `main` e
  `arena/**`): Node 22 → `npm install` (**não** `npm ci` — o repo não versiona
  `package-lock.json`, decisão mantida) → `node_modules/.bin/tsc --noEmit` →
  `npm test` → `npm run build` → `npx tsx scripts/audit-data.ts` →
  `npx tsx scripts/audit-viability.ts`. Qualquer step com exit ≠ 0 falha o job.
- **Dados/interfaces:** sem mudança de código; `tsx` já está em devDeps (^4.21).
- **Compatibilidade:** não afeta runtime; pode falhar em branches antigos (aceitável —
  CI nova só protege o que está verde agora).
- **Critérios de aceite:** workflow existe; roda verde no PR da Phase 6; badge
  opcional no README; `gh run list` mostra execução passando.
- **Testes:** o próprio CI; verificação manual via `gh run list` na Phase 8.
- **Riscos de regressão:** tempo de PR maior (~1–2 min); `audit-viability` deve
  sair 0 sempre (confirmado na baseline) — se flakar, tratar como P0 de CI.

### B-05 — Implementado (Phase 6)

- **Commit `854a8c6`**: `.github/workflows/ci.yml` em push/PR (main e arena/**):
  Node 22 → `tsc --noEmit` → `npm test` → `npm run build` → `audit-data` →
  `audit-viability`; falha em qualquer etapa bloqueia o PR.
- Execução: todas as runs da Phase 6 verdes (última: run 49434518354,
  `05c5877`, CI_EXIT=0).

## B-07 (P2) — Testes de UI: modelos de exibição puros

- **Problema:** ~11k LOC de componentes com 0 testes (A5/GAP) — número errado na tela
  passa invisível. Não existe infra DOM no repo (node:test puro, sem jsdom/vitest).
- **Módulos:** `MonteCarloModule`, `ArbitrageModule`, `PortfolioQuantModule` +
  novo `src/components/<mod>/displayModel.ts` (puro) por módulo + testes.
- **Comportamento esperado:** extrair para funções **puras** a lógica de
  "input da UI → argumentos do engine" e "saída do engine → valores exibidos"
  (formatação BRL/USD, seleção de métricas, flags de aviso). Componentes passam a
  delegar; testes cobrem o modelo sem DOM.
  Fase opcional futura (fora do escopo): vitest + RTL para render real (P4).
- **Dados/interfaces:** sem mudança de comportamento visível; assinaturas das
  funções puras documentadas.
- **Compatibilidade:** refactor puro — telas idênticas (golden: mesmas strings antes/
  depois para um caso fixo por módulo).
- **Critérios de aceite:**
  1. Cada um dos 3 módulos tem `displayModel` testado: ≥ 1 teste por módulo afirmando
     que um número vindo do engine aparece formatado no valor exibido.
  2. Testes de aviso: flags (unverified/incompleteCount) viram os avisos corretos.
  3. 130+ atuais verdes; componentes continuam funcionais (build OK + smoke manual).
- **Testes:** unit dos displayModels (node:test, mesmo runner).
- **Riscos de regressão:** refactor em componentes grandes sem teste — extrair
  **uma função por commit**, rodar build + suíte a cada extração; nunca reescrever
  JSX no mesmo commit da extração.

### B-07 — Implementado (Phase 6, 6 commits)

- 3 displayModels puros (`src/components/<mod>/displayModel.ts`):
  - **monteCarlo**: `buildMonteCarloKpiDisplay` (KPI strip + texto de auditoria),
    `buildContractWarningDisplay` (banner âmbar de warnings);
  - **arbitrage**: `buildArbitrageScenarioDisplay` (Cenários A/B — inclui `feeRefund`
    do B-03 e o `$0,00` do `fee_only`), `buildArbitrageContractNotices`
    (banners de campos críticos + estimativas);
  - **portfolioQuant**: `formatPct` (movida do módulo, re-exportada),
    `buildPhase11KpiDisplay` (strip da Fase 11 — sobrevivência, capital externo,
    caixa, payout contratual), `buildAccountContractBadge` (badge
    "Contrato incompleto").
- **uma função por commit** (`4689f79`…`d63ceb3`), build + suíte a cada extração;
  só expressões JSX delegadas — **nenhuma string visível muda** (goldens
  congelados em `tests/displayModel.test.ts`).
- Critérios: ≥1 teste/módulo número do engine → valor formatado (goldens MC
  `53.0%`/`-$2.540,08`; arbitragem `-$2.000,00`/`+$2.248,00`; Fase 11 `100.0%`);
  flags → avisos testados nos 3 módulos; **152/152**, tsc/build/audits 0.
  Smoke visual manual fora do escopo do sandbox (build OK + strings idênticas).

## B-08 (P2) — Padronizar "contractual payout opportunity"

- **Problema:** Phase 10 **soma** oportunidades dia a dia; Phase 9 usa **pico**;
  Phase 11 publica a soma como `expectedContractualPayoutOpportunityUsd` — números
  contraditórios entre telas para o mesmo cenário.
- **Módulos:** `contractualLifecycleEngine.ts`, `pathDependentPortfolioMonteCarloEngine.ts`,
  `unifiedPortfolioSimulationEngine.ts`, `PortfolioQuantModule` (exibição).
- **Comportamento esperado:** duas métricas canônicas, com nomes inequívocas:
  - `peakContractualPayoutOpportunityUsd` = **máximo**, ao longo dos dias elegíveis,
    do payout disponível naquele dia (alinha com `peakPayoutOpportunity` da Phase 9);
  - `cumulativeContractualPayoutOpportunityUsd` = **soma** diária (só se o produto
    quiser o cenário "pago todo dia" — hoje exposta com nome ambíguo).
  Phase 10/11 passam a calcular e expor **as duas**; o campo antigo vira alias
  documentado da cumulativa (ver compatibilidade).
- **Dados/interfaces:** `+ peak…` e `+ cumulative…` nos outputs; campo antigo
  mantido como deprecated alias (mesmo valor da cumulativa).
- **Compatibilidade:** nenhum campo removido; UI muda o **headline** para o pico
  (número cai — é a correção; comunicar no release notes).
- **Critérios de aceite:**
  1. Mesmo cenário (1 conta, dados determinísticos) passado por Phase 9, 10 e 11 →
     valores de **pico idênticos** entre os três (teste cruzado).
  2. Cumulativa ≥ pico sempre (invariante testada).
  3. UI exibe o pico com rótulo claro ("maior saque disponível no período") e a
     cumulativa só em detalhe, rotulada.
- **Testes:** teste cruzado de engines (novo), invariante, atualização dos assertions
  existentes que usem a soma como "potencial".
- **Riscos de regressão:** números na UI mudam (menores) — esperado; qualquer teste
  antigo que compare entre fases deve ser atualizado com justificativa.

### B-08 — Implementado (Phase 6)

- **Campos novos:**
  - Phase 10 (`contractualLifecycleEngine`): `peakContractualPayoutOpportunityUsd`
    (topo + por snapshot) e `cumulativeContractualPayoutOpportunityUsd` (alias do
    `total…` legado, que permanece);
  - Phase 11 (`pathDependentPortfolioMonteCarloEngine`):
    `expectedPeakContractualPayoutOpportunityUsd` (média dos picos por iteração) e
    `expectedCumulativeContractualPayoutOpportunityUsd`; o campo antigo
    `expectedContractualPayoutOpportunityUsd` permanece como **alias deprecated**
    da cumulativa (mesmo valor);
  - Phase 9 (`unifiedPortfolioSimulationEngine`): alias canônico
    `expectedPeakContractualPayoutOpportunityUsd` (= `expectedMaximum…`, cálculo
    inalterado).
- **UI:** headline do KPI virou o **pico** — "Maior Saque Disponível — Pico (Não
  Realizado)"; a cumulativa aparece só no detalhe rotulada ("Soma no período (pago
  todo dia)"). `buildPhase11KpiDisplay` expõe `payoutOpportunityPeak` +
  `payoutOpportunityCumulative`.
- **Testes** (`tests/payoutOpportunityParity.test.ts`, 3): paridade de pico
  Phase 9 = Phase 10 = Phase 11 no mesmo cenário determinístico (1 conta, 3 dias
  +$25, ciclo 1d, `payoutStatus: 'eligible'`); invariante cumulativa ≥ pico nos
  três motores; igualdade dos aliases. Assertion do displayModel atualizado com
  justificativa (headline agora é o pico). **155/155**, tsc/build/audits 0.
- **Nota de modelagem:** a Phase 9 não modela ciclo de payout (já documentado em
  `modelingNotes`); a paridade usa `payoutCycleDays = 1`, onde os gates coincidem.

## B-09 (P2) — Honestidade da otimização/hedge/survival (condicional à matriz)

- **Problema:** os candidatos são avaliados por one-step `calculateContractualPayoff`
  (sem drawdown/daily-loss path-dependent); resultado é condicional à matriz de
  cenários do usuário (Q-04/Q-13) — isso não está declarado na saída/UI.
- **Módulos:** `contractualPayoffOptimizationEngine.ts`,
  `contractAwareHedgeRatioEngine.ts` (+ UI de exibição).
- **Comportamento esperado:**
  1. Novo campo obrigatório nos **outputs** dos dois engines:
     `assumptionNotes: string[]` com texto fixo versionado, ex.:
     - "Avaliação one-step: sem drawdown/daily-loss path-dependent; breach depende do
       accountStatus informado na matriz."
     - "Resultado condicional à matriz de cenários; matriz não representa regime
       futuro."
  2. UI renderiza `assumptionNotes` ao lado do resultado (sempre visível, não
     tooltip escondido).
  3. Nenhuma mudança de cálculo nesta B.
- **Dados/interfaces:** `+ assumptionNotes: string[]` (obrigatório nos tipos de
  retorno) — aditivo; consumidores existentes ignoram campos extras sem quebra.
- **Compatibilidade:** cálculos idênticos; só acrescenta texto.
- **Critérios de aceite:** output de otimização e de hedge sempre com ≥ 2 notas;
  UI exibe; teste fixa o conteúdo mínimo (≥ 2 notas, contém "one-step" e "matriz").
- **Testes:** unit (presença/contagem), teste de UI via displayModel (B-07).
- **Riscos de regressão:** praticamente nenhum; cuidado com type-only consumers.

### B-09 — Implementado (Phase 6)

- `OPTIMIZATION_ASSUMPTION_NOTES` exportado por `contractualPayoffOptimizationEngine`
  (fonte única; hedge importa) com as 2 frases fixas versionadas; campo
  **obrigatório** `assumptionNotes: string[]` em `ContractualPayoffOptimizationResult`
  e `HedgeRatioOptimizationResult`, preenchido em **todos** os returns (optimal e
  infeasible dos dois engines).
- UI: lista sempre visível (bullet, sem tooltip) renderizada nos **4 branches** do
  Optimization tab (Fase 7 optimal/infeasible + Fase 8 optimal/infeasible).
- **Nenhuma mudança de cálculo** — só campos/texto adicionais.
- Testes (`tests/assumptionNotes.test.ts`, 3): presença nos 4 status, igualdade
  literal entre os dois engines, constantes vs `EXPECTED_NOTES`. **158/158**,
  tsc/build/audits 0.

## B-10 (P2) — Matriz de semânticas + convergência entre os caminhos de simulação

- **Problema:** 2 MCs e 3 caminhos de portfólio (A2/A4) com semânticas potencialmente
  divergentes (seeds, amostragem, breach, payout) — não há documento nem teste que
  compare.
- **Módulos:** entrega principal = **documento**
  `docs/audit/simulation-semantics-matrix.md`; código = teste de convergência novo.
- **Comportamento esperado:**
  1. Tabela comparando: fonte de aleatoriedade, seed, amostragem de dia (win/loss/TP/SL),
     tratamento de breach (hard/soft/intraday), ciclo de payout, horizonte/censura,
     hedge mirror, saída de payout opportunity (já padronizada em B-08) para:
     `runMonteCarloSimulation` · `pathDependentPortfolioMonteCarloEngine` ·
     `unifiedPortfolioSimulationEngine` · `runDailySimulation`.
  2. Toda divergência classificada: **"corrigir"** (vira item de backlog) ou
     **"intencional"** (com justificativa escrita).
  3. Teste de convergência: cenário **determinístico** de 1 conta (mesmos trades/estado)
     → resultados **exatamente iguais** onde o contrato é o mesmo (piso, ciclo, caps);
     onde diferir por construção (estocástico vs determinístico), comparar invariantes
     (piso final ≥ piso inicial − risco etc.).
- **Dados/interfaces:** sem mudança de API; o teste usa as APIs existentes.
- **Compatibilidade:** nenhum.
- **Critérios de aceite:** matriz commitada; ≥ 1 teste de convergência
  determinístico passando; cada célula divergente tem veredito "corrigir|intencional".
- **Testes:** o de convergência + revisão humana do documento.
- **Riscos de regressão:** nenhum (só leitura + teste novo). Itens "corrigir"
  descobertos entram no backlog (não implementar aqui).

### B-10 — Implementado (Phase 6)

- **Documento**: `docs/audit/simulation-semantics-matrix.md` — matriz dos 4
  caminhos (fonte de aleatoriedade, seed, amostragem de dia, breach
  drawdown/daily-loss, ciclo, horizonte/censura, hedge mirror, payout
  opportunity, fonte do piso) com **9 divergências vereditadas**
  (D1–D9: 7 intencionais com justificativa, D2 → corrigir, D9 convergido).
- **Itens "corrigir" → backlog**: **B-23** (unificar soft-breach no lifecycle)
  e **B-24** (renderizar `modelingNotes` — descoberto ao justificar D1: grep
  em componentes = 0 ocorrências). B-16 anotado como **feito via B-04**.
- **Teste**: `tests/simulationConvergence.test.ts` (4/4) — piso/breach/saldo
  idênticos daily↔Phase 10 (`[48500,48800,48800,49000,49000]`), soft 3x/30d
  com exaustão no mesmo dia, wrapper Phase 11 == replay Phase 10, invariantes
  (piso monotone sob vitórias; piso ≥ inicial−risco sob perdas).
  Complementado pela paridade de pico do B-08.
- Nenhuma mudança de API/cálculo. **162/162** (158 + 4 novos), tsc/build/audits 0.

## B-11 (P2) — Migração de persistência testável

- **Problema:** a migração do catálogo está embutida em `App.tsx` (L48–97) sem teste;
  quebra silenciosa se um campo novo não for coberto (A7).
- **Módulos:** extrair para `src/utils/catalogStorage.ts` (novo) — `migrateFirmsCatalog`,
  `CURRENT_CATALOG_VERSION`, `STORAGE_KEYS` (import em `App.tsx`); novo
  `catalogStorage.test.ts`.
- **Comportamento esperado:** função pura
  `migrateFirmsCatalog(raw: unknown): { firms: PropFirmPreset[]; migratedFrom: string | null }`
  com: versão igual → repassa; versão diferente → normaliza por id, aplica defaults do
  catálogo para ids novos, descarta ids removidos, retorna `migratedFrom` para UI
  (hoje silencioso). `App.tsx` só chama.
- **Dados/interfaces:** mesma lógica extraída; comportamento idêntico **exceto**
  `migratedFrom` (informativo — UI pode exibir "catálogo atualizado de vX").
- **Compatibilidade:** assinatura do fluxo do App inalterado; dados persistidos
  idênticos (teste de idempotência: migrar 2× = migrar 1×).
- **Critérios de aceite:** migração vN→v3 coberta (fixture antiga → resultado
  esperado); idempotência; ids desconhecidos descartados; `App.tsx` reduzido ao
  call-site.
- **Testes:** 4–5 unit (fixture legada, idempotência, id novo, id removido, versão igual).
- **Riscos de regressão:** tocar código de boot do App — extrair sem alterar lógica
  (characterization: fixture do estado atual migra igual antes/depois — teste escrito
  **antes** da extração com a função ainda em App.tsx? não é importável → escrever o
  teste contra a função extraída e validar manualmente que o diff é de movimento puro).

### B-11 — Implementado (Phase 6)

- **Novo** `src/utils/catalogStorage.ts`: `STORAGE_KEYS`, `CURRENT_CATALOG_VERSION`
  e **`migrateFirmsCatalog(raw, storedVersion)` pura** → `{ firms, migratedFrom }`
  (sem dados → defaults; versão igual → normaliza sem migrar; versão
  diferente/ausente → preserva custom/user_assumed, aplica defaults para ids
  oficiais conhecidos, **descarta ids oficiais removidos** (critério de aceite —
  era mantido antes via `?? normalized`), anexa defaults ausentes).
- **`App.tsx` reduzido ao call-site**: `loadMigratedFirms` lê o JSON + versão,
  chama `migrateFirmsCatalog`, carimba a versão **exatamente quando o código
  antigo carimbava** (sem dados OU versão divergente) e registra
  `console.info` quando `migratedFrom !== null` (auto-silencioso após 1ª
  migração; exibição na UI continua para futuro). Import de
  `normalizePropFirmPreset` removido do App (só o módulo novo usa).
- **`tests/catalogStorage.test.ts` (5/5)**: fixture legada vN→v3 (oficial vira
  default, custom/user_assumed preservados, defaults novos anexados);
  **idempotência** (migrar 2× = migrar 1×, e versão igual não regrava); id novo
  fora do catálogo mantido; id oficial removido descartado; versão igual +
  sem dados.
- Compatibilidade: assinatura do fluxo do App inalterada; **167/167**, tsc/build/audits 0.

## B-12 (P2) — Decomposição gradual do god-module `quantEngine.ts`

- **Problema:** 2.437 LOC, 21 exports (A1) — qualquer toque afeta 6+ módulos; refatoração
  futura (B-01/B-02) fica mais cara.
- **Módulos:** `src/utils/quantEngine.ts` → pacote interno `src/utils/quant/`:
  `prng.ts` · `format.ts` · `sizing.ts` · `arbitrage.ts` · `eligibility.ts` ·
  `dailySimulation.ts` · `trajectories.ts` · `method101.ts` · `monteCarlo.ts` ·
  `csv.ts`; `quantEngine.ts` vira **fachada de re-exports** (mesmo caminho de import).
- **Comportamento esperado:** **movimento puro** — nenhum byte de lógica alterado no
  mesmo commit da extração; ordem: primeiro B-06/B-01/B-02 aterrissam (área do MC já
  testada), depois extrair módulo por commit na ordem de folha→raiz (prng/format →
  sizing → eligibility → arbitrage → trajectories → method101 → daily → monteCarlo →
  csv).
- **Dados/interfaces:** 100% dos imports consumidores continuam em
  `utils/quantEngine` (fachada) → **nenhuma mudança** em App/UI/tests.
- **Compatibilidade:** idêntica por construção; `grep` de imports fora do pacote
  não deve acusar mudanças.
- **Critérios de aceite:**
  1. Cada arquivo final ≤ ~600 LOC.
  2. Suíte completa verde após **cada** commit de extração (evidência por commit).
  3. Golden de saídas (MC seedado + daily + arbitrage) idêntico antes/depois.
  4. `tsc`, `build`, `audit-data` verdes no fim.
- **Testes:** nenhum novo (os existentes são a rede); rodar suíte por etapa.
- **Riscos de regressão:** imports circulares (ordem de extração acima evita);
  ordem de avaliação de módulo-level consts (manter ordem relativa); **nunca** misturar
  lógica nova com movimento (regra de commit).

### B-12 — Implementado (Phase 6)

**7 commits de movimento puro** (suíte verde em cada um; golden MC/daily/
arbitrage intactos — 167/167, tsc/build/audits 0 em todos):

| Commit | Módulo(s) extraído(s) |
|---|---|
| `8c6c417` | `quant/format.ts` + `quant/prng.ts` + `quant/errors.ts` |
| `06faf43` | `quant/sizing.ts` (trade sizing + sensitivity + capitalBonus) |
| `6ab4cc2` | `quant/eligibility.ts` + **`quant/drawdown.ts`** (floor compartilhado) |
| `36d2d7e` | `quant/arbitrage.ts` |
| `30df2a4` | `quant/daily.ts` + `quant/trajectories.ts` |
| `672d029` | `quant/monteCarlo.ts` — fachada reescrita limpa |
| (este)    | `quant/csv.ts` — fachada final |

- **Desvios documentados** (dependência mandou): (1) `computePhaseDrawdownFloor`
  subiu para `quant/drawdown.ts` — camada base; extrair para `daily` criaria
  ciclo eligibility↔daily; (2) `daily` saiu **antes** de `trajectories`
  (trajectories chama `runDailySimulation` — ordem folha→raíz real);
  (3) `calculateCapitalBonus` para `quant/sizing.ts` (família de sizing, o
  spec não previa módulo próprio).
- **`quantEngine.ts` = fachada pura**: 62 LOC, só `export … from './quant/*'`
  (29 runtime + 4 types = API pública idêntica — verificação programática
  `missing: []`) + zero lógica inline.
- `tests/`, componentes e `scripts/` **não mudaram** (nenhum import reescrito).

---

## Orde de implementação (TDD, commits pequenos — base da Phase 6)

| # | Item | Por que nesta posição |
|---|---|---|
| 1 | **B-06** | characterization tests dos trechos a tocar (rede de segurança) |
| 2 | **B-01** | P0 — helper compartilhado + MC soft (testes do B-06 verdes sempre) |
| 3 | **B-02** | P0 — adverse no MC (mesma área, mesma suíte) |
| 4 | **B-05** | CI cedo → protege tudo abaixo (uma vez verde) |
| 5 | **B-03** | P1 — refund N>1 (área isolada de arbitrage) |
| 6 | **B-04** | P1 — schema + auditoria de dados (maior esforço de pesquisa; pode paralelizar) |
| 7 | **B-07** | extrações de displayModel (por módulo, 1 commit cada) |
| 8 | **B-08** | padronização de métrica (toca 3 engines + UI) |
| 9 | **B-09** | assumptionNotes (aditivo, baixo risco) |
| 10 | **B-10** | documento + teste de convergência (só leitura) |
| 11 | **B-11** | extração da migração + testes |
| 12 | **B-12** | por último (refatoração grande só com tudo acima verde e CI rodando) |

**Definição de "pronto" por item:** testes novos + 130+ existentes verdes + `tsc` 0 +
`build` 0 + `audit-data`/`audit-viability` 0 + CI verde (a partir do passo 4) + evidência
de diff no relatório da Phase 8. P3/P4 do backlog **não** são implementados nesta fase
(exceto se o usuário aprovar separadamente).
