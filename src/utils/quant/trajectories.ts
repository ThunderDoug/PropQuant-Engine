// Extraído de utils/quantEngine.ts pela B-12 — movimento puro (sem mudança de lógica).
import { calculateArbitrage } from './arbitrage';
import { runDailySimulation } from './daily';
import { createSeededPrng } from './prng';
import {
  acceptEnum,
  acceptHedgeFactor,
  acceptNumber,
  assertNoInputIssues,
  INPUT_LIMITS,
  operationalFundedPayoutTargetUsd,
  validateArbitrageInputs,
  type InputIssue,
} from './inputValidation.ts';
import { formatUsd } from './format';
import { getPayoutCycleTradingDays, getWithdrawalPct, type Funded101StageConfig } from './eligibility';
import type {
  ArbitrageInputs,
  DailyTradeEntry,
  JourneyPhase,
  PayoutCycleHistory,
  PropFirmPreset,
  RandomSizingMode,
  WithdrawalPctBase,
} from '../../types/quant.ts';

export function generateApprovalTrajectory(
  firm: PropFirmPreset,
  arbitrageInputs: ArbitrageInputs,
  funded101?: Funded101StageConfig,
  options?: {
    hedgeFactor?: number;
    hedgeDuringFunded?: boolean;
    protectDoubleLoss?: boolean;
    requireHedgeCoverageForPayout?: boolean;
    payoutCycleHistory?: PayoutCycleHistory;
  }
): DailyTradeEntry[] {
  const entries: DailyTradeEntry[] = [];
  const p1Target =
    (firm.evaluationRules.phase1TargetUsd.value ?? firm.phase1TargetUsd) > 0
      ? (firm.evaluationRules.phase1TargetUsd.value ?? firm.phase1TargetUsd)
      : arbitrageInputs.totalTargetUsd;
  const p2Target = firm.evaluationRules.phase2TargetUsd.value ?? firm.phase2TargetUsd;
  const evalConsistency = firm.evaluationRules.consistency.pct.value;
  const evalMinDays = firm.evaluationRules.minTradingDays.value ?? firm.minTradingDays;

  const buildPhaseDays = (
    target: number,
    minDays: number,
    consistencyPct: number | null,
    prefix: string
  ) => {
    const minConsistentWinDays =
      consistencyPct && consistencyPct > 0 ? Math.ceil(100 / consistencyPct) + 1 : 3;
    const count = Math.max(minDays, minConsistentWinDays + 1);
    const lossAmount = Math.round(Math.min(target * 0.2, arbitrageInputs.drawdownUsd * 0.25));
    const totalNeeded = target + (count >= 3 ? lossAmount : 0);
    const winDays = count >= 3 ? count - 1 : count;
    const perWin = Math.ceil(totalNeeded / Math.max(1, winDays));

    let accumulated = 0;
    for (let i = 0; i < count; i++) {
      if (i === 1 && count >= 3) {
        accumulated -= lossAmount;
        entries.push({
          id: `${prefix}-loss-${i}`,
          mesaPnlUsd: -lossAmount,
          intradayPeakOffsetUsd: 0,
          note: `${prefix} · Stop controlado`,
        });
      } else {
        const remaining = target - accumulated;
        const amount = i === count - 1 ? Math.max(perWin, remaining) : perWin;
        accumulated += amount;
        entries.push({
          id: `${prefix}-win-${i}`,
          mesaPnlUsd: Math.round(amount),
          intradayPeakOffsetUsd: Math.round(amount * 0.2),
          note: `${prefix} · Dia positivo`,
        });
      }
    }
  };

  if (firm.evaluationType !== 'Instant') {
    if (p1Target > 0) {
      buildPhaseDays(p1Target, evalMinDays, evalConsistency, 'Fase 1');
    }
    if (p2Target > 0) {
      buildPhaseDays(p2Target, evalMinDays, evalConsistency, 'Fase 2');
    }
  }

  const minDaily = firm.fundedRules.minDailyProfitUsd.value ?? 0;

  // Quando exige cobertura do hedge + taxas até ficar positivo, gera dias Funded dinamicamente
  // (incluindo múltiplos ciclos de saque) até runDailySimulation encerrar positivo.
  if (options?.requireHedgeCoverageForPayout) {
    const fEst = options.hedgeFactor ?? calculateArbitrage(arbitrageInputs).hedgeFactor;
    const hedgeInFunded = options.hedgeDuringFunded ?? true;
    const protect = options.protectDoubleLoss ?? true;
    const dailyTp = funded101?.enabled
      ? Math.max(50, Math.round(funded101.shortTargetUsd), minDaily)
      : Math.max(200, Math.round(arbitrageInputs.payoutGrossProfitUsd / 4), minDaily);

    const maxFundedDays = 60;
    for (let d = 1; d <= maxFundedDays; d++) {
      const sim = runDailySimulation(
        entries,
        firm,
        arbitrageInputs,
        fEst,
        hedgeInFunded,
        funded101,
        protect,
        true,
        0,
        options.payoutCycleHistory
      );
      if (sim.status !== 'Em Andamento') break;
      entries.push({
        id: `Funded-pos-${d}`,
        mesaPnlUsd: dailyTp,
        intradayPeakOffsetUsd: Math.round(dailyTp * 0.15),
        note: funded101?.enabled ? 'Funded (10:1) · Meta curta' : 'Funded · Dia positivo',
      });
    }
    return entries;
  }

  // Modo padrão (1º saque contratual na mesa)
  const fundedMinDays = Math.max(
    firm.fundedRules.minProfitableDays.value ?? 1,
    getPayoutCycleTradingDays(firm) ?? 1,
    1
  );
  const bufferUsd = firm.fundedRules.profitBufferUsd.value ?? 0;
  const minW = firm.fundedRules.minWithdrawalUsd.value ?? 100;
  const maxWPct = getWithdrawalPct(firm, 0) || 100;
  // B-04: lucro mínimo para 1º saque segue a base contratual do teto.
  const withdrawalPctBase: WithdrawalPctBase =
    firm.fundedRules.maxWithdrawalPctBase?.value ?? 'profit_above_buffer';
  const neededGrossProfit = Math.ceil(minW / (maxWPct / 100));
  const minProfitForPayout =
    withdrawalPctBase === 'profit' ? neededGrossProfit : bufferUsd + neededGrossProfit;
  const fundedConsistency = firm.fundedRules.consistency.pct.value;

  if (funded101?.enabled) {
    const dailyTp = Math.max(50, Math.round(funded101.shortTargetUsd), minDaily);
    const daysForProfit = Math.ceil(minProfitForPayout / dailyTp);
    const minConsistentDays =
      fundedConsistency && fundedConsistency > 0 ? Math.ceil(100 / fundedConsistency) + 1 : 1;
    const days = Math.min(
      60,
      Math.max(funded101.activeDaysTarget, fundedMinDays, daysForProfit, minConsistentDays)
    );

    for (let d = 1; d <= days; d++) {
      entries.push({
        id: `Funded-101-${d}`,
        mesaPnlUsd: dailyTp,
        intradayPeakOffsetUsd: Math.round(dailyTp * 0.15),
        note: 'Funded (10:1) · Meta curta',
      });
    }
  } else {
    const fundedTarget = Math.max(
      500,
      arbitrageInputs.payoutGrossProfitUsd,
      minProfitForPayout
    );
    buildPhaseDays(fundedTarget, Math.max(2, fundedMinDays), fundedConsistency, 'Funded');
  }

  return entries;
}


export function generateStopOutTrajectory(
  firm: PropFirmPreset,
  arbitrageInputs: ArbitrageInputs
): DailyTradeEntry[] {
  const dd = arbitrageInputs.drawdownUsd;
  if (firm.drawdownType === 'Trailing Intradiário') {
    return [
      {
        id: `stop-1-${Date.now()}`,
        mesaPnlUsd: Math.round(dd * 0.35),
        intradayPeakOffsetUsd: Math.round(dd * 0.55),
        note: 'Dia positivo com pico intradiário puxando Trailing',
      },
      {
        id: `stop-2-${Date.now()}`,
        mesaPnlUsd: -Math.round(dd * 0.65),
        intradayPeakOffsetUsd: Math.round(dd * 0.45),
        note: 'Pico flutuante seguido de reversão — viola Trailing Intradiário',
      },
    ];
  }

  const step1 = -Math.round(dd * 0.4);
  const step2 = Math.round(dd * 0.2);
  const step3 = -(dd - Math.abs(step1) + step2);
  return [
    {
      id: `stop-1-${Date.now()}`,
      mesaPnlUsd: step1,
      intradayPeakOffsetUsd: 0,
      note: 'Dia 1 · Recuo inicial',
    },
    {
      id: `stop-2-${Date.now()}`,
      mesaPnlUsd: step2,
      intradayPeakOffsetUsd: 0,
      note: 'Dia 2 · Recuperação parcial',
    },
    {
      id: `stop-3-${Date.now()}`,
      mesaPnlUsd: step3,
      intradayPeakOffsetUsd: 0,
      note: 'Dia 3 · Stop de Drawdown (Cenário A)',
    },
  ];
}


export interface RandomSimulationOptions {
  sizingMode?: RandomSizingMode;
  winRatePct?: number;
  rewardToRisk?: number;
  minDaysDivisor?: number;
  baseRiskUsd?: number;
  hedgeDuringFunded?: boolean;
  funded101Enabled?: boolean;
  fundedShortTargetUsd?: number;
  fundedWinRatePct?: number;
  fundedActiveDaysTarget?: number;
  fundedStopMaxUsd?: number;
  protectDoubleLoss?: boolean;
  requireHedgeCoverageForPayout?: boolean;
  /**
   * Histórico do ciclo de saque (On Demand). Ausente = desconhecido = bloqueado.
   * O sorteio não gera avisos: o total informado vale para todo o horizonte.
   */
  payoutCycleHistory?: PayoutCycleHistory;
  seed?: number;
}


export function generateRandomTrajectory(
  firm: PropFirmPreset,
  arbitrageInputs: ArbitrageInputs,
  hedgeFactor: number,
  options: RandomSimulationOptions = {}
): DailyTradeEntry[] {
  // R3.7 · fail-closed: os MESMOS limites do Monte Carlo, sem clamp silencioso.
  // Antes, `winRatePct` era espremido para 5–95, `rewardToRisk` para 0,1–6 e o
  // win rate da funded para ≥ 50 — o usuário pedia um cenário e recebia outro.
  const issues: InputIssue[] = [];
  acceptHedgeFactor(hedgeFactor, issues);
  const sizingMode: RandomSizingMode =
    acceptEnum(options.sizingMode, {
      field: 'options.sizingMode',
      label: 'Modo de dimensionamento',
      allowed: ['dd_max_meta_dias', 'dd_max_rr', 'meta_dias_rr', 'fixed_risk'] as const,
    }, issues) ?? 'dd_max_meta_dias';
  const winRatePctRequested =
    acceptNumber(options.winRatePct, {
      field: 'options.winRatePct',
      label: 'Win rate (avaliação)',
      limit: INPUT_LIMITS.winRatePct,
    }, issues) ?? 58;
  const rr =
    acceptNumber(options.rewardToRisk, {
      field: 'options.rewardToRisk',
      label: 'Risco/retorno',
      limit: INPUT_LIMITS.rewardToRisk,
    }, issues) ?? 0.75;
  acceptNumber(options.baseRiskUsd, {
    field: 'options.baseRiskUsd',
    label: 'Risco base',
    limit: INPUT_LIMITS.baseRiskUsd,
  }, issues);
  acceptNumber(options.fundedWinRatePct, {
    field: 'options.fundedWinRatePct',
    label: 'Win rate (funded)',
    limit: INPUT_LIMITS.fundedWinRatePct,
  }, issues);
  acceptNumber(options.fundedShortTargetUsd, {
    field: 'options.fundedShortTargetUsd',
    label: 'Alvo curto (funded)',
    limit: INPUT_LIMITS.fundedShortTargetUsd,
  }, issues);
  acceptNumber(options.fundedStopMaxUsd, {
    field: 'options.fundedStopMaxUsd',
    label: 'Stop máximo (funded)',
    limit: INPUT_LIMITS.fundedStopMaxUsd,
  }, issues);
  acceptNumber(options.fundedActiveDaysTarget, {
    field: 'options.fundedActiveDaysTarget',
    label: 'Dias ativos alvo',
    limit: INPUT_LIMITS.fundedActiveDaysTarget,
  }, issues);
  acceptNumber(options.minDaysDivisor, {
    field: 'options.minDaysDivisor',
    label: 'Dias para o TP',
    limit: INPUT_LIMITS.minDaysDivisor,
  }, issues);
  acceptNumber(options.seed, {
    field: 'options.seed',
    label: 'Semente',
    limit: INPUT_LIMITS.seed,
  }, issues);
  const arbValidation = validateArbitrageInputs(arbitrageInputs);
  issues.push(...arbValidation.issues);
  assertNoInputIssues(issues);

  const { next: rand, seed } = createSeededPrng(options.seed);
  const evalWinRate = winRatePctRequested / 100;
  const daysDivisor = options.minDaysDivisor ?? Math.max(1, firm.minTradingDays);
  const ddMax = arbitrageInputs.drawdownUsd;
  const fallbackRisk = Math.max(50, Math.round(ddMax * 0.2));
  const baseRisk = options.baseRiskUsd ?? fallbackRisk;
  const hedgeDuringFunded = options.hedgeDuringFunded ?? true;
  const protectDoubleLoss = options.protectDoubleLoss ?? true;
  const requireHedgeCoverageForPayout = options.requireHedgeCoverageForPayout ?? false;

  const shortTarget = options.fundedShortTargetUsd ?? 150;
  const funded101Config: Funded101StageConfig = {
    enabled: options.funded101Enabled ?? true,
    activeDaysTarget: Math.max(1, options.fundedActiveDaysTarget ?? Math.max(5, firm.minTradingDays)),
    shortTargetUsd: shortTarget,
    stopMaxUsd: options.fundedStopMaxUsd ?? Math.min(ddMax, shortTarget * 10),
  };
  const fundedStopMax = funded101Config.stopMaxUsd ?? ddMax;
  const fundedWinRate = (options.fundedWinRatePct ?? 92) / 100;

  const p1Target =
    (firm.evaluationRules.phase1TargetUsd.value ?? firm.phase1TargetUsd) > 0
      ? (firm.evaluationRules.phase1TargetUsd.value ?? firm.phase1TargetUsd)
      : arbitrageInputs.totalTargetUsd;
  const p2Target = firm.evaluationRules.phase2TargetUsd.value ?? firm.phase2TargetUsd;
  const fundedTarget = operationalFundedPayoutTargetUsd(
    options.funded101Enabled ?? true,
    arbitrageInputs.payoutGrossProfitUsd
  );

  const getPhaseTarget = (phase: JourneyPhase) => {
    if (phase === 'Fase 1') return p1Target;
    if (phase === 'Fase 2') return p2Target;
    return fundedTarget;
  };

  const entries: DailyTradeEntry[] = [];
  const maxDays = requireHedgeCoverageForPayout ? 90 : 45;

  for (let day = 1; day <= maxDays; day++) {
    const prevSim = runDailySimulation(
      entries,
      firm,
      arbitrageInputs,
      hedgeFactor,
      hedgeDuringFunded,
      funded101Config,
      protectDoubleLoss,
      requireHedgeCoverageForPayout,
      0,
      options.payoutCycleHistory
    );
    if (prevSim.status !== 'Em Andamento') {
      break;
    }

    const currentPhase = prevSim.currentPhase;
    const phaseTarget = getPhaseTarget(currentPhase);
    const lastStep = prevSim.steps[prevSim.steps.length - 1];
    const phaseDd =
      currentPhase === 'Funded'
        ? (firm.fundedRules.maxDrawdown.amountUsd.value ?? ddMax)
        : ddMax;
    const currentEquity =
      lastStep && !lastStep.phaseAdvancedTo ? lastStep.mesaPhaseEquityUsd : firm.accountSize;
    const currentFloor =
      lastStep && !lastStep.phaseAdvancedTo
        ? lastStep.drawdownFloorUsd
        : firm.accountSize - phaseDd;
    const remainingToFloor = Math.max(10, currentEquity - currentFloor);

    const isFunded101Day = currentPhase === 'Funded' && funded101Config.enabled;
    let tpUsd = Math.round(phaseTarget / daysDivisor);
    let slUsd = Math.round(phaseDd);

    if (isFunded101Day) {
      tpUsd = Math.round(funded101Config.shortTargetUsd);
      slUsd = Math.round(Math.min(fundedStopMax, remainingToFloor));
    } else if (sizingMode === 'dd_max_meta_dias') {
      tpUsd = Math.max(10, Math.round(phaseTarget / daysDivisor));
      slUsd = Math.round(phaseDd);
    } else if (sizingMode === 'dd_max_rr') {
      slUsd = Math.round(phaseDd);
      tpUsd = Math.max(10, Math.round(slUsd * rr));
    } else if (sizingMode === 'meta_dias_rr') {
      tpUsd = Math.max(10, Math.round(phaseTarget / daysDivisor));
      slUsd = Math.max(10, Math.round(tpUsd / rr));
    } else {
      const variance = 0.65 + rand() * 0.75;
      slUsd = Math.round((baseRisk * variance) / 10) * 10;
      tpUsd = Math.round((baseRisk * rr * variance) / 10) * 10;
    }

    const isWin = rand() < (isFunded101Day ? fundedWinRate : evalWinRate);
    const rawPnl = isWin ? tpUsd : -Math.min(slUsd, remainingToFloor);

    const activeDdMethodology =
      currentPhase === 'Funded'
        ? firm.fundedRules.maxDrawdown.methodology
        : firm.evaluationRules.maxDrawdown.methodology;
    const isIntraday =
      activeDdMethodology === 'trailing_intraday' ||
      activeDdMethodology === 'trailing_intraday_locked';

    const intradayPeakOffsetUsd = isIntraday
      ? Math.round(tpUsd * (0.25 + rand() * 0.6))
      : isWin
      ? Math.round(tpUsd * (0.05 + rand() * 0.15))
      : 0;

    entries.push({
      id: `rand-${seed}-${day}`,
      mesaPnlUsd: rawPnl,
      intradayPeakOffsetUsd,
      note: isFunded101Day
        ? isWin
          ? `Funded (10:1) · Dia Normal (+${formatUsd(tpUsd)})`
          : `Funded (10:1) · Cisne Negro (${formatUsd(rawPnl)})`
        : isWin
        ? `${currentPhase} · Take Profit (+${formatUsd(tpUsd)})`
        : `${currentPhase} · Stop Loss (${formatUsd(rawPnl)})`,
    });

    const nextSim = runDailySimulation(
      entries,
      firm,
      arbitrageInputs,
      hedgeFactor,
      hedgeDuringFunded,
      funded101Config,
      protectDoubleLoss,
      requireHedgeCoverageForPayout,
      0,
      options.payoutCycleHistory
    );
    if (nextSim.status !== 'Em Andamento') {
      break;
    }
  }

  return entries;
}
