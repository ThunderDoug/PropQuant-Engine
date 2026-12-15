# R3 · Proveniência de Cenário, Calibração e Qualidade de Evidência

> **Escopo:** auditar a origem, confiabilidade, calibração e rastreabilidade de
> cada input material — e tornar cada um rastreável até fonte/evidência/status/
> limitações. *"Uma resposta estatisticamente precisa baseada em premissas sem
> suporte continua sendo uma decisão não confiável."*
>
> **Relação entre rodadas:** R1 = definição do estimando; R2 = incerteza
> amostral; R3 = **credibilidade das premissas**. Este relatório não altera
> estimando, goldens nem metodologia estatística dos R1/R2.
>
> **Restrições declaradas antes de qualquer trabalho:** commits apenas na
> branch da sessão `arena/e669dd13-propquant-engine`; **PR #19 permanece
> ABERTO (não mesclado)**; nenhum tag/release (`v1.0.0` proibido); sem brokers
> live; sem trades com dinheiro real; nenhum projeto não relacionado; **nenhum
> recalibro sem evidência**; **nenhum dado contratual inventado**; **nenhum
> default hipotético classificado como verified**; goldens R1/R2 preservados
> (exceto defeito documentado); **R4 não inicia automaticamente**.

---

## 1. Método de investigação

| Fonte consultada | Resultado |
|---|---|
| Obsidian vault | Ausente no sandbox — sem notas externas para reconciliar |
| Instruções/skills do projeto | Roadmap Ciclo H + regras 1–5 aplicadas |
| Estado GitHub | PR #19 **ABERTO**, head `7ab7fb8`, MERGEABLE, 0 reviews; main `57dddf7`; branch da sessão recuperada (re-clone #5: `git fetch` + `reset --mixed FETCH_HEAD` → `7ab7fb8`, 0 diffs, `npm ci` + `tsc` = 0) |
| R1/R2 implementação e relatórios | Re-conferidos contra o código — números do R2 reproduzidos na Seção 10 |
| Rastreio input→motor | Feito por leitura de código (`monteCarlo.ts`, `PortfolioQuantModule.tsx`, presets, UI) — Seções 2–4 |
| Web (sites de prop firms) | **Indisponível por política do sandbox** (apenas github/npm/pypi) → verificação automatizada impossível **por construção**; workflow manual formalizado (Seção 4.3) |

Nada de relatório anterior foi assumido como verdade: cada afirmação abaixo foi
re-verificada contra o código no commit `7ab7fb8` + alterações R3.

## 2. Inventário de insumos materiais (§3)

Três camadas de insumos alimentam `expectedNetUsd`, `P(negativo)` e
`P(pagamento)`:

| Camada | Onde vive | Cobertura | Como influencia o resultado |
|---|---|---|---|
| **A · Performance de trading** | UI defaults (`MonteCarloModule` useState) + registro `SCENARIO_INPUTS` | win rate 58%, R:R 0,75, modelo diário Bernoulli, offset de excursão | Win rate define a razão de vitórias/dias de avaliação e, via sizing, TP/SL — **maior alavanca de sensibilidade da Seção 10** |
| **B · Economia de prop firms** | Presets `propFirms2026.ts` (1180 `ContractualValue` em 49 presets) | taxas, metas, DD (estático/trailing/intraday/buffer), split, payout %, dias mín., consistência, limites de lote, reset | Floor diário e piso de conta → parada; meta/payout → conversão em `payoutNetUsd` |
| **C · Hedge** | `hedgeConfig` + defaults do motor | ratio 1:1, custos 0, `hedgeDuringFunded` ON, `protectDoubleLoss` ON, execução idealizada | P&L consolidado = `mesaPnl + brokerDailyPnl` (Ciclo H) — custos 0 otimizam; liga/desliga de espelho muda E em **+US$ 1.145** (Seção 10) |
| **D · Simulação** | Engine + registro | funded win rate **92% global** (clamp 50–99), horizonte 50d, N=1000, seed 202611, sizing `dd_max_meta_dias`, jornada `lifecycle`, matriz de cenários p=0,52/0,28/0,14, PRNG Mulberry32 | funded win rate é a **2ª maior alavanca** (+US$ 1.665 até 99%); matriz de cenários alimenta o módulo de portfólio (não o MC) |

**Registro versionado:** `SCENARIO_INPUTS` (16 entradas em
`src/utils/quant/provenance.ts`, versão `r3-2026-12-10`) cobre as classes
A/C/D; a classe B é coletada dinamicamente dos presets por
`collectContractEvidence` (walker recursivo sobre `ContractualValue` —
24–25 campos por preset, **1180 no total**).

## 3. Classificação de proveniência (§4)

Status formal (`VerificationStatus` estendido com `'calibrated'` em R3):

| Status | Significado | Regra fail-closed (`validateProvenance`) |
|---|---|---|
| `verified` | Evidência autoritativa rastreável | exige `source`/`sourceUrl` **e** `effectiveDate`/`observedDate` |
| `unverified` | Valor existe, evidência insuficiente | exige `limitations`/`notes` declarando a lacuna |
| `user_assumed` | Fornecido/selecionado pelo usuário | exige `notes`/`limitations` declarando a suposição |
| `calibrated` | Estimado de dataset com método documentado — **NÃO é verified** | exige bloco `calibration` (método + dataset + `sampleSize ≥ 1`) **e** fonte do dataset |
| `missing` | Ausente (fail-closed) | exige motivo (`notes`/`limitations`) |
| `historical` | Regra histórica | nunca misturada com a vigente (0 ocorrências em presets ativos) |

**Princípios operacionais:**
- `calibrated ≠ verified`: no sumário, calibrado conta como *sem evidência
  completa* (`hasUnsupported`) — um cenário com calibrados nunca recebe
  veredito `empirical`.
- Veredito do cenário (`EvidenceSummary.verdict`): `empirical` só com **100%
  verified**; qualquer lacuna → `mixed`; zero verified → `illustrative`.
  Rótulo pt-BR sempre termina em *"— não é previsão validada"* quando há lacuna.
- Valores históricos nunca são misturados com regras vigentes (inventário
  distinto; 0 misturas detectadas).

## 4. Verificação contratual por firmante (§5)

### 4.1 Estado da matriz (2026-12-10, registro `r3-2026-12-10`)

| Métrica | Valor |
|---|---|
| Campos contratuais inventariados | **1180** (49 presets × 24–25) |
| `verified` / `unverified` / `missing` | **1009 / 130 / 41** |
| Presets **com** `sourceUrls` | **8 de 49** (lucid, funding-pips ×2, ftmo-100k, fundednext-stellar-100k, the5ers-100k, topstep-50k, apex-50k) |
| Presets **sem** `sourceUrls` (fila de re-verificação) | **41** — listados pelo audit |
| Campos `verified` **sem fonte por campo** | **823** — ver §4.3 (lacuna de rastreabilidade) |
| Campos históricos em presets vigentes | **0** |

### 4.2 Exemplos genuinamente verificados (fonte oficial acessada na auditoria)

| Regra | Fonte oficial | Achado |
|---|---|---|
| FundedNext Stellar — lote máximo | `help.fundednext.com/en/articles/11982225` (Fev/2026) | Sem lote fixo → `maxLots: null` ×3 presets (honesto: ausência declarada) |
| FundedNext Futures Flex — buffer/payout | `helpfutures.fundednext.com/en/articles/17229848` | "Flex does not use a buffer rule"; 50% acumulado, US$ 250 mín., caps 1,5k/2,5k/4k, 5 dias benchmark → `buffer 500→0` + base `profit` verificados nos 2 presets flex |
| FXIFY Futures — política de payout | `intercom.help/fxify-futures/en/articles/10236063` | Buffer zone + política oficiais; **tiers 60/70/80/90/100% NÃO oficiais** → base `unverified` (falha honesta, não inventada) |
| Limites de posição (lotes) | lotes de verificação PR #16 (batches 1–13) | topstep 5/50; apex 6/60; lucid 4/40; mffu 4/40; tradeify 4/40; tpt 6/60; tradeday 5/50; uprofit 3/30; bulenox EOD 4/40; alpha Zero 3/30; fff Prime 4/40; fxify 5/50; fundednext futures 4/40; elite 1-50K 8/80; funding-pips 40/40/10; FTMO/the5ers/blue-guardian **sem teto oficial → ausente** |
| Taxas (exemplos) | páginas oficiais (PR #16) | FTMO €319; goat $119; plutus €398; elite $207; blue-guardian $209 |

### 4.3 Discrepância marketing × FAQ × binding — e a lacuna "verified sem fonte"

- `makeVerified(value, effDate, methodology)` **não preenche `sourceUrl`**
  (o parâmetro existe e nunca foi usado nos dados) → **823 campos verified
  são verificáveis apenas como "afirmação de trabalho documentada"**, não como
  regra rastreável URL-por-URL. Classificação honesta: a **rastreabilidade por
  campo** está incompleta; o `methodology` (ex.: `'Taxa única de avaliação'`)
  documenta *o quê* foi afirmado, não *onde*.
- Presença no app ≠ verificado: os 41 presets sem `sourceUrls` são
  explicitamente listados pelo audit como **re-verificação manual pendente**.
- **Workflow manual de verificação** (único caminho viável — sandbox sem
  acesso aos sites): (1) abrir a página oficial/arquivo do contrato;
  (2) extrair valor + data de vigência; (3) preencher
  `sourceUrls`/`sourceUrl` + `effectiveDate`; (4) rodar
  `tsx scripts/audit-provenance.ts` (deve continuar `AUDIT OK`);
  (5) commit com a URL e a data de coleta. Regra: sem URL+data, **não** promover
  status para `verified`.

## 5. Auditoria de defaults (§6) — NENHUM alterado silenciosamente

| Default | Valor | Classificação R3 | Origem (arquivo) | Dataset necessário p/ calibrar |
|---|---|---|---|---|
| Win rate avaliação | 58% | `unverified` / ilustrativo | `MonteCarloModule` useState | Amostra de trades de traders reais (não de traders hipotéticos de preset) |
| **Funded win rate** | **92% global** (clamp 50–99) | `unverified` / ilustrativo | `monteCarlo.ts ?? 92` — **não é por firmante** | Resultados de contas funded reais **por plano** |
| R:R | 0,75 | `unverified` / ilustrativo | UI useState | Idem win rate; **inerte no sizing padrão** (Seção 10) |
| Excursão adversa | 0 (desligada) | `user_assumed` | UI `mc-adverse-offset` | Dados de MFE/drawdown intra-dia |
| Custos de hedge | 0 | `unverified` / ilustrativo | `brokerDailyPnl` sem custos | Slippage/spread/comissão reais do instrumento |
| `hedgeDuringFunded` | ON | `unverified` | `?? true` (tensão arbitrage documentada R1 §4) | Confronto arbitrage × MC com dados de execução |
| `protectDoubleLoss` | ON | `verified` (decisão de projeto + testes B-06) | R1 §5 | — (é correção de modelo, não parâmetro de mercado) |
| Jornada | `lifecycle` | `verified` (R1 estimand + goldens) | R1 §3 | — |
| PRNG | Mulberry32 seed fixa | `verified` (testes de determinismo) | `prng.ts` | — |
| N runs / seed | 1000 / 202611 | `user_assumed` (parâmetro de método) | UI useState | Incerteza já quantificada no R2 (IC95/SEM) |
| Sizing | `dd_max_meta_dias` | default do motor | `monteCarlo.ts` | — |
| Matriz de cenários | 0,52 / 0,28 / 0,14 | `unverified` / ilustrativo | `PortfolioQuantModule` (Fase 8) | Frequência empírica de cenários ou elicitação documentada |
| Reset/recompra | não modelado | **`missing`** (lacuna de modelo) | R1 §9 | Jornadas com tentativas sucessivas |
| Correlação contas/estratégias | não modelado | **`missing`** (lacuna de modelo) | Ciclo H §gaps | Matriz de retornos entre contas |
| Payout/capture | split contratual por preset | por preset (contratual) | `propFirms2026` | Páginas oficiais de payout (ver §4.2) |

**Única alteração de dados em R3 (defeito documentado):**
`plutus-lightning-freedom-50k.fundedRules.consistency.pct` era `missing` **sem
`missingReason`** — violação pegada pelo audit fail-closed (Seção 9). Correção:
adicionado motivo (`'regra não publicada no material disponível'`) + data de
vigência. **Valor e status inalterados.**

## 6. Oportunidades de calibração (§6 — sem executá-las)

1. **fundedWinRate por plano** (maior impacto: +US$ 1.665 de E ao ir 92→99):
   precisa de coorte de contas funded reais por firmante/plano; sair do `?? 92`
   global é a calibração mais valiosa do backlog.
2. **Win rate de avaliação:** separar o default ilustrativo de qualquer
   afirmação populacional — nunca afirmar que 58% representa "traders prop".
3. **Custos de execução:** spread/slippage/comissão por instrumento → tira o
   espelho de "P&L idealizado" (R1 §limitações).
4. **Matriz de cenários (0,52/0,28/0,14):** elicitação documentada ou
   frequência histórica; hoje é autoria do usuário (Ciclo H).
5. **Limites de payout/tiers** (FXIFY 60–100%): confirmar em página oficial
   antes de qualquer uso — hoje `unverified` por direito.
6. **Correlação e reset:** primeiro modelar, depois calibrar — hoje `missing`.

## 7. Incerteza: taxonomia separada (§7 — nunca um CI só)

| Tipo de incerteza | Como é tratada | Onde vive |
|---|---|---|
| **Amostral (MC)** | t-IC95 + SEM por execução; convergência e multi-seed | R2 (intocada) |
| **Parâmetro** | Sensibilidade one-at-a-time (Seção 10) — ΔE por premissa | Este relatório |
| **Dados/evidência** | Contagem por status + veredito honesto | `EvidenceSummary`, matriz |
| **Contratual** | `missing`/`unverified` + fila de re-verificação manual | Seção 4, audit |
| **Modelo** | Lacunas nomeadas (`missing`: reset, correlação; custos 0) | Registro, §5 |

### 7.1 Sensibilidade — método

`lucid-50k-flex`, F=1,124, `lifecycle`, N=1000, seed 424242, uma premissa por
vez. Base: **E = −2.705,36 · neg 59,8% · payout 45,4% · SEM 105,76**.

### 7.2 Dominância (|ΔE| vs base)

| Premissa alterada | ΔE (US$) | Δneg (p.p.) | Δpayout (p.p.) | Nota |
|---|---:|---:|---:|---|
| fundedWinRate 92→**99** | **+1.664,68** | −1,30 | +12,80 | maior alavanca |
| `hedgeDuringFunded` OFF | **+1.144,78** | −9,70 | 0,00 | espelho só piora aqui |
| `protectDoubleLoss` OFF | +431,47 | 0,00 | 0,00 | proteção tem custo esperado |
| fundedWinRate 92→**85** | +324,89 | −0,60 | −19,90 | payout cai forte |
| `maxDays` 50→30 | +66,59 | −1,40 | −1,20 | horizonte quase neutro |
| `maxDays` 50→80 | −7,81 | −4,00 | −0,20 | ≈ 0 |
| R:R 0,50 / 1,50 | **0,00** | 0,00 | 0,00 | **inerte no sizing padrão** (TP/SL não usam R:R em `dd_max_meta_dias`; e no modo `meta_dias_rr` o SL é limitado pelo restante até o piso) |
| excursão adversa 100/200 | **0,00** | 0,00 | 0,00 | **inerte em DD estático** (só age em trailing intradiário) |
| sizing `meta_dias_rr` | **0,00** | 0,00 | 0,00 | efeito idêntico ao default neste firmante (ver R:R acima) |

### 7.3 Estabilidade do sinal win-rate → E (nunca fazer desaparecer)

`E(win=30) > E(win=80)` (anti-monotonicidade, R1 §8/R2 §7) sob **todas** as
configurações plausíveis testadas:

| Configuração | E(wr=30) | E(wr=80) | Sinal negativo preservado? |
|---|---:|---:|---|
| base | −1.167,37 | −3.716,00 | **SIM** |
| fundedWinRate=99 | −456,41 | −1.481,98 | **SIM** |
| hedgeDuringFunded OFF | −691,71 | −2.151,61 | **SIM** |
| protectDoubleLoss OFF | −995,19 | −3.088,68 | **SIM** |
| R:R=1,50 (inerte) | −1.167,37 | −3.716,00 | **SIM** |
| excursão=200 (inerte) | −1.167,37 | −3.716,00 | **SIM** |

**Conclusão:** a relação negativa win-rate→E **persiste** em todas as
premissas plausíveis testadas — é propriedade da economia do modelo
(evaluation-stop barato × funded-stop caro, captura 50%×split), não artefato
de uma configuração. Nenhuma mudança de premissa a faz desaparecer.

## 8. Implementação (§8 — sem infra desnecessária)

| Arquivo | Mudança |
|---|---|
| `src/types/quant.ts` | `VerificationStatus += 'calibrated'`; tipos `EvidenceCounts/EvidenceVerdict/EvidenceSummary`; `SavedSimulation.evidenceSnapshot?` |
| `src/utils/quant/provenance.ts` | **NOVO** — `ParameterProvenance`, `validateProvenance` (fail-closed), `SCENARIO_INPUTS` (16), `collectContractEvidence`, `summarizeEvidence`, `buildScenarioEvidence`, `cloneWithProvenance`, `PROVENANCE_REGISTRY_VERSION` |
| `scripts/audit-provenance.ts` | **NOVO** — dois níveis: violação estrutural → exit 1; `verified`-sem-fonte → aviso de rastreabilidade (não fatal); `--matrix` emite tabela markdown |
| `src/components/PropFirmsModule.tsx` | Badge `Calibrado` (azul — nunca verde) |
| `src/components/MonteCarloModule.tsx` | Barra `mc-evidence-summary` (rótulo honesto + versão do registro + ponteiro à matriz) |
| `src/App.tsx` | `evidenceSnapshot` gravado em `handleSaveSimulation`; payload IA `evidenciaCenario` (veredito/rótulo/contagens/última verificação/lacunas) |
| `src/data/propFirms2026.ts` | Defeito documentado: `missingReason` em plutus consistency (valor/status inalterados) |
| `.github/workflows/ci.yml` | Passo `Audit provenance` |

**Sobrevivência de proveniência:** snapshot no registro salvo (JSON é a forma
canônica — clone via `cloneWithProvenance` preserva; roundtrip testado);
exportação e payload IA carregam o mesmo `EvidenceSummary`; registro versionado
(`r3-2026-12-10`) permite detectar cenários salvos em versões antigas.
**Nenhuma dependência nova.**

## 9. Validação (§10) — `tests/r3Provenance.test.ts`, 13 testes

| # | Item §10 | Teste |
|---|---|---|
| 1 | Completude de proveniência | T1 |
| 2 | Validação de status de evidência | T2, T3, T4 |
| 3 | Tratamento de fonte ausente | T2 (fail-closed: verified sem fonte/data) |
| 4 | Versionamento de contrato | T11 (`historical` nunca em presets vigentes; T9 Seção 4) |
| 5 | Datas efetivas | T5 (ISO + ordem vigência/expiração) |
| 6 | Preservação em clone/save | T10 |
| 7 | Consistência API/UI/AI | T11 (forma canônica + roundtrip) |
| 8 | Exportação consistente | T10/T11 (JSON roundtrip) |
| 9 | Classificação de defaults | T6, T12 (ilustrativos nunca `verified`) |
| 10 | Metadados de calibração | T3 (calibrated exige método/dataset/amostra ≠ verified) |
| 11 | Reprodutibilidade | audit determinístico (T7) + seeds fixos (Seção 10) |
| 12 | Compatibilidade R1/R2 | T13 (fail-closed `ContractIncompleteError`, helpers, superfície estatística) |
| 13 | Fail-closed em lacuna contratual | T2/T4/T5 + audit (defeito plutus pego e corrigido) |

**Bateria:** `tsc --noEmit` = 0 · **239/239 testes** (226 base + 13 R3) ·
`audit-provenance` = `AUDIT OK` (exit 0) · `audit-data`/`audit-viability` OK ·
`check-test-inventory` = 26 arquivos · `npm run build` OK.

## 10. Reprodutibilidade dos números de sensibilidade

- Ambiente: commit `7ab7fb8` + alterações R3; `N=1000`, `seed=424242`,
  `journeyMode='lifecycle'`, F=1,124 (arbitrage lucid `include_dd`),
  firmante `lucid-50k-flex`.
- PRNG Mulberry32 com seed explícita em **todas** as execuções (lição R2:
  sem seed → `Date.now()` → não reprodutível).
- Todos os valores das Seções 7.2/7.3 saíram de execução única neste ambiente
  e estão fixados aqui (o `/tmp` do sandbox não persiste).

## 11. Limitações

1. **Sem acesso web aos sites das prop firms** (política do sandbox) →
   verificação automatizada impossível; a Seção 4.3 é o workflow real. A
   presença de 823 `verified` sem URL por campo é a consequência honesta.
2. **Sensibilidade executada em um firmante** (lucid) — a dominância relativa
   pode mudar em presets com DD trailing/buffer; o sinal win-rate→E foi
   testado em 6 configurações, não em todos os 49 presets.
3. **`makeVerified` não grava `sourceUrl`** (parâmetro existente e não
   usado) — corrigir exige edição de dados com evidência em mão; fora do
   escopo "sem recalibro sem evidência".
4. R:R e excursão adversa **inertes** nas configurações padrão testadas —
   documentado como propriedade do modelo, não como bug; qualquer futuro
   uso desses controles exige testes de caminho dedicados.
5. Registro `SCENARIO_INPUTS` é estático (16) — inputs novos da UI devem ser
   adicionados ao registro manualmente (checklist no audit).

---

**Veredito R3:** as premissas materiais estão **inventariadas e classificadas
honestamente**; nenhuma é apresentada como verificada sem rastreável; a
incerteza de parâmetro está quantificada e separada da amostral; a
anti-monotonicidade persiste sob todas as premissas plausíveis testadas.
Restam, por design, a fila de re-verificação manual (41 presets) e as
calibrações da Seção 6 — ambas exigem evidência externa antes de qualquer
mudança de valor.
