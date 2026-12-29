# Ciclo G — Independent Security Review & Release Gate

> **Histórico / R3.5:** the statistical examples below preserve the old
> terminal-only first-payout policy for audit history. Current behavior and the
> replacement population/accounting rules are in
> `r35-first-payout-receipt-correction.md`.

**Data:** 10/12/2026 · **Executor:** agente autônomo (revisão independente)
**Base:** `57dddf7` (main) · Commits G: `97881fd` (A), `9148e77` (B), `09d568a` (C), `4f132eb` (E) — todos na branch da sessão
**Veredito:** **READY WITH DOCUMENTED LIMITATIONS**

---

## 1. Sumário executivo

Validação independente do Ciclo F e fechamento dos gaps de segurança/release. Resultados:

- **H1 (High) — CORRIGIDO + TESTADO:** o servidor confiava em `X-Forwarded-For` para
  identidade do rate limit com `trust proxy=1` fixo — qualquer cliente forjava identidade
  e escapava do rate limiting (burla de custo/DoS). Agora: identidade = IP do socket por
  padrão; proxy confiável só via configuração explícita (`TRUST_PROXY` ou
  `createApp({trustProxy})`), com parsing fail-safe.
- **M1 (Medium) — CORRIGIDO + TESTADO:** inexistência de teto de consultas SSE
  simultâneas → streams Gemini ilimitados (custo/DoS). Agora: teto por instância
  (default 8), slot liberado em `finally`, excedente recebe 503 público seguro.
- **Pipeline estatístico — VERIFICADO:** as 6 situações exigidas (sem censurados,
  mistos, todos censurados, payouts zero, terminais ±, horizontes distintos) cobertas
  por testes; nunca zero silencioso de censurados; sem Kaplan–Meier (estimand
  indeterminado — documentado em F e reconfirmado).
- **B1 (baixo) — CORRIGIDO:** cone P10/P50/P90 e KPIs da Fase 11 agora divulgam
  população/denominador.
- **CI:** actions subiram para `checkout@v7`/`setup-node@v7` — deprecations do runtime
  Node20 eliminadas (0 avisos no run `49545952117`); check estável **`verify`** verde;
  inventário de testes no pipeline.
- **Regressão completa:** **202/202** (baseline F 198 + 4 novos G), `tsc` 0, build 0,
  `audit-data` 0, `audit-viability` 0, inventário OK. Nenhum módulo numérico alterado.
- **Release candidate:** `v1.0.0-rc.2` → `c487cc6` (annotated, **sem assinatura**,
  integrado à main via PR #18/`57dddf7`); sem GitHub Release publicado; smoke de
  produção local OK; smoke com IA ao vivo **não executado** (sem chave/autorização).

Limitações remanescentes (todas documentadas em §8): proteção de branch indisponível
via integração (manual), HSTS/CSP ausentes por design (AI Studio iframe), bundle 722 kB
(documentado — não dividido), localhost sempre permitido (dev), rc.2 sem assinatura,
sem Release público, sem smoke Gemini ao vivo.

## 2. WS-A — Auditoria de segurança do servidor

### 2.1 Achados e correções

| ID | Sev | Achado | Estado |
|----|-----|--------|--------|
| **H1** | High | `getClientIp` lia `X-Forwarded-For` às cegas com `app.set('trust proxy',1)` fixo → **cliente forjava a identidade do rate limit** (21ª requisição nunca era 429; quota de servidor por cliente | custo/DoS) | **CORRIGIDO** (`97881fd`) |
| **M1** | Medium | Nenhum teto de streams SSE simultâneos → Gemini ilimitado por conexão (custo/DoS) | **CORRIGIDO** (`97881fd`) |
| L1 | Low | Origens `localhost:5173/4173` sempre aceitas (inclui produção) | Documentado §8 — comportamento de dev aceitável com cookie SameSite |
| L2 | Low | Sem CSP/HSTS (X-Frame-Options deliberadamente ausente — iframe do AI Studio) | Documentado §8 |
| L3 | Low | Bundle 722 kB > aviso 500 kB do Vite | Investigo em §4.3 — **documentado, não dividido** |
| L4 | Low | actions@v4 → deprecations do runtime Node20 | **CORRIGIDO** (`09d568a`) — v7 |
| L5 | Low | `.env.example` sem PORT/TRUST_PROXY/DISABLE_HMR | **CORRIGIDO** (`4f132eb`) |
| — | — | JSON 400/413, 503-key, 415, charset-500-safe, SSE timeout/disconnect, zero stack em 4xx/5xx | Verificados (F) e revalidados na regressão |

### 2.2 Correção H1 (código)

- `getClientIp` → **somente** `req.ip` (socket), nunca header.
- `trust proxy` agora explícito: `createApp({trustProxy})` → env `TRUST_PROXY` →
  default **false** (não confiar). Parsing fail-safe: vazio/false/inválido → `false`;
  `true` ou inteiro ≥ 0 → honrado.
- Comportamento: sem proxy = identidade do socket (XFF forjado inócuo); atrás de proxy
  confiável = configurar `TRUST_PROXY` com o **número real de hops**.

### 2.3 Correção M1 (código)

- `activeConsults` por instância + `maxConcurrentConsults` (default **8**, opção
  `createApp({maxConcurrentConsults})`).
- Gate após validação e **antes** dos headers SSE → 503 público sem detalhe interno;
  incremento síncrono (sem janela de interleaving); decremento no `finally` da rota
  (libera em sucesso, erro, timeout e desconexão).

### 2.4 Testes (RED → GREEN, `tests/serverIntegration.test.ts`)

1. **XFF forjado:** 21 POSTs com `x-forwarded-for` sempre diferente → 20×503 + **429**
   (identidade = socket). RED antes do fix.
2. **Trust explícito:** `createApp({trustProxy:1})` → mesmo XFF 21× → 429; XFF diferente
   → cota própria (503).
3. **Env `TRUST_PROXY=1`:** 21 XFFs distintos → nenhum 429 (diferencia o wiring — se a
   env fosse ignorada, a 21ª seria 429).
4. **Concorrência:** `maxConcurrentConsults:1` → 1ª aberta, 2ª **503** público seguro,
   abort libera o slot (3ª conecta).

Resultado: **20/20** no arquivo; **202/202** na suíte; `tsc` 0.

## 3. WS-B — Pipeline estatístico

### 3.1 Verificação (código + testes)

- **Populações:** métricas de distribuição = terminais (`statRuns = terminal.length ?
  terminal : [...results]`); taxas = **todos** os runs (censurado = interim negativo
  inclusivo, denominador declarado); subgrupos = payouts/paradas. Percentis, histograma,
  `percentilesByDay`, outlay, diagrama de outcomes, UI e payload de IA derivam de
  `statRuns` (JSDoc explícito).
- **6 casos exigidos — cobertos por testes existentes (`tests/quantEngine.test.ts`):**

| Caso | Teste |
|------|-------|
| Sem censurados | `expectativas honestas...` (denominador total) |
| Misto (censurado + terminal) | `B-14: distribuições mistas...` (expectedNet 250, avgDays 7.5, incomplete 1) |
| Todos censurados | fallback `todos os runs` (−200, sem NaN/vazio) |
| Payouts zero | `B-14/F: zero payouts → avgPayout 0` |
| Terminais ± | `B-14: distribuições excluem censurados` (signs) |
| Horizontes distintos | `B-14: percentis diários` (P10/P50/P90 em cada dia) |

- **Nunca zero silencioso de censurados:** censurados entram em `incompleteRuns`,
  `censoredRate`, `rateDenominator` e no `statDisclosure` da UI/IA.
- **Kaplan–Meier:** não implementado — estimand (hazard de pass/payout/parada por dia)
  indeterminado sem modelo documentado; substituir por estimador de sobrevivência seria
  **estimativa nova não autorizada** (decisão F, reconfirmada G).
- **Exportações:** `workspaceContext` com `statPopulation/statSampleSize/statCensoredRate`
  no `quant_mc`; CSV diário sem colunas MC.
- **Portfólio Fase 9/11:** agregação por iteração + pares (contagem exibida), contagem
  de eventos reais (breaches/questsões/payouts) sem denominador inventado;
  `expectedNetProfitUsd` é condicional à matriz (nota assumida).

### 3.2 Achado B1 (baixo) — CORRIGIDO (`9148e77`)

- **Cone P10/P50/P90** sem divulgacao de população → nova linha
  `Percentis diários (P10/P50/P90) · {statDisclosure}` (mesma população da média).
- **KPIs da Fase 11** (Sobrevivência/Capital Externo/Caixa Final/Pico Saque) sem
  denominador → nova linha `Percentis, médias e probabilidades da Fase 11 sobre {N}
  iterações do Monte Carlo de portfólio.`
- Testes RED→GREEN em `tests/uiIntegration.test.tsx`.

## 4. WS-C — CI, proteção e avisos

### 4.1 GitHub Actions (correção L4)

- `actions/checkout@v4 → @v7` e `actions/setup-node@v4 → @v7` (`09d568a`).
- Investigação: o aviso de deprecation do GitHub referia-se às actions no runtime
  **Node20**; v7 (checkout v7.0.1, setup-node v7.2.0) roda em node24 — sem breaking
  changes aplicáveis (mudanças de cache não usadas por este workflow).
- **Run `49545952117` (head `09d568a`): sucesso em todos os 10 steps** (checkout →
  node22 → npm ci → tsc → tests → inventário → build → audit-data → audit-viability);
  **0 ocorrências de "deprecat"** no log.

### 4.2 Verificação do fluxo (revalidada em G)

- Dispersão: `tests/**/*.test.ts` (glob npm) + guardião `scripts/check-test-inventory.ts`
  (falha se houver teste fora do glob) — step no CI.
- **Check estável `verify`** ✓ (único check exigido pelo PR; verde em `49545952117`).
- `npm ci` → `tsc --noEmit` → testes → inventário → build → ambos os audits ✓.

### 4.3 Aviso de bundle (L3) — INVESTIGADO, DOCUMENTADO

- `chunk index-*.js 722.41 kB (gzip 169.73 kB)` — acima do aviso de 500 kB.
- Análise: bibliotecas maiores (recharts, xlsx, zod, lucide) empacotadas no chunk
  principal; o bundle é servido **lazily** pela rota do app; gzip ≈ 170 kB.
- **Decisão: documentar, não dividir.** Dividir `manualChunks` muda a ordem de carga
  dos chunks com risco de regressão de runtime não coberta pelos testes (SSR/fetch de
  assets) para ganho apenas de cache — benefício marginal vs. risco. Reavaliar apenas
  com teste de carregamento em navegador.

### 4.4 Proteção de branch — NÃO RESOLVÍVEL PELA INTEGRAÇÃO (manual)

- Rulesets: `[]` · Proteção clássica: **403 `Resource not accessible by integration`**
  (não repetir — comportamento estável). Consequência: qualquer push pode alterar main.
- **Instruções exatas (admin, UI):** GitHub → Settings → Branches → Branch protection
  rules → Add branch protection rule:
  1. Branch name pattern: `main`.
  2. **Require a pull request before merging** (1 approval).
  3. **Require status checks to pass**: `verify`.
  4. (Recomendado) Require conversation resolution; Do not allow bypassing.
- Alternativa via API (admin real): `gh api -X PUT repos/ThunderDoug/PropQuant-Engine/rulesets/...`
  ou GraphQL `createBranchProtectionRule` — requer token com `administration:write`
  (a integração atual não tem; não tentar sem autorização).

## 5. WS-D — Regressão completa (vs baseline F = 198)

| Check | Baseline F | Ciclo G | Δ |
|-------|-----------|---------|---|
| Suíte completa | 198/198 (23 arquivos) | **202/202 (23 arquivos)** | +4 (novos G: H1×3, M1) |
| `tsc --noEmit` | 0 | **0** | — |
| `npm run build` | 0 | **0** | — |
| `audit-data` | 0 | **0** | — |
| `audit-viability` | 0 | **0** | — |
| Inventário de testes | OK | **OK** | — |
| CI (`verify`) | verde | **verde** (`49545952117`) | — |

- **Diff F→G:** `server.ts` (+opções de segurança), `tests/serverIntegration` (+144),
  `tests/uiIntegration` (+8), 2 componentes (+legendas), `ci.yml` (v7), `.env.example`.
  **Nenhum módulo numérico alterado** (`src/engine/*`, `quantEngine`, presets intocados)
  → nenhuma mudança numérica possível; goldens congelados inalterados e verdes.
- Fail-closed/contractual: **intocado**.
- Smoke de produção local (`NODE_ENV=production`, porta 3100): health `ok:true`,
  `GET /` 200, **21 POSTs com XFF forjado distintos → 20×503 + 429** (prova de runtime
  do H1: `clientIp:127.0.0.1` nos logs), `mode:production` registrado.

## 6. WS-E — Release candidate

| Item | Evidência | Estado |
|------|-----------|--------|
| Tag `v1.0.0-rc.2` | annotated tag `d500f51` → `c487cc6`; **on main** (via PR #18/`57dddf7`) | ✓ pretendido |
| Assinatura/provenance | **Sem assinatura PGP** (tag anotação sem GPG) | Limitação §8 |
| Relação com main | rc.2 ancestral de `57dddf7` (main atual) | ✓ |
| Release docs | `docs/audit/ciclo-e-release-readiness.md` + `ciclo-f-release-readiness.md` + este | ✓ |
| Known limitations | §8 deste documento + F §8 | ✓ |
| GitHub Releases | **Nenhum release publicado** (só tags) | Limitação §8 |
| Deployment | Node 22 (CI) / `npm ci && npm run build`; `NODE_ENV=production` no smoke | ✓ documentado |
| Env vars | `.env.example`: `GEMINI_API_KEY`, `APP_URL`, `PORT`, `TRUST_PROXY`, `DISABLE_HMR` (`4f132eb`) | ✓ |
| Smoke de produção | Local OK (§5) | ✓ executado |
| **Smoke com Gemini ao vivo** | **NÃO executado** — `GEMINI_API_KEY` ausente no ambiente e protocolo exige autorização explícita | Não executado (§8) |
| Tags alteradas | **Nenhuma** (criação/movimentação proibida no G) | ✓ |
| `v1.0.0` publicado | **Não** (proibido sem autorização) | ✓ |

**Procedimento de smoke de produção (documentado para uso após autorização):**
1. `npm ci && npm run build` · 2. `NODE_ENV=production DISABLE_HMR=true PORT=<p> node_modules/.bin/tsx server.ts`
· 3. `GET /api/health` → `{"ok":true}` · 4. `GET /` → 200 HTML ·
5. 21× `POST /api/quant/consult` → última 429 (rate limit) ·
6. (Opcional, **somente com chave autorizada**) `POST` com payload válido → SSE 200 com
   `ai_used:true` e disclosure estatístico; nunca logar a chave.

## 7. Desvios e incidentes

1. **Branch da sessão:** `feature/cycle-g-release-gate` não pôde ser criada (a sessão é
   fixada em `arena/e669dd13-propquant-engine`) → commits do G estão na mesma branch da
   PR #19 (mesmo par head/base — o GitHub não permite duas PRs abertas com o mesmo
   par). **PR #19 segue ABERTO, sem merge** (autorização pendente como em F).
2. **Re-clone do sandbox (3ª vez)** no início do G: HEAD voltou ao base `6b1e093` com
   arquivos dirty → recuperado com `git fetch --unshallow + fetch --tags + reset` para
   `784d8d6`; `node_modules` refeito (`npm ci`); worktree limpo.
3. **Escritura atômica:** um script de fix do `server.ts` abortou por anchor de
   indentação (bloco reposicionado no refactor do F) **antes** do `write` — nada foi
   escrito; reexecutado com anchors corrigidos (nenhum estado parcial).
4. **Engano de comando em D:** `npm run audit-data/audit-viability` não existem como
   scripts npm (o CI chama `tsx scripts/audit-*.ts`) → exit 1 local por script
   inexistente, **não** por falha de auditoria; reexecutado corretamente = 0.

## 8. Riscos remanescentes e limitações documentadas

1. **Proteção de branch** — `rulesets: []`, clássica 403 para a integração; main
   modificável por qualquer push. **Manual em §4.4.**
2. **rc.2 sem assinatura PGP** — provenance limitada à integridade do GitHub; próximo
   release candidato deve ser assinado pelo maintainer.
3. **Sem GitHub Release público** — tags existem; publicação é passo manual do
   maintainer quando autorizar o `v1.0.0`.
4. **Sem smoke Gemini ao vivo** — exigiria chave (não presente) e autorização explícita;
   o gate SSE/timeout/error já é coberto por mocks determinísticos.
5. **HSTS/CSP ausentes** — CSP bloquearia o iframe do AI Studio; HSTS é atributo do
   TLS/edge. Documentado como aceito para o deploy atual; reavaliar em servidor próprio.
6. **Bundle 722 kB** — dividir chunks adiado (§4.3); aviso de performance, não de
   segurança.
7. **Origens localhost** — sempre aceitas (dev); aceitável com `SameSite=Strict` no
   cookie; endurecer só com config explícita (não é o padrão do deploy AI Studio).
8. **Cap de concorrência = 8 por instância** — por processo; com múltiplas réplicas o
   teto global é `8 × réplicas` (documentado; revisar ao escalar).

## 9. Evidências

- **Commits G:** `97881fd` (A — H1/M1), `9148e77` (B — disclosures), `09d568a`
  (C — actions@v7), `4f132eb` (E — .env.example); base `784d8d6` (F) sobre main
  `57dddf7`.
- **CI:** run `49545952117` — 10/10 steps verdes, sem deprecations; check `verify`
  estável.
- **Testes:** 202/202 (`npm test`), arquivo `serverIntegration` 20/20; RED comprovado
  (falhas antes: XFF forjado sem 429; concorrência sem teto; legendas ausentes).
- **Comandos:** `tsc --noEmit`=0 · `npm run build`=0 · `tsx scripts/audit-data.ts`=0
  · `tsx scripts/audit-viability.ts`=0 · `check-test-inventory.ts`=OK ·
  smoke produção (health/index/rate-limit)=OK.
- **Tags:** `v1.0.0-rc.1`→`0327cb8`, `v1.0.0-rc.2`→`c487cc6` (inalteradas).
- **Repositório GitHub:** PR #19 aberto (5+F commits de F + 4 de G = 9), `verify` pass,
  `MERGEABLE/CLEAN`, 0 reviews; rulesets `[]`; 403 de proteção (não repetir).

## 10. Veredito final

# **READY WITH DOCUMENTED LIMITATIONS**

Justificativa: os achados de segurança de alta e média severidade do plano (H1, M1)
foram **corrigidos com testes RED→GREEN** e prova de runtime; o pipeline estatístico
passou na auditoria integral com as 6 situações verificadas e disclosures completos; o
CI está em actions atualizadas, com check estável e inventário de testes; a regressão
completa está em **202/202** com todos os gates zerados e nenhum código numérico
alterado; o release candidate está auditado (tag correta em main, docs completos, env
documentado, smoke de produção executado).

As limitações remanescentes (§8) são operacionais/de infraestrutura — proteção de
branch manual, assinatura de tag, GitHub Release, smoke com IA ao vivo — nenhuma
compromete a correção matemática, a segurança do servidor nem a honestidade estatística.

**Próximos passos (exigem autorização explícita):**
1. Merge da PR #19 (contém F + G) — **não executado**.
2. Proteção de branch manual (§4.4) pelo admin.
3. Assinatura + publicação de `v1.0.0` somente após autorização do maintainer.
4. Smoke Gemini ao vivo somente com chave em ambiente aprovado (§6).
