# Auditoria Topstep: reconciliação, integração com a v4 e achados

Escopo: presets `topstep-50k` (XFA **Standard**) e `topstep-combine-50k-xfa` (XFA
**Consistency**), conta de US$ 50K. Passadas em 2026-12-21 e 2026-12-22 (UTC). Integrado
sobre `arena/bbe5df26-propquant-engine` @ `8fa59fb` (v4). Catálogo:
`2026-nov-contractual-v4`.

> **Status do gate de integração: bloqueado por A1**, o único achado de severidade alta
> aberto. Os demais critérios passam (§6).

> **Elegibilidade:** desde 15/12/2026, **novos** traders no Brasil só podem comprar
> Challenges (até 5 de cada tipo por mês). Não podem comprar Trading Combine nem Reset.
> Quem já era ativo não é afetado. Para um trader novo no Brasil, os dois presets não se
> aplicam, e o produto Challenge não está no catálogo.

## 1. Reconciliação

Antes = `topstep-50k` · `topstep-combine-50k-xfa` em `main` @ `704d8a6`.

| Regra | Antes | Oficial | Depois | Fonte |
|---|---|---|---|---|
| Mensalidade / reset | 49 · 49 | US$ 49; reset = mensalidade | sem mudança | 14289835 |
| Ativação XFA | 149 · 149 | US$ 149, ou caminho sem ativação a US$ 95/mês | sem mudança (só o caminho com taxa) | 14289835 |
| Meta do Combine | 3000 · 3000 | 3000 | sem mudança | 8284197 |
| MLL | 2000 trailing EOD **sem trava** (ambos) | trava no saldo inicial; vale em tempo real, com P&L aberto | `trailing_eod_locked`, offset 0, `realTimeBreach` | 8284204 |
| MLL após saque (XFA) | não modelado | após o 1º saque o MLL é US$ 0 | `lockAfterFirstPayout` | 8284204 |
| Daily Loss Limit | 1000 rígido · nenhum | opcional e desligado por padrão; quando ligado, só bloqueia o dia | nenhum · nenhum | 10490293 |
| Dias mínimos (Combine) | 2 · 3 | 2 | 2 · 2 | 8284197 |
| Consistência (Combine) | 50% do lucro · 55% da meta | melhor dia até 55%; se passar, a meta vira melhor dia ÷ 0,55 | 55% do lucro (ambos) | 8284197, 8284208 |
| Consistência (XFA) | nenhuma · 40% do saldo acumulado | Standard: nenhuma. Consistency: até 40% do lucro **do ciclo** | nenhuma · 40% do ciclo | 8284208 |
| Lucro líquido no ciclo | não exigido | positivo desde o último saque | exigido (`requireCycleNetProfit`) | 8284233 |
| Dias para saque | 5 × ≥ 200 · 5 × > 0 | Standard: 5 dias ≥ 150. Consistency: ≥ 3 dias operados | 5 × ≥ 150 · 3 | 8284208, 8284233 |
| Ciclo mínimo | 5 · 5 | (mesma regra acima) | 5 · 3 | 8284233 |
| Teto por saque | 5000 · 3000 | Standard 2000; Consistency 3000 | 2000 · 3000 | 8284233 |
| Mínimo / % / split / fee | 125 / 50% / 90%; fee de $30 ACH/Wire após split | idem; $500 gross − $50 split − $30 fee = $420 net | fee aplicada no cálculo; payout eligibility preservada | 8284233 |
| Notícias | "sem restrição" | limites temporários em notícias Tier-1 | "restrito" (campo não exibido) | 13613539 |
| Posição overnight | restrita | zerar até 15h10 CT | sem mudança | 8284197 |
| Hedge | "Hedge externo" como estratégia permitida | hedge e operação coordenada proibidos | nenhuma estratégia listada; avisos, selos e marcas (ver U1 e A1) | 10296582, 13747047 |
| Textos do preset | citavam DLL de 1000 e 50% | — | reescritos | — |
| Fontes no preset | só a homepage · nenhuma | — | artigos + `lastVerificationDate` | — |

`verificationStatus`, `viability` e a saída de `validateFirmContract` não mudaram.

## 2. Mudanças no código

### Motor

Três campos opcionais, ligados só nos presets Topstep.

| Campo | Efeito | Onde |
|---|---|---|
| `maxDrawdown.realTimeBreach` | excursão adversa até o piso encerra a conta, mesmo com piso EOD | daily, Monte Carlo, lifecycle |
| `maxDrawdown.lockAfterFirstPayout` | após o 1º saque o piso vai para o saldo inicial | daily, Monte Carlo, elegibilidade, lifecycle |
| `fundedRules.requireCycleNetProfit` | exige lucro no ciclo e mede a consistência sobre ele; no lifecycle, o ciclo recomeça após o saque | elegibilidade, lifecycle |

**Diferencial contra `8fa59fb`** nos 60 presets do catálogo, 2.520 saídas (validação,
compatibilidade, Monte Carlo, daily sim, lifecycle e elegibilidade):

- 58 presets que não são Topstep: dados e saídas idênticos.
- 2 presets Topstep: `validateFirmContract` idêntico; as demais saídas mudam como esperado
  e a compatibilidade passa de `simulation_compatible` para
  `compatible_with_limitations`.

### Disponibilidade, hedge e cobertura (`src/data/firmPolicies.ts`)

As políticas ficam no código, então valem também para catálogos já salvos no navegador.
Presets personalizados com "Topstep" no nome recebem as mesmas.

- **Disponibilidade:** `getProgramAvailability(firma, país, novo|ativo)`. A interface
  assume Brasil e mostra aviso e selo. Não há bloqueio: o app não sabe se o usuário já
  era cliente.
- **Hedge:** classificação `NOT_AUTHORIZED` para hedge em corretora pessoal externa; `PROHIBITED` entre contas próprias Topstep. O texto público não decide se a conta pessoal externa está no escopo, então a pergunta escrita segue aberta. O motor não suprime resultados; interface, CSV/JSON e histórico mostram status, viabilidade econômica, compatibilidade contratual e elegibilidade de execução como campos distintos. Valores com hedge são somente simulação. Registros antigos deixam de listar hedge como permitido.
- **Cobertura do modelo:** `TOPSTEP_MODEL_COVERAGE` alimenta o aviso “Modelo parcial”. MLL em tempo real só atua com excursão adversa informada; futuros XFA exibem Scaling Plan em unidades mini e o motor compara o lote da UI, mas valores de lotes lidos de imagem permanecem `unverified`. Limites temporários por produto, DLL opcional, horário de zeragem/inatividade, Live/Back2Funded não são simulados. Fee de payout agora aplicada nos dois XFAs 50K.

### Edição pelo formulário (`src/utils/presetEdit.ts`)

O formulário mostra só parte do preset. Salvar agora faz um merge de 3 vias: o que o
usuário não mudou fica como estava. Um valor alterado vira `user_assumed`; trocar o método
de drawdown troca a regra inteira; preset oficial renomeado continua sendo da mesma firma.

### Catálogo salvo

A versão continua `2026-nov-contractual-v4`. Catálogos `-v3` e `-v3.1` migram: presets
oficiais intocados recebem os dados novos; personalizados e editados são preservados (um
preset Topstep editado mostra o aviso de que correções não chegam a ele). A migração também
devolve presets oficiais que o usuário tinha apagado. "Restaurar 2026" troca tudo e
**apaga os personalizados**.

**Ressalva:** um catálogo já salvo como `-v4`, por um build da v4 anterior a esta
integração, não recebe as regras novas. Se a v4 já tiver chegado a usuários, é preciso
outra string de versão antes de publicar (o teste de release D8 fixa a atual).

## 3. Registro de incertezas

| # | Incerteza | Decisão | Impacto |
|---|---|---|---|
| U1 | Os termos proíbem operar em conjunto e fazer hedge "inclusive com contas não vinculadas ou de terceiros". Não citam literalmente a corretora externa do próprio trader, que é a estratégia deste app. | Tratado como sem autorização. `viability` mantida. | **Alto**: encerramento da conta e perda de saques. |
| U2 | Consistência do Combine: "abaixo de 55%" (8284197) ou "até 55%" (8284208). | O motor usa "até". O preset Consistency segue `unverified` nesse campo. | Só no caso exato de 55,00%. |
| U3 | Os degraus de escala da XFA aparecem apenas em imagem. Cópias não oficiais indicam 2 / 3 / 5 minis. | Não modelado. | Lotes na XFA podem ficar acima do permitido. |
| U4 | Limites temporários (metais, energia, notícias Tier-1) mudam sem aviso fixo. | Não modelado. | Lotes podem ficar acima do permitido. |
| U5 | O teto de saque dobra se o DLL for contratado na compra (oferta limitada desde 02/06/2026). | Não modelado. | Teto pode estar subestimado para quem aderiu. |
| U6 | O contrato separado de saque da XFA não foi lido. | — | Pode haver condições extras. |
| U7 | Quem entrou no dashboard novo antes de 12/01/2026 recebe 100% dos primeiros US$ 10 mil. | Preset usa 90%. | Saque subestimado para esses traders. |
| U8 | O dia do pedido de saque não conta para o ciclo seguinte, e o dia de negociação vira às 17h CT (8284233). | O motor supõe o pedido no fechamento do último dia, antes das 17h CT. | Quem pede depois perde mais um dia por ciclo do que o motor mostra. |

**Pergunta a enviar à Topstep sobre U1** (também em `HEDGING_POLICIES[0].openQuestion`):

> May a trader hold, in a personal account at an outside (non-Topstep) broker, a position
> opposite to the one open in a $50K Trading Combine or Express Funded Account (for example
> NQ/MNQ against a US100 CFD) in order to offset risk? Does this fall under "coordinated
> trading ... including unconnected accounts or third parties" (Prohibited Conduct) or Terms
> of Use section 27? Is the answer the same for Combine, XFA and Live accounts?

## 4. Registro de achados

| # | Sev. | Achado | Situação |
|---|---|---|---|
| A1 | Alta | O hedge externo, estratégia central do app, pode violar os Termos (U1). | **Aberto, bloqueia o gate.** Depende de resposta escrita da Topstep. Por decisão do usuário, os números continuam, marcados como não autorizados em telas e exportações. |
| A2 | Alta | Novos clientes no Brasil não podem comprar o Trading Combine e o app não dizia isso. | Corrigido: aviso e selo; presets mantidos para quem já é ativo. |
| A3 | Alta | Salvar pelo formulário trocava ou apagava dados de qualquer preset: mensalidade → 0, % máximo de saque 50 → 100, trava 0 → 100, flags novas, fontes, fuso do DLL, limites de posição. | Corrigido e testado nos 49 presets. |
| A4 | Média | Catálogo salvo não recebia as regras novas. | Corrigido para `-v3` e `-v3.1`; ver a ressalva do `-v4` em §2. |
| A5 | Média | Preset oficial salvo na mesma versão pode conservar regras antigas. | **Parcial.** `ContextToolbar` compara o preset salvo com o catálogo e avisa; “Restaurar 2026” aplica as regras atuais. Valores editados pelo usuário não são sobrescritos.
| A6 | Média | Ao editar a taxa de um plano por assinatura, a mensalidade ficava no valor antigo (os 24 planos por assinatura cobram a própria taxa). | Corrigido e testado. |
| A7 | Média | A v4 marcava a Topstep como `simulation_compatible`, sem lacunas, e descrevia errado o piso pós-saque. | Corrigido. |
| A8 | Baixa | O teste G2 da v4 usava `topstep-50k` como exemplo de trailing sem trava. | Corrigido. |
| A9 | Baixa | Scaling Plan XFA e limites de contrato não reduzem P&L das simulações. | **Parcial.** A UI exibe/compara o XFA Scaling Plan; lote de degraus retirados de imagem segue `unverified`. Nenhum limite corta as simulações em USD.
| A10 | Baixa | O dia do pedido de saque contaria no ciclo seguinte. | Não procede: lifecycle e Monte Carlo começam o ciclo seguinte no dia posterior (há teste). Premissa em U8. |
| A11 | Baixa | O MLL em tempo real só age com excursão adversa informada; o Monte Carlo usa 0 por padrão. | **Aberto, adiado.** Não há dado de excursão intradiária, e inventar uma distribuição fabricaria resultados. É lacuna material. |
| A12 | Baixa | Lifecycle antes debitava do saldo o cash recebido, não o valor bruto do payout. | **Corrigido.** Débito bruto agora é consistente com split e taxa de transferência; cash recebido continua explícito e distinto.
| A13 | Baixa | Perda diária podia ultrapassar o DLL assumido nas trajetórias. | **Corrigido e testado.** Daily, Monte Carlo e lifecycle param a perda no menor entre DLL e drawdown remanescente; custo/slippage só entra quando explicitamente configurado.
| A14 | Baixa | No celular, o aviso de política ocupa quase toda a primeira tela. | **Aberto, adiado.** Encurtar esconderia parte de um aviso legal; é uma escolha de layout do dono do produto. |
| A15 | Baixa | Registro salvo no formato legado, ou preset v3 editado, listava hedge como estratégia permitida na Topstep. | Corrigido: removido na carga. |

Também não são modelados: Back2Funded, caminho sem ativação, contas Live e Pro, Challenges,
Static/Labs e Combine de $500K. Ciclos de mensalidade e comissões são entrada do usuário.
O TP funded de 150 e o acerto de 92% do Monte Carlo são premissas, não dados.

## 5. Efeito no Monte Carlo

1000 jornadas, seed 202611, acerto 58%, R:R 0,75, TP funded 150, com exigência de
cobertura do hedge. Os mesmos valores em `main` e em `8fa59fb`. Não é previsão validada.

| Preset | Jornadas com saque | Stops na avaliação | Stops na funded | Líquido esperado |
|---|---|---|---|---|
| `topstep-50k` | 0 → 269 | 681 → 678 | 319 → 309 | −4185 → −3206 |
| `topstep-combine-50k-xfa` | 148 → 294 | 818 → 673 | 157 → 326 | −1694 → −2862 |

- `topstep-50k` não tinha nenhum saque porque o dia qualificado exigia 200 e o TP funded
  é 150. Nele, o MLL zerado após o saque custa cerca de 780 no líquido (−2479 → −3262).
- O líquido do preset Consistency piora sobretudo por dois passos (aplicados em
  sequência): dias mínimos 3 → 2, que muda o alvo diário do simulador de 1000 para 1500
  (−1694 → −2651), e ciclo de saque de 5 → 3 dias (−2651 → −4456). O piso pós-saque
  depois melhora o número (−4456 → −2874), e a exigência de lucro no ciclo quase não o
  altera (−2862).

## 6. Integração com a v4

**Base:** `arena/bbe5df26-propquant-engine` @ `8fa59fb`, a v4
(`arena/5021f265-propquant-engine` @ `1ade564`) mais 11 commits.

1. Merge do PR #21 (`cbc6d40`), commit `d0d0be6`. Seis conflitos:
   - `App.tsx`, `types/quant.ts`, `PropFirmsModule.tsx`: os dois lados mantidos.
   - `ContextToolbar.tsx`: import de `firmPolicies` junto dos imports de tipos da v4.
   - `eligibility.ts`: piso pós-saque chamado com `phaseHighWaterMark` **e** `true`.
   - `catalogStorage.ts`: fica `2026-nov-contractual-v4`.
2. Commit `b4f7d15`: compatibilidade com lacunas materiais (A7), teste G2 (A8) e teste de
   integração.
3. Commit do gate: marcas de A1 em telas e exportações, lacunas da taxa de saque, do MLL em
   tempo real e da autorização de hedge, limpeza de registros salvos (A15) e testes.

**Validação na árvore final:** `tsc` sem erros; 614/614 testes; inventário (57 arquivos);
build; três auditorias; auditoria do pipeline de integração com 0 problemas (19
compatíveis, 31 com limitações, 10 bloqueados); diferencial de §2.

## Fora do escopo, não alterado

Três presets Lucid legados listam hedge ou arbitragem como estratégia permitida, com
`viability` `Ideal`: `lucid-50k-flex` ("Hedging em conta externa"), `lucid-lucidflex-50k` e
`lucid-lucidflex-25k`. As transcrições em `src/data/stageC/lucidFlex.ts` e
`lucidTrading.ts` dizem o contrário: "Hedging is strictly prohibited across accounts and
with other firms". Vale uma revisão própria.

## Fontes

Artigos em `https://help.topstep.com/en/articles/<número>`. Lidos em 21 e relidos em 22/12:
8284116 (elegibilidade), 8284197, 8284204, 8284208, 8284215, 8284233, 10296582, 10490293,
13613539, 14289835. Lido em 22/12: 11187768. Lidos só em 21/12: 8284099, 8284206, 13747047
e os Termos em `https://www.topstep.com/terms-of-use`.
