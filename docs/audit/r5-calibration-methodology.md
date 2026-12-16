# R5 · Metodologia de Calibração (plano — nenhuma calibração executada)

> **Estado:** PLANO. Nenhum parâmetro foi calibrado ou alterado (regra R5: sem evidência, sem
> mudança). Este documento define COMO calibrar quando — e somente quando — existir dado adequado
> (`r5-data-source-register.md` §Cat 1/2 qualificado).

## 1 · Escopo e princípios (§4)

1. **Especificidade firmante × plano × estratégia:** calibração é POR FIRMANTE E PLANO (mesmo
   firmante pode ter regras distintas por plano; mesmo plano pode ter regiões de mercado
   distintas). **Proibido generalizar entre firmantes** — pooling cross-firm de `fundedWinRate` só
   existe hoje como default global ILUSTRATIVO (92%), que permanece até evidência.
2. **Nunca equilibrar avaliação com funded:** os regimes são distintos (custos de entrada, alvos,
   alavancagem psicológica, regras de saque). `winRatePct` (eval, default 58) e `fundedWinRatePct`
   (funded, default 92) são parâmetros SEPARADOS e assim permanecem; dado de avaliação não
   substitui dado funded, e vice-versa.
3. **IC e créditos (credibility interval):** toda estimativa sai com IC de Wilson (binomial) ou
   bootstrap por conta (cluster bootstrap — a unidade de reamostragem é a CONTA, não o dia, para
   não superestimar n). Créditos de evidência: primária oficial > dataset aberto com metodologia >
   agregado de plataforma > review/marketing (nunca). Status segue o crédito: só primária ou
   dataset auditável justifica `verified`/futuro `calibrated`.
4. **Tamanho amostral (calculado em 2026-12-10, p=0,92, IC95):**

   | Precisão | n (conta-dias, iid) | × DEFF 1,5 (cluster conta) | × DEFF 2,0 |
   |---|---|---|---|
   | ±5 pp | **114** | 171 | 228 |
   | ±3 pp | **315** | 473 | 630 |
   | ±2 pp | **707** | — | — |
   | Diferença 92% vs 85% (80% poder) | **325 por plano** | 488 | 650 |

   Plano completo (6 planos × ±3pp × DEFF 1,5) ≈ **2.835 conta-dias**. Nota: n real precisa ser
   MAIOR se houver dependência diária (ver §6) — o DEFF empírico substitui o 1,5/2,0 assumido.
5. **Período mínimo:** ≥ 12 meses corridos por plano (ciclo completo de regimes) + janela que
   contenha ao menos 1 episódio de stress documentado; snapshots semanais tipo PropSim valem como
   monitor, não como calibração única.
6. **Inativos/falhos (sobrevivência):** a amostra é TODA a coorte de contas ABERTAS no período
   (inclui breach/falha/inatividade), nunca só quem recebeu payout. Padrão Topstep (divulga
   iniciados vs concluídos) é o formato mínimo aceitável de transparência. Excluir falhos = viés
   de sobrevivência proibido.
7. **Viés de seleção/estatística:** contas de marketing/testemunho descartadas; multiplicity
   (testar vários planos) corrigida (Holm) ou reportada; "p-hacking" de regime proibido — pré
   -registre janela e métrica antes de olhar resultado.
8. **Estabilidade temporal/regimes:** estimar em janelas móveis (30/60/120 dias); teste de
   estacionariedade (CUSUM/Chow) — se não estacionário, reportar por regime, nunca um número só.
9. **Dependência diária:** antes de qualquer IC iid, testar: autocorrelação de sinais (lag 1–5),
   runs test, dispersão vs variância Bernoulli-implied (σ² = p(1−p)·TP²). Dependência detectada ⇒
   SE cluster-robust por conta + block bootstrap; Bernoulli iid do motor fica DOCUMENTADO como
   simplificação (mudança de estimand exigiria novo ciclo autorizado).
10. **Pooling hierárquico (só quando amostra pequena):** beta-binomial com efeitos aleatórios de
    plano DENTRO do mesmo firmante (partial pooling) — nunca entre firmantes; o prior é fraco
    (Beta(1,1) ou empírico de mesma firma) e sempre reportar sensibilidade prior.

## 2 · Protocolo passo a passo (quando o dataset chegar)

1. **Qualificação do dataset** (checklist): outcomes DIÁRIOS por conta; fase identificada
   (eval/funded); plano/firmante; período; n de contas/dias/trades; inclui falhos?; custos
   expostos?; método de coleta declarado; independente do firmante? → reprova = volta ao backlog.
2. **Definir o estimand ANTES de estimar** (ver §3 do relatório principal): para o motor atual,
   `p = P(dia funded fecha no TP barreira antes do stop)` com TP/stop do plano — o dataset precisa
   permitir reconstruir essa barreira (daily net + alvo/dia + stop), não apenas "dia lucrativo".
3. **Estimar por plano:** p̂, IC95 Wilson, n, período; testes de dependência (§1.9); estabilidade
   (§1.8); comparação entre planos (Holm).
4. **Bateria de validação independente (padrão R4):** script separado do motor, pins numéricos,
   CI reamostrado; direção (sign) dos efeitos (wr→E, custo, hedge) re-verificados.
5. **Decisão de implementação (evidence-gated):**
   - Dado qualificado + estável + IC útil → propor mudança de `fundedWinRatePct` POR PLANO com
     autorização explícita + teste de regressão novo (nunca tocar goldens R1–R3 sem ciclo novo).
   - Dado incompleto → plano de aquisição (backlog) + manter 92 ilustrativo.
   - Dado indisponível → manter ilustrativo e declarar calibração impossível (estado ATUAL).
6. **Proibições permanentes (§10):** nunca afinar p para melhorar E; nunca `calibrated` sem
   evidência reprodutível; nunca dataset sintético disfarçado de observado; nunca mudar Bernoulli
   silenciosamente; nunca mudar o estimand R1.

## 3 · Especificação do dataset mínimo (contrato de aquisição)

**Formato:** painel `account-day` (uma linha = conta × dia):

| Campo | Obrigatório | Notas |
|---|---|---|
| firm_id / plan_id | ✅ | mapeável aos presets |
| account_pseudonym | ✅ | permite cluster por conta |
| date | ✅ | dia de sessão |
| phase | ✅ | eval_f1 / eval_f2 / funded |
| daily_net_usd | ✅ | líquido de custos se possível; se gross, documentar |
| daily_trades / per-trade opcional | ⬜ | per-trade permite reagregar no dia e testar lens por-trade |
| daily_target_usd / stop_usd (ou regra equivalente) | ✅ para o estimand barreira | reconstruir TP/SL do dia |
| equity, dd_floor, dd_rule | ⬜ | para estado de risco |
| outcome_status | ✅ | active / breached / payout_requested / payout_paid / inativo |
| payout_amount / reset_fee | ⬜ | fluxos de caixa §8 |
| costs (spread/comissão/impacto/funding) | ⬜ | separação exigida por §6 do relatório |

**Regras:** incluir TODAS as contas abertas (falhas inclusas); período ≥ 12 meses; n mínimo por
plano = tabela §1.4; versão e data de extração fixadas (`datasetRef`); acesso reproducível
(arquivo ou API versionada) — sem isso, `calibrated` é proibido.

## 4 · O que NÃO fazer (checklist de rejeição)

- [ ] Usar % de payout agregado (Topstep 33,3%) como p diário.
- [ ] Usar win rate de reviews/testemunhos (1 trader, 12 contas).
- [ ] Converter win rate por-trade em p diário sem série diária (bounds R4: 0,44–0,69 vs 0,85–0,96
      — identificação falha).
- [ ] Equilibrar/substituir eval↔funded.
- [ ] Pooling entre firmantes.
- [ ] Excluir contas falhas da amostra.
- [ ] Reportar ponto sem IC ou sem n/ período.
- [ ] Ajustar p até E ficar "atrativo" (anti-missão R5).
