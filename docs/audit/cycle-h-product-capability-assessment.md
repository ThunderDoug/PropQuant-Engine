# Ciclo H — Product Capability Assessment

**Data:** 10/12/2026 · **Tipo:** assessment e planejamento (sem modificação do repositório)
**Estado GitHub (fonte da verdade):** main `57dddf7` · PR #19 **OPEN** (head `37a5fb7`, F+G, check `verify` SUCCESS, 0 reviews, MERGEABLE) · tags `v1.0.0-rc.1/rc.2` · nenhum GitHub Release · rulesets `[]` (proteção de branch indisponível — ver Ciclo G §4.4)
**Veredito do produto:** **DECISION-SUPPORT REAL, MAS CONDICIONADO A ENTRADAS NÃO CALIBRADAS** — os motores são matematicamente defensáveis e testados; o valor de decisão final depende de um matriz de cenários e parâmetros de MC que hoje são ilustrativos/manualmente informados. Uma métrica de destaque (`expectedNet` do MC) é **anti-monotônica na habilidade** e precisa de semântica corrigida (§4.1).

> **Metadados de investigação:** o vault `Documentacao_Obsidian` **não está acessível** (ausente do repositório e do ambiente); não existem `CLAUDE.md`/`AGENTS.md`/skills no repositório — as instruções aplicáveis são o README, as specs `docs/phase-1..11`, os relatórios `docs/audit/ciclo-*` e as regras permanentes do programa. Nada foi inferido de documentação sem rastreio ao código.

---

## 1. Avaliação executiva

PropQuant-Engine entrega hoje um **ecossistema quantitativo amplo e incomum para o nicho**: 11 fases de motor (cenários conjuntos, payoff contratual, sobrevivência, alocação, capital externo, Pareto, otimização contratual, hedge ratio, simulação unificada, lifecycle dependente de caminho, MC unificado), 49 presets de mesas com validação fail-closed, MC single-firm reproduzível com agregação estatística correta, e 202 testes em 23 arquivos — todos verdes, `tsc`/build/audits zerados.

**Mas testes não são produto.** A pergunta “qual combinação de mesas maximiza o resultado econômico esperado?” só é respondida *condicionada a uma matriz de cenários conjuntos que o usuário escreve à mão* (defaults são 3 cenários ilustrativos com P&L digitados), e a pergunta “qual o resultado econômico esperado?” no MC single-firm é **misleading por construção** (§4.1): maior taxa de vitória → *pior* `expectedNet`. O motor está maduro em **correção e honestidade**; está imaturo em **calibração e síntese de resposta**.

## 2. Capacidades atuais (rastreadas à implementação)

### 2.1 Arquitetura verificada

| Camada | Estado real | Evidência |
|---|---|---|
| Frontend | React 19 + Vite 8, 7 módulos (Arbitrage, TradeSizing, CapitalBonus, Daily, MonteCarlo, PropFirms, PortfolioQuant + AI drawer) | `src/components/*` |
| Backend | Express (SSE `/api/quant/consult`, rate limit, H1/M1 corrigidos no G) | `server.ts` |
| Motor single-firm | 12 módulos em `src/utils/quant/` (daily 723 ln, monteCarlo 649 ln, eligibility, drawdown, sizing, arbitrage, trajectories…) + fachada | `quantEngine.ts` (B-12) |
| Motor portfolio | 16 engines em `src/utils/` (jointScenario, survival, allocation, pareto, externalCapital, payoff, optimization, hedgeRatio, unified, lifecycle, pathDependent MC…) | `grep export function` |
| Catálogo | 49 presets, `effectiveDate`, `VerificationStatus` fail-closed, position limits 41/49 | `propFirms2026.ts` (2.657 ln) |
| Testes | 23 arquivos / 202 testes + goldens congelados + inventário CI | `tests/`, `scripts/check-test-inventory.ts` |
| UI Portfolio | 4 abas cobrindo Phases 1–11 | `PortfolioQuantModule.tsx` L1764–2991 |

### 2.2 Domínio A — Modelagem de prop firms: **FORTE**

Implementado e testado: fases eval/funded explícitas; 5 metodologias de drawdown (`static`, `trailing_eod`, `trailing_eod_locked`, `trailing_intraday`, `trailing_intraday_locked`) com piso compartilhado `computePhaseDrawdownFloor` (regra conferida à mão em V2); daily loss intraday/EOD + soft breach (goat 3×/30d, blue-guardian ∞); 5 metodologias de consistência com fail-closed em `unknown`; gates de payout (buffer, dias lucrativos, lucro diário mínimo, ciclo, split, saque mínimo, % máximo, teto nominal, saldo pós-saque); refund no N-ésimo payout; assinaturas `monthly×(cycles−1)`; limites de posição com fonte; alertas para regras não modeladas (buffer de notícias, regra dos 60s).

**Lacunas:** versionamento = **snapshot único** (`effectiveDate` só marca vigência — não há histórico de mudanças de regra nem presets históricos para backtest comparável); regras não modeladas ficam em `operationalAlert` (documentado, não silencioso).

### 2.3 Domínio B — Simulação: **FORTE COM RESSALVAS QUANTITATIVAS**

- **MC single-firm:** PRNG Mulberry32 com seed registrada, 100–10.000 runs, sizing diário Bernoulli (4 modos), lifecycle contratual completo por run, excursão adversa, soft breach, hedge com proteção dinâmica. Agregação **correta** (V1): taxas sobre todos, distribuições sobre terminais com fallback, R-7 (type-7) conferido à mão.
- **Dependência:** nunca multiplicação de marginais — matriz de cenários conjuntos explícita (Phase 1), amostrada com replacement por período; estações/serial dependence **não** modeladas e isso está escrito nas `modelingNotes` (honestidade ✓).
- **Sobrevivência (Phase 3):** MC multi-período com **erro-padrão Wald e IC95** (V6: fórmula exata, p̂≈0,5 em 3 SE), falhas condicionais pareadas, causas de falha.
- **Phase 11:** replay cronológico por iteração, caixa explícita, `statDisclosure`, notas de modelagem (V7: valores à mão conferidos).
- **Paridade cross-engine:** B-10 (daily vs lifecycle vs wrapper) — determinístico idêntico.

**Ressalvas (detalhadas na §4):** sem IC nos headline metrics do MC single-firm; sem diagnóstico estatístico de convergência multi-seed (o teste “convergence” é paridade daily↔lifecycle, não convergência estocástica); PnL diário Bernoulli estilizado (sem calibração, sem regime, sem nível de trade além do offset); parâmetros default (`winRate 58%`, `RR 0,75`) **não calibrados**; correlação = só o que o usuário escrever na matriz.

### 2.4 Domínio C — Alocação e otimização: **FORTE, CONDICIONADO À MATRIZ**

- **Phase 4:** enumeração exata inteira com restrições (orçamento, share por firma, firms distintas, sobrevivência mín., P(loss) máx., CVaR máx., custo de capital, aversão a risco × CVaR) + guarda `maxSearchNodes` (fail-closed). **V4: igual ao meu brute force independente.**
- **VaR/CVaR discretos:** quantil ponderado + massa fracionária de cauda — **V5 conferidos à mão** (VaR=CVaR=600 no cenário desenhado).
- **Phase 5:** capital externo pathwise (déficit de pico por cenário, VaR/CVaR de funding, prob. de shortfall).
- **Phase 6:** fronteira de Pareto 8 objetivos com tolerância, dominância conferida à mão (**V3**), sem score composto.
- **Phase 7/8:** otimização de payoff contratual por slot e grid exaustivo de hedge ratios, ambos com limite de busca que **recusa claim de otimalidade** ao estourar.
- **Phases 9/11:** simulação unificada e dependente de caminho com caixa explícito (nunca infere cash de payout).

**Condicionante:** todos avaliam cenários **fornecidos**. O default da UI é uma matriz ilustrativa de 3 cenários (0,52/0,28/0,14) com valores digitados — adequada como demo, **insuficiente como evidência de decisão**.

### 2.5 Domínio D — Capacidade de decisão (8 perguntas)

| # | Pergunta | Estado | Evidência / por quê |
|---|---|---|---|
| 1 | Melhor combinação de mesas (resultado econômico) | **Parcial** | Phase 4/6/7 respondem *sob a matriz fornecida*; sem calibração, a resposta é condicionada a premissas ilustrativas |
| 2 | Como distribuir capital entre firms | **Suportada** | Phase 4 exata + restrições (V4) |
| 3 | Probabilidade de sobreviver a todas as contas | **Suportada** (Phase 3 com SE/IC) / **Parcial** (Phase 11 KPI sem IC) | `portfolioSurvivalEngine`, `pathDependent…` |
| 4 | Efeito do cross-hedging na sobrevivência | **Suportada como análise de cenário** | Phases 6/8/9 — explicitamente simulação, não estratégia automática (constraint mantida) |
| 5 | O que acontece com deterioração de performance | **Parcial** | sweep de winRate só manual (1 valor por run); excursão adversa existe; sem regime/serial; sem sweep na UI |
| 6 | Qual regra contratual mais restringe economicamente | **Não suportada** | nenhum motor de atribuição/shadow-price de restrição existe (grep negativo) |
| 7 | Líquido esperado de payout após taxas/falhas/capital | **Parcial e misleading** | MC termina no **1º payout** (first-payout economics negativo por hedge); arbitrage cobre payouts subsequentes; os dois não são sintetizados (§4.1) |
| 8 | Qual alocação/estratégia é robusta em cenários adversos | **Parcial** | Pareto + dominância (Phases 6) respondem sob cenários dados; sem varredura sistemática de estresse nos parâmetros do MC |

## 3. Matriz de cobertura de capacidades (Entregável 3)

Objetivo original: *“motor quantitativo de apoio a decisão para avaliar, comparar, otimizar e gerenciar alocação de capital entre prop firms.”*

| Objetivo original | Suportado | Parcial | Não suportado |
|---|:---:|:---:|:---:|
| **Avaliar** contrato/regra de mesas | ✓ catálogo 49 + fail-closed + audit-data | | |
| **Avaliar** viabilidade econômica single-firm (F, break-even, cenários A/B) | ✓ arbitrage + golden B-08 | | |
| **Comparar** mesas entre si | | ✓ (F/ROI manual, Pareto sob cenários; sem ranking integrado) | |
| **Simular** jornada single-firm (sobrevivência, payout, stop) | ✓ MC + daily + lifecycle | | |
| **Simular** portfólio multi-firm com dependência | ✓ Phases 1/3/9/11 (matriz explícita) | | |
| **Otimizar** alocação de capital | ✓ Phase 4 exata | | |
| **Otimizar** contrato/hedge ratio | ✓ Phases 7/8 | | |
| **Gerenciar** capital externo (liquidez, shortfall) | ✓ Phase 5 | | |
| **Comparar** configurações de hedge sem score composto | ✓ Phase 6 Pareto | | |
| Responder as 8 perguntas de decisão (§2.5) | | 5 de 8 parciais | 1 (pergunta 6) |
| Incerteza estatística nos resultados | | ✓ Phase 3 (SE/IC); Phase 11/11 KPI e MC single-firm **sem IC** | |
| Resultado econômico esperado confiável | | | ✗ `expectedNet` anti-monotônico (§4.1) |
| Versionamento histórico de regras | | | ✗ snapshot único |
| Fonte/calibração dos cenários | | | ✗ default ilustrativo, sem proveniência |

## 4. Achados da validação quantitativa independente

Matriz executada em `/tmp/hval/validate.ts` (implementações próprias no script; motor importado só para comparação — repositório não modificado): **9/9 PASS**.

| # | Verificação | Resultado |
|---|---|---|
| V1 | Agregador MC: percentis R-7, populações, taxas — cálculo à mão | PASS |
| V2 | Piso static/trailing/locked — regra do contrato à mão | PASS |
| V3 | Pareto: fronteira {B,C}, A dominado — à mão | PASS |
| V4 | Alocação exata = brute force independente (units [2,0]) | PASS |
| V5 | VaR/CVaR 95% discretos com massa fracionária — à mão (600/600) | PASS |
| V6 | Sobrevivência: limites 0/1, p̂≈0,5 em 3 SE, Wald exato, IC95 | PASS |
| V7 | Phase 11 determinístico: 200 USD bruto, caixa 1000, matriz soma≠1 inválida | PASS |
| V8–V10 | Seed idêntico→idêntico; winRate ordena evalPass/payout%; convergência 1k↔5k (rel 11,4%) | PASS com achado |
| V11 | Matriz de cenário soma≠1 → erro (fail-closed) | PASS |
| V12 | Contrato sem campo crítico → `ContractIncompleteError` | PASS |

### 4.1 ACHADO CRÍTICO — `expectedNet` do MC é anti-monotônico na habilidade

Reproduzido (`/tmp/hval/diag.ts`, seed 424242, 3.000 runs, lucid-50k-flex, F=1,124):

| winRate | E[net] (pdl=true) | payout% | E[net] (pdl=false) |
|---|---|---|---|
| 30% | −1.160 | 21,6% | −1.007 |
| 58% | −2.191 | 43,8% | −2.159 |
| 80% | −3.231 | 62,0% | −3.136 |

**Mecanismo (por construção, não bug de PRNG):** (i) com proteção anti-loss-duplo ativa, todo run que para em stop termina com líquido **exatamente 0** (`avgStop=0` — hedge dimensionado para recuperar DD+taxas); (ii) o MC termina no **primeiro payout aprovado**, e o 1º payout é estruturalmente negativo (custo do hedge −F×meta + taxas > 1º saque — coerente com o arbitrage, cujo golden mostra `firstPayout −1.670` e `subsequent +1.800`); (iii) logo, mais habilidade ⇒ mais runs terminam em “1º payout negativo” ⇒ **E[net] cai**. A UI exibe esse número como “Resultado Econômico Esperado” (KPI + prompt de IA).

**Impacto de decisão:** um usuário lê “80% de win rate → esperado −$3.231” e conclui que competir pior. As taxas (`payoutSuccess`, `evalPass`) estão corretas e são monotônicas — a **métrica de destaque** é que precisa de semântica nova (roadmap Fase R1).

### 4.2 Demais achados quantitativos

1. **Hedge idealizado:** `avgStop=0` pressupõe execução perfeita do hedge, sem slippage/custo de spread — assumption não declarada no KPI (as `modelingNotes` do portfolio declaram; as do MC single-firm não).
2. **VaR truncado em 0** pode ficar abaixo do CVaR (convenção `max(0,·)`) — apresentação defensável, mas não documentada na UI.
3. **Sem IC no MC single-firm:** `payoutSuccessRatePct` sem intervalo (Phase 3 tem Wald; inconsistência de rigor entre módulos).
4. **Convergência:** só paridade cross-engine (B-10); estabilidade multi-seed do MC single-firm não é diagnosticada (meu check grosseiro: rel 11,4% entre 1k↔5k em `expectedNet` — aceitável para ordem de grandeza, inadequado para decisões finas).
5. **Defaults ilustrativos:** `winRate 58`, `RR 0,75`, matriz 0,52/0,28/0,14 — proveniência `user_assumed` na prática, sem banner de calibração nos módulos portfolio.
6. **Sem calibração empírica:** nada no repositório estima parâmetros a partir de séries históricas de P&L.

## 5. Inventário de lacunas (produto × quant × usabilidade × infra)

| Capacidade | Estado | Evidência | Melhoria necessária | Prioridade |
|---|---|---|---|---|
| `expectedNet` interpretável (1º payout vs vida inteira) | Parcial/misleading | §4.1 | R1: semântica + síntese com payouts subsequentes | **Crítica** |
| Incerteza estatística no MC single-firm | Parcial | V8 + §4.2.3 | R2: IC Wilson (taxas) + SE/IC em médias/percentis + multi-seed | **Alta** |
| Proveniência/calibração dos cenários de portfólio | Ilustrativo | `buildInitialScenarios` | R3: biblioteca com proveniência + import de série histórica + banner | **Alta** |
| Sweep de sensibilidade/robustez (D8) | Parcial | sem sweep na UI | R4: grid winRate×RR×sizing → superfície de resultado | **Alta** |
| Atribuição da restrição contratual mais custosa (D6) | **Ausente** | grep negativo | R5: shadow-price por relaxação (reuse Phase 7) | **Média** |
| Síntese de líquido esperado de vida inteira (D7) | Parcial | MC 1º payout + arbitrage separados | R6: composição taxas+assinaturas+capital+failures com disclosure | **Média** |
| IC no KPI de sobrevivência Phase 11 | Parcial | Phase 3 tem, Phase 11 não | reuso do Wald | **Média** |
| Versionamento histórico de regras | Ausente | `effectiveDate` único | snapshots por data de vigência | **Baixa** |
| PnL de trade com distribuição/calibração | Estilizado | Bernoulli diário | apenas com evidência de dados (não especular) | **Futura (pesquisa)** |
| Proteção de branch / Release / smoke IA | Pendente (G) | rulesets `[]` | manual/autorização — **não é trabalho quantitativo** | **Baixa (infra)** |

## 6. Riscos críticos

1. **R1 — Métrica de destaque enganosa** (§4.1): risco direto de má decisão + crédito do produto.
2. **R2 — Respostas de portfólio condicionadas a cenários sem fonte:** os números são corretos *para a matriz dada*; sem calibração, o usuário pode interpretar como forecast (as notas dizem que não é — mas o default convida ao erro).
3. **R3 — Maturidade inflada por contagem de testes:** 202 testes validam correção de implementação, não validade das premissas. Este assessment separa os dois.
4. **R4 — Infraestrutura pendente do G** (proteção, Release, assinatura de tag) segue aberta — mantida fora do roadmap quantitativo por ser barata e manual.
5. **R5 — Escopo:** manter cross-hedging como simulação; não transformar em estratégia automática; nada de live broker/dinheiro real.

## 7. Evidências

- GitHub: `gh pr view 19` (OPEN, `37a5fb7`, verify SUCCESS), `rulesets=[]`, `release list` vazio, tags rc.1/rc.2.
- Código: `src/utils/*.ts` (16 engines) + `src/utils/quant/*.ts` (12) + `src/data/propFirms2026.ts` (49 presets) + `PortfolioQuantModule` (4 abas/11 fases).
- Testes: 202/202 em 23 arquivos (runner `npm test`), goldens B-01/B-02/B-08/MC lucid congelados, inventário CI OK.
- Validação independente: `/tmp/hval/validate.ts` (9/9) e `/tmp/hval/diag.ts` (diagnóstico §4.1) — fora do repositório.
- Docs: `docs/phase-1..11`, `docs/audit/ciclo-{b..g}*`, `docs/audit/simulation-semantics-matrix.md`.

## 8. Conclusão e perguntas finais (§9 do prompt)

1. **O que faz hoje com confiança?** Modelar contratos de 49 mesas com fail-closed; simular jornadas single-firm e portfólios multi-firm com dependência explícita e seeds reproduzíveis; otimizar alocação/contrato/hedge exatamente sob cenários dados; quantificar sobrevivência com IC; expor premissas (disclosures/notas/banner).
2. **Que perguntas importantes não responde?** (a) qual regra mais restringe economicamente (D6 — inexistente); (b) líquido esperado de vida inteira confiável (D7 — sintetizado? não; 1º payout misleading); (c) respostas de portfólio sem calibração de cenário (D1/D2 condicionais); (d) robustez sistemática a deterioração (D5/D8 sem sweep).
3. **Capacidades que exigem validação matemática adicional:** `expectedNet`/semântica de jornada (R1), IC do MC single-firm, estabilidade multi-seed, VaR truncado, hedge idealizado (slippage), calibração dos defaults.
4. **Cinco melhorias mais importantes:** R1 semântica do resultado econômico; R2 incerteza estatística; R3 proveniência/calibração de cenários; R4 sweep de robustez; R5 atribuição de restrições (D6).
5. **Próxima fase de desenvolvimento:** **R1 — Semântica e síntese do resultado econômico do MC** (roadmap), porque corrige a métrica que hoje pode induzir a decisão errada e é pré-requisito de confiança para tudo o mais.
6. **Arquitetura apropriada?** Sim — facada fachada, engines puros testáveis, separação cenário×contrato×caixa, fail-closed. A arquitetura não é o gargalo; **calibração e síntese de resposta** são.
7. **Quão longe de um decision-support genuinamente útil?** Motor e infraestrutura: **perto** (1–2 fases do plano R1–R3). Utilidade de decisão defensável em produção: **depende de R1–R3** — hoje é uma ferramenta de *análise condicionada a premissas* (boa, honesta, testada), ainda não de *recomendação calibrada*. Estimativa: 3 fases quantitativas (R1–R3) para responder às 8 perguntas com rótulo “decision-grade”; mais 2 (R4–R6) para cobertura completa.

**Recomendação final:** priorizar **R1 → R2 → R3** (valor quantitativo direto), mantendo R4–R6 atrás delas e a infraestrutura pendente do G como tarefas manuais baratas. Não criar fases de infraestrutura nova sem valor de decisão.
