# Stage H · Unified Prop Firm Integration Pipeline — Validação

> Data:2026-12-10 · Branch `arena/5021f265-propquant-engine`
> Escopo: G0–G13 (implementação, testes, auditoria, docs, commit, CI).
> **Checkpoint: aguardando aprovação explícita** para merge/release/tag/
> deploy/nova integração real. Nenhuma firma real integrada; nenhum dado
> de produção alterado.

## Gates (executados neste estágio)

| Gate | Resultado |
|---|---|
| `npm run lint` (tsc --noEmit) | **exit0** |
| `npm test` (glob `tests/*.test.{ts,tsx}`) | **516/516 pass,0 fail** (base Stage G:489 + Stage H:18+9) |
| `scripts/check-test-inventory.ts` | **exit0** —48 arquivos cobertos |
| `npm run build` | **exit0** (vite) |
| `scripts/audit-data.ts` | **exit0** |
| `scripts/audit-viability.ts` | **exit0** |
| `scripts/audit-provenance.ts` | **exit0** |
| `scripts/audit-integration-pipeline.tsx` (G9, novo) | **exit0 — ISSUES:0** |
| Invariantes | catálogo60 / golden49 / v4 `2026-nov-contractual-v4` / registro Stage E13 / D8 sem marcas sintéticas |

## Distribuição de compatibilidade (60 presets, G5)

| Overall | Qtd |
|---|---|
| `simulation_compatible` |26 |
| `compatible_with_limitations` |24 |
| `blocked` |10 |

- `compatibilityConsistencyIssues` = **0**; `propagationConsistencyIssues`
  = **0** (fail-closed sobre todos os60).
- Exemplos honestos: LucidDirect50k → `compatible_with_limitations`
  (teto cap-governed supported + lacunas do registro Stage E
  linkadas: tier≥6, lista de dias, estrutura live); `onefunded-1step-*`
  → `blocked` (cap e consistency ausentes); `apex-25k-eod` /
  `fff-premier-plus-eod-50k` → `blocked` (activation ausente).
- **Presets blocked NÃO são reclassificados como "compatible"** por
  qualquer atalho; lacuna material é exibida na UI.

## Entregas por guia

- **G0**: baseline pós re-clone (lint0/489/build/v4/60+49/registro13).
- **G1**: `lifecycle.ts` —18 estágios, transições validadas,
  conclusão exige artefato, `blocked` exige nota, `partial` nunca parece
  pronto; pré-condição negativa testada.
- **G2**: schema canônico = registros contratuais existentes preservados
  (enum de verificação, tipos de conta, DLL por metodologia, tiers,
  scaling, ciclos, reset, live) — sem modelo único forçado.
- **G3**: evidência oficial classificada + índice + resolução fail-closed
  (reutilização Stage C) — sem maioria/cronologia/marketing.
- **G4**: `propagatePresetUncertainty` — fonte única Stage E (13),
  notices Stage F curados, `portfolioDisclosureRequired`, zero fonte
  duplicada, invariantes em toda a base.
- **G5**: matriz de compatibilidade com materialidade explícita
  (supported / supported_with_limitations / not_implemented /
  blocked_contractual_input / not_applicable) + overall fail-closed.
- **G6**: `runEconomicValidationSuite` —12 métodos Stage G reutilizáveis,
  decomposição anti-monotonicidade intacta,
  `calibrationClaimed:false`, `externalValidationClaimed:false`.
- **G7**: `generatePresetFromContract` determinística — missing/conflito
  → **ZERO presets** com issues; evidenceMapping completo,
  `unresolvedEvidenceRefs:[]`, `productionCollision:false`.
- **G8**: `EconomicCompatibilityBadge`/`Detail` integrados ao
  `PropFirmsModule` (SSR testado; dados Stage F reutilizados, não
  duplicados); hipotéticos fora de rankings.
- **G9**: `scripts/audit-integration-pipeline.tsx` (8 camadas, exit0) +
  `tests/stageHIntegrationPipeline.test.tsx` (18 testes).
- **G10**: `tests/stageHSyntheticFirm.test.ts` (9 testes) com a fixture
  **"Zenith Futures (FICTIONAL)"** — múltiplos programas/tamanhos,
  DD/DLL diferentes, tiers declarados, ciclo distinto, ≥1 unresolved,
  ≥1 conflito, ≥1 regra não suportada; os9 passos demonstrados;
  isolamento da produção (zero colisão, zero exportação, registro
  intacto). A inversão não-classificável do preset fictício aparece como
  **FAIL reportado** do check `anti_monotonicity_classified` — nunca
  silenciosamente aceita.
- **G11**: `docs/architecture/unified-prop-firm-integration-pipeline.md`
  + este documento.
- **G12**: gates da tabela acima.
- **G13**: commit `feat: establish unified prop firm integration pipeline`,
  push para a working branch, CI.

## Correções Stage G preservadas (não regredidas)

- Cap-governed (`maxWithdrawalPct` missing + teto verificado) →
  `withdrawal_cap_basis: supported` (auditado).
- DLL methodology-aware → presets `balance_based` presentes (auditado).
- HWM pós-payout, caps gross, terminal breach, eligibility, refund gates,
  MC reprodutibilidade (CRN/joint sampling) — cobertos pelos testes
  `stageGEconomicIntegrity` (30) que permanecem verdes.

## Não-negociáveis cumpridos

- Nenhum registro/dado de produção alterado; golden49/60 intactos;
  versão v4 e D8 intactos; sem release/merge/tag.
- Nenhum conflito resolvido por inferência; nenhum valor inventado;
  fixtures = `.invalid` + rótulos hipotéticos, fora do catálogo.
- Nenhum teste enfraquecido (todos os489 pré-existentes permanecem).
- "Tests pass ≠ economic calibration" — alegações ausentes por design.

## Pendente de aprovação

Merge, release, tag, deploy e qualquer integração de firma real.
