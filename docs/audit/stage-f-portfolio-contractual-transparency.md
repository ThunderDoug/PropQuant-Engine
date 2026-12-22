# Stage F · Portfolio UI, Contractual Transparency & Scenario Isolation

- **Data:** 2026-12-10 · **Baseline:** `0dc41b3` (Stage E, CI `50813489400` SUCCESS)
- **Catálogo:** 60 presets · golden49 · evidências 43 · `CURRENT_CATALOG_VERSION = 2026-nov-contractual-v4`
- **Release authorization:** **NÃO concedido** — Stage F não autoriza release; v4 e D8 intactos.

---

## 1 · Initial architecture findings (descoberta antes de editar)

- **Sem `AGENTS.md`** no repositório — fonte de verdade = arquivos + docs/audit.
- **UI:** `src/App.tsx` (1.054 ln) compõe módulos; `PropFirmsModule.tsx` (1.259 ln) = tabela/filtros/export de simulações; `PortfolioQuantModule.tsx` (3.183 ln) = portfólio multi-mesa com abas (simulação, sobrevivência, otimização, Pareto) e KPIs da Fase 11.
- **Status:** enum `VerificationStatus` em `src/types/quant.ts` (7 valores: `verified/unverified/historical/missing/user_assumed/calibrated/conflict`) — **sem** `not_applicable` (exclusão intencional, mantida). Consumidores: `PropFirmsModule.getVerificationBadge` (badge legado), `contractual.ts`, `contractualResolver`, `provenance.ts`, dados Stage C.
- **Evidência:** só em `PROP_FIRM_PROGRAMS` (43 records, todos `scope:'program'`, com `contentHash`); nenhum componente de UI a exibia.
- **Registro de incerteza (13 entradas) e coverage** vivem em `docs/audit/*.json` — nenhum caminho de runtime os lia.
- **Exports:** CSV `src/utils/quant/csv.ts` (`exportSimulationsToCsv`,20 colunas), JSON de simulações (bruto), CSV/JSON de histórico (`utils/history.ts`).
- **"Scenarios" existentes no portfólio** = cenários econômicos de mercado (tendência/divergência/choque/cauda) — NÃO são os cenários contratuais da Stage E; nenhum caminho os conecta ao catálogo.
- **Testes:** `node:test` + `react-dom/server` (`renderToStaticMarkup`) para UI — abordagem adotada nos testes Stage F.
- **tsconfig:** sem `resolveJsonModule` (adicionado — habilita importar os JSONs de auditoria como fonte única; não enfraquece gate algum).

## 2 · Components and files modified

**Novos (lógica pura):**
| Arquivo | Papel |
|---|---|
| `src/utils/contractualPresentation.ts` | Camada de apresentação (F1):12 `PresentationStatus`, metadados (label/descrição/uso/oficial/tone/classes), mapeamentos (`mapVerificationStatus`, `mapRegisterCurrentStatus`, `mapOwnerStatus`, `mapProgramCoverageStatus`, `presentRegisterStatus`, `presentPresetContractStatus`), `notApplicable()` explícito, fail-safe `unknown`. |
| `src/utils/contractualTransparencyData.ts` | Deriva dos JSONs de auditoria (fonte única): resumo F3, cards por programa, tiers Direct, avisos econômicos F5, cenários F4, índice de propriedade/citação de evidência, `presentRegisterEntry`. |
| `src/utils/contractualExports.ts` | Classificação em exports (F6): `classifySimulations`, `buildTransparencyExportPayload`. |

**Novos (UI, reutilizáveis):** `src/components/contractual/` — `ContractualStatus.tsx` (Badge, FieldDetail, UncertaintyNotice), `ContractualTransparencyPanels.tsx` (EvidenceExplorer, UncertaintyRegisterPanel, ScenarioClassificationPanel, ContractualTransparencySummary, LucidProgramStatusCards), `index.ts`.

**Modificados:**
| Arquivo | Mudança |
|---|---|
| `src/components/PropFirmsModule.tsx` | `getVerificationBadge` delega à camada (lógica única); filtro de status contratual (F6); seção "Transparência Contratual" com os5 painéis + botão de export (F1/F2/F4); JSON de simulações classificado (F6). |
| `src/components/PortfolioQuantModule.tsx` | Seção `portfolio-transparency` (resumo + cards F3) após o cabeçalho; `ContractualUncertaintyNotice` junto aos KPIs da Fase 11 (F5). |
| `src/utils/quant/csv.ts` | +5 colunas aditivas (F6): `Classificacao_Dados`, `Evidencia_Verdico`, `Evidencia_Label`, `Evidencia_Gaps`, `Ultima_Verificacao_Evidencia` — colunas existentes intactas. |
| `tsconfig.json` | `+ resolveJsonModule: true`. |

**Intocados:** `src/data/**` (catálogo60, evidência43, presets, golden49), `catalogStorage` (v4), `contractualCatalog/Resolver`, simulação, motor de Monte Carlo, `history.ts`.

## 3 · Contractual status mapping

`VerificationStatus` (código) **inalterado**. Apresentação (12 status):

| Apresentação | Origem no dado | Rótulo | Uso contratual |
|---|---|---|---|
| `verified` | enum `verified`; registro `resolved` | Verificado | allowed (único) |
| `partially_verified` | coverage `partial` | Parcialmente Verificado | conditional |
| `conflict` | enum/registro `conflict` | Conflito | blocked |
| `unresolved` | enum `unverified`; registro `unresolved` | Não Resolvido | blocked |
| `needs_user_authorization` | registro `ownerStatus` | Requer Autorização | conditional |
| `technical_default` | registro `technical_default` | Padrão Técnico · não contratual | blocked, oficial=false |
| `not_applicable` | **somente** `notApplicable()` explícito | Não Aplicável | none |
| `missing` | enum/registro `missing` | Dados Ausentes | blocked |
| `historical` / `user_assumed` / `calibrated` | enum | (rótulos legados preservados) | conditional |
| `unknown` | qualquer entrada não reconhecida | Não Classificado | blocked (fail-safe) |

Garantias testadas: desconhecido **nunca** vira `verified`; `not_applicable` ≠ `unresolved`; `technical_default` carrega "não contratual" no rótulo; `needs_user_authorization` nunca é tratado como autorizado.

## 4 · Evidence explorer implementation

`EvidenceExplorer` (painel reutilizável, filtros program/escopo): cada linha = id, **programa dono** (`Programa · LucidDaily`), escopo (`Compartilhada (firm)` vs `Programa` — hoje todas `program`), tamanhos aplicáveis, **campos citados no registro** (índice reverso), link `https` (`target=_blank`) ou fallback "URL não disponível; referência: `<id>`", excerpt. Blocos de **conflitos** (TODAS as fontes em disputa + "Nenhum valor é selecionado automaticamente") e **não resolvidos/ausentes**. Propriedade garantida por teste: refs do registro só citam fontes do próprio programa (sem herança cross-program); escopo `firm` reservado para regras compartilhadas com aplicabilidade explícita (`appliesToAccountSizes`).

## 5 · PortfolioQuantModule integration

- Nova `<section data-testid="portfolio-transparency">` entre o cabeçalho e o builder: `ContractualTransparencySummary` (7 KPIs com unidades explícitas: presets/programas/cenários) + `LucidProgramStatusCards` (4 programas).
- `ContractualUncertaintyNotice` renderizado dentro do branch de resultados da Fase 11, **antes** do strip de KPIs — quem lê números econômicos vê as limitações contratuais primeiro.
- Nada no pipeline de simulação/candidatos foi alterado: `candidatePool`, contas e rankings continuam vindo exclusivamente de presets do catálogo.

## 6 · LucidDaily presentation

Card `data-status="conflict"` com: **"Não avaliado — conflito de consistência contratual não resolvido"** + campo `phases.evaluation.consistencyPct` + "50% vs40% — arbitragem pendente; nenhum valor selecionado" + **as3 fontes oficiais com link** (eval/consistency/customization) + "0 presets … nunca é removido silenciosamente" + `openQuestions` da cobertura. Presença garantida no portfólio E em `PropFirmsModule` (linha declarativa na seção de transparência). Testes: card visível, `presetCount=0`, `data-status="conflict"`, fontes ≥3.

## 7 · LucidDirect payout-tier presentation

Tabela por faixa (dados de `LUCID_DIRECT_PAYOUT_TIERS`, inalterado):

| Faixa | Status | Exibição |
|---|---|---|
| Payouts1–3 | verified | caps oficiais por tamanho (ex.: `100K: $2,500`) |
| Payouts4–5 | verified | caps oficiais por tamanho |
| **Payout6+ (≥6)** | **unresolved** | **"Não publicado — limite contratual desconhecido (NÃO é zero, NÃO é ilimitado)"** + `capUsd: null` + nota (atual: Payout5=máximo; legado:6ª final sem teto) + caixa vermelha **"A UI NUNCA pode exibir: Ilimitado · Sem teto de payout · Payout infinito · Continuação garantida."** |

Testes nos três caminhos: dados (4 linhas `capUsd:null`/`unresolved`; artefato sem string "unlimited"), modelo (card sem `$`/`∞` na faixa6+), markup (rótulo exato + proibições).

## 8 · LucidFlex alternative configuration handling

Card Flex exibe: **"Configuração verificada: padrão (DLL base) — 4 presets registrados"** + alternativa **"DLL ON (aditivo de configuração)"** com badge `missing` e **"NÃO é preset contratual registrado"** + nota derivada de `unc-lucidflex-dll-on-amounts` (configs publicadas, valores não). Tratada como limitação, nunca materializada como preset.

## 9 · Refund authorization handling

Cards Pro e Flex exibem badge **"Requer Autorização"** + nota "…Requer autorização explícita do usuário — NUNCA tratado como garantido." + caixa **"NUNCA exibir como reembolso garantido"**. Daily/Direct (política registrada) **não** recebem o aviso — corretamente ausentes. Avisos econômicos de refund carregam `authorizationRequired: true`.

## 10 · Scenario isolation architecture

- **Fonte única:** os6 cenários da Stage E vêm do registro JSON; presets do catálogo nunca os contêm (teste: ids ∩ catálogo = ∅; `JSON.stringify(BASE_CATALOG)` sem ids `scen-*`).
- **Classificação canônica:** `classifyScenario` → `hypothetical_non_contractual` (5) | `documented_arithmetic` (1); `classifyPreset` → `contractual_preset` | null. Cenários **não têm** `affectedPresetIds`.
- **UI:** `ScenarioClassificationPanel` marca cada hipotético com "Hipotético — não contratual" (5×) e `data-contractual="false"`; **C** recebe "Proibido interpretar como regra contratual (ilimitado)" + proibições textuais; documentado exibe "3 × tier1 + 2 × tier2", "$16.000" e "NÃO é garantia de payout futuro".
- **Caminhos de aplicação:** rankings/candidatos do portfólio e seleção de presets operam só sobre `BASE_CATALOG`/`firms` (nenhum caminho lê o registro de cenários para materializar presets — verificado por teste de dados).
- **Exports:** CSV/JSON de simulações carregam `Classificacao_Dados = simulacao_usuario_nao_contratual`; export de transparência emite `classification` por cenário; nenhum id/valor hipotético aparece nos exports (testado).

## 11 · Economic uncertainty warnings

`buildEconomicUncertaintyNotices()` —8 avisos ligados a entradas REAIS do registro (Daily consistência, Direct6+, Direct "8/10", Daily reset-clock, Daily weekend, Flex DLL ON, refunds Pro/Flex). Cada aviso: `affectedRule` (programa.campo), `outputAffected`, `knownValues` vs `assumptions` separados, `quantified: false`, **`Economic impact not quantified — contractual rule unresolved.`** literal, flags `authorizationRequired`/`technicalDefault`. Nenhum número de sensibilidade inventado (os únicos valores citados são a aritmética de tabela já auditada, rotulada como tal). Render: `ContractualUncertaintyNotice` antes dos KPIs.

## 12 · Export and ranking behavior

- **CSV simulações:** +5 colunas aditivas (classificação do dado, veredito/label/gaps/última verificação de evidência); colunas legadas intactas; sem dados de cenários hipotéticos.
- **JSON simulações:** registros anotados com `dataClassification` (aditivo; campos originais intactos — teste de preservação).
- **Novo export de transparência** (`propquant-transparencia-*.json`): `catalogVersion` vigente, resumo, registro completo (status/fontes/decisões), classificação dos6 cenários, disclaimer — registrado no histórico (`export_event`).
- **Histórico (CSV/JSON):** inalterado — é log de auditoria de eventos, não export de regras contratuais (nenhum campo de regra verificada é gravado lá).
- **Rankings/comparações:** o portfólio só avalia presets do catálogo; a comparação de cenários salvos (HistoryModule) continua operando sobre snapshots de simulação com `evidenceSnapshot`/`unverifiedWarningCount` preservados — nenhum cenário hipotético entra.
- **Qualificações de confiança:** badges de status na tabela de presets (camada única) tornam visível a diferença verificado vs parcial vs conflito.

## 13 · Tests created

| Arquivo | Testes | Escopo |
|---|---|---|
| `tests/stageFContractualPresentation.test.ts` | **10** | F1a metadados/flags · F1b mapeamentos+fail-safe · F3a resumo+invariantes · F3b cards (Daily/Direct/Flex/refunds) · F3c artefato tiers · F5 avisos · F4a isolamento de dados · F4b exports · F2 evidência/propriedade · regressão (60/v4/43/coverage). |
| `tests/stageFUiTransparency.test.tsx` | **10** | F1a badge · F1b FieldDetail (fontes/valor/URL fallback) · F2 Explorer (dono/escopo/conflitos/filtros) · F1c registro · F4a cenários (5×hipotético, C proibido, documentado) · F3a resumo · F3b cards · F3c integração PortfolioQuant · F5a avisos · F5b integração PropFirms (filtros/export/seções). |

Total Stage F: **20 testes** (todos executados; suíte completa459/459).

## 14 · Full validation results (executado em2026-12-10)

| Check | Resultado |
|---|---|
| `npm run lint` (tsc) | **0 erros** |
| `npm test` | **459/459** (439 baseline +20 Stage F) — nenhum teste existente alterado para "passar" |
| `npm run build` | **✓** |
| `scripts/audit-data.ts` | ✓ **Audited 60 presets. NO ISSUES FOUND** |
| `scripts/audit-provenance.ts` | ✓ exit0 (relatório inalterado) |
| `scripts/audit-viability.ts` | ✓ exit0 |
| `scripts/check-test-inventory.ts` | ✓ **45 arquivos cobertos** |
| `scripts/repro-inconsistencies.ts` | ✓ exit0 |
| Invariantes |60 presets · golden49 · Pro3/Flex4/Daily0/Direct4 ·43 evidências · v4 · D8 · sem arbitragem nova · sem release |

## 15 · Known limitations

1. **Filtro "compartilhada (firm)":** nenhuma evidência Lucid tem `scope:'firm'` hoje (todas `program` — decisão da Stage C/D) — o filtro exibe0 linhas por design; não inventamos escopo.
2. **Notas econômicas são qualitativas** quando não quantificáveis (string oficial) — nenhuma sensibilidade numérica foi criada (proibido sem dados).
3. **Histórico (CSV/JSON de eventos)** não ganhou colunas de status: não é export de regras contratuais; documentado aqui como decisão de escopo.
4. **`resolveJsonModule`** adicionado ao tsconfig — os JSONs de auditoria são a fonte única; se forem movidos, os imports precisam de ajuste (falha em build/lint, nunca silenciosa).
5. **Tooltips** usam atributo `title` (sem lib de popover) — suficiente e testável em SSR.
6. Comparação "qualificação de confiança entre programas" é feita via badges/cards (não há tela de comparação lado-a-l lado no app — não inventamos uma nova).
7. IDs de preset/evidência e contentHash **não foram tocados** (nenhuma mudança em `src/data`).

## 16 · Release statement

**Stage F NÃO autoriza release.** `CURRENT_CATALOG_VERSION = '2026-nov-contractual-v4'` inalterada; guarda **D8** intacta; nenhum merge/tag/deploy; conflito Daily não arbitrado; tiers pós-5º não inferidos; nenhum preset alterado, criado ou removido; simulação intocada.
