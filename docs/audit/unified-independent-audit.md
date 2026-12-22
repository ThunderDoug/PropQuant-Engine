# Lucid × Funding Pips × Topstep · auditoria de segunda passada

**Data:** 2026-12-22 · **Tipo:** revisão de segunda passada pelo mesmo agente, não auditoria independente externa.

Fontes oficiais e trechos foram relidos antes da comparação com regras, tipos, exportações e testes. Código e regras foram comparados em uma passada separada da edição. Não foi alegada calibração, evidência de mercado ou aprovação de compliance.

## Resumo de achados

| Categoria | Resultado | Ação |
|---|---|---|
| Resolvidos por código/evidência | hedge separado de economia; default legado; payout cap-by-number; escala Flex/LucidScale; limite de 5; taxa Topstep; ciclos FP confirmados; fee gross debit; fases frescas; cap de daily loss; ratings e exportação | testes de regressão por achado |
| Parcialmente resolvidos | escala Topstep publicada só em imagem; sessões de dias corridos FP aproximadas a pregões; LucidDirect legado 6+; topologia de conta live e restrições de execução além do app | avisos e handoffs; sem extrapolar |
| Contratual externo em aberto | personal broker hedge na Topstep; LucidDaily 40/50; DLL LucidPro 25K; refund LucidPro/Flex; Funding Pips teto monetário e preço; Topstep XFA scaling em texto | H-01—H-09 em `finalization-deep-research-handoffs.md` |
| Técnico em aberto | topologia detalhada da promoção para Live; preço do checkout e termos históricos por contrato; limit/tick-level execution | limitações explicitadas; fora do escopo autorizado |
| Exige resposta por escrito | hedge em conta pessoal externa; regra/custo da versão legada; qualquer autorização que habilite operação real | execução permanece desabilitada pela classificação “Somente simulação” |

## Achados resolvidos

- **A-01:** o app abre no preset oficial `lucid-trading-lucidflex-50k`. O registro legado `lucid-50k-flex` continua preservado para replay, mas deixa de ser o fallback e mostra aviso de regras antigas.
- **A-02/A-03:** `PERMITTED / PROHIBITED / NOT_AUTHORIZED / UNVERIFIED` são estados separados. Lucid e Funding Pips explicitamente proíbem hedge; Topstep proíbe oposição entre contas próprias, e corretora pessoal externa segue não autorizada. Economia do hedge é sempre modelada; não há rebaixamento econômico automático.
- **A-09:** lifecycle abre conta nova em transição por padrão; `false` é opt-in legado.
- **A-10:** tetos Pro a partir do segundo payout e Direct no payout 4 são aplicados; limite de cinco saques encerra jornada simulada sem inventar a conta Live.
- **A-12:** lifecycle debita do saldo a retirada bruta compatível com o líquido realizado após split/taxa.
- **A-13:** quando o path cruza DLL ou drawdown remanescente, as perdas simuladas param no menor limite. P&L já não passa pelo limite por construção.
- **A-14:** formulário de novo preset nasce `Não avaliada`, não `Ideal`.
- **Topstep:** transferência descontada após split, $30/saque; o payout de $500 dá $420 conforme o exemplo oficial. XFA Scaling Plan exibido como não verificado.
- **Funding Pips:** Standard Weekly 60% e Bi-Weekly 80%, Pro Weekly 80%, On Demand 100%, 35% consistency, 7 dias qualificados, Striking pós-07/12/2026 e mínimo foram registrados em perfis independentes. Presets Standard continuam no Bi-Weekly e Pro no Weekly; o registro de configuração não muda esses defaults.

## Parcial / não resolvido

- **LucidDaily:** 40% “standard” vs 50% no texto de evaluation/consistency permanece conflito; zero preset.
- **LucidPro 25K:** None vs $600 no funded permanece conflito; zero preset.
- **Topstep personal external broker:** nenhuma permissão escrita; `NOT_AUTHORIZED`, não `PROHIBITED` para essa contraparte porque o texto não a identifica explicitamente.
- **Funding Pips preço e teto:** permanecem não verificados; ausência de teto em dólares não é ilimitado.
- **Escala Topstep:** uma imagem oficial oferece limites; artefato da imagem não estava textual/acessível. O código mostra apenas alertas e marca os lotes não textuais como não verificados.
- **On Demand pré-07/12/2026:** aplicação depende de quando a conta selecionou o ciclo e do contador do dashboard; não inferida a partir da compra.
- **LucidDirect legado payout 6+:** a estrutura atual termina no 5º; tabela histórica da conta legada confirma um 6º, mas o teto não foi publicado.

## Validação

A suíte atual é a autoridade dos números de teste: 659 testes em 78 suites, TypeScript e build passaram, 60 presets auditados, inventário passou e o pipeline integrado reportou zero issues. `audit-provenance` continua a listar presets históricos sem proveniência por campo; essa limitação não foi mascarada nem aplicada ao novo bloco de evidências oficiais.

A diferença de Monte Carlo e portfólio está documentada em `unified-economic-validation.md`. Resultados reproduzíveis de simulação, não previsão ou validação externa.

**Conclusão:** tecnicamente completo dentro do escopo, com descobertas contratuais remanescentes que exigem resposta externa escrita. Nenhum item deste relatório autoriza execução com dinheiro real.
