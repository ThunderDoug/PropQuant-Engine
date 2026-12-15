# Phase 0 — Repository State Report

> Inspeção ao vivo em 2026-12-14 via `gh` + `git`. GitHub é a única fonte de verdade;
> conclusões de histórico anteriores a esta data foram re-verificadas.

## 1. Repositório e branch padrão

| Campo | Valor |
|---|---|
| Repositório | `ThunderDoug/PropQuant-Engine` (público) |
| Branch padrão | `main` |
| Último push | 2026-12-14T15:44:29Z (merge do PR #16) |
| Releases/Tags | nenhuma |

## 2. Branches (15 no remoto)

| Branch | Estado |
|---|---|
| `main` | `2f32055` — tip corrente |
| `arena/e669dd13-propquant-engine` | `f96c345` — **totalmente mesclada** no main (branch da sessão) |
| `feature/phase-1` … `feature/phase-11` (11 branches) | **todas mescladas** (PRs #1–#11) |
| `feature/phase-12a-contract-provenance` | **NÃO MESCLADA** — 3 commits, base `2fb6d25` (pós-PR#13) |

## 3. Pull Requests

- 16 PRs no total, **todos MERGED**, nenhum aberto; nenhum issue aberto.
- **PR #12 não existe** (GraphQL: "Could not resolve") — o trabalho da phase-12a nunca virou PR.
- PRs #13–#16 (trabalho desta sessão), cada um com 1 commit, merge verdadeiro:

| PR | Merge | Commit | Conteúdo |
|---|---|---|---|
| #13 | `2fb6d25` | `f7cbc91` | Correções de auditoria: fail-closed, piso unificado de drawdown, MC hedge mirror, infra/docs |
| #14 | `00b8766` | `31c0a82` | Dados 2026 (pricing/regras) de 7 presets bloqueados |
| #15 | `dd52632` | `f296352` | Integridade de simulação em 5 fases (soft breaches, dados não verificados, assinatura, reset clock, sizing/refund) |
| #16 | `2f32055` | `f96c345` | `positionLimits` em 41/49 presets com fonte oficial |

Histórico verificado: `6b1e093 → f7cbc91 → 31c0a82 → f296352 → f96c345` com merges `2fb6d25 → 00b8766 → dd52632 → 2f32055`.

## 4. GitHub Actions / CI

- **0 workflows, 0 runs.** Não existe CI algum.
- Toda verificação é manual/local: `tsc --noEmit`, `npm test` (node:test), `npm run build`,
  `scripts/audit-data.ts`, `scripts/audit-viability.ts`.
- **Implicação:** baseline de regressão (Phase 3) precisa ser produzida e arquivada manualmente.

## 5. Estado do workspace local

- O clone estava **shallow** (depth 1; boundaries `2f32055` e `6b1e093`) — causou leitura
  enganosa de histórico/merge-base. **Desshallowado nesta fase** (`git fetch --unshallow`).
  Qualquer restore futuro de sessão deve repetir isso antes de conclusões de histórico.
- Branch local `arena/…` HEAD = `6b1e093` (base da sessão) com mudanças staged **byte-idênticas**
  a `origin/main` (`git diff --cached 2f32055` vazio). `package-lock.json` permanece
  untracked por convenção (nunca commitado).
- Branch local `main` @ `2f32055`, sincronizada com o remoto.

## 6. Baseline de implementação atual

- **`origin/main` @ `2f32055`** (= conteúdo de `f96c345`) é o código verdadeiro.
- ~21.294 LOC (`src/` + `server.ts`); 3.375 LOC de teste em 16 arquivos;
  scripts: `audit-data` (128), `audit-viability` (7), `repro-inconsistencies` (113).
- Todo engine `src/utils/*.ts` possui arquivo de teste correspondente.

## 7. Trabalho não terminado representado em branches

1. **`feature/phase-12a-contract-provenance`** — 3 commits (2026-12-11), +1.189/−23 em 7 arquivos:
   - `6f02e46` Phase 12A: modelo de dados de provenance contratual (`types/quant.ts`, `contractual.ts`, testes).
   - `0e4849a` Phase 12B: auditoria/migração de provenance do catálogo (`propFirms2026.ts`, docs, `contractualMigration.test.ts`).
   - `c1d30c8` Phase 12C: design doc do "contract readiness evaluator" (402 linhas).
   - Base = `2fb6d25` (pré-#14). Toca os **mesmos arquivos** que #14–#16 modificaram → rebase obrigatório se adotado.
2. Nenhuma outra branch não mesclada; working tree = main; nenhum PR/issue aberto.

## 8. Anomalias e riscos herdados

- Sem CI (ver §4).
- Restores de sessão recriam clone shallow + HEAD na base → conferir sempre.
- phase-12a obsoleta em relação ao main (conflitos prováveis em `quant.ts`, `contractual.ts`, `propFirms2026.ts`).
