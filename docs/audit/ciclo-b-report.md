# Ciclo B — Fortalecer a validação (relatório)

> Data: 2026-12-10 · Commits: `c0ae450` (lockfile), `5c3801f` (integração UI)

## 1. Checks do GitHub obrigatórios — ⚠️ BLOQUEADO (permissão)

- `PUT /repos/…/branches/main/protection` → **HTTP 403** `Resource not
  accessible by integration` (a integração GitHub não é admin do repo).
- Tentativa equivalente via **Rulesets API** (`POST /repos/…/rulesets`) →
  **403** idem.
- **Ação manual necessária (dono do repo)**: Settings → Branches → add rule
  for `main` → **Require status checks to pass before merging** → marcar o
  check **`verify`** (+ opcional: "Require branches to be up to date").
  Alternativa via UI moderna: Settings → Rules → Rulesets → "Require status
  checks" aplicado a `main` com `verify`.

## 2. Versionamento do lockfile — ✅ FEITO (`c0ae450`)

- **Avaliação**: versionar. Antes: `npm install` em CI = árvore de
  dependências não-determinística (o que passava ontem pode quebrar amanhã
  sem mudança no repo).
- `package-lock.json` commitado (130 KB) + CI trocado para
  **`npm ci --no-audit --no-fund`** → a árvore testada em CI é exatamente a
  árvore commitada.
- Reversa documentada da decisão anterior de não versionar (era restrição do
  fluxo de trabalho da sessão, não instrução do usuário).

## 3. Testes de integração da interface — ✅ FEITO (`5c3801f`)

- `tests/uiIntegration.test.tsx` — **render server-side** com
  `react-dom/server` (sem jsdom/vitest; mantém o stack node:test puro do
  repo): 4 testes montando os módulos com **dados reais dos engines** e
  afirmando strings críticas no markup final:
  - `MonteCarloModule`: labels de config + input da excursão adversa (B-02);
  - `ArbitrageModule`: valor monetário formatado `-$2.000,00`;
  - `DailySimulationModule`: campo de excursão adversa (B-02);
  - `PortfolioQuantModule`: cabeçalho + aba de sobrevivência.
- `npm test` ganhou o glob `tests/*.test.tsx`. **175/175**, tsc/build/audits 0.

## 4. Testes de servidor — ❌ AVALIAÇÃO INCORRETA, CORRIGIDA NO CICLO F

> **Correção (Ciclo F):** esta seção estava errada. O repositório **tem
> servidor**: `server.ts` (Express, 344 linhas) expõe `GET /api/health` e
> `POST /api/quant/consult` (SSE + Gemini) com middleware de segurança
> (origem/CORS, corpo 128 KB, rate limit 20/60s, mapeamento de erros
> seguros). O README §7 já documentava o consultor. A afirmação "não há
> endpoint" não se sustentava contra o código — violação da regra
> "GitHub é a fonte de verdade".
>
> **Estado atual:** testes de integração HTTP de nível real foram
> adicionados no Ciclo F (`tests/serverIntegration.test.ts`, 16 testes
> exercitando o Express real com o Gemini mockado na fronteira
> `createAiClient`), e o item passa a ser coberto de fato. A lógica com
> risco quantitativo segue nos engines puros, cobertos pela suíte + audits.

## Status do Ciclo B

| Sub-item | Status |
|---|---|
| Checks obrigatórios | ⚠️ bloqueado por permissão — instrução manual acima |
| Versionamento do lockfile | ✅ `c0ae450` |
| Testes de integração da UI | ✅ `5c3801f` (4 testes) |
| Testes de servidor | ✅ **corrigido no Ciclo F** (era "N/A" por leitura incorreta — ver §4) |
