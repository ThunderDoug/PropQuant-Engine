# Auditoria Topstep: reconciliação, política e achados

Escopo: presets `topstep-50k` (XFA **Standard**) e `topstep-combine-50k-xfa` (XFA
**Consistency**), conta de US$ 50K, sobre `main` @ `704d8a6`. Primeira passada em 2026-12-21,
segunda em 2026-12-22 (UTC). Catálogo: `2026-dec-contractual-v3.1`.

> **Elegibilidade:** desde 15/12/2026, **novos** traders no Brasil só podem comprar
> Challenges (até 5 de cada tipo por mês). Não podem comprar Trading Combine nem Reset.
> Quem já era ativo não é afetado. Para um trader novo no Brasil, os dois presets não se
> aplicam, e o produto Challenge não está no catálogo.

## 1. Reconciliação

Antes = `topstep-50k` · `topstep-combine-50k-xfa`.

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
| Mínimo / % / split | 125 / 50% / 90% | idem | sem mudança | 8284233 |
| Notícias | "sem restrição" | limites temporários em notícias Tier-1 | "restrito" (campo não exibido) | 13613539 |
| Posição overnight | restrita | zerar até 15h10 CT | sem mudança | 8284197 |
| Hedge | "Hedge externo" como estratégia permitida | hedge e operação coordenada proibidos | nenhuma estratégia listada; avisos e selos (ver U1) | 10296582, 13747047 |
| Textos do preset | citavam DLL de 1000 e 50% | — | reescritos | — |
| Fontes no preset | só a homepage · nenhuma | — | artigos + `lastVerificationDate` | — |

`verificationStatus`, `viability` e a saída de `validateFirmContract` não mudaram.

## 2. Mudanças no código

### Motor

Três campos opcionais, ligados só nos presets Topstep. Comparando código antigo e novo
nos 49 presets (Monte Carlo com e sem excursão adversa, daily sim e elegibilidade), os
47 que não são Topstep dão saídas idênticas. O lifecycle ficou fora dessa comparação.

| Campo | Efeito | Onde |
|---|---|---|
| `maxDrawdown.realTimeBreach` | excursão adversa até o piso encerra a conta, mesmo com piso EOD | daily, Monte Carlo, lifecycle |
| `maxDrawdown.lockAfterFirstPayout` | após o 1º saque o piso vai para o saldo inicial | daily, Monte Carlo, elegibilidade, lifecycle |
| `fundedRules.requireCycleNetProfit` | exige lucro no ciclo e mede a consistência sobre ele; no lifecycle, o ciclo recomeça após o saque | elegibilidade, lifecycle |

### Disponibilidade, hedge e cobertura (`src/data/firmPolicies.ts`)

As políticas ficam no código, então valem também para catálogos já salvos no navegador.

- **Disponibilidade:** `getProgramAvailability(firma, país, novo|ativo)`. A interface
  assume Brasil e mostra aviso e selo. Não há bloqueio: o app não sabe se o usuário já
  era cliente.
- **Hedge:** `blocked_contractual_input`. Aviso na barra da firma, selo na tabela de
  mesas e no portfólio, e a mesma restrição enviada ao consultor IA.
- **Cobertura do modelo:** `TOPSTEP_MODEL_COVERAGE` alimenta o aviso "Modelo parcial".

### Edição pelo formulário (`src/utils/presetEdit.ts`)

O formulário mostra só parte do preset. Salvar agora faz um merge de 3 vias: o que o
usuário não mudou fica como estava. Um valor alterado vira `user_assumed`; trocar o método
de drawdown troca a regra inteira; preset oficial renomeado continua sendo da mesma firma.

### Catálogo salvo

A versão subiu para `2026-dec-contractual-v3.1`. Presets oficiais intocados recebem os
dados novos. Personalizados e editados são preservados; um preset Topstep editado mostra o
aviso de que correções não chegam a ele. A migração também devolve presets oficiais que o
usuário tinha apagado. "Restaurar 2026" troca tudo e **apaga os personalizados**.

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

**Pergunta a enviar à Topstep sobre U1** (também em `HEDGING_POLICIES[0].openQuestion`):

> May a trader hold, in a personal account at an outside (non-Topstep) broker, a position
> opposite to the one open in a $50K Trading Combine or Express Funded Account (for example
> NQ/MNQ against a US100 CFD) in order to offset risk? Does this fall under "coordinated
> trading ... including unconnected accounts or third parties" (Prohibited Conduct) or Terms
> of Use section 27? Is the answer the same for Combine, XFA and Live accounts?

## 4. Registro de achados (segunda passada)

| # | Sev. | Achado | Situação |
|---|---|---|---|
| A1 | Alta | O hedge externo, estratégia central do app, pode violar os Termos (U1). | **Aberto**: depende de resposta escrita da Topstep. Há avisos e selos. |
| A2 | Alta | Novos clientes no Brasil não podem comprar o Trading Combine e o app não dizia isso. | Corrigido: aviso e selo; presets mantidos para quem já é ativo. |
| A3 | Alta | Salvar pelo formulário trocava ou apagava dados de qualquer preset: mensalidade → 0, % máximo de saque 50 → 100, trava 0 → 100, flags novas, fontes, fuso do DLL, limites de posição. | Corrigido e testado nos 49 presets. |
| A4 | Média | Catálogo salvo não recebia as regras novas (versão igual). | Corrigido (`-v3.1`). |
| A5 | Média | Preset oficial já editado pelo usuário continua com as regras antigas. | **Aberto por desenho**: há aviso na barra. |
| A6 | Média | Ao editar a taxa de um plano por assinatura, a mensalidade ficava no valor antigo (os 24 planos por assinatura cobram a própria taxa). | Corrigido e testado. |
| A7 | Média | Na v4, a compatibilidade marca a Topstep como `simulation_compatible`, sem lacunas, e descreve errado o piso pós-saque. | Corrigido no patch da v4 (o arquivo não existe em `main`). |
| A8 | Baixa | O teste G2 da v4 usa `topstep-50k` como exemplo de trailing sem trava. | Corrigido no patch da v4. |
| A9 | Baixa | Scaling Plan e limite de contratos não entram nas simulações; a barra só avisa o limite. | **Aberto**. |
| A10 | Baixa | O dia do pedido de saque conta no ciclo seguinte (um dia otimista por ciclo). | **Aberto**. |
| A11 | Baixa | O MLL em tempo real só age com excursão adversa informada; o Monte Carlo usa 0 por padrão. | **Aberto**. |
| A12 | Baixa | Anterior a este trabalho: o lifecycle debita do saldo a parte do trader, não o saque bruto (toda firma com split < 100%). | **Aberto**. |
| A13 | Baixa | Anterior a este trabalho: daily e Monte Carlo não limitam a perda do dia ao DLL (não afeta a Topstep sem DLL). | **Aberto**. |
| A14 | Baixa | No celular, o aviso de política ocupa quase toda a primeira tela. | **Aberto**. |

Também não são modelados: taxa de US$ 30 por saque, Back2Funded, caminho sem ativação,
contas Live e Pro, Challenges, Static/Labs e Combine de $500K. Ciclos de mensalidade e
comissões são entrada do usuário. O TP funded de 150 e o acerto de 92% do Monte Carlo são
premissas, não dados.

## 5. Efeito no Monte Carlo

1000 jornadas, seed 202611, acerto 58%, R:R 0,75, TP funded 150, com exigência de
cobertura do hedge. Não é previsão validada.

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

**Alvo:** `arena/bbe5df26-propquant-engine` @ `8fa59fb`. É a v4
(`arena/5021f265-propquant-engine` @ `1ade564`) mais 11 commits, com CI verde: o estado
mais recente dela. O merge foi feito numa cópia temporária e **não foi publicado**.

Seis conflitos:

- `App.tsx`, `types/quant.ts`, `PropFirmsModule.tsx`: os dois lados mantidos.
- `ContextToolbar.tsx`: import de `firmPolicies` junto dos imports de tipos da v4.
- `eligibility.ts`: piso pós-saque chamado com `phaseHighWaterMark` **e** `true`.
- `catalogStorage.ts`: fica `2026-nov-contractual-v4`, diferente de `-v3` e `-v3.1`, então
  esses catálogos migram. Um catálogo salvo num preview da própria v4 (`-v4`) não migra;
  se ela já tiver usuários, escolha outra string.

Depois do merge, aplique `git apply docs/audit/topstep-v4-followup.patch` (A7, A8 e um
teste de integração).

Resultado na árvore resolvida com o patch: `tsc` sem erros, 608/608 testes, inventário,
três auditorias, auditoria do pipeline de integração com 0 problemas e build.

## Fontes

Artigos em `https://help.topstep.com/en/articles/<número>`. Lidos em 21 e relidos em 22/12:
8284116 (elegibilidade), 8284197, 8284204, 8284208, 8284215, 8284233, 10296582, 10490293,
11187768, 13613539, 14289835. Lidos só em 21/12: 8284099, 8284206, 13747047 e os Termos em
`https://www.topstep.com/terms-of-use`.
