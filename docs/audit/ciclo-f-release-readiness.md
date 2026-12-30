# Ciclo F — Release Hardening & Statistical Integrity · Readiness Report

> **Histórico / R3.5:** the terminal-only censorship row below is a historical
> policy, not the current `first_payout` rule. See
> `r35-first-payout-receipt-correction.md`; lifecycle remains unchanged.

> Data: 2026-12-15 · Branch: `arena/e669dd13-propquant-engine`
> Base: `c487cc6` (pós-PR #18 / `v1.0.0-rc.2`) · CI `verify` verde no push
> `fe766f2` (run 49523507913).

## 1. Executive summary

O Ciclo F fechou as três lacunas apontadas pela revisão independente:

1. **Servidor**: a avaliação do Ciclo B ("não há servidor") estava errada —
   `server.ts` existe e agora tem **16 testes de integração HTTP reais**
   (Express completo, Gemini mockado na fronteira, zero rede).
2. **Estatística do MC**: o rótulo "Valor Esperado (EV)" escondia que a média
   é **condicional a runs terminais** (política B-14) — rótulo corrigido,
   denominador e população divulgados na UI, no prompt da IA e no snapshot do
   workspace, com `statSampleSize`/`statPopulation` no tipo.
3. **CI/proteção**: workflow verificado (check `verify`, `npm ci`, inventário
   de testes novo); **proteção de branch NÃO configurável pela integração
   (403 em rulesets e branch protection)** — instruções manuais em §9.

**Conclusão: READY WITH DOCUMENTED LIMITATIONS** (ver §10).

## 2. Work completed

| WS | Entrega | Commits |
|---|---|---|
| A | `createApp()` exportado + bootstrap guardado; `tests/serverIntegration.test.ts` (16 testes HTTP); correção do `ciclo-b-report.md` §4 | `df035bb`, `aa37eb0` |
| B | População/denominador explícitos no `MonteCarloSummary`; rótulos sem EV enganoso (UI, prompt IA, workspaceContext); 3 testes de definição estatística | `bd5382e` |
| C | `scripts/check-test-inventory.ts` (guard anti-skip) + etapa no CI + audits via binário local; tentativa real de proteção (403) | `fe766f2` |
| D | Regressão quantitativa completa (§6) | — |
| E | Este relatório | (este commit) |

Escopo respeitado: nenhum item de Phase 12 implementado; nenhuma função
removida; nenhuma validação enfraquecida; nenhum preset alterado.

## 3. Files modified

- `server.ts` — `createApp({createAiClient?, consultTimeoutMs?})`, rate
  limiter por instância, bootstrap via direct-run check (comportamento de
  produção idêntico — smoke `npm run dev` OK).
- `tests/serverIntegration.test.ts` — novo (444 linhas).
- `src/types/quant.ts` — `MonteCarloSummary.statSampleSize/statPopulation` +
  JSDoc das populações.
- `src/utils/quant/monteCarlo.ts` — **+6 linhas aditivas** (campos novos no
  return do aggregate e do engine; diff revisado — nenhuma fórmula alterada).
- `src/components/monteCarlo/displayModel.ts` — `expectedNetLabel`,
  `statDisclosure`.
- `src/components/MonteCarloModule.tsx` — rótulo, divulgação, linha de
  negativos marcada, prompt de auditoria IA.
- `src/App.tsx` — `valorEsperadoEV_USD` → `mediaLiquida_USD` +
  `populacaoEstatistica`/`amostraEstatisticaN`/`runsCensurados`.
- `.github/workflows/ci.yml` — etapa de inventário; `npx` → binário local.
- `scripts/check-test-inventory.ts` — novo.
- `docs/audit/ciclo-b-report.md` — §4 corrigido.
- Testes: `tests/quantEngine.test.ts` (+3 its + asserts no golden),
  `tests/displayModel.test.ts`, `tests/uiIntegration.test.tsx` (+asserts).

## 4. Tests added

- **16 testes HTTP de integração** (`serverIntegration.test.ts`): health sem
  vazamento; origem 403 / preflight 204 / mesma origem; validação 400; JSON
  malformado 400; corpo >128 KB → 413; charset não suportado → 500 genérico
  (handler real da API, sem stack); 503 sem `GEMINI_API_KEY`; rate limit
  20/60s → 429 com `Retry-After` e remaining decrescente; SSE de sucesso e
  de falha de autenticação com IA mockada; timeout aborta upstream; e
  desconexão do cliente aborta a IA.
- **3 testes de definição estatística** (zero payouts; horizons distintos na
  curva diária; sinais dos terminais) + asserts de população no golden MC e
  nos casos sintéticos B-14.
- **Asserts de rótulo** no displayModel e na renderização da UI (ausência de
  "Valor Esperado (EV", presença da divulgação).

## 5. Tests executed and results

| Execução | Resultado |
|---|---|
| `npm test` (23 arquivos) | **198/198** |
| `tsc --noEmit` | **0** |
| `npm run build` | **0** |
| `audit-data` | **0** — 49 presets, NO ISSUES |
| `audit-viability` | **0** |
| `check-test-inventory` | **0** — 23 arquivos no glob |
| Regressão por cenário (convergence + MC + lifecycle + pathDep) | 76/76 |
| Regressão UI/segurança (display, uiIntegration, server, security, notes) | 39/39 |
| Convergence isolado | 4/4 |
| CI `verify` (run 49523507913, `fe766f2`) | **verde** |

## 6. Quantitative regression findings

- **Diff revisado linha a linha**: `monteCarlo.ts` só ganhou os dois campos;
  nenhum outro engine (`daily`, `lifecycle`, `arbitrage`, `drawdown`,
  `eligibility`, `pathDependent`) foi modificado — **zero mudança em
  cálculos financeiros**.
- Goldens congelados intactos: MC (−2540.08, p10 −7908.11, …), arbitrage,
  daily (hard/soft/∞), convergence (piso `[48500,48800,48800,49000,49000]`),
  portfolio — todos asseridos e verdes.
- **Nenhum valor esperado alterado** para fazer teste passar (regra
  atendida: não houve defeito numérico a corrigir).
- Defeitos encontrados e corrigidos neste ciclo foram de **rotulagem**
  (EV enganoso) e de **cobertura** (servidor sem testes) — cada um com
  teste de regressão próprio.

## 7. Remaining limitations

1. **Proteção de branch não aplicada** (ver §9) — o maior pendente.
2. **Integração Gemini testada por mock** na fronteira `createAiClient`;
   não há chamada ao serviço real em CI (por design — determinismo e custo).
   Um smoke manual com chave real permanece recomendado antes do `v1.0.0`.
3. **`viability` é rótulo estático** (achado A1 do Ciclo E) — não deriva de
   F em runtime; checagem automática exige limiar documentado (não inventado).
4. **Estimador**: a média do MC é **condicional a runs terminais**
   (estimando E[resultado | término no horizonte]); censurados nunca entram
   como zero. Kaplan–Meier **não** foi implementado: o estimando de
   sobrevivência (time-to-event com riscos competitivos eval-stop vs
   payout-stop) não é o que os KPIs deste produto prometem — implementá-lo
   sem essa definição violaria a própria regra do prompt. A taxa de
   censura é divulgada em toda apresentação.
5. **Branch da sessão**: o pedido nominal `feature/cycle-f-release-hardening`
   não pôde ser criado — a sessão é fixa na branch `arena/...` (restrição da
   plataforma); o PR contra `main` sai dela.

## 8. Security findings

**Verificados por teste (novos):** ausência de `X-Powered-By`; headers de
segurança; bloqueio de origem cruzada não autorizada (403) em todas as
rotas `/api`; preflight controlado; limite de 128 KB no corpo; respostas de
erro sem stack/internals (JSON malformado, charset, falha da IA); rate
limit com `Retry-After`; segredo `GEMINI_API_KEY` nunca aparece em resposta
(health, SSE de erro); abort propagado no timeout e na desconexão do
cliente (sem vazamento de conexão pendurada).

**Pendente/observação (sem correção neste ciclo, por ser decisão de
deploy):** `getClientIp` prefere `X-Forwarded-For` com `trust proxy=1` —
num servidor exposto diretamente (sem proxy reverso saneando o header) um
client pode forjar XFF e contornar o rate limit por IP. **Recomendação:**
publicar atrás de reverse proxy que sobrescreva `X-Forwarded-For` (a
validação de origem e a validação de payload não são afetadas).

**Não alterado:** fail-closed dos engines, validações de contrato,
sanitização CSV (CWE-1236), limites de payload.

## 9. CI and branch-protection status

**CI (verificado no GitHub, não inferido):**
- Workflow `.github/workflows/ci.yml`, job `verify` → **check name `verify`**
  (confirmado via `check-runs` API em PRs).
- Etapas: `npm ci --no-audit --no-fund` → tsc → `npm test` → inventário de
  testes → build → audit-data → audit-viability (bins locais, sem `npx`).
- Roda em `push` e `pull_request` para `main` e `arena/**`.

**Proteção de branch (status real, 2026-12-15):**
- `GET /rulesets` → **`[]`** (nenhum ruleset existe).
- `POST /rulesets` → **403** `Resource not accessible by integration`.
- `PUT/GET branches/main/protection` → **403** idem (reproduzido agora; o
  resultado do Ciclo B permanece válido).
- **Não se pode afirmar que `main` está protegida.** A integração não tem
  `administration:write` apesar de `permissions.admin: true` no repo.

**Instruções manuais exatas (dono do repo):**
1. Settings → **Rules → Rulesets → New branch ruleset** (ou Settings →
   Branches → Add branch protection rule para `main`).
2. Branch: `main` · Enforcement: **Active**.
3. Marcar: **Require a pull request before merging**.
4. Marcar: **Require status checks to pass before merging** → adicionar o
   contexto **`verify`** (exatamente esse nome).
5. Marcar: **Block force pushes** e **Block deletions**.
6. Salvar e confirmar em `gh api repos/…/rulesets` (ou na UI) que a regra
   aparece ativa.

## 10. Release recommendation

# READY WITH DOCUMENTED LIMITATIONS

**Por que não "READY FOR FINAL RELEASE":** a proteção de branch exigida
pelo critério de release não está aplicada (pendência de permissão/ação
humana em §9), e o smoke com o serviço real de IA não roda em CI.

**Por que não "NOT READY":** o produto está funcional e verificável —
198/198 testes (incluindo integração HTTP real), tsc/build/audits limpos,
goldens quantitativos intactes, semântica estatística honesta e testada,
segurança da API coberta por testes determinísticos, CI reprodutível.

**Condições para promover a `v1.0.0` final:**
1. Aplicar a proteção de `main` de §9 (ação do dono).
2. (Recomendado) smoke manual do `/api/quant/consult` com chave real.
3. Tag `v1.0.0` a partir do merge aprovado deste PR.
