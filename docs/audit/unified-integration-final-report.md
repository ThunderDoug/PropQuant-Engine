# Integração unificada · relatório final

**UNIFIED INTEGRATION PARTIALLY COMPLETE — FINDINGS REMAIN**

Lucid Trading, Funding Pips e Topstep estão no mesmo motor, com regras separadas e testes, build e auditorias passando. O status é parcial por dois findings altos que não se resolvem só com código: o hedge sem autorização nas três firmas (A-02) e o preset inicial `lucid-50k-flex`, que diverge do contrato (A-01).

## Origem e estratégia

| Frente | Topo | Situação |
|---|---|---|
| Lucid | `1ade564` | contida |
| Funding Pips | `8fa59fb` | contida |
| Topstep | `3c94bb64073f84796543be35ecc002f99c633c59` | base, por fast-forward |

Cada frente já continha a anterior, então não houve novo merge. Grafo e duplicatas: `unified-integration-baseline.md`.

| Commit da integração | Conteúdo |
|---|---|
| `559609b` | regras de ciclo da Lucid, política de hedge das três firmas, correções do lifecycle |
| `97745a6ecff4ef8f50f6d99ad4eba74e106d87f2` | conta nova a cada fase no portfólio, testes contra as páginas oficiais; **último commit com código** |
| commit que contém este arquivo | só documentação |

Um arquivo não pode conter o SHA do próprio commit. O SHA final e a execução do CI dele estão na mensagem de entrega e em `git log`.

## Números

| Item | Valor |
|---|---|
| Firmas / presets | 23 / 60 (Lucid 14, Funding Pips 5, Topstep 2) |
| Programas das três firmas | Lucid 3 ativos e LucidDaily bloqueado; Funding Pips 2; Topstep 2 variantes |
| Presets criados ou removidos | 0 |
| Presets com regra alterada | 13 Lucid (ciclo e piso) e 5 Funding Pips (notícias) |
| Presets só com alerta e estratégias alteradas | 1 (`lucid-50k-flex`) |
| Compatibilidade | 16 compatíveis, 33 com limitações, 11 bloqueados |
| Testes | 642 de 642 (eram 614) |
| `tsc`, build, inventário, 4 auditorias | sem erro |
| Versão do catálogo | `2026-nov-contractual-v4`, sem mudança |

## Arquivos

- **Dados:** `propFirms2026.ts`, `firmPolicies.ts`, `stageC/lucidFlex.ts`, `stageC/lucidTrading.ts`, `stageC/lucidDirect.ts`.
- **Tipos e motor:** `types/quant.ts`, `types/contractualCatalog.ts`, `contractualResolver.ts`, `contractual.ts`, `quant/eligibility.ts`, `contractualPayoffEngine.ts`, `contractualLifecycleEngine.ts`, `pathDependentPortfolioMonteCarloEngine.ts`, `integration/compatibility.ts`.
- **Tela:** `ContextToolbar.tsx`, `HedgeUnauthorizedTag.tsx`, `PortfolioQuantModule.tsx`.
- **Testes:** dois novos (`unifiedCrossFirm`, `unifiedOfficialValues`) e dois com o preset de exemplo trocado.

## Resultados econômicos que mudaram

No Monte Carlo, 50 dos 60 presets são idênticos; mudaram 10, todos da Lucid. No portfólio, mudam as contas que começam na avaliação. Detalhes e causas: `unified-economic-validation.md`. Nenhum resultado é calibrado ou validado externamente.

## Decisões do dono

1. **`lucid-50k-flex` (A-01):** corrigir os números, o que muda 8 testes pinados, ou trocar o preset inicial por `lucid-trading-lucidflex-50k`.
2. **Hedge (A-02):** enviar as perguntas prontas às três firmas.
3. **Viabilidade (A-03):** rebaixar Pro e Flex de `Ideal`.
4. **Lifecycle (A-09):** tornar `freshAccountPerPhase` o padrão, o que muda um teste existente.
5. **Funding Pips:** ratificar a v4 e a base do daily loss.
6. **Merge:** esta branch contém o PR #21 inteiro. Mesclar esta branch dispensa mesclar aquele.

## Documentos

`unified-integration-baseline.md` · `unified-contractual-reconciliation.md` · `unified-catalog-inventory.md` · `unified-economic-validation.md` · `unified-cross-firm-test-matrix.md` · `unified-independent-audit.md`
