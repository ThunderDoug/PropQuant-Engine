# Phase 4 — Prioritized Backlog

> **R3.5 status:** B-14/Q-08 is superseded for `first_payout` by the receipt and
> all-valid-path policy in `r35-first-payout-receipt-correction.md`; the backlog
> text below is retained as history.

> Consolida as evidências das Phases 0–3 num backlog único, classificado pela escala
> pedida: **P0** resultados incorretos/falhas sérias de integridade · **P1** funcionalidade
> crítica ausente · **P2** fraquezas de confiabilidade/arquitetura · **P3** UX/reportagem ·
> **P4** melhorias futuras.
>
> **Regra de ouro aplicada:** nenhum item entra só porque um roadmap antigo prometeu —
> todo item tem achado de auditoria (Q-xx = Risk Register, A-xx = mapa de arquitetura,
> GAP-xx = baseline de testes, PH0-xx = estado do repositório). Itens de roadmap antigo
> sem respaldo estão na seção "Explicitamente fora do backlog".

## P0 — Resultados incorretos / integridade séria

| ID | Item | Origem | Evidência | Escopo | Critério de aceite (espec. na Phase 5) |
|---|---|---|---|---|---|
| **B-01** | **MC single-firm ignora `breachMode:'soft'`** — mata no 1º estouro o que o contrato permite sobreviver (goat 3/30d, blue-guardian ilimitado); aba Monte Carlo contradiz a Simulação Diária | Q-01 | `breachMode`/`softBreach` só em `runDailySimulation` (L1064–1091); ausente no loop MC | `quantEngine.ts` (MC), `MonteCarloModule` | MC seedado: soft preset nunca morre antes da Nª ocorrência; mesmo contrato daily×MC convergem em taxas; teste de regressão novo |
| **B-02** | **MC não amostra `intradayAdverseOffsetUsd`** — não detecta piso/daily-loss furados intradiariamente e recuperados no fechamento → **subestima risco** (direção perigosa) em presets `trailing_intraday*` | Q-02 | daily sim avalia `intradayWorstEquity` (L1038) e `worstDailyLoss=min(net,−adverse)` (L1065); MC só close-to-close + peak | `quantEngine.ts` (MC) | MC amostra adverse com invariantes (peak ≥ max(close, adverse)); teste com dia que fura o piso e fecha acima é contado como breach |

## P1 — Funcionalidade crítica ausente

| ID | Item | Origem | Evidência | Escopo | Critério de aceite |
|---|---|---|---|---|---|
| **B-03** | **Refund em payout N>1 ausente do Cenário B (arbitrage)** — `feeRefund` só para `refundOnPayoutNumber===1`; onefunded (N=3) nunca vê o crédito, embora daily/MC modelem (`pendingFeeRefund`) | Q-07 | `calculateArbitrage` L828–833 vs daily L1384–1388 | `quantEngine.ts` (arbitrage) | Cenário B credita refund na data contratual (ou nota explícita "não representado"); teste onefunded N=3 |
| **B-04** | **Auditoria de base contratual: `maxWithdrawalPct` (lucro total × lucro-acima-do-buffer) e `target` por preset** — semântica % pode divergir por firma; substituição de target ausente por input do usuário | Q-09, Q-11 | `grossEligible=(profit−buffer)×pct` (L746); fallback `arbitrageInputs.totalTargetUsd` (L1693, L2011) | `src/data/propFirms2026.ts`, `quantEngine` | tabela de verificação fonte-oficial por preset + banner âmbar (unverifiedWarnings) para fallbacks; nenhuma premissa silenciosa |

## P2 — Confiabilidade / arquitetura

| ID | Item | Origem | Evidência | Escopo | Critério de aceite |
|---|---|---|---|---|---|
| **B-05** | **CI no GitHub Actions** — tsc + npm test + build + audit-data + audit-viability em PR/push | PH0 (0 workflows), Q-14, A6 | `gh api …/workflows` vazio | `.github/workflows/` | workflow verde em PR; falha bloqueia merge |
| **B-06** | **Cobertura do bloco soft-breach do `runDailySimulation` (L1064–1078) + trajetórias (L1111–1135, L1213–1262) + `calculateFundedMethod101` + ramos de erro de `jointScenarioEngine`** | GAP (Phase 3) | linhas explicitamente uncovered | `quantEngine.test.ts`, `jointScenarioEngine.test.ts` | cobertura ≥95% branch nesses trechos; **pré-requisito de B-01/B-02** |
| **B-07** | **Infra de teste de UI mínima** — smoke tests dos módulos que exibem valores monetários (MonteCarlo, Arbitrage, PortfolioQuant) | A5, GAP | 0 testes em `src/components/` (~11k LOC) | novo setup (node:test + jsdom/harness) | ao menos 1 teste por módulo exibindo número calculado; roadmap de cobertura progressiva |
| **B-08** | **Padronizar semântica de "contractual payout opportunity"** — Phase 10 soma diária, Phase 9 pico, Phase 11 expõe a soma (números contraditórios entre telas) | Q-03 | `+=` no loop do lifecycle vs `peakPayoutOpportunity` | lifecycle, pathMC, unified, UI | definição única (ex.: pico por ciclo) + teste cruzando Phase 9 × 10/11 no mesmo cenário |
| **B-09** | **Honestidade da otimização/hedge/survival** — avaliador one-step sem drawdown path-dependent; resultado condicional à matriz do usuário; documentar/rotear | Q-04, Q-13 | imports `calculateContractualPayoff` em optimization/hedge | otimização/hedge UI + docs | aviso obrigatório "condicional à matriz; sem simulação de drawdown" (ou rotear pelo lifecycle em matrizes com períodos) |
| **B-10** | **Consolidar/verificar os 2 MCs + 3 caminhos de portfólio** — matriz de semânticas (seeds, amostragem, payout, breach) e convergência documentada | A2, A4 | `MonteCarloModule`→quantEngine; `PortfolioQuantModule`→3 engines | engines de MC/portfólio | tabela de equivalência + teste de convergência para cenário comum; eliminar divergências ou justificá-las |
| **B-11** | **Migração de persistência (localStorage versionada)** — cobrir campos novos (positionLimits/notes já em código; estados futuros) sem quebra silenciosa | A7 | `STORAGE_KEYS` + `CURRENT_CATALOG_VERSION` em `App.tsx` | `App.tsx`/storage | teste de migração vN→vN+1; política documentada |
| **B-12** | **Decomposição gradual do god-module `quantEngine.ts`** (2.437 LOC, 21 exports) — **somente após B-01/B-02/B-06**, em commits pequenos e test-gated | A1 | `grep '^export'` | `quantEngine.ts` | semântica idêntica (130+ testes verdes antes/depois); extrair MC/sizing/trajetórias em módulos internos |
| **B-23** | **Unificar soft-breach do lifecycle com `evaluateDailyBreach`** — mesma semântica escrita 2× (drift futuro) | B-10 (matriz, D2) | `docs/audit/simulation-semantics-matrix.md` D2; teste de convergência soft verde | `contractualLifecycleEngine.ts` | teste de convergência B-10 continua 4/4; mensagens de breach alinhadas; sem mudança de cálculo |
| **B-24** | **Renderizar `modelingNotes` na UI** (Phase 9/11 e demais engines) — a justificativa das simplificações hoje é invisível ao usuário | B-10 (matriz, D1) | grep `modelingNotes` em `src/components/*.tsx` = 0 ocorrências | `PortfolioQuantModule` (+ displayModel) | notas sempre visíveis junto ao resultado (mesmo padrão do B-09) |

## P3 — UX / reportagem

| ID | Item | Origem | Escopo | Critério de aceite |
|---|---|---|---|---|
| **B-13** | Aviso de **hedge perfeito** (espelho −mesa×F, sem slippage/basis risk) no módulo Arbitragem | Q-06 | `ArbitrageModule` | aviso visível + nota nas modelingNotes |
| **B-14** | **Runs censurados no MC**: excluir de médias/percentis ou destacar `incompleteCount` no display | Q-08 | `quantEngine` MC + `MonteCarloModule` | política definida (excluir+contar, recomendado) e testada |
| **B-15** | Expor **defaults do MC** (fundedWinRate 92%, eval 58%, RR 0.75) como estilizados na UI | Q-10 | `MonteCarloModule` | defaults rotulados; nota "parâmetro estilizado" |
| **B-16** | Banner âmbar para **fallback de target** (preset ausente → input do usuário) | Q-11 | warnings UI | mesmo padrão de `unverifiedWarnings` — **feito via B-04** (warning em `validateFirmContract`, renderizado nos 4 módulos) |
| **B-17** | Helper UX **"encerrar fluxos de caixa ao breach"** no path-dependent portfolio (armadilha documentada) | Q-12 | `PortfolioQuantModule` | toggle/ajuda; modelingNote reforçada |

## P4 — Futuras (exigem justificativa própria antes de virar trabalho)

| ID | Item | Origem | Nota |
|---|---|---|---|
| **B-18** | **Reavaliação da branch `feature/phase-12a-contract-provenance`** (3 commits, +1.189/−23, nunca em PR, base antiga = pré-#14) | PH0 | provavelmente conflita com #14–#16; re-implementar por evidência, não rebase cego; **não implementar só porque existia** |
| **B-19** | ESLint/Prettier reais (hoje `lint` = `tsc`) | PH0 | higiene; não bloqueia nada |
| **B-20** | MC com autocorrelação/regime/fat-tails (hoje i.i.d. Bernoulli + TP/SL fixos — documentado) | Q-13 nota | só se o produto precisar; aumenta custo e superfície de erro |
| **B-21** | Modelo de basis risk/slippage no hedge (hoje espelho perfeito) | Q-06 | requer dados de corretora; por enquanto aviso (B-13) |
| **B-22** | Clamp de `positionLimits` no sizing | decisão do usuário (advisory) | **reabrir só se o usuário mudar a decisão** |

## Explicitamente FORA do backlog

- **Qualquer feature de roadmap antigo sem achado de auditoria** (regra do usuário:
  não implementar porque o roadmap dizia — só com evidência + spec na Phase 5).
- Itens da branch phase-12a até passarem pela reavaliação B-18.
- Expansão de presets/dados além do verify-on-demand já praticado.

## Sequência sugerida para a Phase 6 (alinhada ao roadmap)

1. **Correções quant críticas:** B-01, B-02 (com B-06 como pré-requisito de teste).
2. **Dados contratuais:** B-03, B-04.
3. **Evidência/proveniência:** B-05 (CI), B-07 (UI smoke), B-06 (fechar gaps).
4. **Métricas/semântica:** B-08, B-09, B-10.
5. **UI/reportagem:** B-13 … B-17.
6. **Arquitetura/persistência:** B-11, B-12 (por último, test-gated).
7. **P4** só com aprovação explícita por item.

> **Total: 22 itens** — P0: 2 · P1: 2 · P2: 8 · P3: 5 · P4: 5.
> Nenhum P0 nos motores de lifecycle/payoff/diário; todos os P0/P1 críticos concentram-se
> no Monte Carlo single-firm + dados de contrato — exatamente onde a Phase 6 deve começar.
