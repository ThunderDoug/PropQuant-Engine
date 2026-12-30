/**
 * GOLDEN Stage 0 · saída de `validateFirmContract` dos 49 presets legados,
 * capturada em `docs/audit/stage0-account-size-baseline.json` ANTES da
 * Stage B. Usado por `tests/contractualArchitecture.test.ts` como snapshot
 * de regressão: qualquer alteração de status/completude/validação dos 49
 * registros existentes falha o teste.
 *
 * Gerado em Stage 0 (não editar manualmente). As 5 entradas da Funding Pips foram
 * regeradas em 2026-12-22, quando a central de ajuda oficial confirmou daily
 * loss, ciclos, split e mínimo de saque. Em 2026-12-23, com a verificação do piso
 * pós-saque, a FXIFY Expert perdeu o aviso da base do teto (página oficial lida) e
 * a Bulenox Momentum 25K ganhou o do DD da conta Master (sem fonte oficial lida).
 * No mesmo dia, sem mudar nenhum valor, a UProfit DAY, a FXIFY Expert e a Apex 25K
 * ganharam o aviso de versão da conta ou de premissa operacional, e a UProfit DAY
 * deixou de ser 'verified' (preços da DAY 2.0 com regras da DAY de 2025).
 */
export interface Stage0ValidateGoldenEntry {
  id: string;
  firmId: string;
  planId: string;
  accountSize: number;
  name: string;
  model: string;
  isCompleteForSimulation: boolean;
  missingCriticalFields: string[];
  unverifiedWarnings: string[];
  userAssumedFields: string[];
  verificationStatus: string;
  viability: string;
  contractVersion: string;
}

export const STAGE0_VALIDATE_GOLDEN: readonly Stage0ValidateGoldenEntry[] = [
  {
    "id": "lucid-50k-flex",
    "firmId": "lucid-trading",
    "planId": "lucid-50k-flex",
    "accountSize": 50000,
    "name": "Lucid Trading",
    "model": "Futuros $50K Flex",
    "isCompleteForSimulation": true,
    "missingCriticalFields": [],
    "unverifiedWarnings": [],
    "userAssumedFields": [],
    "verificationStatus": "verified",
    "viability": "Ideal",
    "contractVersion": "2026.11"
  },
  {
    "id": "funding-pips-std-100k",
    "firmId": "funding-pips",
    "planId": "std-2step-100k",
    "accountSize": 100000,
    "name": "Funding Pips",
    "model": "Standard 2-Step ($100K)",
    "isCompleteForSimulation": true,
    "missingCriticalFields": [],
    "unverifiedWarnings": [
      "Taxa de Avaliação (T) pendente de verificação oficial",
      "Teto de Payout pendente de verificação oficial"
    ],
    "userAssumedFields": [],
    "verificationStatus": "unverified",
    "viability": "Incompatível",
    "contractVersion": "2026.11"
  },
  {
    "id": "funding-pips-pro-100k",
    "firmId": "funding-pips",
    "planId": "pro-2step-100k",
    "accountSize": 100000,
    "name": "Funding Pips",
    "model": "Pro Model ($100K)",
    "isCompleteForSimulation": true,
    "missingCriticalFields": [],
    "unverifiedWarnings": [
      "Taxa de Avaliação (T) pendente de verificação oficial",
      "Teto de Payout pendente de verificação oficial"
    ],
    "userAssumedFields": [],
    "verificationStatus": "unverified",
    "viability": "Incompatível",
    "contractVersion": "2026.11"
  },
  {
    "id": "ftmo-std-100k",
    "firmId": "ftmo",
    "planId": "ftmo-std-100k",
    "accountSize": 100000,
    "name": "FTMO",
    "model": "Standard 2-Step ($100K)",
    "isCompleteForSimulation": true,
    "missingCriticalFields": [],
    "unverifiedWarnings": [],
    "userAssumedFields": [],
    "verificationStatus": "verified",
    "viability": "Ideal",
    "contractVersion": "2026.11"
  },
  {
    "id": "fundednext-stellar-100k",
    "firmId": "fundednext",
    "planId": "stellar-2step-100k",
    "accountSize": 100000,
    "name": "FundedNext",
    "model": "Stellar 2-Step ($100K)",
    "isCompleteForSimulation": true,
    "missingCriticalFields": [],
    "unverifiedWarnings": [],
    "userAssumedFields": [],
    "verificationStatus": "verified",
    "viability": "Moderada",
    "contractVersion": "2026.11"
  },
  {
    "id": "the5ers-high-stakes-100k",
    "firmId": "the5ers",
    "planId": "high-stakes-100k",
    "accountSize": 100000,
    "name": "The 5%ers",
    "model": "High Stakes ($100K)",
    "isCompleteForSimulation": true,
    "missingCriticalFields": [],
    "unverifiedWarnings": [],
    "userAssumedFields": [],
    "verificationStatus": "verified",
    "viability": "Ideal",
    "contractVersion": "2026.11"
  },
  {
    "id": "topstep-50k",
    "firmId": "topstep",
    "planId": "trading-combine-50k",
    "accountSize": 50000,
    "name": "Topstep",
    "model": "Trading Combine ($50K)",
    "isCompleteForSimulation": true,
    "missingCriticalFields": [],
    "unverifiedWarnings": [],
    "userAssumedFields": [],
    "verificationStatus": "verified",
    "viability": "Moderada",
    "contractVersion": "2026.11"
  },
  {
    "id": "apex-50k",
    "firmId": "apex",
    "planId": "full-50k-intraday",
    "accountSize": 50000,
    "name": "Apex Trader Funding",
    "model": "Full 50K ($50K)",
    "isCompleteForSimulation": true,
    "missingCriticalFields": [],
    "unverifiedWarnings": [
      "Taxa de Ativação Funded pendente de verificação oficial"
    ],
    "userAssumedFields": [],
    "verificationStatus": "verified",
    "viability": "Incompatível",
    "contractVersion": "2026.11"
  },
  {
    "id": "tradeify-select-flex-50k",
    "firmId": "tradeify",
    "planId": "select-flex-50k",
    "accountSize": 50000,
    "name": "Tradeify",
    "model": "Select Flex 50K (Nov/2026)",
    "isCompleteForSimulation": true,
    "missingCriticalFields": [],
    "unverifiedWarnings": [],
    "userAssumedFields": [],
    "verificationStatus": "verified",
    "viability": "Moderada",
    "contractVersion": "2026.11"
  },
  {
    "id": "lucid-lucidflex-50k",
    "firmId": "lucid-trading",
    "planId": "lucidflex-50k",
    "accountSize": 50000,
    "name": "Lucid Trading",
    "model": "LucidFlex 50K (Nov/2026)",
    "isCompleteForSimulation": true,
    "missingCriticalFields": [],
    "unverifiedWarnings": [],
    "userAssumedFields": [],
    "verificationStatus": "verified",
    "viability": "Ideal",
    "contractVersion": "2026.11"
  },
  {
    "id": "topstep-combine-50k-xfa",
    "firmId": "topstep",
    "planId": "combine-50k-xfa",
    "accountSize": 50000,
    "name": "Topstep",
    "model": "Combine 50K · XFA Consistency (Nov/2026)",
    "isCompleteForSimulation": true,
    "missingCriticalFields": [],
    "unverifiedWarnings": [
      "Consistência (Avaliação) pendente de verificação oficial"
    ],
    "userAssumedFields": [],
    "verificationStatus": "unverified",
    "viability": "Moderada",
    "contractVersion": "2026.11"
  },
  {
    "id": "tradeify-select-daily-50k",
    "firmId": "tradeify",
    "planId": "select-daily-50k",
    "accountSize": 50000,
    "name": "Tradeify",
    "model": "Select Daily 50K (Nov/2026)",
    "isCompleteForSimulation": true,
    "missingCriticalFields": [],
    "unverifiedWarnings": [],
    "userAssumedFields": [],
    "verificationStatus": "verified",
    "viability": "Moderada",
    "contractVersion": "2026.11"
  },
  {
    "id": "mffu-rapid-intraday-50k",
    "firmId": "myfundedfutures",
    "planId": "rapid-intraday-50k",
    "accountSize": 50000,
    "name": "MyFundedFutures",
    "model": "Rapid Intraday 50K (Nov/2026)",
    "isCompleteForSimulation": true,
    "missingCriticalFields": [],
    "unverifiedWarnings": [
      "Teto de Payout pendente de verificação oficial"
    ],
    "userAssumedFields": [],
    "verificationStatus": "verified",
    "viability": "Incompatível",
    "contractVersion": "2026.11"
  },
  {
    "id": "alpha-futures-zero-50k",
    "firmId": "alpha-futures",
    "planId": "zero-50k",
    "accountSize": 50000,
    "name": "Alpha Futures",
    "model": "Zero 50K (Nov/2026)",
    "isCompleteForSimulation": true,
    "missingCriticalFields": [],
    "unverifiedWarnings": [
      "Taxa de Avaliação (T) pendente de verificação oficial"
    ],
    "userAssumedFields": [],
    "verificationStatus": "unverified",
    "viability": "Moderada",
    "contractVersion": "2026.11"
  },
  {
    "id": "fff-premier-plus-eod-50k",
    "firmId": "funded-futures-family",
    "planId": "premier-plus-eod-50k",
    "accountSize": 50000,
    "name": "Funded Futures Family",
    "model": "Premier+ EOD 50K (Nov/2026)",
    "isCompleteForSimulation": true,
    "missingCriticalFields": [],
    "unverifiedWarnings": [
      "Drawdown Máximo (Avaliação) pendente de verificação oficial",
      "Drawdown Máximo (Funded) pendente de verificação oficial"
    ],
    "userAssumedFields": [],
    "verificationStatus": "unverified",
    "viability": "Moderada",
    "contractVersion": "2026.11"
  },
  {
    "id": "fff-prime-50k",
    "firmId": "funded-futures-family",
    "planId": "prime-50k",
    "accountSize": 50000,
    "name": "Funded Futures Family",
    "model": "Prime 50K (Nov/2026)",
    "isCompleteForSimulation": true,
    "missingCriticalFields": [],
    "unverifiedWarnings": [
      "Taxa de Avaliação (T) pendente de verificação oficial"
    ],
    "userAssumedFields": [],
    "verificationStatus": "unverified",
    "viability": "Moderada",
    "contractVersion": "2026.11"
  },
  {
    "id": "goat-funded-futures-daily-50k",
    "firmId": "goat-funded-futures",
    "planId": "daily-payouts-50k",
    "accountSize": 50000,
    "name": "Goat Funded Futures",
    "model": "Daily Payouts 50K (Nov/2026)",
    "isCompleteForSimulation": true,
    "missingCriticalFields": [],
    "unverifiedWarnings": [
      "Taxa de Avaliação (T) pendente de verificação oficial",
      "Taxa de Ativação Funded ausente (Taxa de ativação não confirmada no relatório)",
      "Drawdown Máximo (Avaliação) pendente de verificação oficial",
      "Drawdown Máximo (Funded) pendente de verificação oficial",
      "Consistência (Avaliação) pendente de verificação oficial",
      "Buffer de Lucro (Funded) pendente de verificação oficial",
      "Teto de Payout pendente de verificação oficial"
    ],
    "userAssumedFields": [],
    "verificationStatus": "missing",
    "viability": "Moderada",
    "contractVersion": "2026.11"
  },
  {
    "id": "bulenox-momentum-50k",
    "firmId": "bulenox",
    "planId": "momentum-50k",
    "accountSize": 50000,
    "name": "Bulenox",
    "model": "Momentum 50K (Nov/2026)",
    "isCompleteForSimulation": true,
    "missingCriticalFields": [],
    "unverifiedWarnings": [
      "Taxa de Ativação Funded pendente de verificação oficial",
      "Buffer de Lucro (Funded) pendente de verificação oficial"
    ],
    "userAssumedFields": [],
    "verificationStatus": "verified",
    "viability": "Moderada",
    "contractVersion": "2026.11"
  },
  {
    "id": "fundednext-futures-rapid-daily-50k",
    "firmId": "fundednext-futures",
    "planId": "rapid-daily-50k",
    "accountSize": 50000,
    "name": "FundedNext Futures",
    "model": "Rapid Daily 50K (Nov/2026)",
    "isCompleteForSimulation": true,
    "missingCriticalFields": [],
    "unverifiedWarnings": [
      "Taxa de Avaliação (T) pendente de verificação oficial"
    ],
    "userAssumedFields": [],
    "verificationStatus": "unverified",
    "viability": "Ideal",
    "contractVersion": "2026.11"
  },
  {
    "id": "tradeday-quick-pay-50k",
    "firmId": "tradeday",
    "planId": "quick-pay-50k",
    "accountSize": 50000,
    "name": "TradeDay",
    "model": "Quick Pay 50K (Nov/2026)",
    "isCompleteForSimulation": true,
    "missingCriticalFields": [],
    "unverifiedWarnings": [
      "Taxa de Ativação Funded ausente (Taxa de ativação em branco no relatório Nov/2026)",
      "Drawdown Máximo (Avaliação) pendente de verificação oficial",
      "Drawdown Máximo (Funded) pendente de verificação oficial",
      "Buffer de Lucro (Funded) pendente de verificação oficial",
      "Teto de Payout ausente (Cap não detalhado)"
    ],
    "userAssumedFields": [],
    "verificationStatus": "unverified",
    "viability": "Moderada",
    "contractVersion": "2026.11"
  },
  {
    "id": "uprofit-day-eod-50k",
    "firmId": "uprofit",
    "planId": "day-eod-50k",
    "accountSize": 50000,
    "name": "UProfit",
    "model": "Day EOD 50K (Nov/2026)",
    "isCompleteForSimulation": true,
    "missingCriticalFields": [],
    "unverifiedWarnings": [
      "Buffer de Lucro (Funded) pendente de verificação oficial",
      "Teto de Payout pendente de verificação oficial",
      "Versão da conta não confirmada: as páginas oficiais são da DAY de 2025 e não dizem se valem para a DAY 2.0, cujos preços o preset usa (Drawdown Máximo (Funded), fonte de 2025-06-09; Consistência (Avaliação), fonte de 2025-06-09; Consistência (Funded), fonte de 2025-07-03; Buffer de Lucro (Funded), fonte de 2025-07-03)"
    ],
    "userAssumedFields": [],
    "verificationStatus": "unverified",
    "viability": "Moderada",
    "contractVersion": "2026.11"
  },
  {
    "id": "apex-50k-eod-pa",
    "firmId": "apex",
    "planId": "50k-eod-pa",
    "accountSize": 50000,
    "name": "Apex Trader Funding",
    "model": "50K EOD PA (Nov/2026)",
    "isCompleteForSimulation": false,
    "missingCriticalFields": [
      "Taxa de Ativação Funded (Ativação/mensalidade PA não incluída no promo $35)"
    ],
    "unverifiedWarnings": [],
    "userAssumedFields": [],
    "verificationStatus": "unverified",
    "viability": "Moderada",
    "contractVersion": "2026.11"
  },
  {
    "id": "tpt-test-pro-50k",
    "firmId": "take-profit-trader",
    "planId": "test-pro-50k",
    "accountSize": 50000,
    "name": "Take Profit Trader",
    "model": "Test+PRO 50K (Nov/2026)",
    "isCompleteForSimulation": true,
    "missingCriticalFields": [],
    "unverifiedWarnings": [],
    "userAssumedFields": [],
    "verificationStatus": "verified",
    "viability": "Incompatível",
    "contractVersion": "2026.11"
  },
  {
    "id": "fundednext-futures-flex-50k",
    "firmId": "fundednext-futures",
    "planId": "flex-50k",
    "accountSize": 50000,
    "name": "FundedNext Futures",
    "model": "Flex 50K (Nov/2026)",
    "isCompleteForSimulation": true,
    "missingCriticalFields": [],
    "unverifiedWarnings": [],
    "userAssumedFields": [],
    "verificationStatus": "unverified",
    "viability": "Moderada",
    "contractVersion": "2026.11"
  },
  {
    "id": "ftmo-1step-50k-cfd",
    "firmId": "ftmo",
    "planId": "1step-50k-cfd",
    "accountSize": 50000,
    "name": "FTMO",
    "model": "1-Step 50K CFD (Nov/2026)",
    "isCompleteForSimulation": true,
    "missingCriticalFields": [],
    "unverifiedWarnings": [
      "Taxa de Avaliação (T) pendente de verificação oficial"
    ],
    "userAssumedFields": [],
    "verificationStatus": "missing",
    "viability": "Moderada",
    "contractVersion": "2026.11"
  },
  {
    "id": "plutus-lightning-freedom-50k",
    "firmId": "plutus-trade-base",
    "planId": "lightning-freedom-50k",
    "accountSize": 50000,
    "name": "Plutus Trade Base",
    "model": "Lightning / Freedom CFD (Nov/2026)",
    "isCompleteForSimulation": true,
    "missingCriticalFields": [],
    "unverifiedWarnings": [
      "Taxa de Avaliação (T) pendente de verificação oficial",
      "Meta Fase 1 pendente de verificação oficial",
      "Drawdown Máximo (Avaliação) pendente de verificação oficial",
      "Drawdown Máximo (Funded) pendente de verificação oficial",
      "Consistência (Avaliação) ausente (Regra Best Day varia por plano)",
      "Consistência (Funded) ausente (Regra de consistência funded não documentada na fonte deste plano — preencher na re-verificação)",
      "Buffer de Lucro (Funded) ausente (N/C)",
      "Teto de Payout ausente (N/C)"
    ],
    "userAssumedFields": [],
    "verificationStatus": "missing",
    "viability": "Moderada",
    "contractVersion": "2026.11"
  },
  {
    "id": "fxify-futures-expert-50k",
    "firmId": "fxify-futures",
    "planId": "expert-50k",
    "accountSize": 50000,
    "name": "FXIFY Futures",
    "model": "Expert 50K (Nov/2026)",
    "isCompleteForSimulation": true,
    "missingCriticalFields": [],
    "unverifiedWarnings": [
      "Premissa operacional: o teto total de saques soma valores brutos (antes do split); a fonte oficial não diz se o teto é bruto ou líquido"
    ],
    "userAssumedFields": [],
    "verificationStatus": "unverified",
    "viability": "Moderada",
    "contractVersion": "2026.11"
  },
  {
    "id": "fundingtraders-instant-50k",
    "firmId": "fundingtraders",
    "planId": "instant-50k-cfd",
    "accountSize": 50000,
    "name": "FundingTraders",
    "model": "Instant Funding 50K CFD (Nov/2026)",
    "isCompleteForSimulation": true,
    "missingCriticalFields": [],
    "unverifiedWarnings": [
      "Taxa de Avaliação (T) pendente de verificação oficial",
      "Teto de Payout ausente (N/C)",
      "Target do preset ausente — a simulação usa o valor informado pelo usuário"
    ],
    "userAssumedFields": [],
    "verificationStatus": "missing",
    "viability": "Moderada",
    "contractVersion": "2026.11"
  },
  {
    "id": "onefunded-1step-50k-cfd",
    "firmId": "onefunded",
    "planId": "1step-50k-cfd",
    "accountSize": 50000,
    "name": "OneFunded",
    "model": "1-Step 50K CFD (Nov/2026)",
    "isCompleteForSimulation": true,
    "missingCriticalFields": [],
    "unverifiedWarnings": [
      "Taxa de Avaliação (T) pendente de verificação oficial",
      "Meta Fase 1 pendente de verificação oficial",
      "Drawdown Máximo (Avaliação) pendente de verificação oficial",
      "Drawdown Máximo (Funded) pendente de verificação oficial",
      "Consistência (Avaliação) pendente de verificação oficial",
      "Consistência (Funded) pendente de verificação oficial",
      "Buffer de Lucro (Funded) ausente (N/C)",
      "Teto de Payout ausente (N/C)"
    ],
    "userAssumedFields": [],
    "verificationStatus": "missing",
    "viability": "Moderada",
    "contractVersion": "2026.11"
  },
  {
    "id": "elite-trader-1step-50k",
    "firmId": "elite-trader-funding",
    "planId": "1step-50k",
    "accountSize": 50000,
    "name": "Elite Trader Funding",
    "model": "1-Step 50K (Nov/2026)",
    "isCompleteForSimulation": true,
    "missingCriticalFields": [],
    "unverifiedWarnings": [
      "Taxa de Avaliação (T) pendente de verificação oficial"
    ],
    "userAssumedFields": [],
    "verificationStatus": "unverified",
    "viability": "Incompatível",
    "contractVersion": "2026.11"
  },
  {
    "id": "blue-guardian-50k",
    "firmId": "blue-guardian",
    "planId": "challenge-50k",
    "accountSize": 50000,
    "name": "Blue Guardian",
    "model": "Futures / Challenge 50K (Nov/2026)",
    "isCompleteForSimulation": true,
    "missingCriticalFields": [],
    "unverifiedWarnings": [
      "Taxa de Avaliação (T) pendente de verificação oficial",
      "Taxa de Ativação Funded ausente (N/C)",
      "Drawdown Máximo (Avaliação) pendente de verificação oficial",
      "Drawdown Máximo (Funded) pendente de verificação oficial",
      "Consistência (Avaliação) pendente de verificação oficial",
      "Consistência (Funded) pendente de verificação oficial",
      "Buffer de Lucro (Funded) pendente de verificação oficial",
      "Mín. Dias Lucrativos (Payout) ausente (N/C — a fonte oficial Elite só publica \"3 dias após o primeiro trade\" para o 1º saque; dias mínimos recorrentes não publicados)",
      "Lucro Mínimo Diário (Payout) ausente (N/C)",
      "Teto de Payout pendente de verificação oficial"
    ],
    "userAssumedFields": [],
    "verificationStatus": "missing",
    "viability": "Moderada",
    "contractVersion": "2026.11"
  },
  {
    "id": "ftmo-std-10k",
    "firmId": "ftmo",
    "planId": "ftmo-std-10k",
    "accountSize": 10000,
    "name": "FTMO",
    "model": "Standard 2-Step ($10K)",
    "isCompleteForSimulation": true,
    "missingCriticalFields": [],
    "unverifiedWarnings": [],
    "userAssumedFields": [],
    "verificationStatus": "verified",
    "viability": "Ideal",
    "contractVersion": "2026.11"
  },
  {
    "id": "ftmo-std-25k",
    "firmId": "ftmo",
    "planId": "ftmo-std-25k",
    "accountSize": 25000,
    "name": "FTMO",
    "model": "Standard 2-Step ($25K)",
    "isCompleteForSimulation": true,
    "missingCriticalFields": [],
    "unverifiedWarnings": [],
    "userAssumedFields": [],
    "verificationStatus": "verified",
    "viability": "Ideal",
    "contractVersion": "2026.11"
  },
  {
    "id": "funding-pips-std-10k",
    "firmId": "funding-pips",
    "planId": "std-2step-10k",
    "accountSize": 10000,
    "name": "Funding Pips",
    "model": "Standard 2-Step ($10K)",
    "isCompleteForSimulation": true,
    "missingCriticalFields": [],
    "unverifiedWarnings": [
      "Taxa de Avaliação (T) pendente de verificação oficial",
      "Teto de Payout pendente de verificação oficial"
    ],
    "userAssumedFields": [],
    "verificationStatus": "unverified",
    "viability": "Incompatível",
    "contractVersion": "2026.11"
  },
  {
    "id": "funding-pips-std-25k",
    "firmId": "funding-pips",
    "planId": "std-2step-25k",
    "accountSize": 25000,
    "name": "Funding Pips",
    "model": "Standard 2-Step ($25K)",
    "isCompleteForSimulation": true,
    "missingCriticalFields": [],
    "unverifiedWarnings": [
      "Taxa de Avaliação (T) pendente de verificação oficial",
      "Teto de Payout pendente de verificação oficial"
    ],
    "userAssumedFields": [],
    "verificationStatus": "unverified",
    "viability": "Incompatível",
    "contractVersion": "2026.11"
  },
  {
    "id": "funding-pips-pro-10k",
    "firmId": "funding-pips",
    "planId": "pro-2step-10k",
    "accountSize": 10000,
    "name": "Funding Pips",
    "model": "Pro Model ($10K)",
    "isCompleteForSimulation": true,
    "missingCriticalFields": [],
    "unverifiedWarnings": [
      "Taxa de Avaliação (T) pendente de verificação oficial",
      "Teto de Payout pendente de verificação oficial"
    ],
    "userAssumedFields": [],
    "verificationStatus": "unverified",
    "viability": "Incompatível",
    "contractVersion": "2026.11"
  },
  {
    "id": "fundednext-stellar-15k",
    "firmId": "fundednext",
    "planId": "stellar-2step-15k",
    "accountSize": 15000,
    "name": "FundedNext",
    "model": "Stellar 2-Step ($15K)",
    "isCompleteForSimulation": true,
    "missingCriticalFields": [],
    "unverifiedWarnings": [],
    "userAssumedFields": [],
    "verificationStatus": "verified",
    "viability": "Moderada",
    "contractVersion": "2026.11"
  },
  {
    "id": "fundednext-stellar-25k",
    "firmId": "fundednext",
    "planId": "stellar-2step-25k",
    "accountSize": 25000,
    "name": "FundedNext",
    "model": "Stellar 2-Step ($25K)",
    "isCompleteForSimulation": true,
    "missingCriticalFields": [],
    "unverifiedWarnings": [],
    "userAssumedFields": [],
    "verificationStatus": "verified",
    "viability": "Moderada",
    "contractVersion": "2026.11"
  },
  {
    "id": "the5ers-high-stakes-10k",
    "firmId": "the5ers",
    "planId": "high-stakes-10k",
    "accountSize": 10000,
    "name": "The 5%ers",
    "model": "High Stakes ($10K)",
    "isCompleteForSimulation": true,
    "missingCriticalFields": [],
    "unverifiedWarnings": [],
    "userAssumedFields": [],
    "verificationStatus": "verified",
    "viability": "Ideal",
    "contractVersion": "2026.11"
  },
  {
    "id": "the5ers-high-stakes-20k",
    "firmId": "the5ers",
    "planId": "high-stakes-20k",
    "accountSize": 20000,
    "name": "The 5%ers",
    "model": "High Stakes ($20K)",
    "isCompleteForSimulation": true,
    "missingCriticalFields": [],
    "unverifiedWarnings": [],
    "userAssumedFields": [],
    "verificationStatus": "verified",
    "viability": "Ideal",
    "contractVersion": "2026.11"
  },
  {
    "id": "onefunded-1step-10k-cfd",
    "firmId": "onefunded",
    "planId": "1step-10k-cfd",
    "accountSize": 10000,
    "name": "OneFunded",
    "model": "1-Step 10K CFD",
    "isCompleteForSimulation": true,
    "missingCriticalFields": [],
    "unverifiedWarnings": [
      "Taxa de Avaliação (T) pendente de verificação oficial",
      "Meta Fase 1 pendente de verificação oficial",
      "Consistência (Avaliação) pendente de verificação oficial",
      "Consistência (Funded) pendente de verificação oficial",
      "Teto de Payout ausente (Cap N/C)"
    ],
    "userAssumedFields": [],
    "verificationStatus": "unverified",
    "viability": "Moderada",
    "contractVersion": "2026.11"
  },
  {
    "id": "onefunded-1step-25k-cfd",
    "firmId": "onefunded",
    "planId": "1step-25k-cfd",
    "accountSize": 25000,
    "name": "OneFunded",
    "model": "1-Step 25K CFD",
    "isCompleteForSimulation": true,
    "missingCriticalFields": [],
    "unverifiedWarnings": [
      "Taxa de Avaliação (T) pendente de verificação oficial",
      "Meta Fase 1 pendente de verificação oficial",
      "Consistência (Avaliação) pendente de verificação oficial",
      "Consistência (Funded) pendente de verificação oficial",
      "Teto de Payout ausente (Cap N/C)"
    ],
    "userAssumedFields": [],
    "verificationStatus": "unverified",
    "viability": "Moderada",
    "contractVersion": "2026.11"
  },
  {
    "id": "lucid-lucidflex-25k",
    "firmId": "lucid-trading",
    "planId": "lucidflex-25k",
    "accountSize": 25000,
    "name": "Lucid Trading",
    "model": "LucidFlex 25K",
    "isCompleteForSimulation": true,
    "missingCriticalFields": [],
    "unverifiedWarnings": [],
    "userAssumedFields": [],
    "verificationStatus": "verified",
    "viability": "Ideal",
    "contractVersion": "2026.11"
  },
  {
    "id": "tradeify-select-flex-25k",
    "firmId": "tradeify",
    "planId": "select-flex-25k",
    "accountSize": 25000,
    "name": "Tradeify",
    "model": "Select Flex 25K",
    "isCompleteForSimulation": true,
    "missingCriticalFields": [],
    "unverifiedWarnings": [
      "Taxa de Avaliação (T) pendente de verificação oficial",
      "Teto de Payout pendente de verificação oficial"
    ],
    "userAssumedFields": [],
    "verificationStatus": "unverified",
    "viability": "Moderada",
    "contractVersion": "2026.11"
  },
  {
    "id": "fundednext-futures-flex-25k",
    "firmId": "fundednext-futures",
    "planId": "flex-25k",
    "accountSize": 25000,
    "name": "FundedNext Futures",
    "model": "Flex 25K",
    "isCompleteForSimulation": true,
    "missingCriticalFields": [],
    "unverifiedWarnings": [
      "Taxa de Avaliação (T) pendente de verificação oficial",
      "Teto de Payout pendente de verificação oficial"
    ],
    "userAssumedFields": [],
    "verificationStatus": "unverified",
    "viability": "Moderada",
    "contractVersion": "2026.11"
  },
  {
    "id": "bulenox-momentum-25k",
    "firmId": "bulenox",
    "planId": "momentum-25k",
    "accountSize": 25000,
    "name": "Bulenox",
    "model": "Momentum 25K",
    "isCompleteForSimulation": true,
    "missingCriticalFields": [],
    "unverifiedWarnings": [
      "Taxa de Ativação Funded pendente de verificação oficial",
      "Drawdown Máximo (Funded) pendente de verificação oficial",
      "Buffer de Lucro (Funded) pendente de verificação oficial"
    ],
    "userAssumedFields": [],
    "verificationStatus": "verified",
    "viability": "Moderada",
    "contractVersion": "2026.11"
  },
  {
    "id": "uprofit-25k-eod",
    "firmId": "uprofit",
    "planId": "day-eod-25k",
    "accountSize": 25000,
    "name": "UProfit",
    "model": "Day EOD 25K",
    "isCompleteForSimulation": false,
    "missingCriticalFields": [
      "Drawdown Máximo (Funded): valor crítico ausente"
    ],
    "unverifiedWarnings": [
      "Taxa de Ativação Funded pendente de verificação oficial",
      "Drawdown Máximo (Funded) pendente de verificação oficial",
      "Consistência (Funded) pendente de verificação oficial",
      "Buffer de Lucro (Funded) pendente de verificação oficial",
      "Teto de Payout pendente de verificação oficial"
    ],
    "userAssumedFields": [],
    "verificationStatus": "unverified",
    "viability": "Moderada",
    "contractVersion": "2026.11"
  },
  {
    "id": "tpt-test-pro-25k",
    "firmId": "take-profit-trader",
    "planId": "test-pro-25k",
    "accountSize": 25000,
    "name": "Take Profit Trader",
    "model": "Test+PRO 25K",
    "isCompleteForSimulation": true,
    "missingCriticalFields": [],
    "unverifiedWarnings": [],
    "userAssumedFields": [],
    "verificationStatus": "verified",
    "viability": "Incompatível",
    "contractVersion": "2026.11"
  },
  {
    "id": "apex-25k-eod",
    "firmId": "apex",
    "planId": "25k-eod-pa",
    "accountSize": 25000,
    "name": "Apex Trader Funding",
    "model": "25K EOD PA",
    "isCompleteForSimulation": false,
    "missingCriticalFields": [
      "Taxa de Ativação Funded (Ativação da PA é obrigatória dentro de 7 dias, mas o valor não foi publicado; não é zero)"
    ],
    "unverifiedWarnings": [
      "Versão da conta não confirmada: não há data oficial conhecida para o início dos valores atuais, e uma conta 25K mais antiga pode ter outros (Drawdown Máximo (Avaliação), fonte de 2026-03-25; Drawdown Máximo (Funded), fonte de 2026-03-25; Buffer de Lucro (Funded), fonte de 2026-05-04)"
    ],
    "userAssumedFields": [],
    "verificationStatus": "unverified",
    "viability": "Moderada",
    "contractVersion": "2026.11"
  }
];
