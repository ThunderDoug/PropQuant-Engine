// Extraído de utils/quantEngine.ts pela B-12 — movimento puro (sem mudança de lógica).

// Deterministic Seeded PRNG (Mulberry32) for reproducible Monte Carlo runs
export function createSeededPrng(seedInput?: number): { next: () => number; seed: number } {
  const seed =
    typeof seedInput === 'number' && Number.isFinite(seedInput)
      ? (Math.trunc(seedInput) >>> 0) || 1
      : ((Date.now() ^ 0x9e3779b9) >>> 0) || 1;
  let state = seed;
  const next = () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  return { next, seed };
}
