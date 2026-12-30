# R3.11–R3.15 — implementação (reset parity, FTMO equality, Striking FP, Bulenox/UProfit, Blue Guardian)

Base: `b33960b` (R3.3). Evidência oficial reaberta antes de qualquer mudança de
regra; item sem evidência suficiente ficou explícito e fail-closed.

## R3.11 — reset dos dias qualificados após saque (lifecycle)

O lifecycle só limpava a evidência de dias do ciclo quando
`requireCycleNetProfit` (4 presets) ou perfil FundingPips; o MC sempre limpava.
Nova marca contratual `FundedAccountRules.resetQualifyingAfterPayout` nos 15
presets da auditoria R3.3 §F:

`lucid-50k-flex`, `apex-50k`, `apex-50k-eod-pa`, `apex-25k-eod`,
`tradeify-select-flex-50k`, `tradeify-select-flex-25k`, `alpha-futures-zero-50k`,
`fff-premier-plus-eod-50k`, `fff-prime-50k`, `bulenox-momentum-50k`,
`bulenox-momentum-25k`, `fundednext-futures-flex-50k`,
`fundednext-futures-flex-25k`, `ftmo-1step-50k-cfd`, `elite-trader-1step-50k`.

No saque aprovado o lifecycle chama o mesmo `afterPayoutCycle` do MC e zera
`priorDailyPnlUsd` nesses presets. Só a evidência do ciclo é limpa: saldos,
registros de saque, totais de caixa e o timer do ciclo não mudam; o melhor dia
pré-ciclo do FP continua em `payoutCycleHistory` (consistência On Demand não
reinicia). Elite: o modelo funde contagem de ATD e janela de consistência num
só vetor; limpar o vetor iguala ao MC, mas o melhor dia oficial persiste entre
ciclos — limitação pré-existente, declarada, não corrigida aqui.

Paridade MC↔lifecycle (decisões próprias, caminhos do MC): 100/100 runs iguais
em FTMO 1-Step, Apex 50K, Bulenox Momentum 50K, Elite e LucidFlex legado
(semeadura da suíte de encerramento).

## R3.12 — FTMO 1-Step: igualdade estrita no piso

Trading Objectives oficiais: Maximum Loss e Maximum Daily Loss violam quando a
equity **cai abaixo** ("drops below") do limite. Nova marca
`DrawdownRule.strictBelowBreach`, só em `ftmo-1step-50k-cfd` (avaliação e
funded). Não generalizada para 2-Step/Instant nem para outra firma.

- Abaixo do piso: viola. Exatamente no piso: não viola. Um centavo acima: idem.
- `evaluateFloorBreach` e `isClosedByPayout` ganham a variante estrita
  (tolerância de ponto flutuante simétrica), usada por Daily, MC e lifecycle.
- Interação com `capDailyLossAtLimit`: o cap pararia a equity exatamente no
  piso, tornando o "abaixo" inalcançável. Nos contratos estritos o cap é
  suspenso (a perda pretendida atravessa o piso) — o equity fecha abaixo do
  piso e o encerramento é pelo fechamento, como no contrato. O espelho do
  hedge continua capado no limite de liquidação, como antes.
- Reset pós-saque preservado: saque ⇒ conta nova, piso volta a 90%.

Elite (igualdade não resolvida nas fontes) **não** foi alterada.

## R3.13 — FundingPips: Striking de 4 avisos + UI de histórico

Reward Cycles oficial (conferido em 2026-12-27): para ciclos On Demand
escolhidos **antes** de 07/12/2026, a tabela é 1º aviso só registra, 2º →
split ×½, 3º → ×20%, 4º → encerra. Novo perfil `fp-on-demand-pre-2026-12-07`
(`splitFactorByWarning: [1, 0.5, 0.2]`, `breachAtWarning: 4`); o perfil atual
(3 avisos) segue para ciclos escolhidos a partir de 07/12/2026. A geração é a
da escolha do ciclo, não a da compra.

- Avisos são estado explícito da conta (`PayoutCycleHistory.strikeWarnings`):
  ausente bloqueia (fail-closed), zero só vale declarado, inválido bloqueia.
  Nada é inferido de perdas genéricas; avisos nunca reiniciam entre ciclos.
- UI mínima no Monte Carlo (só FundingPips): painel com as duas tabelas,
  checkbox de declaração, campos de avisos acumulados e melhor dia pré-ciclo.
  Não declarado ⇒ engine recebe ausência (nunca 0); declarado vazio ⇒ ausência
  por campo. O snapshot de opções (`mcContext.payoutCycleHistory`, com `null`
  para campo não informado) é preservado no cenário salvo e no registro de
  histórico.
- Tetos de recompensa Standard/Pro seguem `null/unverified` em todos os
  tamanhos: nenhum máximo foi publicado; ausência não virou ilimitado.

## R3.14 — Bulenox e UProfit (só o que a evidência sustenta)

Bulenox Momentum (página oficial da qualificação): Option 2 tem DLL dura
($600 na 25K, $1.200 na 50K); Option 1 não tem. Os presets são Option 2:

- Avaliação: DLL dura adicionada (25K $600 / 50K $1.200, verificada, com
  `sourceUrl`). Declarar "none" modelava a Option 1.
- Funded/Master: DLL segue **ausente e não verificada** (a página oficial não
  publica a DLL da Master; falta ≠ nenhuma, e a DLL da qualificação não foi
  transferida).
- DD da Master inalterado (25K $1.500 não verificado; 50K $2.000 só vale para
  a tabela pós-22/Out/2026 — registrado no alerta operacional). A tabela
  oficial de US$ 1.000 continua só da avaliação.
- Dias da Master com lucro mínimo (terceiro, confiança média): 25K $110,
  50K $150 passam a `minDailyProfitUsd` rotulado como fonte não-oficial.
  Antes $0 modelava "qualquer lucro conta", sem evidência.

UProfit (páginas oficiais DAY jun–jul/2025; gerações nunca misturadas):

- `uprofit-day-eod-50k` documenta a DAY histórica: DLL dura $1.100 em
  avaliação e funded e consistência funded de 30% (reinicia a cada saque),
  ambas `historical` + `uncertainApplicability` (2025-06-11 / 2025-07-03).
  O `none` anterior estava errado nas duas gerações. A DAY 2.0 atual é outro
  programa (consistência 50%/40%, cap $1.500, máx. 6 saques) — só citado no
  alerta, sem importar regra alguma.
- `uprofit-25k-eod`: nenhum plano 25K existe nas tabelas DAY/DAY 2.0. DD,
  consistência e DLL da funded passam de valores escalados "verificados" para
  `null/unverified` com motivo — ausência divulgada, nunca regra verificada.
  Valores legados não foram apagados do preset além disso; presets salvos e
  editados são preservados pela migração do catálogo (teste incluído).

## R3.15 — Blue Guardian: nenhuma mudança de cálculo

A fonte oficial Elite 50K documenta só a espera do **primeiro** saque ("3 days
after your first trade"). Não há publicação de ciclo recorrente, unidade
(dias corridos vs operados) nem evento de reinício. Portanto:

- `payoutCycleDays` continua ausente (`missing`), com o motivo registrado;
  **não** foi convertido em ciclo de 3 dias.
- O lifecycle recusa payouts sem ciclo verificado (fail-closed, comportamento
  existente e agora testado); certificação de payout segue bloqueada.
- Alertas do preset passam a dizer isso explicitamente, e a identidade do
  modelo (Standard/Reserve/Express/Direct) segue não confirmada.

## Testes atualizados (expectativas que codificavam a regra antiga)

- `fixtures/fundedRulesBeforeFloorCorrection.ts`: a fixture da r9 passa a
  limpar `strictBelowBreach` — a linha de base congelada (tocar encerra) não
  pode ser contaminada pela regra atual do preset.
- `postPayoutFloor.test.ts`: fronteira de centavo do FTMO refeita para
  "drops below"; UProfit sai do teste de piso travado (DLL $1.100 < DD $2.000:
  a diária encerra primeiro) e ganha teste próprio de DLL; replay independente
  respeita a variante estrita; Bulenox 25K testa a DLL de $600 antes do DD de
  US$ 1.000; UProfit 25K espera DD `null`.
- `dailyLifecycleParity.test.ts`: fronteira FTMO em um centavo abaixo (exato no
  piso paga); o espelho de hedge do harness passou a capar a perda espelhada
  no limite de liquidação do dia, como o motor diário já fazia.
- `stage0ValidateGolden.ts`: snapshots de avisos refletem os campos novos
  (consistência histórica da UProfit 50K; DD/consistência não verificados da
  UProfit 25K; motivo detalhado de dias mínimos do Blue Guardian).
- Novos: `tests/r311ToR315.test.ts` (reset nos 15 + paridade MC, igualdade
  estrita, tabela de 4 avisos e ausência≠zero, persistência no salvamento,
  Bulenox/UProfit/Blue Guardian) e `tests/r313Ui.test.tsx` (painel Striking).

## Verificação

Suíte completa, `tsc --noEmit`, `vite build` e CI no SHA final. Nenhuma firma
nova, nenhuma refatoração fora do escopo, nenhum PR/merge/release.
