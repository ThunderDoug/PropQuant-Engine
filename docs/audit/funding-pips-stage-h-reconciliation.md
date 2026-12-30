# Funding Pips × Stage H — Relatório de Reconciliação (Estágios A–Q)

**Data:** 2026-12-21 · **Branch:** `arena/bbe5df26-propquant-engine` · **Status:** `RECONCILIATION COMPLETE — AWAITING USER APPROVAL`

Este é o relatório FINAL da missão de reconciliação controlada da integração
Funding Pips (FP) com o Pipeline Unificado de Integração de Prop Firms (Stage H).
Relatórios originais da auditoria FP permanecem intactos
(`docs/audit/funding-pips-*.md`, 8 arquivos + `docs/research/…`); este documento
é NOVO e não substitui nenhum deles. **Nenhuma autorização de produção foi
dada ou assumida**: sem merge em `main`, sem tag/release/deploy.

---

## A. Escopo e autorização

- **Missão:** reconciliação IMPLEMENTAÇÃO + VALIDAÇÃO (não produção). Correções
  contratuais FP e verificação conservadora preservadas; arquitetura reutilizável
  do Stage H integrada; validação contra o catálogo autoritativo.
- **Decisões autoritativas (do usuário):** (1) correções FP aceitas como
  escritas + regra do campo material mais fraco + nenhuma promoção de
  verificação; (2) versão do catálogo ADIADA — proveniência primeiro, sem
  re-silencioso v3→v4, sem editar `CURRENT_CATALOG_VERSION`; (3A) metodologia
  diária `max(balance,equity)` explícita preservando `balance_based`/
  `equity_based`; (3B) ciclo On Demand explícito e configurável, fail-closed,
  sem caps/tier inventados.
- **Estado final exigido:** `RECONCILIATION COMPLETE — AWAITING USER APPROVAL`.

## B. Baseline e proveniência

| Item | Valor (verificado por execução) |
|---|---|
| Base da auditoria FP | `760dd20` (3 commits: `cebf47d` dados, `293abdf` testes, `760dd20` docs) |
| Cadeia Stage H | 14 commits sobre merge-base `704d8a6`, HEAD `1ade564e82d4f18b55b8a02d98afafd071eeea17` |
| Estratégia de integração | `git merge --no-ff 1ade564e…` (documentada na mensagem do merge `f717d16`) — diff por arquivo verificado ANTES: FP (11 arquivos) ∩ Stage H (74 arquivos) = **∅** ⇒ merge limpo, zero conflitos, todos os commits FP preservados |
| Versão do catálogo | `CURRENT_CATALOG_VERSION = '2026-nov-contractual-v4'` — **proveniência estabelecida**: transição v3→v4 é INTENCIONAL e pertence à cadeia Stage H (primeiro em `6ba835f`, migração DEFAULT→BASE_CATALOG, mantida até `1ade564`). **Nunca editada por esta tarefa** (git diff em `catalogStorage.ts` desde `760dd20` = conteúdo exclusivo do merge). Ratificação do usuário pendente (§N) |
| Conflito v3/v4 | NÃO resolvido por esta tarefa (decisão 2). O estado mesclado carrega v4 por herança verificável; pins afetados atualizados de forma documentada (§M), nunca para "fazer passar" sem explicação |

Commits desta reconciliação (no topo da cadeia FP+Stage H):

| Commit | Conteúdo |
|---|---|
| `f717d16` | merge documentado da cadeia Stage H (limpo) + 3 correções de integração (regeneração golden 5 entradas FP pelo validador, pin v4 + comentário de proveniência, badge 'Não Resolvido') |
| `230feea` | **3A** — metodologia `max_balance_equity` no motor compartilhado |
| `8134559` | **3B** — modelo explícito de ciclos de payout FP |
| `42c1bfd` | evidência FP + programas + registro (U-01..U-11 + R-3) + pins sanctionados |
| `09b0d42` | testes de prova de integração (B/6/8/9) |
| `3eb1ec6` | revalidação econômica + R-4 (discrepância preservada) |
| (este relatório) | docs A–Q + auditoria independente |

## C. Compatibilidade com o pipeline Stage H (classificação G0–G13)

Critério: **já usada / compatível-não-integrada / precisa adaptação / n.a. /
bloqueada**. O pipeline foi integrado por merge (import-closure exigia a
linhagem `d44245c`+`6ba835f`+`781e27e` — cherry-pick parcial enfraqueceria as
proteções; verificado por sondagem de imports antes do merge).

| Gate/estágio | Classificação | Evidência |
|---|---|---|
| G0 validação de entrada (`validateFirmContract`) | já usada | golden fixture de 49 presets = OUTPUTS do validador; 5 entradas FP regeneradas pelo validador ao vivo |
| G1 escopo (firm/program/size, resolver) | precisa adaptação → INTEGRADA | 2 programas FP em `fundingPipsContract.ts` (nível programa+evidência; SEM account-size records por decisão — presets FP seguem canônicos em `propFirms2026.ts`) |
| G2 piso pós-saque/HWM | compatível-não-integrada (n.a. FP) | FP sem payout modelado (caps unverified-null) — semântica G2 preservada intacta |
| G3 base do daily loss | precisa adaptação → INTEGRADA | `efaa42d` G3 define QUAIS perdas contam (realizado vs excursão); a referência `max(saldo,equity)` (3A) é camada ADICIONAL implementada em `computeWorstDailyLossUsd` sem reinterpretação de valores existentes |
| G4 lifecycle/custos | já usada | execução diária preservada; fee-once/reembolso na 4ª intactos (testes de identidade de caixa) |
| G5 base do % de saque | compatível-não-integrada | gate `capGovernedNoPctLimit` só ativa para `maxWithdrawalPct.status==='missing'`+cap verificado — FP (`unverified`+null) não dispara; documentado, sem super-engenharia |
| G6 geração de presets | precisa adaptação → INTEGRADA (isolamento) | FP nunca gerado (sem records); `generationIsolationIssues` testado (limpo + guard funcional para colisão) |
| G7 validação econômica | já usada | anti-monotonicidade `insurance_premium_nonlinear_effect` preservada; âncoras revalidadas (§H) |
| G8 preservação de dados | já usada | inventário 49→49 presets (FP), BASE 60, golden 49; verificado por diffs (§K) |
| G9 auditoria do pipeline | já usada | `audit-integration-pipeline.tsx` executado: **ISSUES: 0 ✅** |
| G10 registro de incerteza | precisa adaptação → INTEGRADA | 13 entradas FP no MESMO registro (sem duplicação); refs resolvem (§E) |
| G11 apresentação/transparência | precisa adaptação → INTEGRADA | painéis exibem entradas FP; rótulos Stage F preservados |
| G12 exportações | compatível-não-integrada | exportadores intactos; nenhuma mudança exigida |
| G13 SSR/imutabilidade | já usada | `v4` + BASE_CATALOG=60 protegidos; asserts do pipeline verdes |

Compatibilidade declarada (execução real do pipeline sobre os 60 presets):
`simulation_compatible: 21 | compatible_with_limitations: 29 | blocked: 10`.
(O número de "compatible" caiu de 26 para 21 vs o checkpoint Stage H porque os
5 presets FP corrigidos carregam campos não verificados ⇒ limitations. Verdade
do dado, não regressão.)

## D. Reconciliação de dados contratuais (matriz por campo)

Regra aplicada: cada divergência tem **evidência** (ou marcador explícito de
ausência) + **verificação** (como foi checado) + **implementação** (como o
motor/modelo trata). Valores FP em `src/data/propFirms2026.ts`:

| Campo | Valor (auditoria FP) | Evidência | Verificação | Implementação |
|---|---|---|---|---|
| DD Std/Pro | static 10%/6% equity | T&C §8a | oficial | presets `unverified`+Incompatível preservados |
| DD base | equity | T&C §8b | oficial | `drawdownBasis: equity` nos programas |
| DLL base | maior(saldo, equity) 00:00 CEST | T&C §8b | oficial (fórmula) | **3A** `max_balance_equity` (rótulo default técnico) |
| DLL limites | Std 3%/5% (config), Pro 3% | T&C §8b + páginas | ambíguo (config por conta) | modelado 3%/3% `unverified` (U-02) |
| Targets | Std 8/5, Pro 6/6 | T&C §8c + páginas | oficial | presets; conflito Flex P2 6%↔8% preservado (U-04) |
| Min days | Std 3 / Pro 0 | §8d + páginas | valor ok; DATA do Pro em conflito | modelado; conflito 26/Ago↔28/Set/2026 preservado (U-03) |
| Split | 80% ⚠ (Semana1); On Demand 100% (O-5); tier 60% sem condições | T&C §5.2 + objetivos | parcial | 80% modelado `unverified`; 35%+0.5% modelado só no On Demand (3B, U-06); 60% BLOQUEADO (U-08) |
| Ciclos | Std Bi-Weekly 14d / Pro Weekly 7d | T&C §5.2 | cadência nominal ok; espera em dias = default rotulado | perfis `fundingPipsPayoutCycles.ts` (3B) preservando presets |
| Reembolso | Std 4ª recompensa; Pro nenhum | blog oficial | oficial | `refundOnPayoutNumber: 4` só Std (U-10 resolvido) |
| Caps/mínimos | teto $ e % não publicados; mínimo 1% modelado | — | ausente | `unverified-null` (ausência preservada; E5 fail-closed provado) (U-09) |
| Fees/reset | ⚠ / repurchase 12/10/7% | blog | parcial | preservados `unverified` |
| Estratégias | App. B proíbe hedge/arbitrage/HFT/tick-scalping/copy/news/gap/opostas | T&C App. B | oficial | Incompatível + alerta preservados (U-11 resolvido) |
| Striking 1% | existe (O-5); terceiros dizem removido | objetivos vs terceiros | conflito | NÃO modelado como gate, registrado (U-07) |
| Help center | inacessível na coleta | — | ausente | R-3 registrado; nada substituído por suposição |

## E. Incerteza e fail-closed

- **Registro único** `docs/audit/contractual-uncertainty-register.json`:
  **26 entradas** = 13 Lucid (byte-idênticas ao estado mesclado — verificado por
  comparação de objetos) + 13 FP (U-01..U-11 + R-3 + R-4). Nenhum registro
  duplicado. Vocabulário/rules/sensitivityScenarios intactos (6 cenários).
- **Todas as refs de evidência resolvem** (E3b verificado; FP resolve nos
  PROGRAMAS FP — invariante F2 de não-vazamento cross-program respeitado).
- **Estado honesto preservado:** U-01 `resolved` (fórmula modelada via 3A —
  valores seguem não verificados), U-03/U-04 `conflict` (nunca por
  cronologia/votação), U-06 `technical_default`, U-07/U-02/U-05/U-09 `unresolved`,
  U-08/R-3/R-4 `missing`/`unresolved`, U-10/U-11 `resolved` documentados.
- **Fail-closed:** entradas materiais ausentes bloqueiam (testado em
  `payoutCycle`, E5 do motor, golden); ausência nunca vira 0/ilimitado/permissão.

## F. Motor compartilhado de perda diária (3A)

- `DailyLossMethodology += 'max_balance_equity'` (união estendida;
  `balance_based`/`equity_based`/`none`/`unknown` **não reinterpretados**).
- `DailyTradeEntry.openingFloatingPnlUsd?` — saldo de abertura = equity − floating.
- Fórmula única `computeWorstDailyLossUsd` (daily.ts) usada por
  `runDailySimulation` **e** `monteCarlo.ts`: `max_balance_equity` =
  `min(realizado, −excursão) − max(0, −floating)` (referência
  max(saldo, equity)); sem floating ⇒ **bit-idêntico** a `equity_based`
  (testado, incl. CRN MC byte-idêntico para std e pro).
- Presets FP (10 regras DLL) migrados para `max_balance_equity` com rótulo de
  **default técnico** (nunca `verified` — assertado em stageD + reconciliação).
  Nenhum outro firmante migrado (matriz antes/depois testada).
- Fronteira (tocar = breach), ±$0,01, reset 00:00 Europe/Berlin nos dois lados
  do DST, soft-breach: intactos e testados (`tests/dailyLossMaxBalanceEquity.test.ts`, 13 testes).

## G. Modelo de ciclo de payout (3B)

- `src/utils/quant/payoutCycle.ts`: `PayoutCycleProfile` separando
  **elegibilidade × valor × split × ciclo × espera × teto × mínimo × reembolso**;
  avaliador **fail-closed**; nome de ciclo nunca concede elegibilidade;
  consistência delegada a `evaluateConsistency` (mesma aritmética do motor);
  contagem de dias qualificados idêntica ao motor (`net ≥ threshold`).
- `src/data/fundingPipsPayoutCycles.ts`: `FP_STD_BI_WEEKLY` (2ª/4ª/6ª recompensa),
  `FP_PRO_WEEKLY`, `FP_ON_DEMAND` (100% O-5; consistência 35% + 7 dias ≥0,5%;
  pedido 35%+0,5%/pedido — default técnico), `FP_WEEKLY_60_BLOCKED` (C-11 —
  qualquer avaliação retorna `blocked_contractual_input`).
- Striking 1% em `unmodeledConditions` (nunca gate). Caps/mínimos nunca
  inferidos (rótulos de ausência). Composição "pagamento = motor ELEGÍVEL E
  ciclo ELEGÍVEL" testada (`tests/fundingPipsPayoutCycle.test.ts`, 11 testes).

## H. Revalidação econômica (Estágio 7)

Execuções reais (motor determinístico — seed idêntica ⇒ JSON idêntico, testado):

| Âncora | Documentado | Reproduzido | Status |
|---|---|---|---|
| Convergência §8.2 (std-100k, seed 20261221) N=1k/5k/10k | −7.169,39/289,36 · −6.816,17/127,59 · −6.839,99/90,20 | idêntico | **exato** |
| CRN §8.4 std (seed 99, 1.000 runs, 60d, per_run) | eval 4,0% · payout 2,8% · stop 96,0% · média −7.341 · p95 outlay 24.314 | 4,0 · 2,8 · 96,0 · −7.341,01 · 24.313,6 | **5/5 exato** |
| CRN §8.4 pro | eval 35,7% · payout 30,7% · stop 67,9% · média −13.526 · p95 43.441 | 35,7 · 30,7 · 67,9 · **−21.390,04** · **59.871** | **3/5 exato; 2 divergem** |
| Anti-monotonicidade §8.5 (seed 777) | −3.636 → −10.807 | pinado em teste (verde) | exato |

**Atualização R3 (2026-12-23):** causa encontrada. A linha do pro acima foi
rodada com as entradas do Standard (drawdown 10.000, taxa 399, meta 13.000); com
as do próprio Pro (6.000 / 349 / 12.000) o motor dá −13.526,29 e 43.441,40, os
valores documentados. Ver `unified-economic-validation.md`. O parágrafo abaixo
fica como registro da época.

**Discrepância pro (2 estatísticas):** preservada e escalada como
`unc-fp-economic-crn-pro-mean` (R-4, `unresolved`) com **ambos** os valores;
causa NÃO fabricada (diagnóstico /tmp original não versionado — lacuna de
reprodutibilidade documentada); teste de regressão ancora os valores
reproduzíveis para detectar deriva. Nenhum número promovido a "calibrado"
(estimativas continuam documentadas, nunca calibradas). Limite 10k/call
respeitado e documentado (N=50k não executado).

## I. Geração de presets e proteção de catálogo

- Inventário antes/depois: `DEFAULT_PROP_FIRMS_2026` 49 (5 FP canônicos),
  `BASE_CATALOG` 60, golden 49, sem presets gerados para FP (sem account-size
  records ⇒ sem input de geração). `audit-data`: **NO ISSUES FOUND (60 presets)**.
- `generationIsolationIssues`: limpo para artefato válido; guard funcional
  (colisão sintético×produção sinalizada) testado.
- `CURRENT_CATALOG_VERSION` e salvaguardas de imutabilidade: intactos (§B).

## J. UI e divulgação

- Painel de registro renderiza entradas FP (3A, tier 60%, Striking, conflitos,
  rótulo técnico) — testado via `renderToStaticMarkup`.
- Rótulos Stage F preservados (`verified → Verificado`, `unresolved → Não
  Resolvido`, `technical_default → Padrão Técnico · não contratual`, …).
- Contadores honestos: `unresolvedPayoutPrograms` 1→3 (luciddirect + 2 FP);
  cards de programa Lucid mantêm escopo Lucid (coverage JSON) — FP visível nos
  painéis de registro e resumos (nunca escondido).
- Badges FP `unverified` + `Incompatível` preservados (nunca promovidos).

## K. Testes e auditoria independente de segunda passagem

**Suíte completa: 588 testes / 588 pass / 0 fail** (78 suites; `tsx --test`
loco = CI). Arquivos novos: `tests/dailyLossMaxBalanceEquity.test.ts` (13),
`tests/fundingPipsPayoutCycle.test.ts` (11),
`tests/fundingPipsStageHReconciliation.test.tsx` (8).

Auditoria independente de segunda passagem (8 áreas de foco, saídas reais):

1. **Integridade de dados:** diffs verificados — presets: exatamente 10 linhas
   (só metodologia diária); golden: só as 5 entradas FP (regeneradas pelo
   validador); registro Lucid byte-idêntico; FP docs sem diff.
2. **Corretude de metodologia (3A/3B):** matrizes de fronteira/±$0,01/DST/
   floating; paridade de contagem com o motor; 35%+0.5% contido no On Demand.
3. **Honestidade econômica:** estimativas nunca "calibradas"; anti-monotonicidade
   preservada; R-4 com ambos os valores; limites 10k/N=50k documentados.
4. **Divulgação UI:** badges/rótulos; entradas FP renderizadas; ausências visíveis.
5. **Integridade de testes:** varredura de asserts removidos: **24 removidos /
   177 adicionados** — cada remoção é atualização de pin documentada (contagens
   13→26, listas +2 FP, datas por firm, v3→v4, badge, 3A) — **nenhum
   enfraquecimento**; nenhum teste deletado.
6. **Fail-closed:** entradas ausentes bloqueiam (payoutCycle, E5, 60% tier,
   golden missingCriticalFields).
7. **Proveniência:** merge documentado; v4 rastreado a `6ba835f` (nunca editado
   à mão); conflitos de fonte preservados (U-03/U-04/U-07).
8. **Paridade CI:** todos os passos do `ci.yml` executados localmente (§M).

## L. Inventário de documentação

- **Novos:** este relatório; `src/data/fundingPipsContract.ts` (evidência/programas);
  `src/utils/quant/payoutCycle.ts`; `src/data/fundingPipsPayoutCycles.ts`.
- **Preservados byte-a-byte:** 8 docs FP + `docs/research/funding-pips-contractual-research.md`
  (verificado por diff) — nenhum relatório alterado para esconder discrepância.
- **Atualizados com registro de mudança:** `contractual-uncertainty-register.json`
  (append-only), pins de testes (comentários citam a reconciliação).

## M. Validação final (saídas exatas)

| Verificação | Saída |
|---|---|
| `tsc --noEmit` | exit 0 |
| `npm test` | **588 tests / 588 pass / 0 fail / 78 suites** |
| `check-test-inventory.ts` | `TEST INVENTORY OK: 53 arquivos` |
| `npm run build` | `✓ built in 538ms` |
| `audit-data.ts` | `Audited 60 presets. NO ISSUES FOUND` |
| `audit-viability.ts` | executa; FP F-indices 1.04–1.08 `Incompatível` preservados |
| `audit-provenance.ts` | executa; lista de re-verificação preservada |
| `audit-integration-pipeline.tsx` | `presets produção: 60 \| registro E: 26 \| v4: 2026-nov-contractual-v4` · `compat: 21/29/10` · `ISSUES: 0 ✅` |
| CI (GitHub Actions) | run `50940671913` — **concluído com sucesso** (tsc · 588 testes · inventory · build · audit-data · audit-viability · audit-provenance) |

## N. Pendências e aprovações exigidas

1. **Ratificação do usuário da versão v4** (decisão 2 adiada): a transição
   pertence à cadeia Stage H (`6ba835f`); esta tarefa apenas a preservou.
2. **Ratificação do default técnico 3A** (metodologia `max_balance_equity` como
   modelo da fórmula oficial; valores 3%/5% seguem não verificados).
3. **R-4:** re-executar o diagnóstico §8.4 com script versionado e reconciliar
   a média consolidada/p95 do pro.
4. **U-02/U-03/U-04/U-05/U-07/U-09 + R-3:** fontes oficiais pendentes (help
   center; datas de vigência; preços por config; caps/mínimos; Striking).
5. Nenhum merge em `main`, tag, release ou deploy **sem autorização explícita**.

## O. Conformidade com as decisões

| Decisão | Conformidade |
|---|---|
| 1 — correções FP aceitas; sem promoção | ✅ presets preservados; `max_balance_equity` nunca `verified`; weakest-material intacto |
| 2 — versão adiada; proveniência primeiro | ✅ v4 rastreado a `6ba835f`; constante nunca editada; ratificação pendente (§N.1) |
| 3A — base explícita preservando valores | ✅ união estendida; regressões G3 bit-idênticas; matriz antes/depois |
| 3B — On Demand explícito fail-closed | ✅ perfis separados; 60% bloqueado; Striking não modelado; sem caps inferidos |
| Sem valores inventados / conflitos preservados | ✅ U-03/U-04/U-07 em `conflict`/`unresolved` |
| Sem mudanças em firmas alheias | ✅ apenas presets FP migrados (assertado) |
| Relatório verdadeiro (contagens/IDs/saídas) | ✅ §M com saídas reais; R-4 preserva divergência |

## P. Reprodutibilidade

- Merge: `git merge --no-ff 1ade564e82d4f18b55b8a02d98afafd071eeea17` (mensagem
  com estratégia). Todos os commits listados em §B.
- Âncoras econômicas pinadas em `tests/fundingPipsStageHReconciliation.test.tsx`
  (convergência + CRN std/pro) — qualquer deriva futura falha o teste.
- Diagnósticos /tmp da auditoria FP original NÃO estão versionados (lacuna que
  originou R-4); desta vez as âncoras ficam no repositório.

## Q. Status final

**`RECONCILIATION COMPLETE — AWAITING USER APPROVAL`**

- Correções FP íntegras ✅ · pipeline Stage H integrado com toda incompatibilidade
  classificada ✅ · metodologia diária correta e regressada ✅ · On Demand
  modelado sem condições inventadas ✅ · incerteza explícita e fail-closed ✅ ·
  Golden49/D8/dados alheios protegidos ✅ · proveniência de versão estabelecida
  sem mudanças não autorizadas ✅ · economia qualificada (R-4 aberto) ✅ ·
  auditoria independente completa ✅ · 588/588 + CI local verde ✅ · branch
  limpa e publicada ✅.
- **Aguardando decisão do usuário** sobre §N antes de qualquer passo de
  produção (merge/tag/release/deploy proibidos sem autorização explícita).
