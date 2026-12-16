# Ciclo H — Quantitative Development Roadmap

**Data:** 10/12/2026 · **Base:** `docs/audit/ciclo-h-product-capability-assessment.md` (achados V1–V12, §4.1)
**Princípio:** prioridade por melhoria esperada na **capacidade de decisão**, defensabilidade matemática e valor prático — não por volume de milestones. Nenhuma fase abaixo duplica capacidade existente. Nada é implementado sem autorização (o Ciclo H é assessment/planeamento).

**Sequência recomendada:** R1 → R2 → R3 → R4 → R5 → R6 → R7 (R8 apenas quando houver evidência de dados; R9 como tarefa manual barata).

---

## R1 — Semântica e síntese do resultado econômico do MC *(Crítica)*

- **Objetivo:** eliminar a leitura enganosa de `expectedNet` (anti-monotônico no winRate, §4.1 do assessment) e responder a pergunta de decisão D7 com uma métrica honesta.
- **Valor de negócio/quantitativo:** a métrica de destaque do módulo flagship hoje pode induzir “quanto melhor o trader, pior o resultado”. Corrigi-la restaura a utilidade de decisão do MC e do prompt de IA.
- **Módulos afetados:** `src/utils/quant/monteCarlo.ts` (agregação), `src/components/MonteCarloModule.tsx` + `monteCarlo/displayModel.ts` (KPI/labels), `AiConsultantDrawer` payload (prompt L253), testes `quantEngine.test.ts`/`displayModel.test.ts`.
- **Abordagem técnica:**
  1. Separar semanticamente: **“Líquido no 1º payout”** (métrica atual, renomeada) de **“Jornada até o 1º payout”** (status quo explícito);
  2. adicionar **“Caminho de vida”** (opcional): continuar a jornada após o 1º payout até stop/horizonte, reaproveitando a lógica de payouts subsequentes já existente no arbitrage (golden B-08: first −1.670 / subsequent +1.800);
  3. expor **custo acumulado do hedge** (`brokerCumulativePnl`) e **taxas** como componentes do líquido, para o usuário ver *por que* o número é negativo;
  4. documentar a idealização do hedge (sem slippage) nas notas do MC.
- **Metodologia matematique:** identidade de decomposição `net = payouts + refunds + hedgePnl − fees (− DD no stop)`, já existente no código — torná-la visível; jornada multi-payout = extensão do loop existente com estado `payoutsCount`.
- **Testes e validação independente:** (a) goldens atuais **não podem mudar silenciosamente** — nova métrica é aditiva, goldens antigos renomeados apenas no display; (b) teste de coerência: para lucid, `firstPayoutNet` do arbitrage ≈ média do líquido no 1º payout do MC na mesma parametrização (paridade cross-engine, espelho B-10); (c) teste de direção: com jornada de vida, `E[lifetime net]` **não** deve cair quando winRate sobe em cenário sem hedge caro (ou, se cair, o teste documenta o motivo econômico); (d) V1–V12 do assessment re-executados.
- **Critérios de aceite:** KPI não exibe mais “Resultado Econômico Esperado” sem qualificador; componente hedge/taxas visível; paridade arbitrage×MC no 1º payout dentro de tolerância documentada; 202+ testes verdes, `tsc`/build/audits 0; disclosure no prompt de IA atualizado.
- **Dependências:** nenhuma (primeira fase).
- **Riscos/limitações:** renomear KPI muda UX (manter rótulo legado por ciclo se necessário); jornada de vida aumenta custo de CPU do MC (limitar runs ou tornar opt-in).

## R2 — Incerteza estatística e diagnóstico de convergência do MC *(Alta)*

- **Objetivo:** dar IC a todas as métricas estatísticas de headline e diagnóstico de estabilidade multi-seed — igualar o rigor já existente na Phase 3 (Wald) ao MC single-firm e aos KPIs da Phase 11.
- **Valor:** “payout 43,8%” sem intervalo é precisão falsa; decisões finas (comparar duas mesas com 2% de diferença) exigem incerteza explícita.
- **Módulos afetados:** `monteCarlo.ts` (agregação), `pathDependentPortfolioMonteCarloEngine.ts`, `portfolioSurvivalEngine.ts` (já correto — referência), display models e testes.
- **Abordagem:** (a) taxas binomiais → **IC de Wilson** (melhor que Wald em p≈0/1); (b) médias/percentis → SE via desvio-padrão amostral/√n (e bootstrap opcional para p10/p90); (c) Phase 11 KPIs → reusar Wald; (d) script/diagnóstico `convergence check`: rodar N seeds, reportar dispersão de `expectedNet`/`payout%` (batch means), com limites de ruído declarados.
- **Metodologia:** Wilson score interval; CLT para médias com n≥30; para percentis, estimativa via densidade amostral simples (documentar approximação).
- **Testes/validação:** casos analíticos (n=100, p=0,5 → IC ≈ [0,40,0,60]); comparação com fórmula de referência calculada à mão; invariantes (IC contém p̂; largura ↓ com n↑); re-executar V6 (referência Wald).
- **Aceite:** todo KPI de taxa/mean exibe IC ou SE; sem mudança nos point estimates (só adição); convergência multi-seed documentada em `docs/audit/`.
- **Dependências:** independente; fazer logo após R1 (mesma área de código).
- **Riscos:** UI sobrecarregada — mostrar IC em tooltip/detalhe, não bloquear KPI principal.

## R3 — Proveniência e calibração da matriz de cenários de portfólio *(Alta)*

- **Objetivo:** transformar os cenários conjuntos de “ilustração digitada” em insumo com proveniência auditável — pré-requisito para que D1/D2/D4 sejam decision-grade.
- **Valor:** toda a camada portfolio (Phases 1–11) é condicionada à matriz; sem ela, otimizadores exatos otimizam premissas fictícias.
- **Módulos afetados:** `PortfolioQuantModule` (`buildInitialScenarios`), `jointScenarioEngine` (metadata), `catalogStorage`/persistência, banner de premissas (padrão B-09/assumptionNotes).
- **Abordagem:**
  1. cada cenário ganha `provenance: 'illustrative' | 'user_assumed' | 'historical_fit' | 'official'` + nota (default atual = `illustrative`, badge visível junto aos KPIs);
  2. **import empírico:** a partir da série diária de P&L já modelada (séries do Daily/MC), gerar cenários conjuntos por clusterização simples (ex.: quintis do P&L diário por conta + contagem de ocorrências) — estimativa de probabilidade empírica com `n` declarado;
  3. biblioteca de templates de estresse (choque correlacionado, divergência, etc.) com proveniência explícita — os 3 defaults atuais viram template `illustrative` nomeado;
  4. validação existente (soma=1, completude) mantida.
- **Metodografia:** frequência empírica + suavização de Laplace documentada; sem inferência de cópulas (fora de escopo sem evidência).
- **Testes/validação:** import com série sintética conhecida (ex.: alternância +100/−100 → cenários com p=0,5/0,5); determinismo por seed; proveniência sempre presente no payload de IA/exports; V7 re-executado.
- **Aceite:** nenhum KPI de portfólio é exibido sem badge de proveniência; import histórico funcional com `n` e erro declarados; 202+ testes verdes.
- **Dependências:** nenhuma técnica; **precede R5/R6** (estes herdam a matriz calibrada).
- **Riscos:** clusterização pode dar falsa confiança — limitar a estimadores simples com disclosure; nunca rotular `historical_fit` sem série de origem registrada.

## R4 — Varredura de sensibilidade e robustez (D5/D8) *(Alta)*

- **Objetivo:** responder “o que acontece quando a performance deteriora” e “qual alocação é robusta” com superfícies sistemáticas, não um valor por vez.
- **Valor:** decisão de sizing/contrato robusta a incerteza do winRate/RR — capacidade D8 hoje só manual.
- **Módulos afetados:** `MonteCarloModule` (sweep), opcionalmente portfolio (stress na matriz via R3), `sizing.ts` (matriz de sensibilidade já existe — estender o padrão).
- **Abordagem:** grid `winRate × RR × sizingMode` (ex.: 5×4×2=40 células × 1.000 runs) → tabela/superfície de `payout%`, `E[net] (métrica R1)`, `P(stop)`; heat-map; comparar duas mesas lado a lado na mesma grid. Em portfólio: stress de probabilidade dos cenários (±pontos percentuais) com re-otimização Phase 4 → estabilidade da alocação ótima.
- **Metodologia:** varredura exaustiva barata (o MC é determinístico por seed — mesma seed em toda a grid isola o efeito do parâmetro).
- **Testes/validação:** monotonicidade de `payout%` em winRate (já verificada em V8); invariante de seed (células reprodutíveis); limite de CPU (async/chunking); comparação de 2 células contra runs individuais (paridade).
- **Aceite:** UI de sweep com disclosure de custo; nenhuma mudança nos motores de base; grid completa < 10 s ou progresso visível.
- **Dependências:** R1 (usar métrica corrigida na superfície).
- **Riscos:** ruído de MC pode mascarar efeitos — usar mesma seed (common random numbers) para reduzir variância comparativa.

## R5 — Atribuição de restrição contratual (D6) *(Média)*

- **Objetivo:** responder “qual regra contratual cria a maior restrição econômica” — única pergunta de decisão hoje não suportada.
- **Valor:** direciona negociação/compra de conta (ex.: “o buffer de payout custa $X de expectativa; o daily loss custa $Y”).
- **Módulos afetados:** novo motor fino sobre `eligibility.ts`/`contractual.ts` + hook no arbitrage/MC; UI em PropFirms/MonteCarlo.
- **Abordagem:** **shadow-price por relaxação**: para cada regra (buffer, consistência, dias qualificados, % de saque, teto, daily loss, DD, taxa/assinatura), re-rodar o motor com a regra relaxada/removida e medir `ΔE[payout]`/`ΔE[net]` — ordem decrescente = restrição mais custosa. Compatível com fail-closed (relaxação é explícita, nunca silenciosa).
- **Metodologia:** análise de sensabilidade estrutural (one-at-a-time), documentada como “custo marginal da regra sob o modelo”, não causalidade de mercado.
- **Testes/validação:** caso analítico pequeno (remover buffer que bloqueia 100% dos saques → Δ = todo payout); invariante: relaxar regra nunca piora a métrica (a menos que documentado); goldens intocados; V-matriz re-executada.
- **Aceite:** ranking de restrições com valores Δ e disclosure; cobre ≥ 8 regras do preset; testes novos ≥ 5.
- **Dependências:** R1 (métrica-alvo honesta); R3 ajuda mas não bloqueia.
- **Riscos:** interação entre regras (OAT ignora sinergias) — declarar limitação; não prometer optimalidade global do ranking.

## R6 — Síntese de líquido esperado de vida inteira (D7) *(Média)*

- **Objetivo:** uma resposta única e honesta para “líquido esperado após taxas, falhas e capital”.
- **Valor:** fecha a lacuna entre MC (1º payout), arbitrage (payouts subsequentes) e Phase 5 (capital externo).
- **Módulos afetados:** composição nova fina sobre `monteCarlo` (ou R1-jornada-de-vida), `arbitrage`, `externalCapitalRequirementEngine`, `sessionCalendar` (assinaturas); UI + payload IA.
- **Abordagem:** `E[lifetime net] = Σ_payouts E[valor] − taxas − assinaturas − custo de capital (Phase 5) − perdas de stop (pós-hedge)`, com cada termo proveniente do motor que já o calcula; IC de R2 em volta; proveniência de R3 no insumo de cenário.
- **Metodologia:** composição por linha de esperança linear (sem correlações novas); tudo condicionado à matriz calibrada.
- **Testes/validação:** paridade com arbitrage em cenário de 2 payouts (golden B-08 como âncora); consistência `E[lifetime] ≥ E[1º payout]` quando subsequentes ≥ 0; testes de fronteira (0 payouts, stop imediato).
- **Aceite:** um KPI “Líquido esperado de vida (com IC, matriz: proveniência X)” em módulo único; IA responde D7 com o mesmo número; testes novos ≥ 4.
- **Dependências:** R1, R2, R3 (sem elas o número seria precisão falsa).
- **Riscos:** composição pode inflar complexidade — manter como display sobre motores existentes, não motor duplicado.

## R7 — Versionamento histórico de regras *(Baixa)*

- **Objetivo:** presets com histórico de vigência (mudanças de regra datadas) para comparabilidade temporal.
- **Valor:** backtest de “regra de janeiro vs regra atual”; auditabilidade de mudanças de prop firms.
- **Abordagem:** `ruleHistory: Array<{effectiveFrom, effectiveTo, patch}>` por preset + seletor de data nos motores (default = vigente); migração `normalizePropFirmPreset` idempotente (padrão B-11).
- **Testes:** idempotência, aplicação por data, fail-closed para datas sem cobertura.
- **Aceite:** pelo menos 3 presets com histórico real documentado em fonte; selo `historical`⇄`verified` correto.
- **Dependências:** nenhuma; só após R1–R3 (valor de decisão menor).
- **Riscos:** sem fonte datada, manter `unverified` (regra fail-closed permanente).

## R8 — Modelagem de P&L com calibração empírica *(Pesquisa futura — não planejar fase)*

- **Condição para existir:** disponibilidade de série de trades/P&L diário real do usuário (não há no repositório). Só então: distribuição de retornos por modo, autocorrelação, regime Markov — com validação hold-out. **Sem dados, não implementar** (constraint: nada especulativo).

## R9 — Pendências manuais de infraestrutura *(Baixa — executar quando autorizado)*

- Proteção de branch (instruções exatas em `ciclo-g…md` §4.4), assinatura de tag + GitHub Release no `v1.0.0` (autorização do maintainer), smoke Gemini ao vivo (chave + autorização), bundle split (adiado, G §4.3). **Não são fases de produto** — lista de execução, não de desenvolvimento.

---

## Quadro-resumo

| Fase | Prioridade | Depende de | Responde | Esforço relativo |
|---|---|---|---|---|
| R1 semântica do resultado econômico | **Crítica** | — | D7 (base), correção de métrica | Médio |
| R2 incerteza + convergência | Alta | — (paralelo a R1) | confiança de todas as respostas | Médio |
| R3 proveniência/calibração de cenários | Alta | — | D1/D2/D4 condicionais → decision-grade | Médio-alto |
| R4 sweep de robustez | Alta | R1 | D5/D8 | Médio |
| R5 atribuição de restrições | Média | R1 | D6 | Médio |
| R6 síntese de líquido de vida | Média | R1+R2+R3 | D7 completo | Médio |
| R7 versionamento de regras | Baixa | — | comparabilidade histórica | Baixo |
| R8 calibração de P&L | Pesquisa | dados reais | fidelidade do MC | indefinido |
| R9 infra manual | Baixa (manual) | autorização | hygiene do repositório | Horas |
