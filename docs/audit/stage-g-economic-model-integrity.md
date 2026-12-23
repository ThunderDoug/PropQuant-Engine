# Stage G — Economic Model Compatibility, Mathematical Integrity & Contractual Lifecycle Audit

**Baseline:** Stage F `781e27e` (459/459, CI `50823270817`) · **Data:** 2026-12-10 · **Status:** ver §G14.
**Catálogo:** `CURRENT_CATALOG_VERSION = 2026-nov-contractual-v4` (intocado) · **D8 intacta · Release NOT GRANTED.**

> Premissa central do stage: *"tests pass ≠ economically validated"*. Este documento
> separa cada verificação em evidência reprodutível (teste/probe), classificação
> com o rótulo exato do briefing (`PASS | FIXED | BLOCKED_CONTRACTUAL_INPUT |
> BLOCKED_ARCHITECTURE | NOT_IMPLEMENTED | NOT_TESTED`) e premissas explícitas.
> Nenhum dado contratual foi alterado; nenhum valor foi inventado.

---

## G1 · Mapa do pipeline econômico

```
dados (src/data/**, Stage E register, Stage F notices)
  → validateFirmContract / ContractIncompleteError   [gato fail-closed]
  → runDailySimulation (daily.ts,748)               [motor determinístico, sessão = índice de dia]
      · evaluateDailyBreach   (DLL, base = metodologia)
      · evaluateFloorBreach   (piso, base = fechamento/intraday)
      · computePhaseDrawdownFloor (drawdown.ts, fonte única do piso)
      · evaluatePayoutEligibility (eligibility.ts, ordem contratual)
      · evaluateConsistency  (fail-closed em unknown/missing)
  → runMonteCarloSimulation (monteCarlo.ts,852)     [jornada first_payout | lifecycle]
      · generateRandomTrajectory (trajectories.ts, PRNG semeado)
      · mesmo piso/DLL/eligibility do motor determinístico (paridade G3/G10)
  → motores de contrato: contractualPayoffEngine (cenário→payoff bloqueado/limpo),
      contractualLifecycleEngine (transições), multiFirm/joint/pathDependent/portfolio
      (cenários JOINT — nunca produto de marginais)
  → camada Stage E (register13/6) + Stage F (notices)  [incerteza propagada, não duplicada]
```

Os quatro pontos de verdade do caixa: `finalNetOutcomeUsd = payouts + refunds +
broker − fees` (− DD em stop, gated por `isFeeOnly`) — verificado por identidade
no teste G6.

---

## G2 · Drawdown / HWM

| Verificação | Evidência | Classe |
|---|---|---|
| `static → accountSize−dd`; `trailing → hwm−dd`; `_locked → min(accountSize+lock, hwm−dd)` | teste G2 unitário (inclui `safeDd=max(1,dd)` e monotonia no HWM) | **PASS** |
| Threshold exato: `equity == floor` breacha; +$0.01 não; −$0.01 breacha | teste G2 (`evaluateFloorBreach`) | **PASS** |
| Cruzamento de piso com saldo acima (excursão intradiária só em metodologias intraday) | teste G2 (matriz por metodologia) | **PASS** |
| **Suspeita: saque reseta o HWM?** — NÃO. Nenhum motor reancora `phaseHighWaterMark` em payout (reset existe **só** na transição eval→Funded, `daily.ts:491` / `monteCarlo.ts:675`, que é o âncoro correto da nova fase). MC rearma apenas contadores (`monteCarlo.ts:704-710`). **Atualização (r10):** vale para todos os presets, menos `ftmo-1step-50k-cfd`: a FTMO publica que cada saque recomeça o limite (`resetAfterPayout`; ver `post-payout-drawdown-contractual-verification.md`). | auditoria de código + teste G2 (MC/eligibility) | **PASS** |
| **Defect: `postPayoutFloor` usava `phaseEquity` como HWM** — floor pós-saque subestimado em `hwm − equity` quando equity < pico (afeta `postPayoutDrawdownRemainingUsd`, gate do saque intermediário e exibição). Correção: campo opcional `hwm` via `PayoutHedgeContext.highWaterMarkUsd` (fallback legado preservado). | `eligibility.ts` (âncora), `daily.ts`/`monteCarlo.ts` (passam `phaseHighWaterMark`); teste G2 “saque não reancora” (delta de floor = 3k exato) | **FIXED** |

## G3 · Daily Loss Limit

| Verificação | Evidência | Classe |
|---|---|---|
| Breach ⇔ `limit>0 && worst <= −limit` (limite exato breacha, +$0.01 não; `limit 0/missing` nunca breacha — `methodology:'none'` correto; `missing` bloqueado por `ContractIncompleteError`) | teste G3 boundary + G9 | **PASS** |
| Janela/fase soft (maxOccurrences) | teste G3 (2ª ocorrência em30d = terminal) | **PASS** |
| **Defect: excursão flutuante contava em TODAS as metodologias** — `worstDailyLoss = min(net, −adverse)` incondicional (daily + MC). P/ `balance_based` a excursão flutuante **não reduz o balance** → breach falso em contas reais (13 presets golden balance_based). Correção: `balance_based → só realizado`; `equity_based → min(net, −adverse)` (definição de cada base). | `daily.ts` + `monteCarlo.ts`; testes G3 (4 cenários + boundary ±$1) | **FIXED** |
| Fixture B-02 (`quantEngine.test.ts` `makeFirm`) rotulava `balance_based` mas testava excursão flutuante — rótulo realinhado para `equity_based` (asserções byte-idênticas; a premissa do teste é que adverse alimente o DLL, que é semântica equity). | nota no fixture; suíte completa | **FIXED** (registro explícito — não é esconder regressão) |
| Relógio de reset (`17:00`/`18:00`/fuso) não entra na aritmética: sessão = índice de dia (sem timestamps); `resetTime`/`timezone`/`resetClockStatus` são metadados de evidência. | teste G3 (sim idêntico com `23:59/Asia/Tokyo`) | **PASS** |
| Modelagem de múltiplas sessões intradiárias/DST por relógio | — | **NOT_IMPLEMENTED** (limitação documentada: sessões atômicas por dia) |

## G4 · Contractual lifecycle

| Verificação | Evidência | Classe |
|---|---|---|
| Transições válidas (eval→completed→activation→funded); ativação cobrada exatamente 1×; sem transições inválidas | teste G4 | **PASS** |
| Estado terminal: após `Reprovado (Stop)` nada paga (loop `break` em `daily.ts:250`; `payout_eligibility` nunca é restaurado); `Aprovado para Saque` também terminal no motor determinístico | teste G4 | **PASS** |
| Jornada multi-payout existe só no MC (`journeyMode:'lifecycle'`, R1) — semântica first-payout do determinístico preservada | teste G10 + R1 legado | **PASS** (semântica documentada) |

## G5 · Payout & withdrawal

| Verificação | Evidência | Classe |
|---|---|---|
| Ordem contratual: split→buffer→minDaily→dias→ciclo→consistência→base%(sobre lucro **ou** acima-buffer)→teto→mínimo→`net=gross×split`→retido→piso | testes G5 (Direct/Pro/Flex hand-cálculo) | **PASS** |
| **Defect: `maxWithdrawalPct: missing` bloqueava para SEMPRE presets com teto verificado** (Direct4+Pro3+golden: saque nunca ocorria apesar de critérios fechados publicados: meta+consistência+$500+teto+split — não existe limite % na fonte). Correção: `missing` + `maxPayoutUsd verified>0` → **cap-governed** (`pct=100%` já era o fallback de cálculo; o teto verificado domina `gross=min(base,cap)`); ambos ausentes → continua bloqueado. Novo campo `withdrawalPctBasis` expõe a base. | `eligibility.ts`, `types/quant.ts`; testes G5 Direct/Pro + G9 (sem teto E sem % = bloqueado) | **FIXED** (premissa §Premissas) |
| Caps por tier: preset carrega tier1 verified (1000/2000/2500/3000); tiers 4–5 ex evidência (1000/2500/3000/3500) **não** existem no schema do preset | teste G5 (4 caps) | **NOT_IMPLEMENTED** (progressão de tier exige campo novo no catálogo — mudança de catálogo não autorizada; efeito = understatement conservador nos pedidos4–5) |
| Tier ≥6+: cap `null` vive no registro Stage E (`capUsd: null`, `unresolved`) — o engine nunca vê `unlimited` | teste G5 (registro presente; JSON sem `unlimited`/`Infinity`) | **BLOCKED_CONTRACTUAL_INPUT** (preservado, não inferido) |
| **Suspeita: payout sem reset de ciclo viola `payoutCycleDays`** — DESPROVADA: no motor determinístico `Aprovado para Saque` é terminal (break linha250) e no MC os contadores já rearma (`monteCarlo.ts:704-710`). Não há caminho de saque consecutivo. | auditoria + teste G4/G10 | **PASS** |
| Daily:0 presets na base (conflito preservado; `methodology:'unknown'` não nasce `verified`; contrato incompleto lança `ContractIncompleteError`) | teste G5 + G9 | **PASS** |
| Profit Goal GP1/GP2+ (evidência `12890164`) não é campo no preset (`phase1Target=0+verified` Stage C) — o engine não modela meta recorrente de payout | coverage openQuestion já registrada; sem campo = sem implementação sem inventar valor | **NOT_IMPLEMENTED** |
| Refunds: só com flag `refundOnFirstPayout verified=true` (Lucid = false); sem flag → nenhum fluxo de reembolso; nunca auto-autorizado | teste G5 (clone com flag: +$100 exato no1º payout,1×) | **PASS** |
| Hedge/consolidado: `hedgeBlocksBreakEven`, `coversHedgeAndFees`, gate do saque intermediário (`remaining ≥ 50`) | código + R1 legado (inalterado) | **PASS** |

## G6 · Fees & splits

| Verificação | Evidência | Classe |
|---|---|---|
| Split aplicado sobre o gross **já limitado** (cap antes do split): `gross=min(base,cap)`; `net=gross×split` | testes G5/G6 (2000×90%=1800) | **PASS** |
| `finalNet = payouts + refunds + broker − fees` (identidade exata em jornada com eval+ativação) | teste G6 (1800−150=1650) | **PASS** |
| Taxas: eval/ativação/reset/assinatura contadas1× (instant = eval+ativação no init) | testes G4/G6 | **PASS** |
| Arredondamento: `roundCurrency` (2 casas, epsilon antisimbólico) aplicado por operação — política existente preservada | `format.ts` (inalterado) | **PASS** (design documentado) |

## G7 · Monte Carlo & anti-monotonicidade

Investigação independente (não forçar monotonicidade):

1. **Determinismo:** mesmo seed → JSON byte-idêntico; seed divergente → amostra
   distinta; sem estado global entre execuções (testes G7).
2. **Taxas monótonas:** `evalPassRate` e `payoutSuccessRate` sobem com o win
   rate (30→58→80) — o estimador classifica corretamente (teste G7; R1 confirmado).
3. **Expectativa analítica do1º dia:** trajetórias semeadas com sizing
   `dd_max_meta_dias` (tp=3000, sl=2000) convergem para
   `E = w·tp − (1−w)·sl` = −500/+900/+2000 (±550≈3σ) e são monotônicas —
   **o gerador de trades é não-viesado** (teste G7).
4. **Experimento controlado (CRN, mesmos seeds):**

   | modo | E(30) | E(58) | E(80) | stops eval/funded | payout |
   |---|---|---|---|---|---|
   | `fee_only` (sem espelho; sem cobertura de DD no stop) | **+440** | **+644** | **+875** | 216/41 →126/91 →53/130 | 21.7→43.3→61% |
   | `include_dd` (seguro completo) | **−1179** | **−2651** | **−3514** | idênticos (CRN) | idênticos |

   Decomposição: `Δ(w) = E_on − E_off` = −1619 → −3295 → −4389 — a
   contribuição do **motor de seguro** (espelho + cobertura do DD no stop +
   custos de execução hedge) piora monotonicamente com o win rate, porque o
   prêmio pago pelo espelho cresce com os lucros enquanto o benefício
   (cobertura de stop) fica constante. Com o seguro desligado, o caixa é
   monotono. **Classificação: efeito econômico não-linear genuíno do modelo
   de seguro prop-firm — NÃO defeito do estimador.** (R1 já havia apontado a
   direção; o Stage G reproduz com experimento controlado e isola a causa.)
5. **Convergência:** CI95 e SE estreitam com N (150→1200); média sempre
   dentro do próprio CI; expectativas finitas e limitadas por min/max.

## G8 · Portfolio survival

| Verificação | Evidência | Classe |
|---|---|---|
| Cenário **conjunto** amostrado por período (1 draw afeta todas as contas) — sobrevivência com falhas perfeitamente correlacionadas = 0.125, **≠ produto das marginais 0.0156** | teste G8 (tol 0.05; SE binomial e CI95 conferidos) | **PASS** |
| Correlação só via matriz de cenários declarada (input do usuário); sem multiplicação implícita; pares de falha rastreados (`pairFailureCounts`) | `portfolioSurvivalEngine.ts` (inalterado) | **PASS** |
| Estresse: falhas simultâneas não geram “quase1” de sobrevivência nem NaN | teste G8 | **PASS** |

## G9 · Propagação de incerteza (Stage E/F)

| Verificação | Evidência | Classe |
|---|---|---|
| Contrato incompleto (DLL ausente) → `ContractIncompleteError`, nunca simula com 0 | teste G9 | **PASS** |
| Split/teto+% ausentes → `blockedReasons` explícitos; sem teto **e** sem % → bloqueado (o cap-governed exige teto verified) | teste G9 | **PASS** |
| Consistência `unknown/missing` → `passed:false` (fail-closed) | teste G9 | **PASS** |
| Register Stage E (13/6) intocado e rastreável; notices Stage F (8) continuam apontando para entradas do register; nenhum registro duplicado/alterado | `git diff src/data docs/audit/contractual-uncertainty-register.json` = vazio | **PASS** |
| Incerteza de tier≥6, conflito Daily e goals GP2+ permanecem registradas — o engine as preserva como bloqueio/limitação, não resolve silenciosamente | §G5 | **BLOCKED_CONTRACTUAL_INPUT / NOT_IMPLEMENTED** |

## G10 · Reconciliação deterministic × manual × MC

- Jornada determinística idêntica ao cálculo passo-a-passo manual (profit →
  base → cap → split → retenção → piso → fees → finalNet) e bit-idêntica entre
  execuções (teste G10).
- Paridade de piso/DLL/eligibility entre `daily.ts` e `monteCarlo.ts`
  (mesmas funções compartilhadas; testes G3 correm nos dois caminhos).
- Semântica: determinístico = first-payout; MC `lifecycle` = multi-payout
  (documentado desde R1 — divergência de propósito, não de aritmética).

## G11 · Performance & robustez numérica

- Sim45 dias < 400 ms; MC400 runs < 10 s (medido ~0.4 s / ~1.7 s).
- `NaN` em equity/PnL → sem aprovação indevida, campos finitos (`roundTo`
  converte não-finito em 0 → bloqueado por “sem lucro”), summary finito.
- Reprodutibilidade byte-idêntica entre execuções (sem estado global).

## G12 · Suíte em camadas

- Novo arquivo `tests/stageGEconomicIntegrity.test.ts` — **30 testes**
  (G2…G11), camadas: unitária (piso/DLL/consistência/eligibility) →
  integração (jornadas) → sistema (MC/portfolio) → não-funcional
  (perf/numeração/reprodutibilidade).
- **Property-based tests: não adicionados** — justificativa: todas as
  invariantes alvo (monotonia do piso no HWM, threshold exato, identidade de
  caixa, determinismo por seed, não-produtividade de marginais) são
  verificadas por matrizes determinísticas + MC semeado reprodutível; uma
  lib nova de property-testing não acrescentaria cobertura sem custo de
  dependência (regra: só com justificativa).
- **Nenhum teste existente foi enfraquecido.** A única edição em teste prévio
  foi o rótulo de metodologia do fixture B-02 (§G3), com asserções intactas e
  registro explícito — a alternativa (reverter a correção) mantinha um defeito
  contratual real nos13 presets `balance_based`.

## Premissas documentadas (correções econômicas)

1. **Cap-governed (G5):** "critérios de saque = lista fechada" (evidência
   `ev-luciddirect-payouts-12890164` e congêneres) implica que a ausência de
   limite % com teto publicado é **ausência de regra**, não regra desconhecida.
   O teto verified é o limite operacional; `pct=100%` no cálculo já era o
   fallback pré-existente do código. Caso `maxPayoutUsd` também ausente →
   limite real desconhecido → bloqueio (testado).
2. **Base do DLL (G3):** `balance_based` = perda realizada; `equity_based` =
   min(realizado, abertura−pior equity). Definição das próprias metodologias
   (`DailyLossMethodology`); nenhum valor de contrato alterado.
3. **Âncora do HWM (G2):** piso trailing usa o pico da fase; saque reduz só
   o equity, salvo com `resetAfterPayout` (r10, só FTMO 1-Step). Definição de
   trailing/locked (`drawdown.ts`).

## G14 · Validação completa

| Gate | Resultado |
|---|---|
| `npm run lint` (tsc) | **0 erros** |
| `npm test` | **489/489** (459 + 30 novos) |
| `npm run build` | ✓ built |
| `audit-data` | 60 presets, NO ISSUES (exit 0) |
| `audit-provenance` / `audit-viability` / `check-test-inventory` (46 arquivos) / `repro-inconsistencies` | exit 0 |
| `src/data/**` diff | **vazio** (catálogo60, evidências43, golden49, versão v4 intactos) |
| Invariantes | D8 intacta · sem release/tag/merge · registro E/F intocado |

## Fora de escopo / bloqueios preservados

- Arbitragem Daily, caps pós-5º, refunds Pro/Flex, DLL ON Flex, hipotéticos→
  presets, composição dos60, hashes, versão: **nada foi alterado**.
- Goals GP1/GP2+ e progressão de tier: dependem de campo novo no catálogo
  (não autorizado) → **NOT_IMPLEMENTED**.
- Tier ≥6 cap: **BLOCKED_CONTRACTUAL_INPUT** (registro Stage E preservado).
- Conflito Daily: **BLOCKED_CONTRACTUAL_INPUT** (0 presets, não simulados).
- Modelagem por relógio de reset/DST: **NOT_IMPLEMENTED** (sessões atômicas).
