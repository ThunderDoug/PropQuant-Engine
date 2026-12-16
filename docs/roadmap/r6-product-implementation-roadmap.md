# R6 · Product Implementation Roadmap

> Ciclo R6 — evidência vira funcionalidade. Este roadmap consolida: o que entrou em produção
> agora, a especificação pronta para implementação (Workstream F), a melhoria de usabilidade
> (§8) e a fila do que vem depois (sem iniciar R7).

## 1 · Entregue neste ciclo (utilizável hoje)

| Capabilidade | Onde | Estado |
|---|---|---|
| Importar CSV/JSON de contas funded e validar (10 famílias de regras, 4 statuses) | seção **Dados** | ✅ |
| Relatório de qualidade + fingerprint SHA-256 + alerta de sobrevivência | seção Dados | ✅ |
| Classificação de evidência da fonte (5 classes; sintético bloqueado) | seção Dados | ✅ |
| Estatísticas: frequências, IC95 Wilson, estratos firmante/plano, bootstrap por conta (DEFF, n efetivo), estabilidade 12 meses | seção Dados | ✅ |
| **Gate de calibração** de 9 checagens (bloqueia; nunca altera produção) | seção Dados | ✅ |
| Evidência em cenários salvos (opções MC + saídas + status de calibração + datasetRef) com migração legado | Mesas & Histórico | ✅ |
| Selo de evidência por cenário (ilustrativo NUNCA verde) | Mesas & Histórico | ✅ |
| Paridade de custo MC ↔ daily (gate espelhado, total ecoado, reconciliação exata) | Monte Carlo + Simulador Diário | ✅ |
| Banner "resultados condicionais" + grade de sensibilidade E×fundedWR (80…99) | Monte Carlo | ✅ |
| Controle único de custo/dia (App) — UI não pode divergir do engine | App | ✅ |

**Testes novos:** 22 (4 arquivos `tests/r6*.test.ts`) → bateria **275/275**; inventário 31;
tsc 0; build OK; audits data/viability/provenance OK; CI verde no push do ciclo.

## 2 · Workstream F — Especificação pronta para implementação (SEM parâmetros numéricos)

### 2.1 Dependência entre contas — por que `0,52 / 0,28 / 0,14` NÃO é correlação

Esses números são o **vetor de probabilabilidade de estados mutuamente exclusivos**
(`outcomeType` soma 1 no `jointScenarioEngine`) — uma distribuição categórica, não medida de
co-movimento. Correlação empírica exige **pares de retornos diários sincronizados entre contas**
e o motor atual não modela dependência cruzada (`sim.crossAccountCorrelation` = `missing` no
registro). **Nunca substituir por coeficientes inventados.**

### 2.2 Estrutura de dados necessária (contrato de coleta)

Painel longo `account-day` (mesmo schema R6) com **coluna adicional `traderClusterId`**
(pseudônimo do trader dono das contas) + `strategyTag` opcional:

| Necessidade | Como estimar | Mínimo |
|---|---|---|
| Correlação cross-account | corr(Pearson/Spearman) dos `dailyNetPnlUsd` pareados no mesmo dia, por par de contas do mesmo `traderClusterId` | ≥2 contas/cluster, ≥60 dias sobrepostos |
| Dependência no tempo | janelas móveis 30/60d da correlação; teste de estabilidade | ≥12 meses |
| Regime adverso | co-exceedance: P(ambas no percentil 5% negativo no mesmo dia); janela contém ≥1 evento de stress documentado | ≥1 evento + janela pré/pós |
| Cauda | cópula/estatística de cauda empírica (ex.: quantil 1% da soma vs soma dos quantis) | n efetivo ≥ 315 pareados |
| Exposição compartilhada | distribuição de contas por `traderClusterId` (fator comum = mesma ordem) | mapeamento conta→trader |

Saída obrigatória: matriz de correlação **com IC (bootstrap por dia/bloco) + n + período** —
nunca ponto único. Literatura (0,01–0,25 variável, caudas em stress) só como PRIOR de
sensibilidade, não como valor calibrado.

### 2.3 Reset e tentativas repetidas — transições

**Estados:** `evaluation` → {`eval_failed`, `funded`} ; `funded` → {`breach_hard`, `payout_active`,
`terminated`} ; qualquer falha → {`reset_purchased`, `replacement_purchased`, `quit`}.

**Fluxos de caixa:** `evaluationFee`, `resetFee`, `replacementFee`, `activationFee`,
`payouts`, `refund`, `custo de capital parado`.

**Transições determinadas POR CONTRATO (não exigem dado estatístico)** — com URL oficial
FXIFY Futures (2026-09-28 / 2025-11-11):
- Flex eval → reset **permitido** por taxa $89/$149/$209 (por tamanho);
- Flex funded → **SEM reset**; hard breach ⇒ desativação;
- Direct → sem reset ⇒ recompra de conta;
- Expert/Sim Live funded → **não pode ser resetado** (help 10236063).

**Transições que EXIGEM dado empírico (bloqueadas — sem número sem evidência):**
probabilidade de breach, taxa de recompra/reset (após 1º breach), probabilidade de
retorno após replacement, P(payout) condicional. O `reset` do preset segue `missing` no
registro — **nenhuma probabilidade/custo de reset arbitrário foi implementado** (R5 §8).

### 2.4 Quando implementar (pré-requisitos)

1. Painel com `traderClusterId` validado pelo Workstream A.
2. Estimativas com IC + n efetivo (funções B já prontas).
3. Autorização explícita + testes independentes (nunca automático).

## 3 · Usabilidade e suporte à decisão (§8 — entregue)

- **Banner condicional** (`data-testid="mc-conditional-banner"`): declara fundedWinRate
  ilustrativo, custo/dia como cenário, modo da jornada e "não é previsão/recomendação".
- **Grade de sensibilidade** (botão): E para p ∈ {80, 85, 90, 92, 95, 99} com marcação
  "◀ atual" — torna visível o U-shape (R4/R5) sem executar 6 runs a cada render.
- **KPIs preservados:** E + IC95, P(perda), P(payout), P(breach), outlay P95/médio,
  custo/dia — distinção R1 lifecycle × 1º payout mantêda no texto do MC.
- **Dataset:** banner de gate bloqueado + n bruto vs efetivo + selo da fonte.
- Nenhuma métrica virou recomendação incondicional.

## 4 · Fila após R6 (NÃO iniciado — R7 fora de escopo)

1. Verificação campo-a-campo T1 nas URLs FXIFY (rungs 70–100; `/programs/standard`; plano
   Expert 2026.11) — match exato ou preservar lacuna.
2. Intake do primeiro dataset real (usuário/PropSim com n) → rodar gate → só então considerar
   calibração por plano (autorização explícita).
3. Alinhar F do daily ao clamp do MC (divergência fixada em teste T6) — exige ciclo autorizado.
4. Export do relatório de issues do dataset (CSV/JSON).
5. Workstream F: implementar coleta `traderClusterId` + estimativas quando o painel existir.
6. Beta-binomial intra-firmante (plano R5 §1.10) quando houver amostras pequenas reais.

## 5 · Restrições cumpridas

PR #19 não mergeado · sem tags/release · sem brokers/trades live · **92% intacto** · nenhum
status promovido · nenhum dataset sintético apresentado como evidência · goldens R1–R5
preservados (253 originais + 22 novos) · R7 não iniciado.
