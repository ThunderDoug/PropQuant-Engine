# Stage C — Validação (checkpoint por programa)

## Checkpoint 1/4 — LucidPro (commit desta unidade)

### Comandos executados (2026-12-10)

| Comando | Resultado |
|---|---|
| `npm run lint` (`tsc --noEmit`) | ✅ exit 0 — sem erros |
| `npm test` (`tsx --test tests/*.test.ts*`) | ✅ **381/381** (78 suítes) — inclui 13 testes novos `tests/lucidProStageC.test.ts` |
| `npm run build` (vite) | ✅ exit 0 |
| `node_modules/.bin/tsx scripts/audit-data.ts` | ✅ exit 0 — **52 presets, NO ISSUES** (49 Stage 0 + 3 LucidPro) |
| `node_modules/.bin/tsx scripts/audit-provenance.ts` | ✅ exit 0 — pendências manuais preservadas (não misturadas) |
| `node_modules/.bin/tsx scripts/audit-viability.ts` | ✅ exit 0 — 4 divergências cross-engine intactas |
| `node_modules/.bin/tsx scripts/check-test-inventory.ts` | ✅ exit 0 — 38 arquivos cobertos |
| `node_modules/.bin/tsx scripts/repro-inconsistencies.ts` | ✅ exit 0 — 4 divergências documentadas, intocadas |

### Guardas atualizadas (motivo documentado, unicidade/integridade preservadas)

1. **`CURRENT_CATALOG_VERSION`: `2026-nov-contractual-v3` → `v4`** — os presets LucidPro entram no catálogo base e precisam chegar a usuários com catálogo persistido (a migração por versão é o mecanismo existente). **Stage D usará v5.**
2. **`tests/catalogStorage.test.ts`** — dois asserts de tamanho passaram de `DEFAULT_PROP_FIRMS_2026.length` (49) para `BASE_CATALOG.length` (52), com assert adicional `DEFAULT === 49` (golden intacto) e unicidade de ids na migração. Motivo: a base do catálogo ganhou os presets materializados.
3. **`scripts/audit-data.ts`** — audita `BASE_CATALOG` (52) em vez de `DEFAULT` (49), cobrindo os novos presets com as mesmas checagens.

Guards que **permanecem 49** (medem `DEFAULT_PROP_FIRMS_2026`, não a base): `tests/contractualArchitecture.test.ts` (`length === 49`), `tests/positionLimits.test.ts` (`total === 49`).

### Cobertura de testes (13 novos — `tests/lucidProStageC.test.ts`)

1. Identidade única `firmId+programId+accountSize+contractVersion` (sem planId) — chaves e preset ids únicos.
2. Descoberta de tamanhos: 4 cobertos; 11 não oferecidos SEM preset; cobertura firm/program/size com status corretos.
3. Materialização estrita: 3 presets completos; 25K bloqueado **exatamente** pela issue de conflito; zero defaults silenciosos.
4. Herança program-level: `trailing_eod_locked`/`balance`/`balance_based`/`soft` vindos do programa, evidência resolvida no índice.
5. Camadas de fase: `phases.evaluation=none` vs `phases.funded=best_day`; base (`sharedRules`) compatível com Stage B.
6. Precedência: override de fase do 25K vence programa; funded `conflict` (value null, ≥2 refs) — nunca precedência silenciosa.
7. Reset clock: `18:00 America/New_York` + `evidenced` em todos os registros/presets; **`17:00` proibido assertado**; cadeia citada na FAQ.
8. Condições de payout: buffer = MLL+100 (1100/2100/3100/**4600**), cap1, min $500, ciclo 0, split 90, consist40, ausências (`missing`/`unverified`) sem default.
9. Sem extrapolação: fees/targets/MLL/DLL = tabela oficial literal por tamanho.
10. Sem permissões não suportadas: strategies exatamente = 3 itens da FAQ; hedging fora; news `false`; weekend `true`.
11. Golden Stage 0: 49 intactos + 3 legados Lucid presentes e válidos; versão v4 assertada; base 52 únicos.
12. Evidências: 11 registros, só domínio oficial, SHA-256, excerpts, coleta 2026-12-10, cobertura 4 tamanhos, zero `third_party_lead`; todos `evidenceRefs` resolvem (zero refs órfãs).
13. Histórico append-only: entrada inicial `h-lucidpro-2026-12-10`.

### Resultado do checkpoint

| Item | Status |
|---|---|
| Tamanhos descobertos | 4 oferecidos (tabelas oficiais completas) + 11 classificados não oferecido + 3 linhas fora de escopo |
| Evidência coletada | 11 fontes oficiais (URL+título+excerpt+escopo+coleta) |
| Regras shared registradas | 7 facetas no programa (EOD/balance/DLL/soft/news/weekend/strategies) + 2 por fase (consistency) |
| Regras size-specific | fees, resets, targets, MLL, DLL amounts, buffer, caps, posição de cada valor com refs |
| Campos unknown/conflicting | conflict: 25K funded DLL, positionLimits units · unverified: refund · missing: maxWithdrawalPct |
| Presets criados | 3 (50/100/150K) · 25K bloqueado documentado |
| Validação estrita | ✅ nos 3; ❌ esperado no 25K (conflito) |
| Testes/audits | 381/381 · lint 0 · build 0 · 5 audits 0 |
| Commit | ver git (unidade = LucidPro + extensão de fases) |


---

## Checkpoint 2/4 — LucidFlex (commit desta unidade)

### Comandos executados (2026-12-10)

| Comando | Resultado |
|---|---|
| `npm run lint` | ✅ exit 0 |
| `npm test` | ✅ **392/392** (+11 `tests/lucidFlexStageC.test.ts`) |
| `npm run build` | ✅ exit 0 |
| `audit-data` | ✅ **56 presets, NO ISSUES** (49 + 3 Pro + 4 Flex) |
| `audit-provenance` / `audit-viability` / `check-test-inventory` / `repro-inconsistencies` | ✅ exit 0 (4 divergências cross-engine intactas) |

### Guardas

- `CURRENT_CATALOG_VERSION` permanece **v4** (v4 não foi liberada em release; cobre LucidPro + LucidFlex).
- Guards `49` sobre `DEFAULT_PROP_FIRMS_2026` permanecem (golden intacto).
- Teste do Pro atualizado: tamanho da base passou a ser relativo (`49 + presets Pro + 4 Flex`).

### Cobertura de testes novos (11 — `tests/lucidFlexStageC.test.ts`)

Identidade única · 4 tamanhos + 11 não oferecidos · materialização 4/4 sem falhas · config registrada DLL OFF (`none` + `soft` + clock `18:00 evidenced`, nunca 17:00) · consistência por fase (eval 40% × funded none) · **não-contaminação cross-program** (zero refs `ev-lucidpro-*`, fees/consistency distintos do Pro, evidências próprias) · payouts (buffer 0, 5 dias, minDaily, cap50%, ciclo 0, split 90) · fees/resets literais da loja · positionLimits 3 fontes · evidências oficiais + divergência de listagem documentada · catálogo 56 únicos + legados · histórico append-only.

### Resultado do checkpoint

| Item | Status |
|---|---|
| Tamanhos | 4 oferecidos (3 fontes) + 11 não oferecidos |
| Evidência | 9 fontes oficiais próprias |
| Config registrada | DLL OFF + consist40% (4 configs oficiais documentadas) |
| Conflitos/divergências | 1 divergência de listagem documentada (não facet conflict) |
| Presets | 4 criados · 0 falhas |
| Testes/audits | 392/392 · lint 0 · build 0 · 5 audits 0 |


## Checkpoint 3/4 — LucidDaily (commit desta unidade) · 2026-12-10 · ⚠️ CONFLITO BLOQUEANTE

**Escopo:** somente LucidDaily. Pro/Flex/golden49/v4 **inalterados** (BASE segue56 =49+3+4;0 presets novos;14 testes novos; suíte **406/406**).

| Item | Resultado |
|---|---|
| Tamanhos | **4 oferecidos** (25/50/100/150K) +11 não oferecidos; store cross-check TDV/NT vs Rithmic ✓ (50K na página2) |
| Evidência | **11 fontes oficiais próprias** (eval `15996664`, funded `15997244`, drawdown `15998425`, DLL `16085900`, consistência `15998336`, customização `16033858`, payouts `15997266`, atividades `11404728`, horários `11404729` = evidência NEGATIVA de escopo, política de reembolso `disclaimer…refunds-and-chargeback-policy` at.11-nov-2026, Store API). **Sem FAQ** (escopada a Pro/Flex/Direct) |
| Shared (config Intraday+DLL ON) | `trailing_intraday_locked`+**equity**+lock$100; `balance_based`/soft; **newsRestricted true** ambas fases (`Not allowed on Daily`); consist eval `best_day` × funded `none`; weekend **missing** |
| Size-specific | fees/resets Intraday (74.86/52→235.87/165), targets/MLL, DLL600/1.2/1.8/2.7, buffer MLL+100, minDays2 ("pass in two days"), position2/20–10/100, MaxDailyProfit6–12k→live, refund **false verified** |
| **Conflict** | **consistência eval:50% (`15996664`+`15998336`) vs40% standard (`16033858`)** → `evaluation.consistencyPct = conflict` nos4 registros → materialização falha → **0 presets** (cronologia não arbitra) |
| Reset clock | **SEM FONTE OFICIAL** (FAQ+`11404729` excluem Daily) → `clockStatus: 'technical_default'` (17:00 America/New_York rotulado NÃO contratual) — nunca `evidenced` |
| Unknown | overnight/weekend Daily missing; `maxWithdrawalPct` missing; `maxPayoutUsd` **null verified** (sem teto por request) |
| Presets | `LUCID_DAILY_PRESETS = []` ·4 falhas estritas (consistência eval exige pct) · `BASE_CATALOG` **56** intacta · Pro/Flex **0 mudanças** |
| Validação | lint0 · **406/406** · build ✓ ·5 audits0 (`Audited56 presets. NO ISSUES FOUND`) · JSON coverage válido |
| Commit | `b2774d6` (Stage C 3/4 — LucidDaily) |

### Pergunta bloqueante (checkpoint3 — arbitragem da consistência eval)
**(a)** manter `conflict`/0 presets até fonte oficial corrigir; **(b)** autorizar registrar a **config50%** (duas regras dedicadas + cushion oficial; add-on fee não itemizado na store); **(c)** autorizar **config40%** (fonte mais nova; perde piso oficial de2 dias). Qualquer (b)/(c) seria decisão explícita documentada — nunca precedência silenciosa.


## Checkpoint 4/4 — LucidDirect (commit desta unidade) · 2026-12-10 · PARCIALMENTE VERIFICADO

**Escopo:** somente LucidDirect. Pro/Flex/Daily/golden49/v4 **inalterados** (Daily segue com conflito e **0 presets** — não resolvido aqui). Golden49 intacto; guards de contagem atualizados relativamente (motivo documentado nos testes).

| Item | Resultado |
|---|---|
| Tamanhos | **4 oferecidos** (25/50/100/150K; store TDV/NT=Rithmic ✓) +11 não oferecidos; LucidXDirect = outra linha (fora) |
| Evidência | **10 fontes oficiais próprias** (funded `12890148`, payouts `12890164`, consist `12890178`, DLL `12890185`, drawdown `12890192`, FAQ (escopo nomeia Direct), times `11404729` (seção nomeia Direct), activities `11404728` ("Allowed on … Direct"), refund policy, store). **Zero refs de Pro/Flex/Daily** |
| Conta | `evaluationType:'Instant'` sem avaliação; `phase1Target=0` verified (audit: Instant ≤0; builder exige não-null) — metas de payout GP1/GP2+ em evidência/alerta (não são campo) |
| Drawdown | EOD trailing **locked** + basis **balance** + trava$100; MLL **1.000/2.000/3.500/5.000** (próprios —100K/150K ≠ outros programas); trail = inicial+MLL+100 |
| DLL | Fixed **None/1.200/2.100/3.000** (25K override `none` com evidência própria) + **LucidScale** 60%×maior lucro EOD **dinâmico** (limitação documentada no alerta) · soft · "no add-ons" |
| Clock | **18:00 America/New_York `evidenced`** — FAQ+`11404729` nomeiam Direct (fontes próprias; Daily segue `technical_default`) |
| Restrições | news **permitida** (`false`, "Allowed on … Direct") · weekend `true` · strategies [futures,EA,copy] · minDays **0** / max `null` · position 2/20–10/100 |
| Payouts | split90 · buffer0 · min0/0 · min$500 · **cap tier1** 1.000/2.000/2.500/3.000 (tier2 documentado; **payouts6+ aberto**) · cycle0 · refund **false verified** · GP1 1.5k–9k em evidência |
| Divergências (não conflict) | listing25K MLL $1.500 vs $1.000 oficial · listing "Trading Days8/10" vs critérios sem dias — precedência help center, documentadas |
| Presets | **4 criados** (`luciddirect-25k…150k`) · 0 falhas · completude estrita OK · **`BASE_CATALOG` = 60** (49+3+4+0+4) |
| Testes | lint **0** · **418/418** (+12 Direct: materialização, anti-contaminação cross-program, clock com refs próprias, DLL/LucidScale, payouts/tiers, proveniência, coverage, completude) |
| Audits | **5/5 exit0** — `audit-data` **"Audited60 presets. NO ISSUES FOUND"** · build ✓ · JSON coverage válido |
| Commit | `484a372` (Stage C 4/4 — LucidDirect) |

### Perguntas em aberto (registro: `lucid-direct-stage-c-research.md` §7)
1. Semântica dos tiers de max payout e payouts 6+ (não publicados).
2. Origem publicada de "Trading Days:8/10" do listing.
3. LucidScale dinâmico e metas de payout recorrentes: fora do modelo de preset (limitação documentada).
4. Listing 25K MLL $1.500 (cópia divergente vs duas tabelas oficiais $1.000).

---

## §10 · Checkpoint Stage E — Contractual Resolution & Remaining Blockers (2026-12-10)

**Autorização:** execução de E1–E5 concedida; **release NÃO concedido** (v4 sem release; `CURRENT_CATALOG_VERSION` inalterada; guarda D8 intacta).

### Resultados

| Item | Resultado |
|---|---|
| E1 · conflito Daily | **Outcome D** (sem cronologia/votação) — pesquisas sem fonte nova; I1-I3 rejeitadas, I4 não resolvida; add-on fee não publicado (store `[]`); **`conflict`/0 presets preservados**; arbitragem checkpoint3 pendente |
| E2 · tiers Direct | **UNRESOLVED-NOT-UNLIMITED** — fontes novas `16558826` (Payout5 = máximo) + `13425070` (legado "sixth and final" sem teto); artefato `LUCID_DIRECT_PAYOUT_TIERS` (12 linhas: [1-3]/[4-5] verified, **[6,∞) unresolved `capUsd null`**); sub-abertos documentados (gross/withdrawable, split vs cap, drawdown, frequência, "8/10") |
| E3 · registro | `docs/audit/contractual-uncertainty-register.json` — **13 entradas** (≥5), schema completo, vocabulário5 status, refs resolvem, presets ⊆60, `not_applicable` mapeado (enum de código intacto) |
| E4 · cenários | **6 cenários** fora dos presets: Daily40/50 + Direct A/B/C hipotéticos (`contractual=false`, C = unbounded proibido) + documentado (`contractual=true`,3×t1+2×t2 = $5.000/$11.000/$13.500/$16.000, aritmética auditada) |
| E5 · status+regressão | enum `VerificationStatus` **inalterado**; Pro11+Flex9+Daily11+Direct12 = **43** evidências; presets11 (Daily0); catálogo **60**; v4 sem release |
| Testes | `tests/stageEUncertaintyRegister.test.ts` **12/12** (E1–E5) + ajustes de contagem (Direct12, Stage D43) |
| Docs | relatório `stage-e-contractual-resolution.md` (13 seções); research Daily §9.10; research Direct §7.5; coverage atualizado |
| Suíte completa | lint **0** · **439/439** · build **✓** ·5 audits **✓** (audit-data: NO ISSUES FOUND) · inventário ✓ |
| Guardas | simulação intocada · golden49/stage0/baseline preservados · `buildStrictFirmPreset` intocado · sem defaults silenciosos · sem registro alterado silenciosamente · sem bypass D8 · sem merge/tag/deploy |

### Pendências (registradas — não resolvidas por suposição)

1. Arbitragem Daily (a/b/c) — **decisão do usuário** (Outcome D mantém o status quo).
2. Cap pós-5º Direct — aguardando fonte (artefato mantém unresolved; **nunca ilimitado**).
3. Refunds Pro/Flex — `needs_user_authorization` (mudaria presets).
4. Listing "Trading Days:8/10" (origem) e valores DLL ON Flex — monitoramento.
5. **Release v4** — não autorizado; condições Stage D pendentes.

**Checkpoint Stage E ENTREGUE — parando para aprovação.**
