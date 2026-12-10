import { DEFAULT_PROP_FIRMS_2026 } from '../src/data/propFirms2026.ts';
for (const f of DEFAULT_PROP_FIRMS_2026) {
  const dd = f.maxDrawdownUsd, fee = f.evaluationFeeUsd;
  if (dd <= 0) { console.log(`${f.id}: dd=${dd} viability=${f.viability}`); continue; }
  const F = (dd + fee) / dd;
  console.log(`${f.id.padEnd(40)} F=${F.toFixed(4)} viability=${f.viability}`);
}
