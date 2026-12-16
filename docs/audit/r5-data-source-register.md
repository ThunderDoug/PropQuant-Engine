# R5 · Registro de Fontes de Dados — Contas Funded

> **Data de acesso a todas as fontes:** 2026-12-10 · **Escopo:** fundamentar/identificar dados para
> calibração de `fundedWinRatePct` (92% global ilustrativo) e métricas de contas funded, SEM forçar
> calibração. Classificação: **Cat 1** = primária/oficial utilizável; **Cat 2** = secundária
> verificável/corroborativa; **Cat 3** = marketing, testemunhal ou agregado de payout — NUNCA evidência
> de probabilidade diária. Nenhuma fonte foi promovida de status nesta rodada.

## 1 · Fontes OFICIAIS (dono = firmante)

| # | Fonte / URL | Dono | Metodologia declarada | Período | Nº contas/dias/trades | Firmante/plano | Status (ativa/falhou/paga) | Sobrevivência | Independência | Custos embutidos | Payouts/reset observáveis | Limitações | Cat |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| 1 | [topstep.com/disclosures-notices](https://www.topstep.com/disclosures-notices) (pageAge 2025-08-25; republish 2026-12-10) | Topstep LLC | Estatísticas agregadas anuais divulgadas pela própria firma: % Combines concluídos, % participantes que avançaram, % no Funded Level que receberam payout, % XFA→Live | Jan–Dez 2025 | n de contas/divisores NÃO publicados (só %) | Topstep · Trading Combine / Express Funded / Live | Payout agregado (33.3% dos indivíduos no Funded) — sem linha por conta | Não observável (agregado anual) | Emitente = firmante (auto-relato) | Não exposto | Payout: sim (agregado). Reset: não | Sem resultados DIÁRIOS, sem n, sem série temporal; disclaimers explícitos ("not indicative of future results"); mistura simulado+live | **Cat 3** (para prob. diária) / Cat 2 (para payout agregado) |
| 2 | [intercom.help/fxify/en/articles/14834571-the-2-phase-standard-account](https://intercom.help/fxify/en/articles/14834571-the-2-phase-standard-account) (2026-05-06) | FXIFY (help center oficial) | Página de regras do plano: alvo F1 10%/F2 5%, DLL 4% (5PM EST), MDD 10% trailing HWM, min 5 dias/fase, split 80% (upgradable 90%), refund 100% c/ 1º payout | vigente em 2026-05-06 | n/a (regras) | FXIFY · 2-Phase Standard (forex) | n/a | n/a | Oficial (domínio do firmante) | Não exposto | Refund observável como regra | Regras de contrato — NÃO traz desempenho de contas | **Cat 1** (contratual) |
| 3 | [intercom.help/fxify-futures/en/articles/10670377-how-do-fxify-futures-add-ons-work](https://intercom.help/fxify-futures/en/articles/10670377-how-do-fxify-futures-add-ons-work) (2025-11-11) | FXIFY Futures (help center oficial) | Add-ons de checkout: split 80→90 (Standard) / 90→100 (Expert/Direct-to-Sim); add-on remove DLL (Expert); preço 10% do preço da conta | vigente em 2025-11-11 | n/a | FXIFY Futures · Standard/Expert | n/a | n/a | Oficial | Não exposto | Não | Regras; não cobre escada de saque 60→100 alegada em reviews | **Cat 1** (contratual) |
| 4 | [fxifyfutures.com/faqs/flex-plan/flex-plan-payout-policy/](https://fxifyfutures.com/faqs/flex-plan/flex-plan-payout-policy/) (atualizado 2026-09-28) | FXIFY Futures (site oficial) | Política de payout Flex: mínimo $500–1500; 5 winning days ($150/$200/$250 threshold por tamanho); ciclo = 50% dos retornos com cap $2k–3k; consistency 40%; split 90/10 (add-on 100%); MDD trava no saldo inicial pós-saque; processamento 2 dias úteis | atualizado 2026-09-28 | n/a | FXIFY Futures · Flex Funded ($50k/$100k/$150k) | n/a | n/a | Oficial | Não exposto (regra) | Payouts: regras completas; reset: não | Regras — não há taxas de sucesso/payout por conta | **Cat 1** (contratual) |

**Conflito oficial × secundário (registrado, sem promoção):** reviews secundários (TradersPost
2026-09-16; propfarmsfinder; futurespropfirms) descrevem "escada 60→70→80→90→100%" para FXIFY
Futures citando o help center. O artigo oficial localizado de add-ons (item 3) fala de **profit
split** 90→100 (Expert), conceito diferente de % de saque por ciclo. A escada de saque 60→100 não
foi encontrada em página oficial nesta rodada → **conflito permanece aberto**; nenhum campo foi
promovido. Ver `r5-evidence-gap-backlog.md` (T1).

## 2 · Datasets públicos anônimos / agregados (terceiros)

| # | Fonte / URL | Dono | Metodologia | Período | Nº contas/dias/trades | Escopo firmante/plano | Status/sobrevivência | Independência | Custos | Payouts/reset | Limitações | Cat |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| 5 | [propsim.markets/prop-trading-index](https://propsim.markets/prop-trading-index) + [github.com/PropSim-Enterprise/prop-firm-pass-rates](https://github.com/PropSim-Enterprise/prop-firm-pass-rates) (CC BY 4.0, semanal) | PropSim | Feed semanal público: pass rates F1/F2, dias para passar, causas de falha, sobrevivência (abertos após 30d), retry, **win rate de contas que passaram vs falharam (71.5% vs 46.1%)**; exclui contas automatizadas/AI; métricas com n pequeno são suprimidas; snapshots nunca restateados | snapshots semanais (ex.: semana 2026-11-01) | **n de firmas/contas atrás de cada nº NÃO publicado** | Firmas rodando a plataforma PropSim (inclui a própria FullPort Funded) — população ≠ indústria | Falhas/causas observadas; conta-a-conta não | Plataforma = terceiro, mas população enviesada (clientes da plataforma) | Não exposto | Não exposto | Win rate sem definição clara (trade vs dia); sem microdados; sem contas funded do nosso conjunto | **Cat 2** (a rastrear; não calibra sem n) |
| 6 | [completetradersedge.com/first-10-trades-prop-firm-prediction](https://completetradersedge.com/first-10-trades-prop-firm-prediction) (2026-08-06) | Complete Traders Edge (blog) | Série forense: **1.797 trades reais de 12 contas anônimas de UM trader** (6 pass/6 breach), win rate por conta, P&L, drawdown | não informado | 1.797 trades / 12 contas / 1 trader | Prop firm accounts (fase de avaliação aparente) — plano/firmante não identificados | Pass/breach observados | Nenhum (estudo de caso único; autoseleção do trader) | Não exposto | Não observável | Amostra minúscula, 1 trader, sem plano firmante, sem DIÁRIOS funded, seleção | **Cat 3** (ilustração) |
| 7 | [github.com/propfirmvs/prop-firm-rules-dataset](https://github.com/propfirmvs/prop-firm-rules-dataset) · [propfirmvs.com/data](https://propfirmvs.com/data) · Zenodo DOI 10.5281/zenodo.24008179 (CC BY 4.0) | PropFirmVS | Compilação verificada de REGRAS/preços: 78 firmas, 1.272 tamanhos de conta, 61 colunas; célula vazia = unverified; lista (não promo) | acesso 2026-12-10 (dataset vivo) | 1.272 linhas (regras, não desempenho) | Multi-firma | n/a | Terceiro com DOI + licença aberta — corroborativo, não primário | Não exposto | Colunas de payout terms (regras) | **Não tem resultados de contas**; compilação secundária | **Cat 2** (corroborar regras) |
| 8 | [github.com/proplumio/prop-firm-data](https://github.com/proplumio/prop-firm-data) (CC BY 4.0) | PropLumio | Preços/regras + log datado de mudanças confirmadas nas páginas das firmas; verificação diária/semanal; `last_verified` por linha | acesso 2026-12-10 | multi-firma (regras) | Multi-firma (futures/forex) | n/a | Terceiro; metadado de verificação por linha | Não exposto | Coluna fastest_payout (regras) | Sem desempenho de contas | **Cat 2** (corroborar regras + datas de mudança) |
| 9 | [huggingface.co/datasets/fsvf/prop-firm-industry-analysis-2026](https://huggingface.co/datasets/fsvf/prop-firm-industry-analysis-2026) | fsvf (terceiro) | 4 CSVs: 31 firmas, 35 modelos de eval, 39 métricas agregadas, estruturas de payout — early 2026 | early 2026 | agregados (nº de firmas 31) | Multi-firma | Métricas self-reported (pass rates, payout totals) — sem auditoria | Terceiro; **sobrevivência**: só firmas ativas | Não exposto | Totais agregados de payout | Self-report + survivorship; sem nível conta/dia | **Cat 3** (agregado) |

## 3 · Pesquisa acadêmica (população NÃO-prop — referência de método)

| # | Fonte | Dados | Período / n | O que mede | Encaixe no estimand | Cat |
|---|---|---|---|---|---|---|
| 10 | Barber, Huang, Odean–"Do Day Traders Rationally Learn?" ([PDF Berkeley](https://faculty.haas.berkeley.edu/odean/papers/Day%20Traders/Day%20Trading%20and%20Learning%110217.pdf)) e "Cross-section of speculator skill" (ScienceDirect S1386418113000190) | Transações COMPLETAS da Bolsa de Taiwan (TSE), identidade do trader; retorno intraday diário por trader líquido de custos | 1992–2006; ~450 mil day traders/ano; 277k ativos relevantes | Retorno diário por trader; ~17–20% com retorno net positivo no ano | **Séries DIÁRIAS existem** mas população = day trader de ações varejo, não conta funded prop; mercado/estrutura distintos | Cat 2 (método/limites), não transferível |
| 11 | Garvey & Murphy–"Profitability of Active Stock Traders" ([PDF Oxford](https://www.nuff.ox.ac.uk/Users/MurphyA/Active%20Traders.pdf)) | Contas de mesa de day trading EUA | 3 meses; 1.146 contas / 190.350 round-trips | 55% dos trades net positivos; 50% das contas net positivas | Per-TRADE win rate (~50–58%) — consistente com medianas FundedNext, mas não é P(dia) funded | Cat 2 (método) |
| 12 | Barfield/Fisher/Gadi–"Profitability of Day Traders" (Financial Analysts Journal 59(6)) | Ordens confirmadas, 7 filiais de corretora EUA | Fev/1998–Out/1999; 324 traders | 35,8% contas net positivas | Trader-level, não dia-a-dia funded | Cat 2 (método) |

**Síntese da pesquisa:** NENHUM estudo/journal localizado fornece **outcomes diários de contas
funded de prop firms** com n publicado. A lacuna é real e documentada — ver plano em
`r5-calibration-methodology.md`.

## 4 · Fontes do usuário / internas

- **Dados fornecidos pelo usuário:** nenhum nesta rodada (nenhum arquivo/csv/relatório anexado).
- **Documentação interna Obsidian (`Documentacao_Obsidian`):** AUSENTE no workspace
  (`ls`/`find` sem resultado em 2026-12-10) — limitação declarada; conteúdo nunca fabricado.
- **Relatórios R1–R4 (`docs/audit/`):** lidos antes de editar (R4 = bounding 85–96%/trade50–63%,
  U-shape, custos, backlog 38/759). Não contêm dados primários de contas funded — são análise do
  próprio motor.

## 5 · Classificação resumida (para §2 do relatório principal)

- **Evidência de probabilidade DIÁRIA funded utilizável hoje: NENHUMA (Cat 1 vazia).**
- Cat 2 a rastrear: PropSim Index (exige n publicado + definição de win rate),
  datasets de regras (corroboram §7, não desempenho).
- Cat 3 explícitos (nunca como p diário): Topstep %, HuggingFace aggregates, série de 1 trader,
  qualquer "payout total" ou testemunho de review.
- Custos embutidos: nenhuma fonte expõe custo por dia → banda R4 permanece ilustrativa.
- Payouts/reset observáveis: apenas como REGRAS (FXIFY oficial) ou % agregado (Topstep) — nunca
  como probabilidade.
