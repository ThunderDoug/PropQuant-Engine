/**
 * R6 · Relatório de qualidade do dataset + fingerprint (SHA-256 canônico).
 *
 * O relatório é AGREGADO — nunca contém identificadores de conta crus
 * (privacidade §A.5); use `maskAccountId` na UI se precisar exemplificar.
 */
import type {
  AccountDayRecord,
  DatasetQualityReport,
  DatasetSourceClass,
  DatasetValidationResult,
  ParsedDataset,
  StatusCounts,
} from '../../types/dataset';
import { validateRecords, type BuildIssueInput } from './validate';
import { sha256Hex } from './sha256';

/** Serialização canônica ordenada — mesmo conteúdo ⇒ mesmo fingerprint. */
export function canonicalizeRecords(records: readonly AccountDayRecord[]): string {
  const sorted = [...records].sort((a, b) =>
    a.accountId === b.accountId ? a.date.localeCompare(b.date) : a.accountId.localeCompare(b.accountId),
  );
  return JSON.stringify(
    sorted.map((r) => [
      r.accountId,
      r.firmId,
      r.planId,
      r.stage,
      r.date,
      r.startBalanceUsd,
      r.endBalanceUsd,
      r.dailyNetPnlUsd,
      r.dailyFloatingPnlUsd,
      r.feesUsd,
      r.commissionsUsd,
      r.executionCostsUsd,
      r.tradeCount,
      r.breach,
      r.accountStatus,
      r.payoutEvent,
      r.payoutAmountUsd,
      r.resetEvent,
      r.resetCostUsd,
      r.source,
    ]),
  );
}

export function fingerprintRecords(records: readonly AccountDayRecord[]): string {
  return sha256Hex(canonicalizeRecords(records));
}

export function buildQualityReport(
  parsed: Pick<ParsedDataset, 'meta' | 'records'>,
  validation: DatasetValidationResult,
): DatasetQualityReport {
  const { meta, records } = parsed;
  const accounts = new Set(records.map((r) => r.accountId));
  const firms = new Set(records.map((r) => r.firmId).filter((f): f is string => Boolean(f)));
  const plans = new Set(records.map((r) => r.planId).filter((p): p is string => Boolean(p)));
  const dates = records.map((r) => r.date).sort();
  const periodStart = dates[0] ?? null;
  const periodEnd = dates[dates.length - 1] ?? null;

  const statusCounts: StatusCounts = { active: 0, failed: 0, paidOut: 0, discontinued: 0, unknown: 0 };
  const finalStatus = new Map<string, string | null>();
  const perAccountDays = new Map<string, number>();
  for (const r of records) {
    finalStatus.set(r.accountId, r.accountStatus);
    perAccountDays.set(r.accountId, (perAccountDays.get(r.accountId) ?? 0) + 1);
  }
  for (const status of finalStatus.values()) {
    const s = (status ?? '').toLowerCase();
    if (['active', 'open'].includes(s)) statusCounts.active += 1;
    else if (['failed', 'breached', 'terminated'].includes(s)) statusCounts.failed += 1;
    else if (s === 'paid_out') statusCounts.paidOut += 1;
    else if (['discontinued', 'inactive'].includes(s)) statusCounts.discontinued += 1;
    else statusCounts.unknown += 1;
  }

  const fields: Array<keyof AccountDayRecord> = [
    'firmId',
    'planId',
    'stage',
    'startBalanceUsd',
    'endBalanceUsd',
    'dailyNetPnlUsd',
    'dailyFloatingPnlUsd',
    'feesUsd',
    'commissionsUsd',
    'executionCostsUsd',
    'tradeCount',
    'breach',
    'accountStatus',
    'payoutEvent',
    'payoutAmountUsd',
    'resetEvent',
    'resetCostUsd',
  ];
  const missingness: Record<string, number> = {};
  for (const f of fields) {
    const missing = records.filter((r) => r[f] === null || r[f] === undefined).length;
    missingness[f] = records.length === 0 ? 0 : Number((missing / records.length).toFixed(4));
  }

  const duplicates = validation.issues.filter((i) => i.code === 'DUPLICATE_ACCOUNT_DAY').length;
  const accountsGe30 = [...perAccountDays.values()].filter((n) => n >= 30).length;

  // Suspeita de sobrevivência: nenhuma conta falha em amostra com ≥3 contas.
  let survivorshipSuspect = false;
  let survivorshipReason: string | null = null;
  if (accounts.size >= 3 && statusCounts.failed === 0 && statusCounts.unknown < accounts.size) {
    survivorshipSuspect = true;
    survivorshipReason =
      'Nenhuma conta com status falho na amostra — possível viés de sobrevivência (coorte incompleta).';
  }
  if (accounts.size >= 3 && statusCounts.unknown === accounts.size) {
    survivorshipSuspect = true;
    survivorshipReason = 'Status de conta ausente em todas as contas — coorte não qualificável.';
  }

  return {
    accounts: accounts.size,
    accountDays: records.length,
    firms: firms.size,
    plans: plans.size,
    periodStart,
    periodEnd,
    statusCounts,
    missingness,
    duplicateCount: duplicates,
    validation: validation.counts,
    cohort: {
      accountsGe30Days: accountsGe30,
      pct: accounts.size === 0 ? 0 : Number(((accountsGe30 / accounts.size) * 100).toFixed(1)),
    },
    survivorship: { suspect: survivorshipSuspect, reason: survivorshipReason },
    sourceClass: meta.sourceClass,
    datasetName: meta.name,
    datasetVersion: meta.version,
    fingerprint: fingerprintRecords(records),
  };
}

/** Pipeline completo: validação + relatório. */
export function analyzeDataset(
  parsed: Pick<ParsedDataset, 'meta' | 'records'>,
  buildIssues: readonly BuildIssueInput[] = [],
): { validation: DatasetValidationResult; report: DatasetQualityReport } {
  const validation = validateRecords(parsed.records, buildIssues);
  const report = buildQualityReport(parsed, validation);
  return { validation, report };
}

/** Classificação de evidência → se o gate de calibração pode sequer considerar. */
export function sourceClassAllowsCalibration(sourceClass: DatasetSourceClass): boolean {
  return sourceClass === 'official' || sourceClass === 'independently_verified';
}
