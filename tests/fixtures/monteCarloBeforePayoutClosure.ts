/**
 * Saídas do Monte Carlo no commit 897ffab, antes de o saque encerrar a conta que
 * deixa no piso. A configuração está em tests/monteCarloPayoutClosure.test.ts.
 *
 * Mudou um preset de propósito? O teste imprime o digest novo; confira a causa
 * antes de trocá-lo aqui.
 */
import type { MonteCarloRunLedger } from '../../src/types/quant.ts';

/** Os três caminhos que voltavam a receber depois de o 1º saque encerrar a conta. */
export const PAID_AGAIN_AFTER_CLOSURE: (Omit<MonteCarloRunLedger, 'terminalReason'> & { preset: string; run: number })[] = [
  {
    preset: 'ftmo-1step-50k-cfd',
    run: 56,
    status: 'Jornada Concluída',
    payouts: [
      { day: 24, grossAccountDebitUsd: 5120, netReceiptUsd: 4608 },
      { day: 45, grossAccountDebitUsd: 7210, netReceiptUsd: 6489 },
    ],
    endingTradingEquityUsd: 50000,
    dailyPnlUsd: [1250, 980, -970, 1110, -640, -830, 1250, -700, -890, 780, 790, 660, -960, -960, 1190, -960, 1150, -570, 640, 940, 880, -1020, 1010, 990, 1030, 860, 1110, 960, -510, -1000, -590, -550, -830, 750, -970, 780, 710, 660, 1050, 810, 1160, 800, 630, -850, 1200],
  },
  {
    preset: 'fxify-futures-expert-50k',
    run: 10,
    status: 'Reprovado (Stop)',
    payouts: [
      { day: 19, grossAccountDebitUsd: 2466, netReceiptUsd: 2219.4 },
      { day: 39, grossAccountDebitUsd: 3428.4, netReceiptUsd: 3085.56 },
    ],
    endingTradingEquityUsd: 53275.6,
    dailyPnlUsd: [590, 470, 460, 580, 510, 590, 510, -390, 300, -320, 480, 530, -410, 460, 600, 560, -510, -250, 350, 430, 500, -350, 390, 490, 450, 420, 380, -260, -460, -360, 400, 510, -290, 330, 460, -390, 480, 360, 580, -10],
  },
  {
    preset: 'fxify-futures-expert-50k',
    run: 95,
    status: 'Reprovado (Stop)',
    payouts: [
      { day: 16, grossAccountDebitUsd: 2958, netReceiptUsd: 2662.2 },
      { day: 37, grossAccountDebitUsd: 3553.2, netReceiptUsd: 3197.88 },
    ],
    endingTradingEquityUsd: 53778.8,
    dailyPnlUsd: [510, 620, 550, 570, 440, 350, 440, 480, -430, 350, 340, 600, 360, -250, 570, 430, 530, 310, 560, 420, -370, -350, 490, 320, 460, 440, -280, -470, 330, 610, 610, -420, 490, 570, -410, -350, 460, 410],
  },
];

/**
 * Por preset simulável, 100 runs: digest dos que nenhum saque encerrou (têm de
 * continuar idênticos) e os índices dos que um saque encerrou. As PAs da Apex
 * ficam de fora: com taxa de ativação desconhecida não há ledger contractual
 * válido nem golden Monte Carlo a aceitar.
 */
export const RUNS_BEFORE_CLOSURE: Record<string, { openRuns: string; closedByPayout: number[] }> = {
  'lucid-50k-flex': { openRuns: 'eba8786ae45a7e95', closedByPayout: [] },
  'funding-pips-std-100k': { openRuns: 'aa38eda732f95537', closedByPayout: [] },
  'funding-pips-pro-100k': { openRuns: '0a0aef5139ebb035', closedByPayout: [] },
  'ftmo-std-100k': { openRuns: '133a954495513a9b', closedByPayout: [] },
  'fundednext-stellar-100k': { openRuns: '133a954495513a9b', closedByPayout: [] },
  'the5ers-high-stakes-100k': { openRuns: '64196f2677439137', closedByPayout: [] },
  'topstep-50k': { openRuns: '4bdc9f627514e46e', closedByPayout: [] },
  'apex-50k': { openRuns: 'aa1d8dc15df6ef6c', closedByPayout: [] },
  'tradeify-select-flex-50k': { openRuns: '8d8fe3a0911633c4', closedByPayout: [] },
  'lucid-lucidflex-50k': { openRuns: '24062e1a0f89561b', closedByPayout: [] },
  'topstep-combine-50k-xfa': { openRuns: 'f6e93c8c4cfbf626', closedByPayout: [] },
  'tradeify-select-daily-50k': { openRuns: 'aa894c97ee4de834', closedByPayout: [] },
  'mffu-rapid-intraday-50k': { openRuns: 'd966baa27ccc1c82', closedByPayout: [] },
  'alpha-futures-zero-50k': { openRuns: '4e1ed066ee22f87b', closedByPayout: [10, 21, 67, 86, 95] },
  'fff-premier-plus-eod-50k': { openRuns: 'cdd664e6488a4fcb', closedByPayout: [18, 86] },
  'fff-prime-50k': { openRuns: 'c9a6e2a6d6704f9a', closedByPayout: [] },
  'goat-funded-futures-daily-50k': { openRuns: '79c068038244d133', closedByPayout: [] },
  'bulenox-momentum-50k': { openRuns: '505d9ac7aa23e827', closedByPayout: [] },
  'fundednext-futures-rapid-daily-50k': { openRuns: 'a157ebcac7631938', closedByPayout: [] },
  'tradeday-quick-pay-50k': { openRuns: 'e31b423b073aecef', closedByPayout: [] },
  'uprofit-day-eod-50k': { openRuns: '0b6df6a34f376155', closedByPayout: [16, 26, 47, 68, 70, 82, 96, 98] },
  'tpt-test-pro-50k': { openRuns: 'c6b5f43c1c2c2095', closedByPayout: [] },
  'fundednext-futures-flex-50k': { openRuns: '57547f87faf3186d', closedByPayout: [] },
  'ftmo-1step-50k-cfd': { openRuns: '8ecd6d8c9dde89a7', closedByPayout: [1, 2, 3, 4, 5, 7, 8, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 22, 23, 25, 26, 28, 29, 32, 33, 34, 35, 37, 38, 39, 40, 41, 42, 45, 46, 47, 48, 49, 50, 52, 53, 55, 56, 58, 59, 60, 63, 64, 65, 66, 67, 68, 70, 71, 72, 74, 75, 76, 79, 82, 83, 84, 85, 86, 88, 89, 90, 91, 92, 93, 95, 96, 97, 98] },
  'plutus-lightning-freedom-50k': { openRuns: '33925516d3ccf76e', closedByPayout: [] },
  'fxify-futures-expert-50k': { openRuns: '57c7d3901e6db4e4', closedByPayout: [1, 2, 5, 7, 8, 10, 23, 24, 26, 28, 35, 45, 46, 47, 55, 56, 66, 67, 74, 79, 83, 84, 85, 86, 90, 93, 95, 98] },
  'fundingtraders-instant-50k': { openRuns: 'fed9d3e486f80df2', closedByPayout: [] },
  'onefunded-1step-50k-cfd': { openRuns: '2819fca5777e5555', closedByPayout: [] },
  'elite-trader-1step-50k': { openRuns: '9f5f8ce25828f448', closedByPayout: [49, 83] },
  'blue-guardian-50k': { openRuns: '0278a6af4adfc52b', closedByPayout: [] },
  'ftmo-std-10k': { openRuns: '4579bd986f950a82', closedByPayout: [] },
  'ftmo-std-25k': { openRuns: 'abf61fe590a21baf', closedByPayout: [] },
  'funding-pips-std-10k': { openRuns: 'ac23190b2218271d', closedByPayout: [] },
  'funding-pips-std-25k': { openRuns: '74683940be7f04fe', closedByPayout: [] },
  'funding-pips-pro-10k': { openRuns: 'cb7cbc7d9b538145', closedByPayout: [] },
  'fundednext-stellar-15k': { openRuns: 'ec37328264c4daef', closedByPayout: [] },
  'fundednext-stellar-25k': { openRuns: 'abf61fe590a21baf', closedByPayout: [] },
  'the5ers-high-stakes-10k': { openRuns: '4579bd986f950a82', closedByPayout: [] },
  'the5ers-high-stakes-20k': { openRuns: '8136b0db5ab9ab8f', closedByPayout: [] },
  'onefunded-1step-10k-cfd': { openRuns: '59228b477cf7dcd7', closedByPayout: [] },
  'onefunded-1step-25k-cfd': { openRuns: '18af508ba9c5a36f', closedByPayout: [] },
  'lucid-lucidflex-25k': { openRuns: '3576e14f45f2d163', closedByPayout: [] },
  'tradeify-select-flex-25k': { openRuns: '1ba5c1452f956e32', closedByPayout: [] },
  'fundednext-futures-flex-25k': { openRuns: 'b965072a0beddbcc', closedByPayout: [] },
  'bulenox-momentum-25k': { openRuns: '05390a1aa7a5058d', closedByPayout: [26] },
  'uprofit-25k-eod': { openRuns: '816ac26cb62e47e4', closedByPayout: [] },
  'tpt-test-pro-25k': { openRuns: 'dee6d9d1343bc309', closedByPayout: [] },
  'lucid-trading-lucidpro-50k': { openRuns: '3ddf69b349b3c515', closedByPayout: [] },
  'lucid-trading-lucidpro-100k': { openRuns: '0637dbecd0b3da3f', closedByPayout: [] },
  'lucid-trading-lucidpro-150k': { openRuns: '4f5927458325ffb4', closedByPayout: [] },
  'lucid-trading-lucidflex-25k': { openRuns: '3576e14f45f2d163', closedByPayout: [] },
  'lucid-trading-lucidflex-50k': { openRuns: '24062e1a0f89561b', closedByPayout: [] },
  'lucid-trading-lucidflex-100k': { openRuns: 'c4320f264bcc13cc', closedByPayout: [] },
  'lucid-trading-lucidflex-150k': { openRuns: 'ecb9d5be40e766c2', closedByPayout: [] },
  'lucid-trading-luciddirect-25k': { openRuns: 'b527b3728deb52c4', closedByPayout: [] },
  'lucid-trading-luciddirect-50k': { openRuns: '136d0d0c59ac77b2', closedByPayout: [] },
  'lucid-trading-luciddirect-100k': { openRuns: '2577c35a50e13208', closedByPayout: [] },
  'lucid-trading-luciddirect-150k': { openRuns: '6c10887f76e30946', closedByPayout: [] },
};
