# FUNDING PIPS — RELATÓRIO FINAL DE INTEGRAÇÃO COMPLETA (Estágios K + N)

**Projeto:** auditoria econômica, contratual e técnica completa da integração
Funding Pips (`firmId: funding-pips`) no PropQuant-Engine
**Branch de execução:** `arena/bbe5df26-propquant-engine` (isolada; ver §R)
**Data:** 2026-12-21 · **Estado final:** `FUNDING PIPS COMPLETE INTEGRATION — AWAITING USER APPROVAL`

> **Statuses não confundidos:** *contratualmente verificado* (fonte oficial) ≠
> *tecnicamente implementado* (código) ≠ *economicamente testado* (simulação) ≠
> *economicamente calibrado* (**não ocorre** — parâmetros estilizados) ≠
> *validado independentemente* (segunda passada).

---

## A. Baseline e integridade do repositório

- **Inspecionado:** branch/HEAD/remoto (limpos, `704d8a64`), catálogo (49
  presets), tipos, helpers, motores, UI, auditorias, testes, histórico git.
- **Baseline executada:** `npm ci` ✔ · `tsc` ✔ · 296/296 testes ✔ · build ✔
  (1712 módulos) · `audit-data` NO ISSUES · `audit-provenance` OK (1.180 campos) ·
  `audit-viability` OK · inventory OK (34 arquivos).
- **Arquivo:** `docs/audit/funding-pips-baseline.md`.
- **Limitação:** termo cita catálogo v4; código declara `2026-nov-contractual-v3`
  — versão **intocada** (§S).

## B. Inventário completo Funding Pips

- 5 presets (`std-100k`, `pro-100k`, `std-10k`, `std-25k`, `pro-10k`), 2
  programas (Standard 2-Step, Pro 2-Step), sizes 10K/25K/100K, fases 2-Step,
  sem duplicatas (testado). Programas oficiais adicionais (1-Step Flex, Zero,
  Labs001, 2-Step Flex) **pesquisados e não adicionados** (escopo + conflito C-2).
- **Implementado:** inventário validado por teste (exatamente 5, IDs únicos,
  firmId limpo). **Arquivos:** `src/data/propFirms2026.ts`, `tests/fundingPipsContract.test.ts`.

## C. Pesquisa oficial e evidência

- **Coletado:** T&C completo (§§1–11 + Apps.), páginas oficiais 2-Step Standard,
  2-Step Pro, Trading Objectives, home; 8 secundárias Nov–Dez/2026.
- **Evidência:** EV-01..EV-10 registradas com escopo e limites; matrizes de
  conflito C-1..C-12. **Arquivo:** `docs/research/funding-pips-contractual-research.md`.
- **Não verificado:** help center (O-6) inacessível; preços de checkout.

## D. Auditoria contratual — Standard

Metas 8/5 ✔ (já corretas) · max loss 10% static ✔ · daily 5% com baseline
maior(saldo,eq) e reset 00:00 CEST (**corrigido**) · minDays 3 (**corrigido**) ·
reembolso 4º reward (**corrigido**) · ciclo Bi-Weekly 80%/14d (**corrigido**).
Status final do preset: `unverified` (mais fraco governa).

## E. Auditoria contratual — Pro

Metas **6/6 (corrigido de 8/5 — herança indevida do Standard)** · max loss 6% ✔ ·
daily 3% ✔ · minDays **0 (corrigido de 2)** · **sem reembolso (corrigido)** ·
ciclo Weekly 80%/7d (**corrigido**). Isolamento Standard×Pro garantido por teste.

## F. Reconciliação por tamanho

% contratuais aplicadas por size (targets/DLL/DD) com teste exato por preset;
minWithdrawal 1% ($1.000/$250/$100) ⚠; positionLimits não escalados por
inferência. **Arquivo:** `docs/audit/funding-pips-preset-reconciliation.md`.

## G. Correções de presets (resumo)

| Correção | Antes → Depois |
|---|---|
| Metas Pro | 8.000/5.000·800/500 → **6.000/6.000·600/600** |
| Reembolso | true (1º) → **false + refundOnPayoutNumber=4 (Std)** |
| minDays | 0/2 → **3 (Std 5%) / 0 (Pro)** |
| DLL reset | 17:00 America/New_York → **00:00 Europe/Berlin** |
| DD basis | balance → **equity** |
| Ciclo/split | 7d/80 → **14d/80 (Std) · 7d/80 (Pro)** rotulados |
| minProfitableDays | 1/2 → **0** (gates do On Demand não aplicados) |
| minWithdrawal | 50/100 → **1.000/250/100 ⚠** |
| Caps | verified(null) → **unverified(null) + nota** |
| resetFee | =fee verified → **missing (recompra 12/10/7%)** |
| Fees | verified → **unverified + divergência de lista** |
| Estratégias | "Hedge externo" → **T&C §9b + Incompatível + alerta** |
| Verificação | verified → **unverified** (5 presets) |
| Fontes | raiz/∅ → **T&C + produto + objetivos** |

## H. Registro de incertezas

U-01..U-12 + R-1..R-3 classificados (conflito/falta/default técnico/funcionalidade
não suportada/autorização/n.a.), com impacto econômico/UI e resolução.
**Arquivo:** `docs/audit/funding-pips-uncertainty-audit.md`.

## I. Compatibilidade econômica

Traçado completo drawdown/DLL/lifecycle/payout/fluxo de caixa; hand-checks no
arbitrage (F=1,0399, refund N=4); ordem caps→mínimo→split rotulada como default
técnico; identidade de caixa com taxa única. **Arquivo:**
`docs/audit/funding-pips-economic-compatibility.md`.

## J. Drawdown e DLL

Floor estático exato por size (testado ±HWM); fronteira de breach exata ±$0,01
(testado); hard breach terminal; isolamento 3.000 vs 5.000 no 100K (testado).

## K. Lifecycle

Fase→fase com meta+minDays; breach absorvente; payout nunca após breach
terminal (testado no suite de lifecycle existente + gates fail-closed novos).

## L. Payout e taxas

Sequência verificada (hand-checked): lucro → gates → caps → mínimo → split →
retido; reembolso só no 4º reward (N=1 vs N=4 difere exatamente a taxa);
fee não duplicado.

## M. Monte Carlo e sensibilidade

Determinismo byte-idêntico ✔; convergência N=1k/5k/10k (SEM 289→127→90,
IC95 cai; limite de 10k runs/call documentado — N=50k não executado); multi-seed
5×1k estável; CRN Std×Pro; **anti-monotonicidade decomposta** (canal mesa ↑,
consolidado ↓: split 0,8 < F 1,0549 + gates + forfeit em breach) — mecanismo
real, não defeito. Stress: WR 40/58/70 rotulados como hipóteses.

## N. Portfólio

Amostragem conjunta (joint ≈0,5 ≠ produto 0,25 em choque perfeito, testado);
sobrevivência × caixa em Std×Pro decomposto; falhas absorventes por conta;
aviso cross-firm sobre hedge; sem multiplicação de marginais.

## O. UI

`getVerificationBadge` cobre `unverified`→**Pendente**; `operationalAlert`
(hedge proibido, ciclos não modelados, limitação do motor, preços) visível em
todos os 5; `viability: 'Incompatível'` com ícone; hipotéticos separados.
Testes de render (SSR) garantem visibilidade. Sem componentes duplicados.

## P. Testes e auditoria independente

- **Novos:** `tests/fundingPipsContract.test.ts` (18) + `tests/fundingPipsEconomic.test.tsx`
  (22) = 40 testes focados, motores reais, matrizes determinísticas e hand-checks.
- **Suite completa:** 336/336 (296 pré-existentes + 40 novos), 0 falhas.
- **Auditoria independente (Estágio J):** 10 verificações + registro FP-01..FP-16;
  Critical/High todos corrigidos (FP-01..FP-05). **Arquivo:**
  `docs/audit/funding-pips-finding-register.md`.
- Nenhum teste existente alterado/removido.

## Q. Documentação

`funding-pips-baseline.md` · `funding-pips-contractual-research.md` ·
`funding-pips-preset-reconciliation.md` · `funding-pips-uncertainty-audit.md` ·
`funding-pips-economic-compatibility.md` · `funding-pips-portfolio-analysis.md` ·
`funding-pips-finding-register.md` · este relatório. Histórico anterior
(docs/audit r3/r4 etc.) preservado sem alteração.

## R. Git e CI

- **Branch:** `arena/bbe5df26-propquant-engine` — a branch desta sessão, isolada
  de `main` e de worktrees de outros agentes. O termo pedia
  `audit/funding-pips-complete-integration`; o runtime desta sessão exige
  execução na branch corrente e proíbe criar/mudar branches — a isolamento
  exigido é atendido por esta branch. Nenhuma outra branch foi tocada.
- **Commits:** descritivos (dados, testes, docs). **Push:** somente nesta branch.
- **CI:** workflow roda em `arena/**` (ci→lint→test→inventory→build→audits).
- Sem merge, release, tag ou deploy. `CURRENT_CATALOG_VERSION` inalterado.
  Golden49 (44 presets não-FP), Lucid e evidências de terceiros: **zero diff**.
- Árvore limpa ao final.

## S. Limitações remanescentes

1. Help center (O-6) inacessível → U-02/U-04/U-05/U-09 abertos (Médium/Baixo).
2. Base max(saldo, equity) do daily loss não modelada (U-01; motor conservador).
3. Ciclos On Demand/Weekly-60% não modelados (U-10); tiers de split idem.
4. Ordem teto×split = default técnico (sem fonte).
5. N=50.000 de convergência não executado (cap de 10k/chamada).
6. Discrepância de versão v3/v4 (R-1) aguarda decisão do usuário.
7. Hedge é contratualmente proibido — simulações com hedge são hipotéticas.

## T. Recomendação final de aprovação

**FUNDING PIPS COMPLETE INTEGRATION — AWAITING USER APPROVAL**

A integração está contratualmente mais correta (5 correções críticas/altas),
tecnicamente implementada (5 presets + motores + UI), economicamente testada
(40 testes + decomposições hand-checked) e validada independentemente
(registro de achados). **Não está economicamente calibrada** (parâmetros
estilizados do motor) — e não se reivindica isso.

Pendências de aprovação do usuário:
1. Aceitar os presets corrigidos (metas Pro 6/6, reembolso 4º reward, minDays 3/0,
   ciclos 14d/7d, minWithdrawal 1%) e os status `unverified`.
2. Decidir sobre a versão do catálogo (v3 código vs v4 do termo).
3. Autorizar (ou não) extensão futura do motor para base max(saldo, equity) e
   para o ciclo On Demand.

Nenhum merge, release, tag ou deploy foi feito. **Aguardando aprovação.**
