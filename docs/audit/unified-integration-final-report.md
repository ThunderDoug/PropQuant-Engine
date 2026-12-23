# Lucid × Funding Pips × Topstep — finalização

**LUCID × FUNDING PIPS × TOPSTEP — TECHNICALLY COMPLETE — CONTRACTUAL FINDINGS REMAIN**

Escopo: fechar as regras, avaliações, comportamento de saque e avisos que podiam ser resolvidos pelo código, pelos testes e pelas páginas oficiais disponíveis em 2026-12-22. Nenhuma firma ou arquitetura foi acrescentada. A versão do catálogo continua `2026-nov-contractual-v4`; não houve inclusão ou remoção de presets.

## Resultado

- **Catálogo:** 60 presets / 23 firmas. LucidDaily segue com 0 presets; LucidPro 25K segue bloqueado. Os 3 registros Lucid legados permanecem para reprodutibilidade.
- **Hedge:** classificação única nos três escopos — contas próprias, outras mesas e corretora pessoal. A restrição não remove nem reduz o hedge das simulações.
- **Avaliações na interface/exports/histórico:** econômica, compatibilidade contratual e execução são campos diferentes. `viability` antigo permanece apenas como metadado histórico; não controla elegibilidade de carteira.
- **Padrão inicial:** `lucid-trading-lucidflex-50k`; `lucid-50k-flex` permanece como legado, não escolhido por ordem do array. Presets oficiais antigos não são silenciosamente sobrescritos em v4; recebem aviso e podem ser atualizados por “Restaurar 2026”.
- **Ciclo de vida:** lucro de avaliação não atravessa fases por padrão; saque debita da conta o valor bruto antes do split e da taxa; o último saque publicado encerra a simulação.
- **Auditoria independente externa:** não realizada. A segunda passada é do mesmo agente e está identificada como tal.

## O que já estava correto e foi preservado

- A segregação de regras por firma/programa/tamanho, os 60 IDs, a política fail-closed para campos materiais ausentes, a configuração v4, os Goldens 49, os fluxos de histórico e o princípio de que simulação não autoriza execução real.
- LucidDaily 40%/50% e LucidPro 25K DLL None/$600 seguem bloqueados, sem arbitragem entre fontes conflitantes.
- Funding Pips continua `unverified` como preset. O preço por configuração e o teto monetário de saque não foram inventados.
- Nenhuma calibração nem validação externa é alegada.

## Correções fechadas nesta etapa

1. **Hedge:** `PROHIBITED` (Lucid e Funding Pips), `NOT_AUTHORIZED` (Topstep quando a contraparte é uma corretora pessoal externa), `UNVERIFIED` quando não existe política conferida. Na Topstep, posições opostas entre contas próprias são `PROHIBITED`. Rótulos, avisos, tabela, carteira, consultor e exportações foram separados por status. A ausência de política não vira permissão.
2. **Avaliações:** a econômica é custo de entrada (taxa de avaliação + ativação) dividido pelo drawdown, com faixas explicitadas no código; a contratual descreve o status do hedge; a execução permanece “Somente simulação” ou “Exige revisão do titular”. Uma proibição jamais rebaixa o resultado econômico. A classificação é uma convenção comparativa, não previsão, evidência de rentabilidade ou calibração.
3. **LucidFlex:** escala oficial por lucro e tamanho entrou nos presets e no aviso de limite de lote. Pro e Direct: LucidScale de 60% do maior lucro de fechamento, acima do Initial Trail Balance, está modelado no limite diário do motor. Pro/Direct receberam teto diferenciado por número do saque; Flex/Pro/Direct encerram a jornada simulada após o quinto payout. Direct mantém tiers 1–3 e 4–5; não há faixa 6+ para conta nova.
4. **Topstep:** taxa de $30 por saque ACH/Wire foi aplicada depois do split em ambos XFAs de $50K. Exemplo oficial: $500 brutos, $50 de split e $30 de Wire/ACH = $420 recebidos. Escala XFA é mostrada e comparada ao tamanho, mas fica marcada **não verificada**: os limiares têm suporte oficial em texto; quantidades de lotes só foram legíveis em cópias de uma imagem oficial, sem texto acessível. O atraso/limite de dia do payout está explicado em `topstep-2026-12-auditoria.md`.
5. **Funding Pips:** as páginas oficiais 2 Step Standard, 2 Step Pro, Reward Cycles, Consistency Score, Reward Methods e Daily Loss confirmaram alvos, base/reset do DLL, ciclos, splits e mínimo. Standard Weekly 60% e Bi-Weekly 80% usam 7/14 dias corridos (aproximação em pregões: 5/10, pois o motor recebe sessões de negociação, não calendário). Pro Weekly 80% usa 7 corridos (5 pregões). On Demand modela consistência 35% sem reinício, sete dias de 0,5% que reiniciam, e Striking depois de 07/12/2026 como avisos explícitos (1º: metade do split; 2º: 20%; 3º: conta encerrada). A taxa de inscrição Standard é reembolsada no 4º reward. O preço e o teto em dólar continuam em aberto.
6. **Daily loss:** perdas da sessão param no menor valor entre o limite diário e o drawdown restante em Daily, Monte Carlo e lifecycle, usando excursão adversa informada quando disponível. Isso modela o corte sem alegar slippage nulo em conta real.
7. **Editabilidade:** a edição de teto nominal remove a antiga tabela por número de saque, sem deixar o teto velho escondido atrás do novo.

## Efeito econômico reproduzível

Protocolo: Monte Carlo da suíte, 2.000 runs, seed 7, horizonte de 60 sessões e as duas configurações documentadas `def`/`x3`; 120 saídas comparadas com o checkout de baseline `68e9340`. **30/120 saídas mudaram**, todas pertencentes a Lucid, Topstep ou Funding Pips. As outras 90 saídas ficaram idênticas. Mudanças incluem regras adicionadas, ciclo semanal/calendário da FP e taxa Topstep; não foram ajustadas para favorecer o resultado.

Exemplos — oportunidade de saque acumulada, 1.000 caminhos / 60 sessões / seed 7 / +1,2% em 60% dos dias e −1,0% em 40%, novo lifecycle com fases frescas:

| Preset | Antes | Depois | Probabilidade de oportunidade: antes → depois |
|---|---:|---:|---:|
| LucidPro 50K | $43.840 | $29.446 | 74,6% → 59,8% |
| LucidFlex 50K | $45.540 | $34.970 | 74,9% → 66,1% |
| Topstep 50K | $47.352 | $34.789 | 75,9% → 67,1% |
| Funding Pips Standard 10K | $6.894 | $7.812 | 64,0% → 70,7% |

A diferença na Funding Pips resulta do ciclo oficial de 14 dias corridos representado por dez pregões em vez do antigo pressuposto de 14 dias operados. É oportunidade, não caixa ou previsão. O dataset completo está em `docs/audit/unified-economic-validation.md`.

## Aberto — resposta externa necessária

A lista exata, com o que foi buscado, o que não foi encontrado, a pergunta literal e o programa/tamanho afetado, está em `docs/audit/finalization-deep-research-handoffs.md`. Em resumo:

- Topstep: se a proibição cobre a contraparte em corretora pessoal fora da plataforma.
- Lucid: consistência e configuração de compra do LucidDaily; DLL de funded Pro 25K; reembolso Pro/Flex; termos de conta Live legada Direct 6+.
- Funding Pips: teto monetário de saque (Standard/Pro e todos os tamanhos) e detalhe da taxa de preço por configuração 3%/5%. Não se extrapolou um teto ausente.
- Topstep scaling: imagem oficial acessível, mas não há tabela de lotes em texto oficial; números exibidos seguem rotulados como não verificados.

Uma pergunta não resolvida não impede a simulação econômica nem é convertida em autorização contratual.

## Verificação

- **662/662 testes**, 78 suítes.
- `tsc --noEmit`: passou.
- `npm run build`: passou (aviso existente de chunk >500 kB).
- Inventário: 60 arquivos de teste cobertos.
- `audit-data`: 60 presets, sem issues.
- `audit-viability`, `audit-provenance`, `audit-integration-pipeline`: executaram; pipeline reporta 0 issues. Auditoria de proveniência ainda lista os presets historicamente sem evidência por campo; isso não foi apagado nem chamado de verificado.
- Árvore/diff check e CI do commit final será atualizado após o push.

## Revisão de segunda passada

`unified-independent-audit.md` foi substituído por uma revisão final, não independente: findings resolvidos, parciais, contratuais ainda abertos, técnicos/limitações e pedidos de resposta externa estão separados. Não se afirma revisão independente.

## Reprodutibilidade e arquivos

Catálogo `2026-nov-contractual-v4` preservado; nenhuma versão foi silenciosamente promovida. Histórico preserva a versão que alimentou cada evento. Handoffs e resultados econômicos: documentos `finalization-deep-research-handoffs.md` e `unified-economic-validation.md`.

Branch `arena/d67498fd-propquant-engine`. Implementação e testes: commit `c58a7d89776a66516ac97f1425ac17120d30dc24`; GitHub CI run `51073220963` (push em `c58a7d8`), conclusão `success`. Este relatório é atualizado num commit documental subsequente da mesma branch. PR #21 não foi mesclado nem fechado; `main` e deploy permanecem intocados.
