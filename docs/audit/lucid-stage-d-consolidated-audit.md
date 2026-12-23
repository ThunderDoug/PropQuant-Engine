# Stage D — Auditoria Consolidada dos Quatro Programas (60 entradas)

> **Natureza: AUDITORIA — não é autorização de release.** Nenhum v4/versão nova,
> merge, tag ou deploy foi feito (`CURRENT_CATALOG_VERSION` permanece
> `2026-nov-contractual-v4`, sem release — guarda `D8`).
> Data: 2026-12-10 · Branch `arena/5021f265-propquant-engine` ·
> Suíte: `tests/stageDConsolidated.test.ts` (9 checks D1–D8) + suíte completa.

## 0. Veredito executivo

**As60 entradas do catálogo são configurações contratuais defensáveis** — cada
preset Stage C carrega evidência oficial própria, completude estrita
(`isCompleteForSimulation`) e proveniência verificável; os49 golden seguem o
baseline Stage 0 byte-idêntico. Os pontos fracos conhecidos NÃO estão ocultos:
o conflito do Daily mantém presets fora do catálogo (0), o Pro25K permanece
excluído, e as lacunas abertas (tiers de payout Direct, clock Daily, MLL25K
listing) estão registradas como `conflict`/`partial`/`missing` — nunca como
`verified`. **Prontidão técnica para v4: SIM, com condições (§8). Prontidão de
release: NÃO — release não foi autorizado e há4 condições pendentes (§8).**

## 1. Auditoria das60 entradas (objetivo1)

| Bloco | Qtd | Origem | Estado |
|---|---|---|---|
| Golden Stage 0 | **49** | `docs/audit/stage0-account-size-baseline.json` (ids conferidos1:1) | intocados; completude estrita OK |
| LucidPro | **3** (25K fora) | `6ba835f` | conflito DLL25K documentado → preset excluído |
| LucidFlex | **4** | `d0084c3` | verified; divergência de listing documentada |
| LucidDaily | **0** | `b2774d6` | conflito consistência eval (50% vs40%) →4 registros,0 presets |
| LucidDirect | **4** | `484a372` | conta Instant; `phase1Target=0 verified`; abertos documentados |
| **Total** | **60** | `BASE_CATALOG` | ids **únicos**; **60/60** `validateFirmContract().isCompleteForSimulation === true` |

Identidade: registros Stage C usam `firmId+programId+accountSize+contractVersion`
(sem `planId`); `planId` do preset = id de storage (compat v1), nunca fonte de
identidade. Composição verificada por teste `D1` (golden⊆ catálogo, Stage C
disjunto do golden, contagens por programa).

## 2. Shared vs program-specific (objetivo2)

- **Camada firma VAZIA** (`LUCID_TRADING_FIRM.sharedRules = {}`, `evidence = []`):
  nenhuma regra contratual é herdada silenciosamente da firma.
- **8 facets shared** (`SHARED_RULE_FACETS`): cada programa declara os7 base
  (drawdown methodology/basis, daily loss, breach, news, weekend, estratégias)
  + `consistencyMethodology` por fase em `sharedRulesByPhase`.
- **Refs de sharedRules resolvem apenas na evidência do próprio programa**
  (teste D2) — sem regra shared apoiada em fonte de outro programa.
- **Precedência por faceta** (D2): `phaseSharedRuleOverrides > size override >
  phase do programa > programa > firma` — demonstrada com o override do
  Direct25K (`dailyLossMethodology: none`, refs próprias) vencendo a base
  `balance_based` do programa, enquanto50K+ permanece `balance_based`.
- **Único facet não-verified:** `Daily.weekendHoldingRestricted = missing`
  (sem fonte Daily; FAQ/artigo de horários excluem o programa) — `missing`
  com `evidenceRefs=[]` e `value=null`, honesto e sem default.

## 3. Reconciliação de evidência e coverage (objetivo3)

- **41 evidências Stage C** (Pro11 · Flex9 · Daily11 · Direct10): ids
  **globalmente únicos**, `contentHash` presente, `collectedAt=2026-12-10`,
  escopo `program`, `appliesToAccountSizes` = os4 tamanhos, URL oficial.
- **Todas as refs** de records + sharedRules + phases resolvem no índice do
  programa de origem (D3) — zero refs pendentes, zero refs cruzadas.
- **Coverage registry:**21 entradas =1 firm (Stage B) +4×(1 programa+4 sizes);
  `checkedAt=2026-12-10`, `contractVersion=2026.11`, notes ≥50 chars.
- **Coverage JSON reconciliado com o registry (D3b):**4 programas na ordem
  Pro→Flex→Daily→Direct; `baseCatalogSize=60`; tamanhos batem; evidência do
  JSON ⊆ evidência do registro; `preset:null` somente onde `coverage:'conflict'`
  (Pro25K e Daily4); `byStatus = {partial:[pro,flex,direct], conflict:[daily]}`.
- **Normalização Stage D:** a entrada do LucidDaily no coverage JSON recebeu as
  chaves estruturais que só os outros programas tinham (`programName`,
  `coveredAccountSizes`, `sizes`, `evidence`, `openQuestions`,
  `registeredConfig`) — **status `conflict`, notes e campos de tamanho não
  foram alterados** (reconciliação de forma, não de conteúdo).

## 4. Revisão da divergência MLL $25K do LucidDirect (objetivo4)

| Fonte | Valor |
|---|---|
| `12890192` (drawdown, tabela oficial) | **$1.000** |
| `12890148` (funded, tabela oficial) | **$1.000** |
| Listing store **Rithmic** 25K | $1.000 |
| Listing store **TDV/NT** 25K | $1.500 ← divergente |

**Decisão mantida:** registro = **$1.000 verified** com refs às DUAS tabelas
oficiais; a divergência do listing TDV/NT está em `verificationNotes` da
evidência de store + entrada `divergences` no coverage JSON
(`luciddirect-store-25k-mll-1500`, resolution "…precedência help center…
**NÃO facet conflict**"). Não foi usada cronologia nem voto majoritário: o
canal de REGRA (help center,2 tabelas) prevalece sobre o canal de PREÇO/cópia
(listagem) — mesmo precedente documentado do Flex (§8.5 do research Pro/Flex).
O registro permanece `verificationStatus:'verified'` com $1.000 (D4).

## 5. Modelagem de ciclo de payout e tiers não resolvidos (objetivo5)

| Programa | Buffer | Min dias/diário | Min req | Teto por request | Ciclo | Split |
|---|---|---|---|---|---|---|
| Pro | MLL+100 | conforme registro | — | cap1 (por tamanho) | — |90 |
| Flex | **0** |5 dias / min diário | — | caps por tamanho | — |90 |
| Daily | MLL+100 | **0 /0** (lista fechada) | $500 | **null verified** (sem teto) |0 (sem janela) |90 |
| Direct | **0** (lista fechada) | **0 /0** | $500 | **tier1** 1k/2k/2.5k/3k |0 |90 |

- `profitSplitPct=90 verified` nos11 presets Stage C com refs ao payout
  próprio do programa (D5).
- **Tiers do Direct:** preset registra o tier **"Payouts 1-3"** (conservador);
  tier "Payouts 4-5" (1k/2.5k/3k/3.5k) documentado no excerpt e em
  `operationalAlert`; **payouts6+ não publicados** = open question no coverage
  JSON e no research §7 — pergunta "qual teto aplica-se da6ª solicitação?"
  permanece **em aberto** (não resolvido por suposição).
- **Metas de payout Direct (GP1/GP2+)** e **MaxDailyProfit do Direct** não são
  campos de preset — documentados em evidência/alerta (não defaultados).
- Daily: `maxPayoutUsd=null verified` + `Max Daily Profit $6k–12k → live` no
  `rulesSummary` de cada registro (D5).

## 6. Conflito de consistência do Daily preservado (objetivo6)

- Programa `verificationStatus:'conflict'`;4 registros com
  `evaluation.consistencyPct = conflict` (value null,3 refs: eval+consistency+
  customization); **`LUCID_DAILY_PRESETS = []`**; nenhum id `luciddaily` no
  catálogo.
- Funded `none/null verified` intacto; clock `technical_default` **não**
  promovido a `evidenced`.
- Documentação do conflito presente (research "CONFLITO BLOQUEANTE",
  validation checkpoint3 com a pergunta de arbitragem, coverage
  `byStatus.conflict=[luciddaily]`) — D6.
- **Stage D não arbitrou nem alterou nada do Daily** (escopo da auditoria).

## 7. Isolamento cross-program (objetivo7)

Testes consolidados (D7) + testes por programa já existentes:

- Namespaces: `lucid-trading-{lucidpro|lucidflex|luciddirect}-{size}` — zero
  presets `luciddaily`; nenhum id colide com golden.
- **Facetas que devem diferir, diferem:** drawdown Daily
  `trailing_intraday_locked/equity` ≠ Pro/Direct `trailing_eod_locked/balance`;
  news Daily `true` ≠ Pro/Direct `false`; clock Daily `technical_default` ≠
  Direct `evidenced`; consistência eval Pro/Direct `none` × Daily `best_day`
  (conflito) × Flex `best_day`; funded Daily `none` × Direct `20`.
- **Fees:** nenhum valor repete o de outro programa no mesmo tamanho (Pro
 117.43–375.96 · Flex 77.43–332.69 · Direct 329–836 · Daily 74.86–235.87).
- Evidências: ids globais únicos (41); refs de sharedRules/records sempre no
  programa de origem (D2/D3); Daily não referencia FAQ (escopo exclui Daily).

## 8. Prontidão da arquitetura para v4 (objetivo8)

**Técnica — PRONTA (com as condições abaixo):**

| Pilar | Estado |
|---|---|
| Schema (`contractualCatalog`/`Resolver`) | fases, precedência por faceta, evidência por ref — estável desde Stage B, exercitada por4 programas |
| Gate estrito | `buildStrictFirmPreset` + `validateFirmContract` bloqueiam incompletos (Daily/Pro25K) e não defaultam (audit "nunca zerado") |
| Testes | **427/427** (Stage D +9 consolidados; anti-contaminação por programa + cross-program) |
| Audits | **5/5 exit0**; `audit-data`: "Audited60 presets. NO ISSUES FOUND" |
| Coverage/reports | registry21 entradas ↔ JSON4 programas reconciliados |
| Versão | `2026-nov-contractual-v4` **sem release** (guarda D8) |

**Condições PENDENTES para um futuro release (não são desta etapa):**

1. **Arbitragem do conflito Daily** (50% vs40% — checkpoint3): até lá, Daily =
0 presets e o programa = `conflict`.
2. **Tiers de payout Direct6+** (pergunta em aberto ao firmante/fonte).
3. **Exibição de `conflictSources` na UI** e pool `'Não avaliada'`
   (`PortfolioQuantModule`) — pendência de apresentação herdada do backlog
   (não bloqueia dados; bloqueia UX de transparência).
4. **Decisão de release:** bump de versão (`2026-…-v5`), data de release e
   aprovação explícita do usuário — **fora do escopo da Stage D**.

**Conclusão:** os60 presets são defensáveis contratualmente (evidência própria,
lacunas explicitadas); a arquitetura suporta um release v5+, mas **Stage D não
libera nada** — aguarda decisão do usuário após as condições1–4.

## 9. Validação desta auditoria

`npm run lint` =0 · `npm test` = **427/427** (D1–D8 novos) · `npm run build` ✓ ·
5 audits exit0 (`audit-data`: **Audited60 presets. NO ISSUES FOUND**) ·
JSON coverage válido · tree limpa após commit · push para
`arena/5021f265-propquant-engine` · CI executado (id no checkpoint).
