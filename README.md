# PropQuant Engine

Plataforma quantitativa para modelagem de **arbitragem de liquidez**, **hedging assimétrico**, **dimensionamento trade-a-trade**, **gestão de capital com bônus**, **elegibilidade contratual de payout** e **simulação estocástica (dia a dia e Monte Carlo reproduzível)** voltada a avaliações e contas financiadas (*Funded*) em mesas proprietárias (*Prop Firms*) de CFD/Forex e Futuros.

---

## Principais Módulos

### 1. Arbitragem & Hedging Assimétrico (`ArbitrageModule`)
Calcula o **Fator de Proteção (`F`)** entre a conta da Mesa Proprietária e a conta Hedge na corretora própria, suportando dois modos contábeis:
- **Cobertura Total (com DD):** `F = (DD + T_eval + L_adic) / DD`
- **Caixa Real (apenas Taxa + Lucro):** `F = (T_eval + L_adic) / DD`

Contabilidade integrada de fluxo de caixa:
- **Cenário A (Reprovação na Avaliação):** cobra apenas `T_eval` (sem taxa de ativação Funded) e valida `+L_adic` via ganho oposto na corretora.
- **Cenário B (Aprovação, Ativação e 1º Payout):** deduz explicitamente `T_eval`, `T_act` (taxa de ativação Funded, quando aplicável) e o hedge acumulado (`-Meta × F`), somando o reembolso `+T_eval` apenas quando contratualmente aplicável, e calcula o ponto de equilíbrio (*break-even*) exato.
- Curva de sensibilidade de *payoff* centralizada no motor (`calculateArbitragePayoffCurve`).

### 2. Dimensionamento Trade-a-Trade (`TradeSizingModule`)
Calcula os lotes exatos e a matriz de sensibilidade centralizada (`calculateTradeSizingSensitivityMatrix`):
- `L_M = Risco_Desejado_USD / (Stop_Loss_Pontos * Valor_do_Ponto_por_1_Lote)`
- `L_C = L_M * F`
- Perfis prontos com precisão de tick para **US30**, **US100**, **US500**, **EUR/USD**, **XAU/USD** e **CUSTOM**.

### 3. Capital Próprio & Bônus de Depósito (`CapitalBonusModule`)
Dimensiona a equidade necessária na conta Hedge (`DD * F * 1.15` ou `Meta_Fase1 * F * 1.10`) e compara depósitos reais com bônus de **0%**, **50%**, **100%** ou customizado, sinalizando automaticamente (`realCoverageInsufficient`) quando o depósito em dinheiro real não cobre 100% do risco cheio diante da regra de **Auto Stop-Out**.

### 4. Simulador Diário, Máquina de Estados & Modo Funded 10:1 (`DailySimulationModule`)
Executa simulação cronológica passo a passo com **máquina de estados explícita** (`evaluation_phase_1` → `evaluation_phase_2` → `evaluation_completed` → `funded_activation` → `funded_trading` → `payout_eligible` / `account_breached`), respeitando separadamente `evaluationRules` e `fundedRules`:
- **Drawdown Engine:** `static`, `trailing_eod`, `trailing_eod_locked` (com trava no saldo inicial + `lockOffsetUsd`), `trailing_intraday` e `trailing_intraday_locked` (suportando mesas que trocam EOD na Avaliação para Intradiário na Funded, como MFFU Rapid e Take Profit Trader), além de perdas diárias, picos intradiários, excursões adversas e comissões. O piso é calculado pela função compartilhada `computePhaseDrawdownFloor` (idêntica ao lifecycle Phase 10): `static → inicial − DD`, trailing puro `→ hwm − DD` e `_locked → min(inicial + lockOffsetUsd, hwm − DD)`. Três regras por preset mudam isso: trava no 1º saque (`lockAfterFirstPayout`), trava por lucro realizado (`lockTrigger`) e recomeço a cada saque (`resetAfterPayout`). Fontes e dúvidas em `docs/audit/post-payout-drawdown-contractual-verification.md`.
- **Livros vs. passo (por design):** no dia de breach de trading, o passo registra o equity real da mesa, enquanto o resultado econômico consolidado deduz o ajuste de stop definido pelo modelo (`ddLimit` em `include_dd`); esse ajuste não é um fluxo de caixa. Encerramento somente pelo saque não recebe esse ajuste, porque o débito bruto já reduziu o equity e o saque líquido validado já entrou no caixa externo.
- **Consistency Engine Multi-Metodologia:** `none`, `best_day_over_net_profit`, `best_day_over_gross_positive`, `best_day_over_target` e bloqueio *fail-closed* para `unknown`.
- **Payout Eligibility Engine:** avalia buffer de lucro retido, mínimo de dias lucrativos qualificados, lucro mínimo diário qualificado, ciclo de saque, consistência Funded, saque mínimo, percentual máximo de saque, teto nominal de payout e saldo/drawdown pós-saque — nunca aprova apenas por dias corridos.
- **Proteção Anti-Loss Duplo (`F` Dinâmico):** recalcula `F` diariamente sobre os **custos pendentes** — `feesPaidCumulativeUsd` (incluindo taxa de ativação cobrada na transição para Funded), `+L_adic`, menos payouts/reembolsos já recebidos e ganhos já realizados do hedge. **R1:** perdas já realizadas do hedge (`brokerCum < 0`) *não* são re-alavancadas — re-alavancá-las diariamente criava feedback geométrico (artefato de cauda até −$477k em sequências de vitórias) incompatível com o break-even do módulo de arbitragem; o stop cobre as pendências e mantém como prejuízo apenas o que já foi perdido. Detalhe em `docs/audit/r1-economic-result-semantics-and-correction.md`.
- **Pós-Aprovação · Método 10:1 / 1:10:** na Funded, opera TP curto e SL amplo (1:10) na Prop Firm espelhados em 10:1 na Conta Hedge.

### 5. Simulação de Monte Carlo Determinística (`MonteCarloModule`)
Executa de **500 a 5.000 jornadas completas** usando gerador pseudoaleatório com semente reproduzível (**Mulberry32 PRNG**, `seedUsed`), aplicando o mesmo motor contratual de drawdown, consistência, taxas de ativação e elegibilidade de payout.

**Semântica econômica (R1 — o número sempre nomeia a estimativa):**
- **Headline `expectedNetUsd` (default `journeyMode: 'lifecycle'`):** média **incondicional** do resultado econômico consolidado da jornada completa — saques líquidos validados + reembolsos + P&L do broker/hedge − taxas − ajuste de stop de trading quando houver. Todos os runs contam (stops realize prejuízo, chegadas ao horizonte viram desfecho *Jornada Concluída*), fim por **stop ou horizonte reportado** (`horizonDays`), nunca exclui falhas. É a pergunta "quanto esta tentativa vale, em média?". Em stop de trading, o ajuste de drawdown faz deste número um resultado econômico, não um saldo de caixa externo puro; o saque líquido validado entra no caixa externo e o saque bruto no equity de trading, sem duplicidade no drawdown de closure pelo saque. Detalhe e identidades em `docs/audit/r36-payout-closure-accounting.md`.
- **Caixa externo separado do resultado econômico:** `externalCashNetUsd` (Diária) e `expectedExternalCashNetUsd` (Monte Carlo) reúnem saques/recebimentos, reembolsos e P&L do hedge, menos taxas, sem o ajuste de stop de trading. `expectedNetUsd` e `finalNetOutcomeUsd` continuam sendo os resultados econômicos. Registros antigos sem a nova decomposição ficam como caixa externo indisponível, sem inferência retroativa.
- **`avgNetAtFirstPayoutUsd` / linha "1º Payout":** líquido **condicional** acumulado no momento do **1º payout** (só runs que pagaram) — responde "o 1º saque cobre hedge + taxas?". Estimativa DIFERENTE da headline; nunca use uma para a outra.
- **`avgGrossPayoutsReceivedUsd` / `avgPayoutsPerRun`:** pagamentos brutos da jornada e nº médio de eventos de payout (payouts subsequentes pós-break-even são puro split).
- **Modo legado `journeyMode: 'first_payout'` (R3.5):** a jornada encerra no **primeiro recebimento de payout registrado no ledger** — a rota de aprovação (elegibilidade contratual ou payout sem cobertura permitido pelo gate) não muda o contrato. **Sucesso ≡ recebimento**, nunca elegibilidade; cada sucesso tem exatamente 1 payout, os runs sem payout no horizonte são censurados e divulgados, e a estatística (média, percentis, IC) usa **todos os `numRuns`** — o mesmo denominador da taxa de sucesso, sem exclusão silenciosa. Contrato completo em `docs/audit/r35-first-payout-metric-integrity.md`.
- Estimativas adicionais (mediana, p10/p25/p75/p90, min/max, histograma, curva diária) usam a população divulgada no próprio KPI (`statDisclosure`): runs **terminais** em `lifecycle`; **todos os runs** em `first_payout`.
- **Incerteza (R2):** o headline traz **IC95 Student-t** + erro padrão sobre os runs completos (`IC95 … · ±SEM (n · seed)`); probabilidades negativas/positivas e P(>0)/P(=0) são incondicionais. Análises multi-seed/convergência/comparação de cenários (Welch e CRN pareado) vivem em `src/utils/quant/monteCarloAnalysis.ts` e `statistics.ts` — detalhes e números em `docs/audit/r2-monte-carlo-statistical-uncertainty-and-convergence.md`.
- **Limitações:** hedge idealizado (mirror sem slippage/spread), win rate do usuário dirige a avaliação (funded usa `fundedWinRatePct`), win rate estilizado 5–95%, sem tentativas/recuperação de conta após stop — uma jornada = uma tentativa. Previa e detalhes em `docs/audit/r1-economic-result-semantics-and-correction.md`.

### 6. Modelo Contratual Normalizado & Histórico (`PropFirmsModule`)
- Separação estruturada entre **Identificação/Preços** (`evaluationFee`, `activationFee`, `resetFee`, `monthlySubscription`), **Regras de Avaliação** e **Regras Funded**.
- Rastreamento explícito de `VerificationStatus` (`verified`, `unverified`, `historical`, `missing`, `user_assumed`) com validação **fail-closed** (`validateFirmContract`): dados ausentes nunca são convertidos silenciosamente em `0` ou regra irrestrita.
- **Bloqueio de simulação (fail-closed):** campos críticos ausentes (taxa de avaliação, meta, drawdowns, profit split, metodologia de Daily Loss desconhecida) tornam o contrato incompleto — `runDailySimulation` e `runMonteCarloSimulation` lançam `ContractIncompleteError` e a UI bloqueia os módulos Diário/Monte Carlo com o motivo. Campos `missing` de payout (buffer, tetos, ciclo) bloqueiam a elegibilidade de saque em vez de assumir padrões; um `verified-null` continua significando "sem teto".
- **Soft breach de daily loss (goat, blue-guardian):** presets com `breachMode: 'soft'` sobrevivem ao estouro do limite diário (a conta só é encerrada ao atingir `maxOccurrences` dentro de `windowDays`, ex.: goat 3× em 30 dias; sem `maxOccurrences`, ex.: blue-guardian, nunca reprova por daily loss). O resultado expõe `softBreachEvents` e a UI exibe os dias com breach.
- **Aviso de insumos não verificados:** campos `unverified` **não bloqueiam** a simulação, mas aparecem em banner âmbar nos módulos (Arbitrage/Diário/Monte Carlo), no resumo do Diário e na coluna `Insumos_Nao_Verificados` do CSV — resultados com insumos não verificados são estimativas.
- **Planos por assinatura:** `monthlySubscriptionUsd` + `evaluationCycles` somam ciclos de 30 dias ao custo no cálculo de F/ROI (nunca reembolsáveis); o campo *Ciclos de Cobrança* aparece no ArbitrageModule quando o preset tem assinatura (ex.: elite $207/30d). A viabilidade usa 1 ciclo (lower bound).
- **Reembolso no N-esimo payout:** `refundOnPayoutNumber` (ex.: onefunded = 3) controla em qual saque a taxa é devolvida, com retrocompatibilidade do booleano `refundOnFirstPayout`.
- **Calendário de sessões:** `buildSessionId` (`src/utils/sessionCalendar.ts`) ancora ids de sessão no relógio de reset do firmante (resetTime/timezone); a UI exibe a janela de daily loss no ContextToolbar. Séries brutas devem ser bucketadas nesse relógio (re-bucketing fora do escopo dos motores).
- **Limites de contrato:** presets declaram `positionLimits` com fonte oficial — **41 de 49** presets têm teto publicado (futuros: `maxMiniLots`/`maxMicroLots` por tamanho; CFD: `maxLots` em lotes; `maxLots: null` = fonte afirma não haver teto; sem campo = não publicado, com allowlist em `tests/positionLimits.test.ts`); a UI alerta quando o lote da mesa excede o limite. Buffer de notícias (2 min), regra dos 60s e a variante de checkout sem daily loss (goat) **não são modelados** — estão registrados em `operationalAlert`.
- **`viability` é um rótulo curatorial** de compatibilidade com arbitragem (permissão de hedge, metodologia de drawdown, consistência e razão taxa/DD avaliados em conjunto), com a justificativa em `operationalAlert` — **não** é derivado automaticamente do fator F; edite-o explicitamente quando o contrato mudar.
- Migração segura de dados legados salvos em `localStorage` (`normalizePropFirmPreset`).
- Exportação para **CSV** com proteção contra **CSV Formula Injection (CWE-1236)** e **JSON**.

### 7. Consultor Quantitativo com IA (`AiConsultantDrawer`)
Painel lateral com streaming via *Server-Sent Events* (SSE), cancelamento limpo via `AbortController` no cliente e no servidor, validação estrita de payload, controle de origem/CORS, cabeçalhos de segurança e *rate limiting* em janela deslizante.

---

## Stack Tecnológica

- **Frontend:** React 19, TypeScript (`strict: true`), Vite 8, Tailwind CSS v4, Lucide React
- **Backend:** Node.js **≥ 22.18** (`engines` no `package.json` — o servidor usa *type-stripping* nativo de TypeScript), Express 4, `tsx`
- **IA (Server-Side):** `@google/genai` via rota proxy `/api/quant/consult` (SSE)
- **Testes Automatizados:** Node Test Runner (`tsx --test tests/*.test.ts`) + `node:assert/strict`

---

## Estrutura do Projeto

```text
.
├── server.ts                        # Express + headers de segurança + CORS + rate limit + SSE /api/quant/consult + /api/health
├── vite.config.ts                   # Configuração do Vite e Tailwind CSS v4
├── tsconfig.json                    # TypeScript em modo strict
├── docs/                            # Especificações por fase (Phase 1–11) dos motores contratual/portfolio
├── scripts/                         # Scripts de auditoria de dados/viabilidade (não fazem parte do build)
├── tests/                           # 14 arquivos de teste (Node Test Runner)
│   ├── quantEngine.test.ts          # Motor financeiro, drawdown, consistência, payout, Monte Carlo e regressões fail-closed
│   ├── contractual*.test.ts         # Integridade contratual, lifecycle, payoff, otimização e migração
│   ├── *Portfolio*.test.ts          # Survival, capital, pareto, unificado, path-dependent MC
│   └── security.test.ts             # CSV injection, validação de payload, rate limiter e mapeamento de erros
└── src/
    ├── App.tsx                      # Estado global, migração segura e orquestração dos módulos
    ├── types/quant.ts               # Interfaces contratuais, máquina de estados e tipos quantitativos
    ├── data/propFirms2026.ts        # Catálogo normalizado 2026 (Avaliação vs. Funded) e especificações de ativos
    ├── utils/
    │   ├── contractual.ts           # Builders contratuais, normalizePropFirmPreset e validateFirmContract
    │   ├── quantEngine.ts           # Fonte única de verdade para cálculos financeiros, simulações e ContractIncompleteError
    │   ├── security.ts              # Sanitização CSV/texto, validação de API, rate limiter e erro seguro
    │   └── *Engine.ts               # Motores Phase 1–11 (payoff, lifecycle, survival, capital, pareto, unificado…)
    └── components/                  # Header, ContextToolbar e módulos (Arbitrage, Sizing, Capital, Daily, MonteCarlo, PropFirms, PortfolioQuant, Drawer)
```

---

## Configuração, Testes e Execução Local

### 1. Instalar dependências
```bash
npm install
```

### 2. Configurar variáveis de ambiente
Crie um arquivo `.env` na raiz com base no `.env.example`:
```env
GEMINI_API_KEY="sua_chave_de_api_aqui"
APP_URL="http://localhost:3000"
```

> **Nota:** `GEMINI_API_KEY` permanece estritamente no servidor (`server.ts`). Todos os cálculos, simulações diárias, validações contratuais e Monte Carlo operam 100% localmente sem depender da chave.

### Scripts disponíveis
| Comando | Descrição |
| --- | --- |
| `npm run dev` | Inicia o servidor Express com Vite em desenvolvimento na porta `3000` |
| `npm test` | Executa toda a suíte de testes automatizados de regressão (`tests/*.test.ts`) |
| `npm run lint` | Executa checagem estrita de tipos TypeScript (`tsc --noEmit`) |
| `npm run build` | Gera o bundle de produção em `dist/` |
| `npm run start` | Inicia o servidor Node (`server.ts`) com `NODE_ENV=production`, servindo o `dist/` — execute antes `npm run build` |
| `npm run clean` | Remove os artefatos de build (`dist/`) |

---

## API do Servidor

### `GET /api/health`
Retorna o status operacional do servidor (`{ ok: true, service: 'propquant-engine', geminiConfigured: boolean }`) sem expor chaves ou exceções internas.

### `POST /api/quant/consult`
Endpoint em *Server-Sent Events* (`text/event-stream`) protegido por validação de payload, limite de 32 KB no snapshot do workspace, limite de 128 KB no corpo JSON, *rate limit* por IP e timeout/cancelamento via `AbortController`.

- **Body (JSON):**
  - `messages`: histórico `{ role: 'user' | 'assistant', content: string }[]` (máx. 30 turnos, 4.000 caracteres/mensagem)
  - `workspaceContext`: snapshot opcional dos parâmetros atuais do workspace
  - `intent`: código de intenção rápida (`A`, `B`, `C`, `D`, `E` ou `CUSTOM`)
- **Eventos SSE:** `chunk` (trechos de texto em streaming), `done` (conclusão) e `error` (mensagem pública segura).

---

## Validação quantitativa R3.7

A matriz de domínios, zeros explícitos, limites de recursos e clamps removidos está documentada em [`docs/audit/r37-validation-matrix.md`](docs/audit/r37-validation-matrix.md). Entradas inválidas são rejeitadas com erro por campo; elas não são convertidas silenciosamente em zero.

---

## Aviso Legal

Este projeto tem finalidade estritamente educacional e de pesquisa quantitativa de risco. Não possui qualquer integração de execução com dinheiro real. As regras de mesas proprietárias e corretoras podem mudar sem aviso prévio — valide sempre os termos vigentes da mesa antes de operar.
