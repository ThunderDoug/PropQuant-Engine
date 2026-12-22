# Not Found — Deep Research Handoff

Consulta de fontes oficiais realizada em 2026-12-22. “Not Found” significa que a informação específica não foi localizada ou não concilia o conflito nas fontes públicas examinadas; não significa que a regra não exista. Nenhuma ausência vira “ilimitado”, permissão ou regra nova. São perguntas de pesquisa/atendimento, não autorização para execução.

## H-01 — Topstep · posição oposta em corretora pessoal externa

- **Buscado:** Prohibited Conduct 10296582, Understanding Hedging 13747047, parâmetros Combine/XFA e termos públicos. As páginas proíbem posições opostas entre contas próprias e coordenação com contas não vinculadas/terceiros. A documentação não afirma de forma inequívoca se uma conta pessoal em corretora de varejo externa, sem conta Topstep, cai na regra.
- **Não encontrado:** exceção escrita ou autorização para manter a posição oposta na corretora pessoal externa.
- **Pergunta exata:** “May a trader hold, in a personal account at an outside (non-Topstep) broker, a position opposite to the one open in a $50K Trading Combine or Express Funded Account (for example NQ/MNQ against a US100 CFD) in order to offset risk? Does this fall under ‘coordinated trading ... including unconnected accounts or third parties’ (Prohibited Conduct) or Terms of Use section 27? Is the answer the same for Combine, XFA and Live accounts?”
- **Afeta:** Topstep Trading Combine 50K, XFA Standard 50K e XFA Consistency 50K; a resposta também deve dizer se vale para tamanhos/programas Live.
- **Código/status:** `NOT_AUTHORIZED` para corretora pessoal externa; hedge entre contas próprias Topstep `PROHIBITED`. A simulação econômica continua; nenhuma execução real é habilitada.

## H-02 — Lucid · LucidDaily, consistência da avaliação

- **Buscado:** LucidDaily Evaluation 15996664/15998336, Customization 16033858, consistência e informação de add-ons.
- **Não encontrado:** declaração de prevalência/escopo que resolva 50% (Evaluation/Consistency) versus 40% standard (Customization) para a configuração comprada sem add-on; o artigo de configuração tampouco liga inequivocamente a redação da consistência ao DLL/drawdown adquirido.
- **Pergunta exata:** “For a LucidDaily evaluation purchased with no consistency add-on, is the required evaluation consistency 40% (Customization article 16033858) or 50% (Evaluation/Consistency articles 15996664 and 15998336)? Does the 50% setting require a separately purchased add-on, and which drawdown/DLL configuration applies to the default checkout?”
- **Afeta:** LucidDaily 25K/50K/100K/150K, fase de avaliação e configuração sem add-on.
- **Código/status:** conflito permanece; 0 presets LucidDaily no catálogo. Sem desempate por cronologia ou inferência.

## H-03 — Lucid · DLL da LucidPro funded 25K

- **Buscado:** LucidPro Daily Loss Limit Rules 12890122, Funded Account 12890069 e Customization 16226068.
- **Não encontrado:** reconciliação entre “None” na tabela DLL (inclui evaluation e funded) e `$600` na tabela de conta funded. A página de customization confirma que desligar DLL remove a diária nas duas fases, mas não publica claramente preço nem escolha padrão para esta configuração 25K.
- **Pergunta exata:** “For a 25K LucidPro funded account with Daily Loss Limit turned on, is the fixed DLL $600 or None? Please identify the controlling article and confirm whether turning the DLL off is an available purchase configuration for 25K and its price.”
- **Afeta:** LucidPro 25K, fase funded; catálogo não inclui este preset enquanto o conflito permanecer.

## H-04 — Lucid · reembolso LucidPro e LucidFlex

- **Buscado:** páginas de avaliação, funded, payouts, customization, FAQ e políticas públicas de reembolso acessíveis.
- **Não encontrado:** regra oficial específica dizendo se e quando a taxa de avaliação Pro/Flex é reembolsada. Silêncio não foi tratado como “sem reembolso” nem como reembolso presumido.
- **Pergunta exata:** “Is the initial evaluation fee for a LucidPro / LucidFlex account refunded after any payout or after a specified payout number? If yes, what fee amount, account sizes, purchase dates and payout conditions apply?”
- **Afeta:** LucidPro 50K/100K/150K e LucidFlex 25K/50K/100K/150K; custo de vida útil, break-even e pagamento no lifecycle. Campos seguem unverified.

## H-05 — Lucid · conta legada LucidDirect payout 6+

- **Buscado:** tabela LucidDirect Payouts 12890164, estrutura Live atual 16558826 e artigo “LucidDirect Live (Legacy)” 13425070.
- **Não encontrado:** a tabela de payout 1–3/4–5 não informa o teto em dólar do antigo sexto e último saque. A estrutura atual diz que Payout 5 é o máximo para Direct; o artigo legado confirma que havia uma 6ª solicitação em contas legadas, não o seu valor.
- **Pergunta exata:** “For a legacy LucidDirect account governed by the former six-payout structure, what is the maximum gross payout request on payout 6, by account size? Does the cap apply before or after the 90/10 split, and how does payout 6 affect the account balance/drawdown?”
- **Afeta:** LucidDirect 25K/50K/100K/150K, somente versões legadas elegíveis a seis saques. Nenhum valor foi inferido para o preset atual.

## H-06 — Funding Pips · teto monetário de rewards

- **Buscado:** 2 Step Standard 34501809112081, 2 Step Pro 34502027344017, Compare Account Models 48368490585105, Reward Cycles 54044591989777, Reward Methods 34504564970385 e Request a Reward 54044407876625.
- **Não encontrado:** teto nominal ou percentual por reward/ciclo, por modelo e tamanho. O mínimo de 1% está publicado; ele não determina o teto. Solicitar parte do lucro tampouco declara que não existe teto.
- **Pergunta exata:** “For each current 2 Step Standard and 2 Step Pro Master account size, is there a maximum gross Reward per request, per cycle, or over the life of the account, separately for Weekly, Bi-Weekly and On Demand? Does the 1% minimum apply before or after the FundingPips split, and does any transfer-method cap supersede it?”
- **Afeta:** FP Standard 10K/25K/100K e Pro 10K/100K nos presets; futuros tamanhos oficiais somente após pesquisa. O campo `maxPayoutUsd` permanece `null/unverified` e não significa ilimitado.

## H-07 — Funding Pips · preço de checkout segundo DLL 3%/5%

- **Buscado:** ajuda oficial, termos, páginas Standard/Pro, programa público e materiais de rewards.
- **Não encontrado:** tabela oficial estável que associa, por tamanho e cupom/região, o preço de checkout às configurações diária 3%/5%; os valores anteriores são promo/listing e variam. Nenhum preço foi corrigido a partir de cópia secundária.
- **Pergunta exata:** “What is the current full, non-promotional evaluation price for each 2 Step Standard size with the 3% and 5% Daily Loss configurations, and each 2 Step Pro size? Please provide the date/account-creation scope and explain how discount codes or resets affect the fee refunded on Standard’s fourth Reward.”
- **Afeta:** preços das cinco configurações Funding Pips listadas; fee remains unverified/missing, sem alterar os valores usados por análises históricas.

## H-08 — Topstep · Scaling Plan XFA, tabela textual

- **Buscado:** Scaling Plan 8284223, XFA Parameters 8284215 e exemplo oficial de restrição/escala 13613539. O texto oficial confirma saldo de 50K: abaixo de $1.500, $1.500 e $2.000 como faixas; uma tabela em imagem oferece lotes. Cópias de terceiros dessa imagem foram comparadas entre si, mas não são texto oficial.
- **Não encontrado:** tabela oficial pesquisável/legível em texto para cada tamanho e as quantidades de contratos de cada degrau; a imagem não pôde ser obtida diretamente no texto da página.
- **Pergunta exata:** “Please provide the official Express Funded Account Scaling Plan as a text table for 50K, 100K and 150K, with the exact mini/micro maximum at each balance threshold, whether balance is start-of-day or end-of-day, and the effective time after a payout.”
- **Afeta:** XFA Standard e Consistency, 50K; lotes do meio da tabela seguem `unverified` e são apresentados como alerta de tamanho, sem serem aplicados ou anunciados como autorizados.

## H-09 — Funding Pips · Striking para contratos On Demand antigos

- **Buscado:** Reward Cycles 54044591989777 e páginas Standard/Pro (revisadas em dezembro de 2026).
- **Não encontrado:** a tabela pós-7/12/2026 é publicada, mas o conjunto completo para reward cycles escolhidos antes da data só deve ser aplicado a contas legadas específicas; a conta, a data de ativação do ciclo e as advertências registradas precisam ser confirmadas no dashboard.
- **Pergunta exata:** “For this account and its On Demand cycle selected on [date], which Striking table applies (three-warning or four-warning), how many warnings are currently recorded, and does any warning/profit deduction carry across reward cycles?”
- **Afeta:** contas FP Master Standard/Pro On Demand abertas antes/depois de 07/12/2026. O avaliador aceita o número de avisos como entrada; não reconstrói transações.

## H-10 — Topstep · horário de corte e contagem do dia de payout

- **Buscado:** Topstep Payout Policy 8284233, XFA Parameters 8284215, Combine Parameters 8284197.
- **Não encontrado:** regra operacional única para a janela entre “day locks at 4:00 PM CT” (descrição oficial da payout policy) e “request submitted after 5:00 PM CT belongs to the next trading day” (nota/FAQ oficial). A janela 16:00–17:00 CT não foi conciliada por inferência. O dia do request não conta para o ciclo seguinte; sessão de trading 17:00–15:10 CT.
- **Pergunta exata:** “For an XFA payout request submitted between 4:00 PM and 5:00 PM CT, which trading day does Topstep assign as the request day, when does the payout-day lock close, and which day is excluded from the next set of winning days? Please confirm how this applies to XFA Standard and Consistency.”
- **Afeta:** XFA Standard e Consistency 50K; calendário de dias qualificadores após payout. O engine não modela clock/cutoff intraday; ciclo inicia no próximo passo/session supplied.
