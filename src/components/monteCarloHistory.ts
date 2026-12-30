export interface MonteCarloEvidencePair<
  C extends { seedUsed?: unknown; numRuns?: unknown },
  S extends { seedUsed?: unknown; numRuns?: unknown },
> {
  mcContext: C | null;
  summary: S | null;
}

/** Save evidence only when options and results came from the same valid run. */
export function getCurrentMonteCarloEvidence<
  C extends { seedUsed?: unknown; numRuns?: unknown },
  S extends { seedUsed?: unknown; numRuns?: unknown },
>(mcContext: C | null, summary: S | null): MonteCarloEvidencePair<C, S> {
  const matches =
    mcContext !== null &&
    summary !== null &&
    typeof mcContext.seedUsed === 'number' &&
    Number.isFinite(mcContext.seedUsed) &&
    mcContext.seedUsed === summary.seedUsed &&
    typeof mcContext.numRuns === 'number' &&
    Number.isInteger(mcContext.numRuns) &&
    mcContext.numRuns === summary.numRuns;
  return matches ? { mcContext, summary } : { mcContext: null, summary: null };
}

export interface MonteCarloFailureSnapshot {
  failureReason: string;
  error?: string;
  missingCriticalFields: string[];
}

/** Keep validation failures distinct from an incomplete contractual preset. */
export function getMonteCarloFailureSnapshot(
  simulationError: string | null,
  missingCriticalFields: readonly string[],
): MonteCarloFailureSnapshot {
  if (simulationError !== null) {
    return {
      failureReason: simulationError,
      error: simulationError,
      missingCriticalFields: [],
    };
  }
  return {
    failureReason: 'contract_incomplete',
    missingCriticalFields: [...missingCriticalFields],
  };
}
