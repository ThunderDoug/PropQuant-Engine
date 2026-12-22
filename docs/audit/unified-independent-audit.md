# Integração unificada · auditoria de segunda passada

Data: 2026-12-22.

**Limite desta auditoria:** foi feita pelo mesmo agente que fez a integração, numa passada separada. Os valores foram transcritos das páginas oficiais, sem consultar o código, e comparados com o preset final. Não substitui revisão por outra pessoa.

**Conclusão:** nenhum finding crítico. Os valores contratuais dos 11 presets Lucid por tamanho, 5 da Funding Pips e 2 da Topstep conferem com as fontes nos campos testados. Restam dois findings altos que dependem do dono ou das firmas.

## Abertos

| ID | Sev. | Presets | Evidência | Impacto | Correção proposta |
|---|---|---|---|---|---|
| A-01 | **Alta** | `lucid-50k-flex` (preset inicial do app) | 12945790, 12945815: MLL de fechamento com trava, 40% de consistência, 3 dias. Preset: drawdown estático, sem consistência, 0 dias, `verified`, `Ideal` | resultado otimista para quem usa o preset inicial | Marcado como bloqueado, com alerta. Corrigir os números muda 8 testes pinados e o preset inicial: decisão do dono. Alternativa pronta: `lucid-trading-lucidflex-50k` |
| A-02 | **Alta** | Topstep (2), Lucid (14), Funding Pips (5) | Topstep 10296582; Lucid 11404734; T&C §9 e Ap. B §3 da Funding Pips | a estratégia central do app pode encerrar a conta | Marca "Hedge sem autorização" na tela e nas exportações. Só a resposta escrita da firma fecha |
| A-03 | Média | LucidPro (3), LucidFlex (4) e 3 legados | mesmos artigos | viabilidade `Ideal` numa firma que proíbe hedge entre firmas; a Funding Pips, com regra parecida, é `Incompatível` | Rebaixar exige aprovação do dono |
| A-04 | Média | LucidDaily (4 tamanhos) | 15996664 e 15998336: 50%; 16033858: 40% | sem preset | manter bloqueado; perguntar à Lucid |
| A-05 | Média | LucidPro 25K | 12890122: sem DLL; 12890069: $600 | sem preset | manter bloqueado; perguntar à Lucid |
| A-06 | Média | Funding Pips (5) | reembolso: T&C × blog; teto, mínimo e percentual sem fonte | preço líquido e saque são premissas | manter `unverified` |
| A-07 | Média | LucidDirect 100K e 150K | ver `unified-economic-validation.md` | com o ganho padrão de US$ 150/dia quase nenhuma conta saca | ajustar o ganho diário na simulação; padrão não alterado |
| A-08 | Média | presets já salvos no navegador | `catalogStorage` | catálogo salvo já na v4 mantém os presets antigos, sem as regras de ciclo | usar "restaurar presets"; a v4 nunca chegou à `main`, por isso a versão não mudou |
| A-09 | Média | todas | o lifecycle chamado direto, sem `freshAccountPerPhase`, ainda leva o lucro entre fases | só afeta código fora da tela | um teste existente fixa esse comportamento; mudar o default pede aprovação |
| A-10 | Baixa | Pro, Direct | 12890092, 12890164 | teto do 1º saque usado em todos: conservador | modelar tetos por saque |
| A-11 | Baixa | outras firmas | o lifecycle só reinicia a consistência após saque quando o preset declara lucro por ciclo; o Monte Carlo sempre reinicia | diferença entre os dois motores | unificar depois de confirmar cada firma |
| A-12 | Baixa | portfólio (visão de um passo) | `unifiedPortfolioSimulationEngine` usa a perda máxima digitada e não desconta saques | mostra oportunidade, não receita | documentado |
| A-13 | Baixa | outras firmas | presets citam "Hedge externo" sem fonte | pode ser lido como permissão | pesquisar firma a firma |
| A-14 | Baixa | presets criados pelo usuário | `PropFirmsModule.tsx`: viabilidade inicial `Ideal` | otimista por padrão | trocar para `Não avaliada`, com aprovação |
| A-15 | Baixa | Topstep | A9, A11 a A14 de `topstep-2026-12-auditoria.md` | taxa de $30, excursão adversa 0, débito de saque | como registrado |
| A-16 | Info | LucidPro, LucidDirect | páginas "Funded" dizem "No simulated payout caps"; as de saque publicam tetos | redação contraditória | adotados os tetos, conservador |
| A-17 | Info | `audit-integration-pipeline.tsx` | não roda no CI | roda só localmente | incluir no workflow |

A incerteza da Funding Pips sobre a base do daily loss (`unc-fp-daily-loss-basis`) agora tem apoio no T&C §8b. O registro segue aberto até o dono ratificar.

## Resolvidos

| ID | Sev. | Presets | Problema | Correção |
|---|---|---|---|---|
| R-01 | Alta | LucidDirect (4), LucidPro (3) | saque liberado sem a meta de lucro do ciclo | `cycleProfitGoalUsd` |
| R-02 | Alta | todos com fase de avaliação | portfólio levava o lucro da avaliação para a funded; oportunidade da Funding Pips 10K 4× maior no teste | `freshAccountPerPhase` ligado no app |
| R-03 | Alta | 11 Lucid por tamanho | lifecycle recusava janela de saque 0; o portfólio trocava o preset ativo por outro | 0 aceito, ausente bloqueia |
| R-04 | Alta | Lucid (3 legados) | hedge e arbitragem listados como permitidos | lista esvaziada, política criada |
| R-05 | Média | LucidFlex (4) e 2 legados | piso não subia após o 1º saque | `lockAfterFirstPayout` |
| R-06 | Média | Lucid (13) | consistência usava o lucro acumulado, não o do ciclo | `requireCycleNetProfit` |
| R-07 | Média | todos com daily loss | saque lido como daily loss na mesma sessão | referência desce com o saque |
| R-08 | Média | Funding Pips (5) | lifecycle ignorava `max_balance_equity` | mesma regra do diário |
| R-09 | Média | Funding Pips (5) | notícias marcadas como livres; alerta desatualizado | corrigidos |
| R-10 | Média | firmas sem lista de estratégias | texto padrão sugeria permissão | texto diz que não há informação |
