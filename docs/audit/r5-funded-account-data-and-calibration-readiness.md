# R5 · Dados de Contas Funded & Prontidão de Calibração

> **Objetivo:** tornar o engine mais defensável, não os resultados mais atrativos.
> **Estado global:** NENHUM parâmetro calibrado ou alterado; 92% permanece `unverified`
> ilustrativo; bateria **253/253** intacta; nenhum código alterado nesta rodada.
> **Data:** 2026-12-10 · Entregáveis: este relatório + `r5-data-source-register.md` +
> `r5-calibration-methodology.md` + `r5-evidence-gap-backlog.md`.

## §1 · Descoberta obrigatória (antes de qualquer edição)

- **Documentação interna Obsidian (`Documentacao_Obsidian`):** AUSENTE no workspace
  (`ls`/`find` sem resultado) — limitação declarada; nenhum conteúdo foi presumido ou fabricado.
- **Repositório:** relatórios R1–R4 todos presentes em `docs/audit/` e lidos; R4 = âncora
  (bounding 85–96% / trade 50–63%; U-shape; bandas de custo; backlog 38/759; FXIFY conflito).
  Nota de incidente: workspace foi re-clonado durante a sessão (HEAD voltou ao base `6b1e093`);
  recuperado via `git reset --mixed FETCH_HEAD` → HEAD `a9c6980`, árvore 0 diffs, `npm ci`,
  **253/253**, tsc 0.
- **PR #19:** OPEN, head `a9c6980`, MERGEABLE, 0 reviews, CI verde — **não mergeado** (restrição).
- **Tags:** `rc.1`/`rc.2` existentes intactas; nada criado.
- **Estado prévio do dado:** registro proveniência `r4-2026-12-10`; audit-provenance registra
  1.180 campos (1.009/130/41), 38/49 presets sem URL, 759 verified sem fonte.
- **Nenhuma mudança de código** foi feita antes deste relatório (regra §10).

## §2 · Aquisição de dados (resumo — registro completo no anexo)

Registro detalhado (URL, dono, metodologia, período, n, status, sobrevivência, independência,
custos, payouts/reset, limitações, classificação) em **`r5-data-source-register.md`**.

Veredito de §2: **fonte Cat 1 de desempenho de contas funded = NENHUMA hoje.**
- Oficial e utilizável para REGRAS: FXIFY help center + flex payout policy (3 URLs, 2026-05-06 /
  2025-11-11 / 2026-09-28) → vão para o backlog §7, sem promoção automática.
- Oficial e AGREGADO (nunca p diário): Topstep 2025 (16,8% / 51,8% / 33,3% / 0,71% — sem n).
- Cat 2 a rastrear: PropSim Index semanal (win rate 71,5% vs 46,1% — **n de firmas/contas não
  publicado**; definição de win rate ambígua); datasets abertos de REGRAS (PropFirmVS/Zenodo,
  PropLumio) — corroborativos, sem desempenho.
- Cat 3 descartados como evidência de p: reviews (1 trader/12 contas/1.797 trades), agregados de
  payout, HuggingFace self-reported.
- Acadêmico: séries diárias EXISTEM (TSE Taiwan 1992–2006, 450k day traders) mas população
  ≠ prop funded — vale como método, não como valor.
- Usuário: nenhum dado fornecido.

## §3 · Estimand correto (o que o motor atual representa)

Código lido diretamente (`src/utils/quant/monteCarlo.ts`):

- `fundedWinRate = clamp(50, 99, options.fundedWinRatePct ?? 92) / 100` (L389).
- `evalWinRate = clamp(5, 95, options.winRatePct ?? 58) / 100` (L342).
- `isWin = rand() < (isFunded101Day ? fundedWinRate : evalWinRate)` (L529) com
  `isFunded101Day = isFunded && funded101Enabled` e `funded101Enabled ?? true` (L383) — no
  default, **todos os dias funded usam `fundedWinRate`**.
- Resultado do dia: `mesaPnl = isWin ? +tpUsd : −min(slUsd, remainingToFloor)` — **binário**.

**Estimand preciso:** `fundedWinRatePct` = **probabilidade de o dia funded fechar batendo a
barreira de TP (alvo do dia, default `fundedShortTarget` US$150 no regime 101) antes do stop**
(−min(stop, piso restante)) — um Bernoulli de barreira TP/SL por dia, **i.i.d.** (1 `rand()` por
dia, sem memória), com custo de execução NÃO embutido no dia (entra como débito separado).

**Candidatas do §3 contrastadas com o que o motor NÃO representa:**
1. *Dia lucrativo* (net diário > 0): **não é** o estimand — o modelo não tem estado "dia negativo
   sem bater stop"; todo dia é +TP ou −SL.
2. *Net após custos*: custo é aditivo diário separado, não altera o `isWin`.
3. *Limiar de lucro* (ex.: winning-day $150 da regra FXIFY): o TP default coincide em valor com
   thresholds de winning day, mas sem validação de que o alvo do plano = barreira modelada.
4. *Sobrevivência sem breach*: derivada do processo (stop no piso), não o parâmetro.
5. *Payout eventual*: derivada (eligibility + splits), não o parâmetro.

**Limitações documentadas (sem mudar produção):** o Bernoulli diário não captura (a) dias sem
trade, (b) perdas parciais menores que o stop, (c) dependência serial/regimes, (d) variância
intra-dia, (e) interação custo×caminho; clamp 50–99 **impede representar p<50%** se evidência
algum dia mostrar; eval e funded são estruturas distintas e assim permanecem.

## §4 · Metodologia de calibração

Plano completo em **`r5-calibration-methodology.md`** (firmante/plano específicos, IC Wilson +
cluster-bootstrap, n mínimo, período ≥12m, coorte com falhos, viés de sobrevivência, estabilidade
temporal, dependência diária, pooling hierárquico só intra-firmante, proibição de equilibrar
eval↔funded). **Nada executado.**

## §5 · Tentativa de validação do 92% sem mudá-lo

### 5.1 Âncoras R4 preservadas
Bounding: leitura por-trade (FundedNext 50–63% + R:R 1,49 a 2–4 trades/dia) ⇒ p_dia
**0,44–0,69**; leitura iid-dia (82,1/67,4% ≥1 semana perdida) ⇒ **0,85–0,96**. As duas lenses
não se identificam ⇒ **92% não é identificável**; preservado `unverified` com nota
`r4-2026-12-10`.

### 5.2 Observações que distinguem iid-dia × por-trade (especificação)
(i) série de **net diário por conta** vs registros de trades; (ii) dispersão observada vs
Bernoulli-implied σ²=p(1−p)·TP²; (iii) autocorrelação/runs dos sinais diários; (iv) comprimento de
streaks vs geométrica; (v) P(dia net>0) medido ≠ P(barreira TP) — se o dataset só tiver
per-trade, reagregar ao dia ANTES de qualquer estimativa; sem série diária, a identificação falha
(exatamente o estado atual).

### 5.3 Dataset mínimo e precisão (calculado 2026-12-10)
Painel conta-dia com fase/plano/net/alvo/stop/status — contrato completo no anexo §3.
n (p=0,92, IC95): **±5pp → 114** conta-dias (171 com DEFF 1,5; 228 com DEFF 2,0);
**±3pp → 315** (473/630); 92% vs 85% com 80% de poder → **325 por plano**; 6 planos × ±3pp ×
DEFF 1,5 ≈ **2.835 conta-dias**. Período ≥12 meses, coorte completa (falhos inclusos).

### 5.4 Default global × por-plano × outra representação
Evidência de variação entre firmantes já existe em payout agregado (28,5–45% lucid vs 33,3%
Topstep oficiais vs 45% FPFX) — **a favor de calibração por-plano quando houver dado**. Enquanto
isso: default global 92 mantido como ILUSTRATIVO (único valor sem viés de seleção de plano);
representação alternativa (barreira vs dia lucrativo) só muda com nova autorização de estimand.

### 5.5 Implicações do U-shape (90–92)
Grade R4 (reproduzida com pins exatos): E = −1874,45 / −2380,47 / −2665,42 / **−2705,36** /
−2101,39 / −1040,68 para p = 80/85/90/**92**/95/99 → **o default senta no pior canto de E**.
Implicações: (a) qualquer conclusão de E deve ser reportada em GRADE, nunca no ponto 92;
(b) "pior caso" não é monotônico em p — otimismo/pessimismo não se ordena por p;
(c) se evidência futura derrubar p para 85–90, E PIORA — calibração pode piorar resultados
(honestidade exige aceitar isso exatamente como a regra R5 prevê).

### 5.6 Conclusões robustas em p plausíveis (experimentos novos, seed 424242, N=1000)

| Conclusão | p=80 | p=85 | p=90 | p=92 | p=95 | p=99 | Veredito |
|---|---|---|---|---|---|---|---|
| E < 0 | −1874 | −2380 | −2665 | −2705 | −2101 | −1041 | **robusta (6/6)** |
| P(net<0) > 50% | 59,0 | 59,2 | 57,7 | 59,8 | 54,7 | 58,5 | **robusta (6/6)** |
| wr→E: E(wr30) > E(wr80) | Δ −1950 | — | — | Δ −2549 | — | Δ −1026 | **robusta (3/3 p; e 3/3 custos em R4)** |
| Custo reduz E (Δ<0) | estrutural | | | −44/−332/−664 | | | **robusta** |
| Desligar hedge melhora E | — | **NÃO (−394)** | — | +1145 | — | +1959 | **CONDICIONAL a p≳90** |
| P(payout) | 14,1 | 25,5 | 38,8 | 45,4 | 49,0 | 58,2 | não-robusta (função de p) |
| Horizonte (dias) | 8,8 | 12,5 | 18,4 | 22,1 | 24,5 | 29,5 | não-robusta |
| P(breach) | 99,2 | 94,7 | 80,6 | 69,3 | 57,5 | 42,0 | não-robusta |

Correções de harness registradas: pins R4 reproduzidos EXATOS (wr30 c15 = −1333,20; wr80 c15 =
−4152,74; base = −2705,36; hedgeOFF Δ = +1144,78; U-shape 6/6). Achado novo: **superioridade de
hedgeOFF REVERTE em p=85** — a recomendação R4 é condicional, não universal.

### 5.7 Veredito §5
**Não existe dado adequado hoje ⇒ calibração do 92% é declarada IMPOSSÍVEL nesta rodada**; o
parâmetro permanece `unverified` ilustrativo com bounding R4; plano de aquisição em
`r5-calibration-methodology.md`. Nenhum valor foi afinado.

## §6 · Custos de execução & hedge dinâmico (revisão, sem mudar o estimand R1)

### 6.1 Consistência entre modos (experimentos novos)

| Modo | c=0 | c=15 | ΔE | Eventos (neg/payout/breach/horiz) |
|---|---|---|---|---|
| lifecycle (R4) | −2705,36 | −3037,30 | **−331,94 = −15×22,13d** | idênticos |
| first_payout | −2545,69 | −2659,98 | **−114,29 ≈ −15×7,62d** | idênticos (55,9/42,1/57,2/7,6) |
| per_run (N=500) | −2417,76 | −2706,03 | −288,27 (<0) | idênticos |
| fee_only | inerte (643,71 ≡ em R4) | — | 0 | — |
| eval_always | inerte (gate `&& !isFeeOnly` + fase) | — | 0 | — |
| **módulo daily** | **SEM opção de custo** (`executionCostPerDayUsd` inexistente em `daily.ts`) | — | — | **gap documentado** |

### 6.2 O F auto-financia o custo? — **NÃO (correção à formulação R4)**
Instrumentação temporária (revertida; 0 diffs): com custo 0 vs 15, **`maxF` idêntico = 44,96** e
taxas de evento idênticas. ΔE = −custo×dias **exato** (−114,29 vs −114,30) ⇒ **zero offset**: o
custo é 100% suportado pela conta (`brokerCum` menor → `outlay` maior). O que R4 observou
("eventos constantes") decorre de **ausência de feedback do custo no caminho** (mesa/piso não
dependem do custo; `realizedBrokerPnl = max(brokerCum,0)` é 0 na prática), não de auto-financiamento.
`brokerCum > 0` em apenas **89/4100 ≈ 2,2% das observações de dia** — por isso o F reage (ou não)
praticamente nada ao custo.

### 6.3 Exposição de hedge / capital escondido
- **Exposição adicional de hedge: NENHUMA mensurável** (F idêntico; evento idêntico em todos os
  modos). Não há re-alavancagem oculta via custo.
- **Capital:** `avgMaxBrokerOutlay` sobe ≈ custo×dias (first_payout 3061→3160; lifecycle base
  4075→4375 c/15) — é exigência de capital VISÍVEL em outlay, não alavancagem escondida nos
  headline metrics: `E` já sai líquido; payout/breach não se movem (coverage nunca muda de
  binding nos testes).
- **Componentes:** a banda única USD/dia **não separa** spread / slippage / comissão / impacto /
  funding — requisito de separação imposto ao dataset (anexo §3) e à calibração futura; enquanto
  não houver componente mensurado, as bandas 0/2/15/30 são **cenários rotulados**, nunca
  "observado".

### 6.4 Métricas reportadas por cenário (nível R1 intacto — nada foi alterado)

| p funded | E líquido (c=0) | Exposição adicional | Outlay | P(perda) | P(payout) | P(breach) |
|---|---|---|---|---|---|---|
| 80 | −1874,45 | 0 | 2960 | 59,0% | 14,1% | 99,2% |
| 85 | −2380,47 | 0 | 3402 | 59,2% | 25,5% | 94,7% |
| 90 | −2665,42 | 0 | 3803 | 57,7% | 38,8% | 80,6% |
| 92 | −2705,36 | 0 | 4075 | 59,8% | 45,4% | 69,3% |
| 95 | −2101,39 | 0 | 3808 | 54,7% | 49,0% | 57,5% |
| 99 | −1040,68 | 0 | 4040 | 58,5% | 58,2% | 42,0% |

(custo 15 ⇒ E −332 e outlay +300 no p=92; exposição permanece 0.)

## §7 · Backlog contratual
Executivo em **`r5-evidence-gap-backlog.md` §1**: 38 presets / 759 fields intactos; priorização
T1 (presets em teste + campos do caminho crítico) → T2 (11 já com URLs) → T3 (demais, com datasets
abertos só como corroboração). **4 URLs oficiais FXIFY localizadas em 2026-12-10** (help center
2-phase 2026-05-06; add-ons futures 2025-11-11; flex payout policy 2026-09-28; + review
TradersPost secundário) com escopo mapeado por preset; **conflito escada 60→100 × add-on split
90→100 registrado como aberto** (conceitos distintos: % saque vs profit split); **0 campos
promovidos** (falta match campo-a-campo). Datasets abertos (PropFirmVS Zenodo, PropLumio)
registrados como Cat 2.

## §8 · Dependência entre contas + reset
Executivo em **`r5-evidence-gap-backlog.md` §2**: (a) **0,52/0,28/0,14 é vetor de estados mutuamente
exclusivos (soma 1), não correlação** — correlação exige pares diários sincronizados;
`sim.crossAccountCorrelation` segue `missing`; literatura (0,01–0,25 variável no tempo, caudas em
stress) só como prior, nunca valor calibrado. (b) Dados necessários: painel pareado conta-dia,
co-exceedance em stress, janelas móveis, identidade trader↔contas. (c) Reset: estados de vida
{ativo, falhou_eval, breach_funded, pago} × {reset_comprado, nova_tentativa, terminado} e fluxos
{resetFee, novo eval fee, refund, payouts} definidos como ESPECIFICAÇÃO — **nenhuma probabilidade
ou custo de reset arbitrário atribuído** (83,8% do PropSim = Cat 2 sem n/plano, insuficiente).

## §9 · Qualidade de evidência dos cenários salvos
Análise e plano em **`r5-evidence-gap-backlog.md` §3**. Hoje: `SavedSimulation` preserva
`contractVersion` + `evidenceSnapshot` (status/URL/data, R3) + `unverifiedWarningCount` + inputs;
**não** preserva opções/resumo do MC, status de calibração dos parâmetros estocásticos nem
datasetRef/IC/período (não existem). Plano F1 (mcContext + keyOutputs + calibrationSnapshot) →
F2 (selo "ilustrativo") → F3 (datasetRef gate) — implementação futura só com testes independentes.

## §10 · Regras (conformidade verificada)

| Regra | Estado |
|---|---|
| Dado credível → validar independente | plano definido; nenhum dado qualificado chegou |
| Incompleto → plano de aquisição | ✅ doc3 + backlog T1–T3 |
| Indisponível → manter ilustrativo | ✅ 92% intacto `unverified` |
| Nunca afinar p p/ melhorar E | ✅ zero valores alterados |
| Nunca `calibrated` sem evidência reprodutível | ✅ nenhuma promoção (nem com URLs FXIFY) |
| Preservar R1–R4 e goldens | ✅ 253/253; pins R4 reproduzidos exatos |
| Não mudar estimand / Bernoulli silenciosamente | ✅ apenas DOCUMENTADOS (§3) |
| Sem datasets sintéticos disfarçados | ✅ nenhum dado sintético apresentado como observado |

## §11 · Entregáveis

1. `docs/audit/r5-funded-account-data-and-calibration-readiness.md` (este)
2. `docs/audit/r5-data-source-register.md`
3. `docs/audit/r5-calibration-methodology.md`
4. `docs/audit/r5-evidence-gap-backlog.md`

**Implementação de código nesta rodada: NENHUMA** (evidence-gated: gaps de §9 registrados como
plano; nenhuma mudança de código sem evidência + testes independentes). Bateria inalterada:
**253/253**, tsc 0, inventário 27.

## §12 · Avaliação final

1. **92% defensível?** Como **calibração: NÃO** (bounds R4 não identificam; Cat 1 vazia). Como
   **default ilustrativo com bounding, clamp declarado e status `unverified`: SIM** — a
   defensibilidade vem da transparência, não do valor.
2. **Dataset exato usado:** NENHUM. Registro completo em `r5-data-source-register.md`
   (Topstep agregado; PropSim sem n; FXIFY só regras; acadêmico população errada; usuário: nada).
3. **Calibração por firmante/plano:** NÃO executada — metodologia e n pronto (doc3); exigiria
   painel conta-dia por plano.
4. **n e período exigidos:** 114/315/707 conta-dias (±5/3/2pp; DEFF 1,5–2×); 325 por plano para
   92×85; ≥12 meses; coorte completa com falhos.
5. **Capital escondido no hedge:** NÃO — F idêntico (44,96 ≡), eventos idênticos, ΔE exato =
   −custo×dias, outlay +≈custo×dias (visível), `brokerCum>0` em só 2,2% dos dias.
6. **Gaps resolvidos:** parcialmente — priorização T1–T3 criada; 4 URLs oficiais FXIFY
   localizadas (conflito registrado, 0 promoções); **38/759 permanecem** (lacuna preservada);
   Obsidian ausente (limitação declarada).
7. **Correlação entre contas estimável?** NÃO hoje (0,52/0,28/0,14 = vetor de estados, não
   correlação); requisitos de dados especificados (backlog §2).
8. **Reset modelável?** NÃO (sem probabilidade/custo observáveis); estados e fluxos
   especificados sem número arbitrário.
9. **Conclusões suportadas vs condicionais:** suportadas em toda a grade: E<0, P(perda)>50%,
   sinal wr→E (E30>E80), custo<0. Condicionais: hedgeOFF (só p≳90 — **reverte em 85**),
   P(payout)/horizonte/P(breach) (forte função de p), localização do U-shape. Tudo mais é
   análise de cenário condicional, não forecast.
10. **Roadmap R6 (priorizado; NÃO iniciado):**
    1. Execução do plano T1 (verificação campo-a-campo nas URLs FXIFY + demais Tier 1) — evidência
       já localizada, trabalho de match.
    2. Intake de dado do usuário + inquiry PropSim (exigir n e definição de win rate) — destrava
       §5.
    3. `SavedSimulation` F1/F2 (snapshot mcContext/keyOutputs/calibrationSnapshot) — gap provado
       em §9, implementação com testes independentes.
    4. Paridade de custo no módulo daily (gap provado em §6.1) — exigir autorização + testes.
    5. Design de coleta de dependência cross-conta (backlog §2) e de estados de reset (§2.3) —
       sem números até dado chegar.
    6. Reavaliação da grade U-shape quando qualquer estimativa por plano existir.

**Nenhuma restrição violada:** PR #19 não mergeado; nenhuma tag/release; nenhum broker/trade
live; nenhum parâmetro alterado; R6 não iniciado; testes não inflados (253 inalterados).
