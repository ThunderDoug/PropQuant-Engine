import { assertSeed } from './validation.ts';

// Deterministic Seeded PRNG (Mulberry32) for reproducible Monte Carlo runs.
// Only an absent seed gets an automatic value. An explicitly supplied seed is
// validated as an unsigned 32-bit integer; zero is a real seed, not a request
// for another seed or for the legacy fallback value 1.
export function createSeededPrng(seedInput?: number): { next: () => number; seed: number } {
  const seed =
    seedInput === undefined
      ? (Date.now() ^ 0x9e3779b9) >>> 0
      : assertSeed('seed', seedInput);
  let state = seed;
  const next = () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  return { next, seed };
}
