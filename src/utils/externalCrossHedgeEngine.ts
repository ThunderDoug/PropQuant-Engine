/**
 * External cross-hedge path model.
 *
 * Models a prop-account P&L path and a separate personal-broker position.
 * The two ledgers are deliberately independent: broker gains never repair a
 * prop firm's contractual drawdown, and prop payouts are not inferred here.
 *
 * Scenario-analysis only. No orders, broker connectivity, or execution.
 */

export type ExternalBrokerPositionSide = 'long' | 'short';

export interface ExternalCrossHedgePosition {
  side: ExternalBrokerPositionSide;
  /** Position size in lots/contracts, strictly positive. */
  quantity: number;
  /** Contract multiplier: quote-currency units per 1.0 price move per quantity. */
  contractMultiplier: number;
  entryPrice: number;
  /** Quote currency converted to USD. Must be positive. */
  quoteToUsd: number;
  /** Account leverage, e.g. 20 means 20:1. */
  leverage: number;
  /** Maintenance margin as a fraction of current notional, e.g. 0.5 = 50%. */
  maintenanceMarginPct: number;
  brokerStartingCapitalUsd: number;
}

export interface ExternalCrossHedgePeriod {
  period: number;
  /** Net prop-account P&L for this period, after prop-side trading costs. */
  propNetPnlUsd: number;
  /** Broker instrument mark price at the end of this period. */
  brokerMarkPrice: number;
  /** Explicit broker commissions, spread and slippage for this period. */
  brokerExecutionCostsUsd?: number;
  /** Explicit financing/swap/borrow costs for this period. */
  brokerFinancingCostsUsd?: number;
  /** Extra cost charged if maintenance-margin liquidation occurs in this period. */
  liquidationCostUsd?: number;
}

export interface ExternalCrossHedgeInput {
  position: ExternalCrossHedgePosition;
  /** Positive loss threshold of the prop account; independent of broker equity. */
  propMaxLossUsd: number;
  /** Challenge, activation and other prop-side cash fees already paid. */
  propFeesUsd: number;
  periods: ExternalCrossHedgePeriod[];
}

export interface ExternalCrossHedgePeriodResult {
  period: number;
  propPeriodPnlUsd: number;
  propCumulativePnlUsd: number;
  propDrawdownBreached: boolean;
  brokerMarkPrice: number;
  brokerGrossPnlUsd: number;
  brokerCumulativeCostsUsd: number;
  brokerNetPnlUsd: number;
  brokerEquityUsd: number;
  brokerMarginRequiredUsd: number;
  brokerMaintenanceMarginUsd: number;
  brokerMarginUtilizationPct: number | null;
  brokerLiquidated: boolean;
  combinedNetPnlUsd: number;
}

export interface ExternalCrossHedgeResult {
  periods: ExternalCrossHedgePeriodResult[];
  propFeesUsd: number;
  propFinalPnlUsd: number;
  propDrawdownBreached: boolean;
  brokerGrossPnlUsd: number;
  brokerCostsUsd: number;
  brokerNetPnlUsd: number;
  brokerFinalEquityUsd: number;
  brokerLiquidated: boolean;
  brokerPeakMarginRequiredUsd: number;
  brokerMinimumEquityUsd: number;
  combinedNetPnlUsd: number;
  combinedPeakToTroughDrawdownUsd: number;
  modelingNotes: string[];
}

const EPSILON = 1e-9;
const roundUsd = (value: number): number => {
  const rounded = Number(value.toFixed(2));
  return Object.is(rounded, -0) ? 0 : rounded;
};

function validate(input: ExternalCrossHedgeInput): void {
  const p = input.position;
  const errors: string[] = [];
  if (!['long', 'short'].includes(p.side)) errors.push('position.side must be long or short.');
  if (!Number.isFinite(p.quantity) || p.quantity <= 0) errors.push('position.quantity must be positive.');
  if (!Number.isFinite(p.contractMultiplier) || p.contractMultiplier <= 0) errors.push('position.contractMultiplier must be positive.');
  if (!Number.isFinite(p.entryPrice) || p.entryPrice <= 0) errors.push('position.entryPrice must be positive.');
  if (!Number.isFinite(p.quoteToUsd) || p.quoteToUsd <= 0) errors.push('position.quoteToUsd must be positive.');
  if (!Number.isFinite(p.leverage) || p.leverage < 1) errors.push('position.leverage must be at least 1.');
  if (!Number.isFinite(p.maintenanceMarginPct) || p.maintenanceMarginPct <= 0 || p.maintenanceMarginPct > 1) errors.push('position.maintenanceMarginPct must be in (0, 1].');
  if (!Number.isFinite(p.brokerStartingCapitalUsd) || p.brokerStartingCapitalUsd <= 0) errors.push('position.brokerStartingCapitalUsd must be positive.');
  if (!Number.isFinite(input.propMaxLossUsd) || input.propMaxLossUsd <= 0) errors.push('propMaxLossUsd must be positive.');
  if (!Number.isFinite(input.propFeesUsd) || input.propFeesUsd < 0) errors.push('propFeesUsd must be non-negative.');
  if (!Array.isArray(input.periods) || input.periods.length === 0) errors.push('At least one period is required.');
  let previousPeriod = 0;
  for (const item of input.periods ?? []) {
    if (!Number.isInteger(item.period) || item.period <= previousPeriod) errors.push('period indices must be positive and strictly increasing.');
    previousPeriod = item.period;
    if (!Number.isFinite(item.propNetPnlUsd)) errors.push(`period ${item.period}: propNetPnlUsd must be finite.`);
    if (!Number.isFinite(item.brokerMarkPrice) || item.brokerMarkPrice <= 0) errors.push(`period ${item.period}: brokerMarkPrice must be positive.`);
    for (const [name, value] of Object.entries({
      brokerExecutionCostsUsd: item.brokerExecutionCostsUsd ?? 0,
      brokerFinancingCostsUsd: item.brokerFinancingCostsUsd ?? 0,
      liquidationCostUsd: item.liquidationCostUsd ?? 0,
    })) {
      if (!Number.isFinite(value) || value < 0) errors.push(`period ${item.period}: ${name} must be non-negative.`);
    }
  }
  if (errors.length) throw new Error(`Invalid external cross-hedge input: ${errors.join(' ')}`);
}

/**
 * Calculates both legs without netting away contractual or broker-specific
 * failure. Prop breach is tested only against prop P&L; broker liquidation is
 * tested only against broker equity and maintenance margin.
 */
export function simulateExternalCrossHedgePath(
  input: ExternalCrossHedgeInput
): ExternalCrossHedgeResult {
  validate(input);
  const p = input.position;
  const direction = p.side === 'long' ? 1 : -1;
  const notional = (price: number) => Math.abs(price * p.quantity * p.contractMultiplier * p.quoteToUsd);
  let propCumulative = 0;
  let brokerCosts = 0;
  let brokerGross = 0;
  let liquidated = false;
  let peakMargin = 0;
  let minimumBrokerEquity = p.brokerStartingCapitalUsd;
  let combinedPeak = -input.propFeesUsd;
  let combinedTrough = combinedPeak;
  let maxCombinedDrawdown = 0;
  const results: ExternalCrossHedgePeriodResult[] = [];

  for (const item of input.periods) {
    propCumulative = roundUsd(propCumulative + item.propNetPnlUsd);
    if (!liquidated) {
      brokerGross = roundUsd((item.brokerMarkPrice - p.entryPrice) * direction * p.quantity * p.contractMultiplier * p.quoteToUsd);
      brokerCosts = roundUsd(brokerCosts + (item.brokerExecutionCostsUsd ?? 0) + (item.brokerFinancingCostsUsd ?? 0));
    }
    const currentNotional = notional(item.brokerMarkPrice);
    const marginRequired = currentNotional / p.leverage;
    const maintenanceMargin = currentNotional * p.maintenanceMarginPct;
    let brokerEquity = roundUsd(p.brokerStartingCapitalUsd + brokerGross - brokerCosts);
    if (!liquidated && brokerEquity <= maintenanceMargin + EPSILON) {
      brokerCosts = roundUsd(brokerCosts + (item.liquidationCostUsd ?? 0));
      brokerEquity = roundUsd(p.brokerStartingCapitalUsd + brokerGross - brokerCosts);
      liquidated = true;
    }
    if (liquidated && results.length > 0 && results[results.length - 1].brokerLiquidated) {
      // Position is closed: freeze the last realized broker result and equity.
      brokerGross = results[results.length - 1].brokerGrossPnlUsd;
      brokerCosts = results[results.length - 1].brokerCumulativeCostsUsd;
      brokerEquity = results[results.length - 1].brokerEquityUsd;
    }
    const brokerNet = roundUsd(brokerGross - brokerCosts);
    const finalMargin = liquidated ? 0 : marginRequired;
    const utilization = brokerEquity > 0 && finalMargin > 0 ? roundUsd((finalMargin / brokerEquity) * 100) : null;
    const combined = roundUsd(propCumulative + brokerNet - input.propFeesUsd);
    const propBreached = propCumulative <= -input.propMaxLossUsd + EPSILON;
    peakMargin = Math.max(peakMargin, finalMargin);
    minimumBrokerEquity = Math.min(minimumBrokerEquity, brokerEquity);
    combinedPeak = Math.max(combinedPeak, combined);
    combinedTrough = Math.min(combinedTrough, combined);
    maxCombinedDrawdown = Math.max(maxCombinedDrawdown, combinedPeak - combinedTrough);
    results.push({
      period: item.period,
      propPeriodPnlUsd: roundUsd(item.propNetPnlUsd),
      propCumulativePnlUsd: propCumulative,
      propDrawdownBreached: propBreached,
      brokerMarkPrice: item.brokerMarkPrice,
      brokerGrossPnlUsd: brokerGross,
      brokerCumulativeCostsUsd: brokerCosts,
      brokerNetPnlUsd: brokerNet,
      brokerEquityUsd: brokerEquity,
      brokerMarginRequiredUsd: finalMargin,
      brokerMaintenanceMarginUsd: liquidated ? 0 : roundUsd(maintenanceMargin),
      brokerMarginUtilizationPct: utilization,
      brokerLiquidated: liquidated,
      combinedNetPnlUsd: combined,
    });
  }

  const last = results[results.length - 1];
  return {
    periods: results,
    propFeesUsd: roundUsd(input.propFeesUsd),
    propFinalPnlUsd: propCumulative,
    propDrawdownBreached: last.propDrawdownBreached,
    brokerGrossPnlUsd: brokerGross,
    brokerCostsUsd: brokerCosts,
    brokerNetPnlUsd: roundUsd(brokerGross - brokerCosts),
    brokerFinalEquityUsd: roundUsd(p.brokerStartingCapitalUsd + brokerGross - brokerCosts),
    brokerLiquidated: liquidated,
    brokerPeakMarginRequiredUsd: roundUsd(peakMargin),
    brokerMinimumEquityUsd: roundUsd(minimumBrokerEquity),
    combinedNetPnlUsd: roundUsd(propCumulative + brokerGross - brokerCosts - input.propFeesUsd),
    combinedPeakToTroughDrawdownUsd: roundUsd(maxCombinedDrawdown),
    modelingNotes: [
      'The prop-account drawdown is evaluated independently; external broker profits never restore prop-account equity or eligibility.',
      'Broker P&L is mark-to-market from the supplied entry price and broker mark prices; direction, quantity, multiplier and FX conversion are explicit.',
      'Broker commissions, spread/slippage and financing are explicit scenario costs; omitted costs are zero, not estimated.',
      'Broker margin and maintenance margin are modeled independently from the prop firm.',
      'Liquidation closes the broker leg at the supplied mark and freezes its P&L; subsequent prop P&L continues.',
      'Prop payout eligibility and actual payout cash receipts are not inferred by this engine.',
      'Contractual hedge status does not alter the economic calculation; this is scenario analysis, not execution authorization.',
    ],
  };
}
