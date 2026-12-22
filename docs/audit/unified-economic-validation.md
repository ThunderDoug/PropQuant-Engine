# Integração unificada · validação econômica

Níveis usados aqui: **verificado** = fonte oficial; **implementado** = o motor aplica; **simulado** = resultado do motor com premissas; **calibrado** e **validado externamente** = nenhum preset está nesses níveis.

## Onde cada regra é consumida

| Regra | Monte Carlo | Diário | Lifecycle / portfólio |
|---|---|---|---|
| Drawdown (estático, EOD, intradiário, trava) | sim | sim | sim |
| MLL em tempo real (Topstep) | sim, mas só atua se houver excursão adversa informada (padrão 0) | sim | sim |
| Piso após 1º saque | sim | sim | sim |
| Daily loss: saldo, equity, maior dos dois | sim (sem posição flutuante na abertura) | sim | sim, **corrigido** |
| Lucro líquido e meta do ciclo | sim, **novo** | sim, **novo** | sim, **novo** |
| Consistência por ciclo | sim | sim | sim |
| Janela de saque 0 | sim | sim | sim, **corrigido** (antes dava erro) |
| Conta nova a cada fase | sim | sim | sim no app, **corrigido** (opção `freshAccountPerPhase`) |

Não simulados, e declarados na tela por programa: Scaling Plan (Flex), LucidScale (Pro, Direct), tetos por número do saque (Pro, Direct), limite de saques até a conta Live, limite de contratos, taxa de $30 e dobra de teto da Topstep, On Demand e semanal 60% da Funding Pips.

## Mudança de resultado: Monte Carlo

Mesmos parâmetros antes (`3c94bb6`) e depois: 2.000 execuções, semente 20261222, meta por saque de 4% do tamanho. **50 dos 60 presets são idênticos**, inclusive todos os que não são da Lucid.

| Preset | Contas com saque | Saques por conta | Resultado esperado (US$) |
|---|---|---|---|
| `lucid-lucidflex-50k` | 503 → 510 | 0,989 → 0,752 | −2.931 → −2.470 |
| `lucid-lucidflex-25k` | 392 → 392 | 0,694 → 0,694 | −810 → −820 |
| LucidFlex 25K | 231 → 231 | 0,395 → 0,395 | −586 → −592 |
| LucidFlex 50K | 297 → 303 | 0,567 → 0,443 | −1.935 → −1.800 |
| LucidPro 100K | 404 → 402 | 0,545 → 0,457 | −9.317 → −9.339 |
| LucidPro 150K | 150 → 150 | 0,164 → 0,103 | −12.705 → −12.727 |
| LucidDirect 25K | 1.324 → 969 | 2,011 → 1,096 | −920 → −1.307 |
| LucidDirect 50K | 1.625 → 803 | 2,723 → 0,507 | −2.695 → −4.449 |
| LucidDirect 100K | 1.748 → 73 | 3,250 → 0,037 | −1.524 → −3.787 |
| LucidDirect 150K | 1.748 → 0 | 3,239 → 0 | −1.121 → −3.575 |

**Por que o Direct cai tanto.** O perfil padrão da funded ganha US$ 150 por dia num horizonte de 50 dias; a meta do 1º saque é de US$ 6.000 no 100K e 9.000 no 150K. Antes o motor pagava sem exigir a meta. Com outros ganhos diários (mesma semente):

| Ganho diário | 25K | 50K | 100K | 150K |
|---:|---:|---:|---:|---:|
| US$ 150 (padrão) | 969 | 803 | 73 | 0 |
| US$ 300 | 1.374 | 987 | 785 | 339 |
| US$ 600 | 1.667 | 1.383 | 1.026 | 750 |

(contas com ao menos um saque, em 2.000). O zero do 150K é, portanto, efeito da premissa de ganho, não prova de que o programa não paga. O padrão não foi alterado.

## Mudança de resultado: portfólio

O lifecycle levava o lucro da avaliação para a fase seguinte. A LucidPro 50K podia "sacar" US$ 1.530 de lucro de avaliação, e a Fase 2 da Funding Pips era aprovada com o lucro da Fase 1. O app agora começa cada fase em conta nova.

Contas que partem da avaliação, 1.000 caminhos, 60 dias, semente 7, dias de +1,2% (60%) e −1,0% (40%) do tamanho:

| Preset | Oportunidade de saque acumulada (US$) | Chance de ter oportunidade |
|---|---|---|
| LucidPro 50K | 43.840 → 29.446 | 74,6% → 59,8% |
| LucidFlex 50K | 45.540 → 34.970 | 74,9% → 66,1% |
| Topstep 50K | 47.352 → 35.497 | 75,9% → 67,1% |
| Funding Pips Standard 10K | 29.225 → 6.894 | 87,2% → 64,0% |

São cenários de teste, não previsão. A oportunidade acumulada soma o valor sacável de cada dia sem descontar saques; não é receita. As contas iniciais da tela já começam na funded e não mudam.

## Determinismo

Mesma semente, mesmo resultado: coberto por `tests/unifiedCrossFirm.test.ts` e pelas suítes Golden49 e D8, sem alteração.
