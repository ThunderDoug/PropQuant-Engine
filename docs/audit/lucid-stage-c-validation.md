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
