# Integração unificada · linha de base

Data: 2026-12-22 · Branch: `arena/d67498fd-propquant-engine`

## Grafo verificado

As três linhas de trabalho são lineares: cada uma contém a anterior. A base escolhida foi o topo da Topstep, trazido por fast-forward. Não houve novo merge.

```
main 704d8a6
 └─ Lucid          arena/5021f265  1ade564  (+13 sobre main)
     └─ Funding Pips  arena/bbe5df26  8fa59fb  (+11; merge f717d16 traz 1ade564)
         └─ Topstep      arena/68233421  3c94bb6  (+4;  merge d0d0be6, 6 conflitos, dois lados mantidos)
             └─ integração  arena/d67498fd  559609b …
```

| Frente | Branch | SHA completo ou curto | CI no topo |
|---|---|---|---|
| main | `main` | `704d8a64d2afdc37a64125f0474a40c5d32409bc` | — |
| Lucid | `arena/5021f265-…` | `1ade564` | 50928011643 ✅ |
| Funding Pips | `arena/bbe5df26-…` | `8fa59fb` | 50940889038 ✅ |
| Topstep (PR #21, aberto) | `arena/68233421-…` | `3c94bb64073f84796543be35ecc002f99c633c59` | 51039809547 e 51039819479 ✅ |

Commits principais: LucidPro `6ba835f`, Flex `d0084c3`, Daily `b2774d6`, Direct `484a372`, Stages D–H `1595309` `0dc41b3` `781e27e` `efaa42d` `1ade564`; Funding Pips `cebf47d` `293abdf` `760dd20` `230feea` `8134559` `42c1bfd` `09b0d42` `3eb1ec6` `322151b` `8fa59fb`; Topstep `cbc6d40` `b4f7d15` `3c94bb6`.

## Duplicatas

- `arena/e669dd13`, commit `412562a`: mesmo patch-id de `926d58e`, já incluído. Não foi mesclado de novo.
- `760dd205` foi substituído pela reconciliação da Funding Pips.
- Nenhum patch-id repetido em `704d8a6..3c94bb6`.
- `docs/audit/topstep-v4-followup.patch` saiu do repositório quando `b4f7d15` aplicou seu conteúdo no código.

## Inventário por arquivo

| Trecho | Arquivos | Conteúdo principal |
|---|---:|---|
| main → Lucid | 74 | registros por tamanho (`src/data/stageC`), resolvedor, transparência, pipeline Stage H |
| Lucid → Funding Pips | 35 | `fundingPipsContract.ts`, ciclos de saque, daily loss `max_balance_equity` |
| Funding Pips → Topstep | 32 | `firmPolicies.ts`, MLL em tempo real, marca de hedge, edição de presets |
| Topstep → integração | ver `unified-integration-final-report.md` | regras de ciclo da Lucid, políticas das três firmas, correções do lifecycle |

## Estado de partida (3c94bb6)

`npm test` 614/614 · `tsc --noEmit` 0 · 60 presets · 23 firmas · versão do catálogo `2026-nov-contractual-v4`.
