# Integração unificada · reconciliação contratual

Páginas oficiais consultadas em 2026-12-22. "Vigência" só aparece quando a fonte a publica. Os registros completos, com evidência por campo, estão em `src/data/stageC/*`, `src/data/fundingPipsContract.ts` e `src/data/propFirms2026.ts`.

Situação: **V** verificado na fonte · **C** conflito oficial em aberto · **P** parcial ou não verificado.

Os valores da tabela são cobertos por `tests/unifiedOfficialValues.test.ts` (transcritos das páginas, não do código) e as regras de ciclo por `tests/unifiedCrossFirm.test.ts`.

## Lucid Trading

Valores na ordem 25K / 50K / 100K / 150K. Reset da sessão: 18:00 `America/New_York` nos 11 presets por tamanho; os 3 legados guardam 17:00, sem efeito no cálculo porque não têm daily loss. Fontes: `support.lucidtrading.com/en/articles/<id>`.

### LucidFlex — `lucidFlex.ts`

| Regra | Fase | Valor | Fonte e trecho | Sit. |
|---|---|---|---|---|
| Meta | avaliação | $1.250 / 3.000 / 6.000 / 9.000 | 12945790 | V |
| Consistência | avaliação | 40% (50% com add-on) | 12945805: "must be 40% or less" | V |
| Dias mínimos | avaliação | 3 (2 com add-on) | 12945790 | V |
| MLL | ambas | $1.000 / 2.000 / 3.000 / 4.500, trailing no maior fechamento, trava em inicial + $100 | 12945815 | V |
| Piso após pedir saque | funded | vai para inicial + $100 | 12945815: "Once you request a payout … your MLL automatically adjusts to the Locked MLL Balance" | V, **aplicado agora** |
| Lucro líquido do ciclo | funded | positivo em cada ciclo | 12945796: "positive net profit (even just $1) during each payout cycle" | V, **aplicado agora** |
| Dias com lucro | funded | 5 dias ≥ $100 / 150 / 200 / 250 | 12945796 | V |
| Saque | funded | 50% do lucro até $1.000 / 2.000 / 2.500 / 3.000; mínimo $500; 90/10; até 5 saques | 12945796 | V (limite de 5 não simulado) |
| Daily loss | ambas | opcional; preset registra a opção Off | 16226050 | V; valores da opção On não publicados |
| Scaling Plan | funded | existe, sem termos no artigo | 12945795 | P, não simulado |

### LucidPro — `lucidTrading.ts`

| Regra | Fase | Valor | Fonte e trecho | Sit. |
|---|---|---|---|---|
| Meta | avaliação | $1.250 / 3.000 / 6.000 / 9.000 | 12890029 | V |
| Dias mínimos | avaliação | 1 | 12890029: "Pass the evaluation in one trading day" | V |
| MLL | ambas | $1.000 / 2.000 / 3.000 / 4.500, mesma mecânica de fechamento | 12890136 | V |
| Daily loss (suave) | avaliação | nenhum / $1.200 / 1.800 / 2.700 | 12890029, 12890122 | V |
| Daily loss 25K | funded | **None** (12890122) × **$600** (12890069) | as duas páginas seguem divergentes | **C**: preset 25K não materializado |
| LucidScale | funded | 60% do maior lucro de fechamento após o Initial Trail Balance | 12890122 | V, não simulado |
| Consistência | funded | 40% do lucro **do ciclo**; vigência 2025-11-28 (antes, 35%) | 12890092: "40% of your total profit during the payout cycle"; 12890109: "resets … after each payout" | V, **base do ciclo aplicada agora** |
| Meta do ciclo | funded | $250 / 500 / 750 / 1.000 | 12890092: "This profit goal resets after each payout" | V, **aplicada agora** |
| Buffer | funded | MLL + $100, não sacável | 12890092 | V |
| Teto | funded | 1º: $1.000 / 2.000 / 2.500 / 3.000; 2º em diante: $1.500 / 2.500 / 3.000 / 3.500 | 12890092 | V; motor usa sempre o do 1º |
| Janela de saque | funded | nenhuma | 12890092: "There is no fixed payout window" | V |

### LucidDirect — `lucidDirect.ts`

| Regra | Valor | Fonte | Sit. |
|---|---|---|---|
| Avaliação | não existe | 12890148 | V |
| MLL | $1.000 / 2.000 / 3.500 / 5.000 | 12890148, 12890192 | V; listagem da loja diz $1.500 no 25K |
| Daily loss (suave) | nenhum / $1.200 / 2.100 / 3.000, depois LucidScale | 12890148 | V; LucidScale não simulado |
| Consistência | 20% do lucro do ciclo | 12890164 | V, **base do ciclo aplicada agora** |
| Meta do ciclo | 1ª: $1.500 / 3.000 / 6.000 / 9.000; seguintes: $1.250 / 2.500 / 3.500 / 4.500 | 12890164: "minimum profit goal during each payout cycle … resets to $0" | V, **aplicada agora** |
| Teto | saques 1–3: $1.000 / 2.000 / 2.500 / 3.000; 4–5: $1.000 / 2.500 / 3.000 / 3.500 | 12890164 | V; motor usa sempre o dos saques 1–3 |

### LucidDaily — `luciddaily.ts`

Continua sem preset. A consistência da avaliação segue em conflito: 50% nos artigos 15996664 e 15998336; 40% como "standard" (30% e 50% como add-on) em 16033858. Reset, posição no fim de semana e preço do add-on não são publicados. Notícias: proibidas, violação dura (15997244).

### Hedge na Lucid

Artigo 11404734: "all forms of hedging, including but not limited to" contas próprias, entre usuários e "between different firms or funded platforms". A corretora pessoal externa não é citada. Tratamento: não autorizado, com pergunta registrada em `firmPolicies.ts`.

### Registros Lucid antigos

| ID | Situação |
|---|---|
| `lucid-50k-flex` | **Diverge** da fonte: usa drawdown estático de $2.000, sem consistência nem dias mínimos; preço $98. Números preservados por decisão registrada (ver finding A-01); marcado como bloqueado e com alerta. |
| `lucid-lucidflex-50k`, `lucid-lucidflex-25k` | Conferem com a configuração de add-on de 50% (2 dias). Receberam piso após saque e lucro de ciclo. A pequena folga do add-on (≈52%) não é modelada: conservador. |

## Funding Pips

Fontes: `fundingpips.com/terms-and-conditions`, `/2-step-standard`, `/2-step-pro`, `/trading-objectives`. Reset: 00:00 `Europe/Berlin` (T&C: CEST/horário do servidor).

| Regra | Standard | Pro | Fonte | Sit. |
|---|---|---|---|---|
| Metas | 8% / 5% | 6% / 6% | T&C §8; páginas dos produtos | V |
| Perda máxima | 10% do inicial, estática | 6% | T&C §8 | V |
| Daily loss | 3% **ou** 5% (escolha na compra) | 3% | páginas dos produtos | V; presets usam 5% no Standard |
| Base do daily loss | maior entre saldo e equity às 00:00 | igual | T&C §8b | V na fonte; preset mantido `unverified` até ratificação |
| Dias mínimos | 3 com 5%; nenhum com 3% | 0 | T&C §8; `/2-step-standard` mostra 3 | V |
| Ciclo de saque | quinzenal 80% (modelado); semanal 60% e On Demand 100% não modelados | semanal 80%; On Demand não modelado | páginas e registro | P |
| Teto, percentual e mínimo de saque | sem fonte campo a campo | igual | — | P |
| Reembolso | T&C: taxas não reembolsáveis; blog cita reembolso na 4ª recompensa | igual | — | **C** |
| Notícias | ±5 min na conta Master | igual | `/trading-objectives` | V, **preset corrigido** |
| Hedge | proibido, inclusive com contas em "other providers" | igual | T&C §9 e Apêndice B §3 | V |
| 2-Step Flex, meta da fase 2 | 6% (T&C) × 8% (`/trading-objectives`) | — | — | **C**, produto fora do catálogo |

Nenhum status da Funding Pips foi promovido.

## Topstep

Fontes: `help.topstep.com/en/articles/<id>`. Detalhes: `topstep-2026-12-auditoria.md`.

| Regra | Valor (50K) | Fonte | Sit. |
|---|---|---|---|
| Meta, consistência, dias | $3.000; 55%; 2 dias | 8284197, 8284208 | V |
| MLL | $2.000; sobe no fechamento, verificado em tempo real; trava no saldo inicial | 8284204 | V |
| MLL após o 1º saque | $0 | 8284204 | V |
| Standard / Consistency | 5 dias ≥ $150, teto $2.000 / 3 dias, 40% do ciclo, teto $3.000 | 8284233 | V |
| Saque | 50% do saldo, mínimo $125, 90/10, taxa de $30 em ACH/wire | 8284233 | V; taxa não simulada |
| Brasil | novos clientes sem Trading Combine desde 2026-12-15 | 8284116 | V |
| Hedge | operação coordenada com contas não vinculadas ou de terceiros é proibida | 10296582 | **Sem autorização** (A1 aberto) |

## Perguntas exatas às firmas

1. **Topstep, Lucid e Funding Pips, hedge:** textos em inglês prontos em `HEDGING_POLICIES[].openQuestion` (`src/data/firmPolicies.ts`).
2. **Lucid, LucidDaily:** "Which evaluation Consistency Percentage applies to a LucidDaily account bought without add-ons: 40% (Customization) or 50% (Evaluation and Consistency articles)?"
3. **Lucid, LucidPro 25K:** "Is there a Daily Loss Limit on the funded 25K LucidPro account? The DLL article says None, the Funded Account article says $600."
4. **Funding Pips:** "Is the evaluation fee refundable, in which program and at which reward? What are the minimum, the cap and the percentage limits for a reward request?"
