# Resolução contratual — Apex 50K/25K (taxa de ativação) e UProfit 25K (DD funded)

Data de acesso às fontes: **2026-12-30** · Base: `360f541` (head do PR #23) · Catálogo: 60 presets

## Veredito: **NONE RESOLVED** (nenhum valor publicável com evidência oficial suficiente)

Nenhum dos três campos pôde ser preenchido com evidência de nível de campo
suficiente. Conforme a regra do projeto ("precisão contratual acima de
limpeza de auditoria"), os três valores foram **mantidos fail-closed**
(`null`/`missing`), nenhum zero foi inventado, nada foi copiado de outro
tamanho e nenhum campo foi marcado `verified`. A auditoria continua
reportando exatamente os 3 blockers genuínos — suprimí-los exigiria inventar
dado ou enfraquecer a auditoria, o que está proibido.

O que a pesquisa **resolveu estruturalmente** está documentado por preset
abaixo; o que falta é pontual e está no handoff "Not Found".

| Preset | Campo | Estrutura contratual (oficial) | Valor publicável? |
|---|---|---|---|
| `apex-50k-eod-pa` | Taxa de ativação PA | Única, pós-Passed, 7 dias, separada do promo da avaliação; variante No-Fee = $0 | ❌ Standard só no configurador JS; snapshots terceiros conflitam $119–$149 |
| `apex-25k-eod` | Taxa de ativação PA | Idem (independente do 50K) | ❌ Idem; snapshots $99–$149 |
| `uprofit-25k-eod` | DD máximo funded | — | ❌ Não existe plano DAY/DAY 2.0 25K oficial |

---

## 1. Apex — estrutura oficial confirmada (ambos os tamanhos)

Fontes oficiais Apex acessadas via índice de busca (a página direta recusa
fetch automatizado — Cloudflare; tentativas registradas no handoff):

1. **"PA Activation Process & Deadline Explained"** — `apextraderfunding.com/help-center/billing/pa-activation-process-deadline-explained/` (página datada 2026-12-17):
   > "The PA Activation Fee is a one-time payment per account. It is not a subscription and does not renew." · "You have 7 days to complete the PA activation after your Evaluation is marked as Passed."
   → Taxa **única por conta**, paga após o Passed, dentro de **7 dias corridos**; passar de uma avaliação ativa a PA do **mesmo tamanho e tipo**.
2. **"Evaluation Plan Fees and Access Explained"** — `.../help-center/billing/evaluation-plan-fees-and-access-explained/` (2026-06-25): a taxa da avaliação é one-time, sem renovação; "Once your Evaluation is marked as Passed, you have 7 calendar days to activate your Performance Account (PA) by completing the PA Activation Fee."
   → O preço promocional da avaliação **não inclui** a ativação; são cobranças separadas em momentos distintos.
3. **"No Activation Fee Evaluations"** — `.../help-center/uncategorized/no-activation-fee-evaluations/` (2026-06-05):
   > "No PA activation Fee after qualifying · Same rules and structure as standard Evaluations · Available for both Intraday and EOD products" · "Current pricing can be viewed directly from the product selector during checkout."
   → Existe variante **All-In/No-Fee com $0 na ativação** (25K e 50K EOD disponíveis); o artigo oficial **não publica o valor Standard** — remete ao configurador.
4. **"How to Activate your Legacy PA"** — `.../help-center/legacy-evaluation-accounts/how-to-activate-your-legacy-pa/` (2026-12-08): legados comprados desde 2026-03-01 só têm opção Lifetime; tabela Legacy Lifetime: 25K $125 · 50K $140 · 100K $175 · 150K $200.
5. Página oficial mais antiga do mesmo tema (snapshot 2025-04-09) publica outra tabela Legacy Lifetime (50K $125 · 100K $149 · 150K $189) e mensalidades ($85 Rithmic/WealthCharts, $105 Tradovate) → **as próprias páginas oficiais divergem** entre si e descrevem a geração legada, não a atual.

### Por que o valor Standard não pôde ser publicado

- O montante da variante Standard dos produtos novos (pós-2026-03-01) **não aparece em nenhum documento oficial** acessível — só no configurador de checkout (JS) do site, inalcançável neste ambiente (fetch direto bloqueado pela proteção anti-bot; curl sem rede).
- Snapshots de terceiros **conflitam entre si e mudam no tempo** para o mesmo produto (50K EOD Standard): $119 (out/2026) · $129 (2026-11-03) · $139 (fonte citando 2026-09-04) · $149 flat (dez/2026). Nem mesmo a data do preset ("Nov/2026") seleciona um valor único confiável.
- **Geração/variante do preset indeterminada**: o preset `apex-50k-eod-pa` é "Nov/2026" com avaliação promo $35, o que não casa de forma única com Standard (lista $590 EOD) nem No-Fee ($1,190) dos produtos novos, nem com a tabela legada documentada de forma consistente. Publicar qualquer número exigiria adivinhar geração + variante + snapshot.
- O configurador oficial (snapshot indexado) confirma apenas a variante No-Fee: cartão 50K EOD "One-Time Activation Fee FREE", regras idênticas às do preset (meta $3,000, DD $2,000 EOD, DLL $1,000). Se o preset modelasse a variante No-Fee, o valor correto seria $0 — mas o preset foi construído como Standard (nota: "não incluída no promo $35"), e presumir a variante seria inventar dado.

**Conclusão Apex (50K e 25K, investigados independentemente):**
`pricing.activationFee` permanece `missing`/`null` nos dois presets. Estrutura
confirmada oficialmente: obrigatória na variante Standard, única (não
recorrente), USD, devida em até 7 dias do Passed, separada do preço da
avaliação, não reembolsável/transferível; $0 apenas na variante No-Fee.

## 2. UProfit 25K — produto oficial não localizado

- **DAY (atual)**: ajuda oficial "Trading parameters for our DAY accounts" (`uprofit.com/help/trading-parameters-for-our-day-accounts-38280041407892`, 2025-06-09, ainda a referência vigente): tamanhos **50K/100K/150K**, DD EOD $2,000/$3,000/$4,500. **Sem 25K.**
- **DAY 2.0 (Soft/Flex)**: FAQ oficial (`uprofit.com/help/uprofit-flex-frequently-asked-questions-52062809229460`, 2026-10-08): tamanhos **10K/50/100/150K**, DD EOD $400/$2,000/$3,000/$4,500. **Sem 25K.**
- **Único 25K oficial já publicado**: "The Drawdown Killer 25K" (lançado 2023-02-14, hoje indisponível): DD **estático** $2,000, DLL $1,000, meta **$2,500**, 10 dias mínimos. Meta diferente da do preset ($1,500) e programa distinto do DAY → **inaplicável**; copiar $2,000 seria extrapolação proibida.
- Alegação de terceiro (review aggregator) de "25K DAY, DD trailing $1,250" não tem correspondente em nenhuma página oficial e não cumpre a hierarquia de evidência.

**Conclusão UProfit:** não há plano DAY/DAY 2.0 25K oficial do qual extrair
o DD funded. `fundedRules.maxDrawdown` permanece `null`/`unverified`.
(Observação fora de escopo desta tarefa: o próprio preset pode modelar um
plano inexistente no catálogo oficial atual — decisão sobre aposentar o
preset é separada e não foi tomada aqui.)

---

## Handoff "Not Found" (o que desbloquearia cada campo)

1. **Apex 50K/25K (ambos)**: screenshot/cotação do checkout oficial na
   variante Standard EOD do tamanho exato (e plataforma, se houver
   diferença), **ou** tabela oficial de valores publicada em documento;
   mais confirmação de qual variante/geração o preset pretende modelar
   (Standard vs No-Fee; novos vs legados). Com isso, o campo vira valor
   único, one-time, USD, com `sourceUrl` de campo.
2. **UProfit 25K**: URL oficial (presente ou arquivada) de um plano DAY ou
   DAY 2.0 de 25K com parâmetro de DD; ou confirmação oficial de que tal
   plano nunca existiu (para decidir a aposentadoria do preset em tarefa
   própria).
3. Tentativas feitas em 2026-12-30: páginas oficiais Apex/UProfit via
   índice de busca e fetch direto (bloqueado por anti-bot), configurador
   Apex por URL direta e via Wayback Machine (indisponível), ajuda oficial
   UProfit DAY/DAY 2.0 (sem 25K).

## Validação executada (base `360f541` + esta alteração)

| Checagem | Resultado | vs. baseline |
|---|---|---|
| `audit-data` | 3 issues — exatamente os três blockers alvo | idêntico (nenhum suprimido) |
| `audit-provenance` | OK estrutural; lacunas pré-existentes (610 verified sem URL de campo) | idêntico |
| `audit-integration-pipeline` | 3 issues — os mesmos três contratos incompletos | idêntico |
| Teste de regressão novo (`contractualDataResolution`) | 3/3 ✅ | — |
| Suíte completa | **882/882** ✅ | +3 testes novos, 0 falhas |
| `lint` (tsc --noEmit) | limpo ✅ | — |
| `build` (vite) | OK ✅ | — |

Nenhuma alteração de dados de contrato foi feita (não havia evidência
suficiente para qualquer valor); a única mudança de código é o teste de
regressão que trava o estado fail-closed dos três campos.

## Git

- Base verificada remotamente antes do push: head do PR #23
  `360f541cfa69477e567d5ba7ebf448a67ae73279` (branch
  `arena/4e84d732-propquant-engine`), base do PR
  `arena/44f79cb6-propquant-engine` @ `58dc152150b8424f16821ef41b300cf654c07db1`.
- Alterações: este relatório + `tests/contractualDataResolution.test.ts`.
  Push somente para a branch head do PR #23; **sem merge**, sem tocar `main`.
---

## Complemento de pesquisa — Gemini Deep Research (2026-12-30)

**Origem:** relatório Gemini Deep Research fornecido pelo usuário em 2026-12-30. Este complemento registra o resultado da pesquisa secundária; não substitui a verificação direta das fontes nem altera a classificação de evidência dos campos.

### Apex — confirmação adicional das condições, sem valor Standard

O relatório Gemini converge com o veredito acima:

- A ativação PA é uma cobrança única por conta, não uma assinatura recorrente, não reembolsável e não transferível; o prazo informado é de 7 dias corridos após o status Passed.
- A opção No Activation Fee existe e pode resultar em ativação de $0. Isso é uma variante comercial distinta, não prova de que o preset Standard tenha taxa zero.
- O preço de $59 observado no seletor oficial corresponde a **25K Intraday Trail / Standard**. Não pode ser transferido para 25K EOD nem para 50K EOD.
- As tabelas de Legacy não determinam o preço dos New Products. O relatório também registra divergência entre duas páginas oficiais Legacy ($125/$140 versus $69/$89), reforçando que geração e SKU precisam ser identificados antes de aplicar qualquer taxa.
- O valor Standard de 25K EOD e 50K EOD não foi observado em checkout oficial reproduzível. Os valores de terceiros permanecem apenas pistas, não evidência contratual.

URLs oficiais apontadas pelo relatório Gemini:
- [PA Activation Process & Deadline Explained](https://apextraderfunding.com/help-center/billing/pa-activation-process-deadline-explained/)
- [EOD Evaluations](https://apextraderfunding.com/help-center/eod-trailing-drawdown-accounts/eod-evaluations/)
- [EOD Performance Accounts (PA)](https://apextraderfunding.com/help-center/eod-trailing-drawdown-accounts/eod-performance-accounts-pa/)
- [No Activation Fee Evaluations](https://apextraderfunding.com/help-center/uncategorized/no-activation-fee-evaluations/)
- [Legacy PA activation](https://apextraderfunding.com/help-center/legacy-evaluation-accounts/how-to-activate-your-legacy-pa/)
- [Apex Legacy Products](https://apextraderfunding.com/legacy-products/)

### UProfit — incompatibilidade do preset reforçada

O relatório Gemini informa que a página oficial atual lista 10K, 50K, 100K e 150K, sem 25K. Também distingue o antigo Drawdown Killer 25K, indisponível e com meta de $2,500, do preset local, cuja meta de avaliação é $1,500.

Consequências:
- Não copiar o DD estático de $2,000 do Drawdown Killer para o preset DAY 25K.
- Não aceitar a alegação de terceiros de $1,250 trailing como valor contratual.
- Manter funded max drawdown `null` / `unverified`.
- Tratar o preset como **possível produto legado ou incompatível com a linha atual**, pendente de identificação de proveniência. Esta pesquisa não autoriza aposentá-lo nem reclassificá-lo automaticamente.

Fonte oficial indicada:
- [UProfit — current product lineup](https://uprofit.com/)

### Disposição de implementação

Nenhum valor contratual foi alterado. O estado fail-closed permanece:

| Preset | Campo | Estado |
|---|---|---|
| `apex-50k-eod-pa` | `pricing.activationFee` | `null / missing` |
| `apex-25k-eod` | `pricing.activationFee` | `null / missing` |
| `uprofit-25k-eod` | `fundedRules.maxDrawdown.amountUsd` | `null / unverified` |

A regressão UProfit também fixa a incompatibilidade conhecida entre a meta de avaliação de $1,500 do preset e a meta de $2,500 do antigo Drawdown Killer, para impedir que os termos desse produto legado sejam incorporados silenciosamente.

**Limitação de proveniência:** o relatório Gemini foi fornecido como texto e suas conclusões foram registradas como pesquisa secundária. As URLs são referências para verificação; este complemento não afirma que cada página foi novamente aberta e capturada de forma independente nesta alteração.