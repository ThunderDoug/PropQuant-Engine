# Lucid × Funding Pips × Topstep · reconciliação contratual final

Fontes oficiais consultadas novamente em 2026-12-22. Registros: `src/data/stageC/*`, `src/data/fundingPipsContract.ts`, `src/data/fundingPipsPayoutCycles.ts`, `src/data/propFirms2026.ts`. Os exemplos e tabelas das páginas são refletidos com tamanho e estágio. Ausência de texto não significa “ilimitado”.

## Lucid Trading

Há 11 presets por tamanho ativos (Flex 4, Pro 3, Direct 4), três presets legados e nenhum preset Daily. Cada programa mantém regras próprias.

### LucidFlex

- Evaluation: metas 1.250/3.000/6.000/9.000; MLL EOD trailing com lock no inicial + $100; 40% de consistência e 3 dias (2 dias com add-on 50%).
- Funded: DLL pode ser ligado/desligado na compra; configuração base registrada é DLL off. Cinco dias qualificadores ($100/150/200/250), pedido mínimo $500, 50% do lucro até $1.000/2.000/2.500/3.000, split 90/10, lucro do ciclo positivo, até cinco saques. Após o quinto, a conta simulada termina e o Live fica fora do motor.
- Scaling funded oficial (minis; 1 mini = 10 micros): 25K: 1 em $0–999, 2 em $1.000+; 50K: 2, 3 em $1.000, 4 em $2.000+; 100K: 3/4/5/6 em $0/1.000/2.000/3.000+; 150K: 4/5/6/8/10 em $0/1.000/2.000/3.000/4.500+. Atualiza no fim da sessão e pode reduzir depois de payout. O motor compara o lote em minis; não limita P&L por instrumento/contrato.
- Avaliação DLL off não recebe LucidScale. A opção DLL on tem montantes/checkout não publicados; esse preset não foi inventado.

### LucidPro

- MLL EOD trailing lock +$100. DLL (avaliação/funded): 25K None (tabela 12890122) vs $600 (tabela 12890069), conflito preservado e tamanho sem preset; 50K $1.200; 100K $1.800; 150K $2.700.
- LucidScale funded após Initial Trail Balance: 60% do maior lucro de fechamento, nunca abaixo do DLL inicial. O motor atualiza o limite e o P&L por ciclo.
- Payout: meta de ciclo $250/500/750/1.000; consistência 40% do ciclo, buffer MLL + $100, mínimo $500, split 90/10. Teto: primeira solicitação $1.000/2.000/2.500/3.000; segunda e seguintes $1.500/2.500/3.000/3.500. Cinco payout máximo da jornada simulada.
- Reembolso da avaliação Pro não localizado; permanece não verificado.

### LucidDirect

- Sem fase de evaluation. MLL $1.000/2.000/3.500/5.000; DLL 25K none e 50K+ $1.200/2.100/3.000; LucidScale 60% do maior lucro de fechamento depois do buffer inicial.
- Consistência de payout 20%, meta da primeira solicitação $1.500/3.000/6.000/9.000, seguintes $1.250/2.500/3.500/4.500, mínimo $500 e split 90/10.
- Teto individual aplicado: payout 1–3 $1.000/2.000/2.500/3.000; 4–5 $1.000/2.500/3.000/3.500. Estrutura atual termina no payout 5; nenhuma 6ª fabricada.
- Contas legacy com sexto payout: cap não publicado (H-05). Dois anúncios dizem “no simulated payout caps”, mas a tabela de payouts enumera caps; foi aplicado o mais restritivo.
- Reembolso Direct não assumido.

### LucidDaily e presets legados

- LucidDaily continua com 0 presets. Customization 16033858 descreve 30/40/50% configuráveis, mas Evaluation/Consistency 15996664/15998336 apresentam 50% sem escopo de configuração. H-02, sem arbitragem cronológica.
- `lucid-50k-flex` e os outros dois registros antigos continuam no catálogo para reprodutibilidade, não são fonte dos modelos Lucid oficiais e não são defaults.

### Hedging Lucid

11404734 proíbe todas as formas listadas, inclusive entre firmas/plataformas. Status: `PROHIBITED`. A corretora pessoal externa também não é separada pela fonte; o modelamento permanece proibido conforme a regra geral. Valores econômicos simulados continuam visíveis, nunca significam execução permitida.

## Funding Pips

Cinco presets existentes mantidos; nenhum tamanho adicionado. A versão contratual do preset continua `unverified` porque preço de checkout e teto nominal permanecem ausentes.

- 2 Step Standard: 8%/5%, max loss 10% estático, DLL 3% ou 5% escolhido na compra (preset = 5%), do maior entre saldo/equity no reset 00:00 Platform Time. Três dias mínimos por fase na opção 5%, zero na 3%.
- 2 Step Pro: 6%/6%, max loss 6% estático, DLL 3%, zero dias mínimos.
- Central de ajuda explica Platform Time como UTC+3 do segundo domingo de março e UTC+2 do primeiro domingo de novembro. Nos dois casos a virada equivale a 17:00 America/New_York. `max_balance_equity` está agora verificado por página oficial e exemplo aritmético, além de T&C §8b.
- Reward cycles: Standard Weekly 60% após 7 dias corridos; Standard Bi-Weekly 80% após 14 dias; Pro Weekly 80% após 7 dias. Converte-se a contagem em pregões (5/10/5) porque os caminhos do motor têm sessões negociadas. A equivalência é um limite do modelo para feriados/calendários; ver coverage.
- On Demand 100%: score de melhor dia <=35% do lucro total (não reinicia após reward), 7 dias com lucro fechado de pelo menos 0,5% do tamanho (reiniciam). Striking (ciclo escolhido após 2026-12-07): 1º aviso metade do split; 2º 20%; 3º encerra. O motor aceita avisos como input, não gera eventos de trade.
- Mínimo: 1% do tamanho, incluindo split, para cartão/cripto; Rise e bank transfer exigem $500. Fee refund Standard na 4ª reward; Pro excluído. Teto por solicitação não localizado (H-06), mantido null/unverified.
- Reset histórico de alertas após 7 Dec 2026; conta pre-cutoff necessita confirmação no dashboard (H-09).
- Hedge: T&C §9/Appendix B proíbe hedge, arbitragem hedge e posições opostas com outros provedores; status `PROHIBITED`.

## Topstep

Dois presets 50K (Combine + XFA Standard; Combine + XFA Consistency), sem expansão de tamanhos.

- Combine: $3.000 meta, 55% consistência, mínimo 2 dias, MLL $2.000 trailing EOD e tempo real; sem DLL obrigatório.
- XFA: saldo inicial $0. Standard: 5 dias vencedores >= $150; Consistency: 3 dias e <=40% no ciclo. MLL move para $0 após payout.
- Payout: 50% do saldo, split 90/10, min $125. Tetos do preset Standard $2.000 e Consistency $3.000 (o artigo 8284233 publica por tamanho). $30 por saque ACH ou Wire, descontado do que chega ao trader. Exemplo $500: $500 × 90% − $30 = $420. Aeropay e Prop-to-Brokerage não cobram, mas não são universais e não são usados como default.
- Dia da solicitação não conta ao novo ciclo; a mesma página diz que o dia trava às 16:00 CT e que uma solicitação após 17:00 CT pertence ao próximo dia de trading. A janela 16:00–17:00 CT não foi conciliada; ver H-10. Sessão 17:00–15:10 CT.
- Scaling XFA: lotes mostrados apenas como comparação/aviso, sem limitar os resultados em USD. Níveis de saldo por texto; lotes do meio da tabela, lidos de imagem/cópia, mantêm status `unverified` (H-08).
- Cross-account hedge próprio é `PROHIBITED`; hedge na corretora externa pessoal `NOT_AUTHORIZED` sem resposta escrita (H-01).

## Sem autorização de execução

Todas as simulações de hedge são cálculos econômicos hipotéticos. Um status contratual permitido, quando existir no futuro, só remove esse rótulo específico; não liga execução nem transfere consentimento do dono. Nenhum modo real-money ou endpoint foi acrescentado.

Handoffs individuais: `finalization-deep-research-handoffs.md`.
