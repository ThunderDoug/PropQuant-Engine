# Relatório do Ciclo D — Reavaliação Phase 12A/12B/12C e redesign do Contract Readiness

> Programa Ciclos A–E · regras 1–5 · 10/Dez/2026.
> Origem: **B-18** (backlog P4) — branch `feature/phase-12a-contract-provenance`
> (tip `c1d30c8`, 3 commits, nunca em PR, base `2fb6d25` = merge do PR #13,
> pré-#14/#16). Regra do usuário: **re-implementar por evidência, não rebase
> cego; não implementar só porque existia**. Este documento é análise +
> redesign — **não autoriza implementação** (ver §15 do design 12C: portões
> de aprovação separados).

## 1. Inventário dos 3 commits

| Commit | Conteúdo | Código? |
|---|---|---|
| `6f02e46` Phase 12A | Data model de provenance: `ContractEvidence` (sourceUrl/provision/excerpt/accessedAt/effectiveFrom-To/contractVersion), `NullMeaning` ('no_limit'\|'not_applicable'\|'unknown'), `ContractualRuleProvenance` para regras compostas (daily-loss reset/timezone; drawdown basis/lock) | sim (+214/−21) |
| `0e4849a` Phase 12B | Migração do catálogo para o modelo de evidence + doc + testes | sim (data +7, tests +180) |
| `c1d30c8` Phase 12C | **Spec** do Contract Readiness Evaluator (402 linhas, `docs/superpowers/specs/…`) — **nenhum código**; §15 diz explicitamente "does not authorize implementation" | não |

Conflitos garantidos com o atual: a base é pré-#14 (campos `effectiveDate`
opcional virou obrigatório), pré-B-04 (`base: 'profit_above_buffer'`),
pré-B-12 (módulos movidos para `src/utils/quant/`), pré-B-23/24. Rebase
mecânico = descartado por definição.

## 2. Premissas do design 12C verificadas contra o HOJE

| Premissa do design (§4) | Real hoje | Veredito |
|---|---|---|
| "legacy quant engine com fallbacks `value ?? 0`" | B-12 modularizou (facada 62 LOC); `?? 0` restam só em **projeções** de builder (`contractual.ts` L251+) — caminhos de execução passam por fail-closed (B-05/B-10) e `audit-viability` verde | parcialmente superado |
| "validateFirmContract é gate amplo, inadequado como único gate de simulação" | **AINDA VERDADE**: `isCompleteForSimulation = missingCriticalFields.length === 0` é broad e é gate de execução em `MonteCarloModule` (L84, bloqueia o módulo inteiro), Daily, Portfolio e App | **gap real, recuperar** |
| "fallbacks sincronizados precisam de auditoria" | audit-viability cobre; sem achado de fail-open | mantido sob auditoria existente |
| engines (payoff/lifecycle/unified/pathDependent) | existem, em `src/utils/quant/` + `src/utils/contractualLifecycleEngine.ts` | ok, sem mudança |

## 3. Requisitos: recuperar vs descartar

### RECUPERAR (necessidade auditada)

| ID | Requisito 12C | Justificativa hoje |
|---|---|---|
| **R1** | **Matriz de requisitos por escopo de simulação** (§5.3): avaliação não bloqueia por regras de payout; funded sem cálculo de payout não bloqueia por regras de payout; cada regra exigida explica por que e quais cálculos dependem | O gate broad atual bloqueia simulação de avaliação por preset sem payout — gap confirmado (MC L84) |
| **R2** | **Modo explícito `assumption_based`** (§5.6): hoje warnings viram "estimativas" e a simulação roda sem consentimento explícito; missing continua bloqueando (fail-closed preservado) | Transparência de decisão do usuário; alinha com regra "no silent financial assumptions" |
| **R3** | **Aprovação por regra** (§5.8, simplificado): registro de aprovação por regra+valor+escopo, invalidado por mudança do valor — **sem** hash/fingerprint criptográfico | Base do R2; custo baixo |
| **R4** | **Evaluator puro centralizado** (§5.1) — `resolveRequirements(scope)` + `evaluateReadiness(...)` como fonte única, substituindo o gate broad nos pontos de execução | Sem R4, R1 fica espalhado por componente (repetição do problema atual) |
| **R5** | **Snapshot de execução imutável** (§5.9, simplificado): anexar ao `SavedSimulation` os requisitos resolvidos, valores consumidos, modo e blockers da execução — sem reconstrução automática de legado | Produto de auditoria: provar o que o engine foi autorizado a consumir |

### DESCARTAR (custo >> benefício ou sem necessidade auditada)

| ID | Item | Motivo |
|---|---|---|
| **D1** | Migração 12B do catálogo inteiro para `ContractEvidence[]` (49 presets × N campos) | fail-closed honesty já cobre (status + `sourceUrl` + `notes`); evidence rich só quando houver necessidade auditada por item |
| **D2** | Contract versioning + `effectiveTo`/applicability por evidence | catálogo é snapshot único versionado por git; sem cenário de produto multi-versão |
| **D3** | Fingerprints canônicos com hash determinístico (§5.8 original) | over-engineering para uso atual (single-user); R3 guarda a semântica de invalidação |
| **D4** | Rebase/cherry-pick dos 3 commits | base pré-#14/#16/B-12; conflitos em todo tipo central |
| **D5** | `NullMeaning` no catálogo em massa | semântica de null já é "ausente = unknown, nunca unlimited" (princípio fail-closed); adotar o enum só quando um preset precisar de 'no_limit' explícito |

## 4. Redesign — Contract Readiness sobre a arquitetura modular

### 4.1 Módulo e princípios

- **Novo módulo**: `src/utils/quant/contractReadiness.ts` (entre os 12
  atuais; reexportado pela facada `quantEngine.ts`).
- **Puro e determinístico** (§9 do design): sem `Date.now()`, rede, storage,
  nem estado global; data de simulação e identidade entram explícitos.
- **Não substitui** o fail-closed dos engines: os `throw
  ContractIncompleteError` atuais permanecem como última linha; o readiness
  é a camada de **decisão anterior** (gate + diagnóstico).

### 4.2 API (esboço normativo)

```ts
export type SimulationScope =
  | { kind: 'evaluation'; phases: Array<1 | 2>; outputs: EvalOutput[] }
  | { kind: 'funded_trading'; outputs: FundedTradeOutput[] }
  | { kind: 'funded_payout' }
  | { kind: 'fees' }
  | { kind: 'portfolio'; components: SimulationScope[] };

export interface RuleRequirement {
  ruleId: StableRuleId;        // registro central de IDs estáveis
  reason: string;              // por que esta regra é exigida
  dependentCalculations: string[];
}

export function resolveRequirements(scope: SimulationScope): RuleRequirement[];

export type ReadinessMode = 'contractually_validated' | 'assumption_based';

export interface ReadinessReport {
  state: 'ready' | 'ready_with_assumptions' | 'blocked' | 'incomplete';
  requirements: RuleRequirement[];
  diagnostics: RuleDiagnostic[];   // missing/invalid/unapproved/unusable
  blockers: RuleDiagnostic[];      // apenas os que impedem outputs pedidos
  mode: ReadinessMode;
}

export function evaluateReadiness(
  preset: PropFirmPreset,
  scope: SimulationScope,
  mode: ReadinessMode,
  approvals: RuleApproval[]       // R3: {ruleId, valueHash, approvedAt}
): ReadinessReport;
```

### 4.3 Regras de agregação (§5.7 simplificado)

- **ready**: toda regra exigida `verified` com valor utilizável.
- **ready_with_assumptions**: `assumption_based` + toda regra restante
  utilizável e **aprovada** (R3); missing continua bloqueando.
- **blocked**: alguma regra exigida impede o output pedido.
- **incomplete**: portfólio com componentes independentes — parcial nunca se
  apresenta como completo.
- Escopo resolve requisitos: avaliação **nunca** exige payout (fecha o gap do
  gate broad).

### 4.4 Fases de implementação (requerem autorização separada)

| Fase | Escopo | Critério |
|---|---|---|
| **D-i** | `contractReadiness.ts` + registro de rule IDs + `resolveRequirements` + testes das 5 linhas da matriz §5.3 | unit tests escopo→requisitos |
| **D-ii** | Trocar o gate broad do **MonteCarloModule** (pior offender) pelo readiness escopado | MC de avaliação roda com preset sem payout; preset sem daily-loss segue bloqueado |
| **D-iii** | Modo + aprovações (R2/R3) nos módulos restantes (Daily, Portfolio, App) | modo default `contractually_validated`; sem troca automática |
| **D-iv** | Snapshot de execução no `SavedSimulation` (R5) + loading legado identificado como "sem snapshot" | round-trip save/load + imutabilidade |

Cada fase: TDD, commits pequenos, regressão 179/179 + goldens, CI verde.

## 5. Decisão

- Branch provenance **não é mesclada**; apenas os requisitos R1–R5 são
  recuperados como spec (este documento).
- Implementação de D-i…D-iv **aguarda autorização explícita do usuário**
  (mesma fronteira do §15 do design original).
- Backlog B-18 → **fechado como reavaliação concluída**; reabrir B-18 só se o
  usuário quiser executar as fases.
