# Lucid × Funding Pips × Topstep · inventário final

**Catálogo:** `2026-nov-contractual-v4` (preservado) · **60 presets** · **23 firmas**. Não foi adicionado, removido ou renomeado qualquer ID. LucidDaily segue sem preset; LucidPro 25K segue bloqueado. Funding Pips continua com 5 presets existentes e não recebeu extrapolações a 200K.

| Programa | Presets | Escopos |
|---|---:|---|
| LucidFlex | 4 Stage C | 25K/50K/100K/150K |
| LucidPro | 3 | 50K/100K/150K; 25K bloqueado por conflito DLL |
| LucidDirect | 4 | 25K/50K/100K/150K |
| LucidDaily | 0 | 4 configurações em conflito/sem preço |
| 3 presets legados | 3 (overlap: 2 são Flex antigo) | legados conservados para replay; incluídos no total de 14 Lucid |
| Funding Pips Standard | 3 | 10K/25K/100K |
| Funding Pips Pro | 2 | 10K/100K |
| Topstep | 2 | Combine/XFA Standard e Combine/XFA Consistency, ambos 50K |

## Versões preservadas e padrão

- `DEFAULT_PRESET_ID = lucid-trading-lucidflex-50k` (Flex oficial de Stage C, 50K, MLL EOD lock +$100, 40%/3 dias de avaliação, regras funded publicadas).
- `lucid-50k-flex` é dado legado de Stage 0: preservado, não escolhido como padrão nem usado para imputar regras a outros Lucid.
- v4 permanece igual: presets oficiais salvos em v4 não são sobrescritos em silêncio. `ContextToolbar` avisa quando os termos salvos diferem do catálogo; “Restaurar 2026” importa a versão atual e remove alterações locais (comportamento existente).
- Históricos guardam a versão do preset/evento; sem migração de resultados antigos.

## Regras novas/alteradas

- **LucidFlex:** scaling plan oficial por faixa de lucro e limite máximo de cinco saques; ambos entram no motor (o lote é aviso/comparação, pois o motor financeiro é em USD).
- **LucidPro/Direct:** LucidScale 60% do lucro de pico EOD, tetos por número do saque, máximo atual de cinco saques.
- **Topstep XFA:** fee de $30 por ACH/Wire; Scaling Plan exibido, mas lotes parcialmente não verificados e não aplicados como limite.
- **Funding Pips:** preset Standard continua Bi-Weekly 80%; Pro Weekly 80%. Perfis de ciclo adicionais permitem estudo explícito: Standard Weekly 60%, Standard Bi-Weekly 80%, Pro Weekly 80%, On Demand 100%; são dados de ciclo e não criam presets/ciclos ativos em contas sem seleção confirmada.
- **Hedge:** política centralizada por contraparte, sem catálogo cruzado ou efeitos na economia.

## Compatibilidade do pipeline

Compatibilidade atual (engine audit): 16 `simulation_compatible`, 33 `compatible_with_limitations`, 11 `blocked`. “Blocked” neste relatório é uma classificação técnica/contratual; não esconde a simulação econômica de hedge. Sem calibração/validação externa.

A proveniência manual ainda relaciona presets históricos para re-verificação; essa lista segue como debt/limite conhecido e não foi promovida a verified.
