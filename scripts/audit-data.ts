// Data catalog consistency audit — run with: npx tsx scripts/audit-data.ts
import { BASE_CATALOG } from '../src/data/catalogBase.ts';
import { validateFirmContract } from '../src/utils/contractual.ts';

// Stage C: audita o catálogo base completo (49 Stage 0 + presets
// materializados via gate estrito `buildStrictFirmPreset`).
const firms = BASE_CATALOG;
const issues: string[] = [];

// 1. Duplicate IDs
const ids = new Set<string>();
for (const f of firms) {
  if (ids.has(f.id)) issues.push(`DUPLICATE id: ${f.id}`);
  ids.add(f.id);
}

for (const f of firms) {
  const tag = `${f.id} (${f.name} ${f.model})`;

  // 2. Contract validation status
  const v = validateFirmContract(f);
  if (!v.isCompleteForSimulation) {
    issues.push(`INCOMPLETE contract: ${tag} -> ${v.missingCriticalFields.join(' | ')}`);
  }

  // 3. evaluationType vs phase targets
  const p1 = f.evaluationRules.phase1TargetUsd.value;
  const p2 = f.evaluationRules.phase2TargetUsd.value;
  if (f.evaluationType === '2-Step' && !(p2 !== null && p2 > 0)) {
    issues.push(`TYPE MISMATCH: ${tag} is 2-Step but phase2Target=${p2}`);
  }
  if (f.evaluationType === '1-Step' && p2 !== null && p2 > 0) {
    issues.push(`TYPE MISMATCH: ${tag} is 1-Step but phase2Target=${p2}`);
  }
  if (f.evaluationType === 'Instant' && p1 !== null && p1 > 0) {
    issues.push(`TYPE MISMATCH: ${tag} is Instant but phase1Target=${p1}`);
  }

  // 4. flat legacy fields vs contractual fields
  if (f.phase1TargetUsd !== (p1 ?? 0)) issues.push(`FLAT SYNC: ${tag} phase1TargetUsd flat=${f.phase1TargetUsd} contractual=${p1}`);
  if (f.phase2TargetUsd !== (p2 ?? 0)) issues.push(`FLAT SYNC: ${tag} phase2TargetUsd flat=${f.phase2TargetUsd} contractual=${p2}`);
  if (f.evaluationFeeUsd !== (f.pricing.evaluationFee.value ?? 0)) issues.push(`FLAT SYNC: ${tag} evaluationFee flat=${f.evaluationFeeUsd} contractual=${f.pricing.evaluationFee.value}`);
  // null means the fee is not established; null/null is synchronized, not $0.
  if (f.activationFeeUsd !== (f.pricing.activationFee.value ?? null)) issues.push(`FLAT SYNC: ${tag} activationFee flat=${f.activationFeeUsd} contractual=${f.pricing.activationFee.value}`);
  if (f.profitSplitPct !== (f.fundedRules.profitSplitPct.value ?? 80)) issues.push(`FLAT SYNC: ${tag} profitSplit flat=${f.profitSplitPct} contractual=${f.fundedRules.profitSplitPct.value}`);
  if (f.refundOnFirstPayout !== (f.fundedRules.refundOnFirstPayout.value ?? false)) issues.push(`FLAT SYNC: ${tag} refund flat=${f.refundOnFirstPayout} contractual=${f.fundedRules.refundOnFirstPayout.value}`);
  if (f.maxDrawdownUsd !== (f.evaluationRules.maxDrawdown.amountUsd.value ?? 0)) issues.push(`FLAT SYNC: ${tag} maxDD flat=${f.maxDrawdownUsd} contractual=${f.evaluationRules.maxDrawdown.amountUsd.value}`);
  if (f.minTradingDays !== (f.evaluationRules.minTradingDays.value ?? 0)) issues.push(`FLAT SYNC: ${tag} minDays flat=${f.minTradingDays} contractual=${f.evaluationRules.minTradingDays.value}`);

  // 5. loss limits vs drawdown sanity
  const evalDd = f.evaluationRules.maxDrawdown.amountUsd.value;
  const evalDaily = f.evaluationRules.dailyLossLimit.amountUsd.value;
  if (evalDd !== null && evalDaily !== null && evalDaily > evalDd) {
    issues.push(`SANITY: ${tag} eval dailyLoss ${evalDaily} > eval maxDD ${evalDd}`);
  }
  const fundDd = f.fundedRules.maxDrawdown.amountUsd.value;
  const fundDaily = f.fundedRules.dailyLossLimit.amountUsd.value;
  if (fundDd !== null && fundDaily !== null && fundDaily > fundDd) {
    issues.push(`SANITY: ${tag} funded dailyLoss ${fundDaily} > funded maxDD ${fundDd}`);
  }

  // 6. drawdown label mapping vs eval methodology (buildFirmPreset derives; verify)
  const expectedLabel =
    f.fundedRules.maxDrawdown.methodology === 'trailing_intraday' ||
    f.fundedRules.maxDrawdown.methodology === 'trailing_intraday_locked' ||
    f.evaluationRules.maxDrawdown.methodology === 'trailing_intraday' ||
    f.evaluationRules.maxDrawdown.methodology === 'trailing_intraday_locked'
      ? 'Trailing Intradiário'
      : f.evaluationRules.maxDrawdown.methodology === 'static'
      ? 'Estático'
      : f.evaluationRules.maxDrawdown.methodology === 'trailing_eod' || f.evaluationRules.maxDrawdown.methodology === 'trailing_eod_locked'
      ? 'Trailing EOD'
      : '?';
  if (f.drawdownType !== expectedLabel) {
    issues.push(`DD LABEL: ${tag} drawdownType=${f.drawdownType} expected=${expectedLabel}`);
  }

  // 7. lock offset consistency: locked methodologies must have lockOffsetUsd, unlocked must be null
  for (const [name, rule] of [
    ['eval', f.evaluationRules.maxDrawdown],
    ['funded', f.fundedRules.maxDrawdown],
  ] as const) {
    const locked = rule.methodology.endsWith('_locked');
    if (locked && rule.lockOffsetUsd === null) issues.push(`LOCK: ${tag} ${name} methodology=${rule.methodology} but lockOffsetUsd=null`);
    if (!locked && rule.lockOffsetUsd !== null) issues.push(`LOCK: ${tag} ${name} methodology=${rule.methodology} but lockOffsetUsd=${rule.lockOffsetUsd}`);
  }

  // 8. consistency methodology vs pct null-ness
  for (const [name, c] of [
    ['eval', f.evaluationRules.consistency],
    ['funded', f.fundedRules.consistency],
  ] as const) {
    if (c.methodology === 'none' && c.pct.value !== null) issues.push(`CONSISTENCY: ${tag} ${name} methodology=none but pct=${c.pct.value}`);
    if (c.methodology !== 'none' && c.methodology !== 'unknown' && c.pct.value === null) issues.push(`CONSISTENCY: ${tag} ${name} methodology=${c.methodology} but pct=null`);
  }

  // 9. daily loss methodology none vs amount
  for (const [name, d] of [
    ['eval', f.evaluationRules.dailyLossLimit],
    ['funded', f.fundedRules.dailyLossLimit],
  ] as const) {
    if (d.methodology === 'none' && d.amountUsd.value !== null) issues.push(`DAILYLOSS: ${tag} ${name} methodology=none but amount=${d.amountUsd.value}`);
    if (d.methodology !== 'none' && d.amountUsd.value === null) issues.push(`DAILYLOSS: ${tag} ${name} methodology=${d.methodology} but amount=null`);
  }

  // 10. viability values vs F computation sanity (F = (DD+T+L)/DD with L=0)
  const dd = f.maxDrawdownUsd;
  const fee = f.evaluationFeeUsd;
  if (dd > 0) {
    const F = (dd + fee) / dd;
    const expectedViab = F <= 1.05 ? 'Ideal' : F <= 1.15 ? 'Moderada' : 'Incompatível';
    // just report divergence, viability thresholds unknown — print for review
    // console.log(`${tag}: F=${F.toFixed(4)} viability=${f.viability} heuristic=${expectedViab}`);
    void expectedViab;
  }

  // 11. minProfitableDays / payoutCycleDays / minWithdrawal sanity
  if ((f.fundedRules.minProfitableDays.value ?? 0) < 0) issues.push(`PAYOUT: ${tag} negative minProfitableDays`);
  const mp = f.fundedRules.minWithdrawalUsd.value;
  const mx = f.fundedRules.maxPayoutUsd.value;
  if (mp !== null && mx !== null && mx > 0 && mp > mx) {
    issues.push(`PAYOUT: ${tag} minWithdrawal ${mp} > maxPayout ${mx} (impossible withdrawal)`);
  }
}

console.log(`Audited ${firms.length} presets.`);
if (issues.length === 0) console.log('NO ISSUES FOUND');
else {
  console.log(`${issues.length} issues:`);
  for (const i of issues) console.log(' - ' + i);
}
