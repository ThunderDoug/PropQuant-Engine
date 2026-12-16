# R6 · Funded-Account Data Intake & Validation (Workstream A)

> **Estado: COMPLETO** — workflow utilizável na UI (seção "Dados"), processamento local,
> sem dependências novas (package-lock intocado). Bateria 275/275 · tsc 0 · build OK.

## 1 · O que foi implementado (arquivos)

| Arquivo | Papel |
|---|---|
| `src/types/dataset.ts` | Esquema canônico account-day (`AccountDayRecord`), classificação de fonte, status de validação, aliases de coluna, `maskAccountId` |
| `src/utils/dataset/csv.ts` | Parser CSV próprio (aspas, CRLF, delimitador ,/; detectado) — **zero dependências novas** |
| `src/utils/dataset/intake.ts` | `parseCsvDataset` / `parseJsonDataset` / `parseDataset`; normalização de data (ISO + DD/MM/YYYY → calendário, sem tz); `null` = ausente ≠ `0` |
| `src/utils/dataset/validate.ts` | 9 famílias de regras (ver §2); nunca descarta linha |
| `src/utils/dataset/quality.ts` | Relatório de qualidade + **fingerprint SHA-256 puro** (`sha256.ts`) sobre serialização canônica ordenada |
| `src/components/DatasetModule.tsx` | UI: importar → validar → analisar → gate; issues com IDs **mascarados** |
| `src/App.tsx` / `Header.tsx` / `types/quant.ts` | Seção `dataset` ("Dados") na navegação; estado de sessão |

## 2 · Validação (§A.2) — códigos implementados

| Código | Severidade | Regra |
|---|---|---|
| `ROW_BUILD_ERROR` | error | tipo/identificador/data ilegíveis (linha marcada, nunca silenciosa) |
| `DUPLICATE_ACCOUNT_DAY` | error | (accountId, date) repetido — **mantido e marcado** |
| `PROHIBITED_NEGATIVE` | error | tradeCount/fees/comissões/custos/payout/reset < 0 |
| `MISSING_DAILY_NET` | review | net ausente (≠ zero) |
| `IMPOSSIBLE_BALANCE` | review | \|Δ saldo − net\| > $0,01 quando ambos presentes |
| `UNKNOWN_ACCOUNT_STATUS` | review | status fora do conjunto conhecido |
| `MISSING_DATES` | warning | lacuna > 14 dias corridos na história da conta |
| `SINGLE_DAY_ACCOUNT` | warning | conta com 1 dia (história incompleta) |
| `OUTLIER_REVIEW` | warning | \|net − mediana\| > 8×MAD por conta |
| `LIFECYCLE_INCONSISTENT` | review/warning | `failed`+payout; `paid_out` sem evento |

Status por linha e por conjunto: `valid` / `valid_warnings` / `invalid` / `manual_review`
(agregado = pior status; erros de construção sempre explícitos).

## 3 · Relatório de qualidade (§A.3)

`DatasetQualityReport`: contas, conta-dias, firmantes, planos, período, contagens de status
(ativa/falha/paga/descontinuada/desconhecida), missingness por campo, duplicatas,
erros/avisos/revisões, coorte ≥30 dias, **suspeita de sobrevivência** (nenhuma falha em ≥3 contas
ou status 100% desconhecido), classificação da fonte, nome/versão e **fingerprint SHA-256**
(reprodutível — teste T4: ordem não altera; conteúdo altera).

## 4 · Evidência (§A.4) e privacidade (§A.5)

- Classificação obrigatória na importação: `official | independently_verified | user_provided |
  secondary_research | synthetic_test`. **`synthetic_test` exibe alerta vermelho permanente e é
  bloqueado do gate** (nunca vira evidência empírica).
- Usuário NÃO é promovido automaticamente: exigência de metodologia documentada + aprovação
  explícita no gate (Workstream B).
- Privacidade: processamento 100% local (FileReader → memória); **nada vai ao consultor IA**
  (`workspaceContext` inalterado); sem persistência (sem chave em `STORAGE_KEYS` — teste T6);
  issues exibidas com `maskAccountId`; relatório agregado **não contém IDs crus** (teste T6);
  retenção documentada na UI: sessão volátil; fechar/recarregar descarta.

## 5 · Formatos e schema (§A.1)

- **CSV** (cabeçado + aliases: `account_id`, `daily_pnl`, `trade_date`, …) e **JSON**
  (lista de objetos ou `{records:[…]}`). Export nativo do app: nenhum existente — CSV é o
  formato canônico de entrada.
- Campos obrigatórios mínimos: `accountId`, `date`, `dailyNetPnlUsd`. Opcionais: firm/plan/stage,
  saldos, floating, taxas/comissões/custos, tradeCount, breach, status, payout, reset, source.
  Ausente = `null`; zero = `0` — distinção preservada em todo o pipeline.

## 6 · Limitações conhecidas

- Lacunas de datas são CALENDÁRIAS (fins de semana/feriados não distinguíveis sem calendário de
  sessão do firmante).
- `IMPOSSIBLE_BALANCE` é `review` (taxas/flutuante podem legitimar o delta) — não auto-rejeita.
- Sem normalização de fuso: datas tratadas como calendário (documentado; exige convenção única
  no contrato de dados — `r5-calibration-methodology.md` §3).
- Relatório completo de issues não é exportável para arquivo (mostrados até 80 na UI).
