/**
 * R6 · Validação de datasets account-day.
 *
 * Contrato: NUNCA descarta observação silenciosamente. Toda linha recebe um
 * status; o conjunto recebe o pior status entre as linhas. Distingue:
 * valid / valid_warnings / invalid / manual_review.
 */
import type {
  AccountDayRecord,
  DatasetValidationResult,
  ValidationIssue,
  ValidationStatus,
} from '../../types/dataset';

export interface BuildIssueInput {
  row: number;
  field: string;
  reason: string;
}

const KNOWN_STATUS = new Set([
  'active',
  'failed',
  'paid_out',
  'discontinued',
  'inactive',
  'breached',
  'terminated',
  'open',
]);

function median(sorted: number[]): number {
  const n = sorted.length;
  if (n === 0) return 0;
  return n % 2 === 1 ? sorted[(n - 1) / 2]! : (sorted[n / 2 - 1]! + sorted[n / 2]!) / 2;
}

function worst(a: ValidationStatus, b: ValidationStatus): ValidationStatus {
  const rank: Record<ValidationStatus, number> = { valid: 0, valid_warnings: 1, manual_review: 2, invalid: 3 };
  return rank[a] >= rank[b] ? a : b;
}

export function validateRecords(
  records: readonly AccountDayRecord[],
  buildIssues: readonly BuildIssueInput[] = [],
): DatasetValidationResult {
  const issues: ValidationIssue[] = [];
  const rowStatuses: ValidationStatus[] = records.map(() => 'valid');

  const mark = (idx: number, status: ValidationStatus) => {
    rowStatuses[idx] = worst(rowStatuses[idx]!, status);
  };

  // 0) problemas de construção (tipo/identificador/data) → invalid
  for (const bi of buildIssues) {
    issues.push({
      code: 'ROW_BUILD_ERROR',
      severity: 'error',
      message: `Linha ${bi.row}: campo '${bi.field}' — ${bi.reason}.`,
      row: bi.row,
    });
  }

  // 1) duplicatas (accountId, date) — mantidas e marcadas (nunca descartadas)
  const seen = new Map<string, number>();
  records.forEach((r, idx) => {
    const key = `${r.accountId} ${r.date}`;
    const first = seen.get(key);
    if (first !== undefined) {
      issues.push({
        code: 'DUPLICATE_ACCOUNT_DAY',
        severity: 'error',
        message: `Observação duplicada (${r.accountId} @ ${r.date}); primeira ocorrência na linha ${first + 1}.`,
        row: idx + 1,
        accountId: r.accountId,
        date: r.date,
      });
      mark(idx, 'invalid');
    } else {
      seen.set(key, idx + 1);
    }
  });

  // 2) dailyNet ausente → manual_review (ausente ≠ zero)
  records.forEach((r, idx) => {
    if (r.dailyNetPnlUsd === null) {
      issues.push({
        code: 'MISSING_DAILY_NET',
        severity: 'review',
        message: `dailyNetPnlUsd ausente para ${r.accountId} @ ${r.date} (ausente ≠ zero).`,
        row: idx + 1,
        accountId: r.accountId,
        date: r.date,
      });
      mark(idx, 'manual_review');
    }
  });

  // 3) valores negativos proibidos pela definição do campo
  records.forEach((r, idx) => {
    const forbid: Array<[string, number | null]> = [
      ['tradeCount', r.tradeCount],
      ['feesUsd', r.feesUsd],
      ['commissionsUsd', r.commissionsUsd],
      ['executionCostsUsd', r.executionCostsUsd],
      ['payoutAmountUsd', r.payoutAmountUsd],
      ['resetCostUsd', r.resetCostUsd],
    ];
    for (const [field, v] of forbid) {
      if (v !== null && v < 0) {
        issues.push({
          code: 'PROHIBITED_NEGATIVE',
          severity: 'error',
          message: `${field} negativo (${v}) em ${r.accountId} @ ${r.date}.`,
          row: idx + 1,
          accountId: r.accountId,
          date: r.date,
        });
        mark(idx, 'invalid');
      }
    }
  });

  // 4) transição de saldo impossível (Δ ≠ net quando ambos presentes)
  records.forEach((r, idx) => {
    if (r.startBalanceUsd !== null && r.endBalanceUsd !== null && r.dailyNetPnlUsd !== null) {
      const delta = r.endBalanceUsd - r.startBalanceUsd;
      const diff = Math.abs(delta - r.dailyNetPnlUsd);
      if (diff > 0.01) {
        issues.push({
          code: 'IMPOSSIBLE_BALANCE',
          severity: 'review',
          message: `Δ saldo (${delta.toFixed(2)}) ≠ net diário (${r.dailyNetPnlUsd.toFixed(2)}) em ${r.accountId} @ ${r.date} — revisar (taxas/flutuante podem explicar).`,
          row: idx + 1,
          accountId: r.accountId,
          date: r.date,
        });
        mark(idx, 'manual_review');
      }
    }
  });

  // 5) status de conta desconhecido
  records.forEach((r, idx) => {
    if (r.accountStatus && !KNOWN_STATUS.has(r.accountStatus.toLowerCase())) {
      issues.push({
        code: 'UNKNOWN_ACCOUNT_STATUS',
        severity: 'review',
        message: `accountStatus não reconhecido: '${r.accountStatus}' em ${r.accountId}.`,
        row: idx + 1,
        accountId: r.accountId,
      });
      mark(idx, 'manual_review');
    }
  });

  // 6) histórico por conta: lacunas > 14 dias corridos e contas de 1 dia
  const byAccount = new Map<string, string[]>();
  for (const r of records) {
    const arr = byAccount.get(r.accountId) ?? [];
    arr.push(r.date);
    byAccount.set(r.accountId, arr);
  }
  for (const [accountId, dates] of byAccount) {
    const uniq = [...new Set(dates)].sort();
    if (uniq.length === 1) {
      issues.push({
        code: 'SINGLE_DAY_ACCOUNT',
        severity: 'warning',
        message: `Conta ${accountId} com apenas 1 dia observado — histórico incompleto.`,
        accountId,
      });
    }
    for (let i = 1; i < uniq.length; i++) {
      const gap = (Date.parse(uniq[i]!) - Date.parse(uniq[i - 1]!)) / 86_400_000;
      if (gap > 14) {
        issues.push({
          code: 'MISSING_DATES',
          severity: 'warning',
          message: `Lacuna de ${gap} dias para ${accountId} entre ${uniq[i - 1]} e ${uniq[i]}.`,
          accountId,
          date: uniq[i]!,
        });
      }
    }
  }

  // 7) outliers robustos por conta (|net − mediana| > 8 × MAD)
  for (const accountId of byAccount.keys()) {
    const nets = records
      .filter((r) => r.accountId === accountId && r.dailyNetPnlUsd !== null)
      .map((r) => r.dailyNetPnlUsd!)
      .sort((a, b) => a - b);
    if (nets.length < 5) continue;
    const med = median(nets);
    const devs = nets.map((v) => Math.abs(v - med)).sort((a, b) => a - b);
    const mad = median(devs);
    if (mad <= 0) continue;
    records.forEach((r, idx) => {
      if (r.accountId !== accountId || r.dailyNetPnlUsd === null) return;
      if (Math.abs(r.dailyNetPnlUsd - med) > 8 * mad) {
        issues.push({
          code: 'OUTLIER_REVIEW',
          severity: 'warning',
          message: `Outlier para ${accountId} @ ${r.date}: net=${r.dailyNetPnlUsd} (mediana ${med.toFixed(2)}, MAD ${mad.toFixed(2)}).`,
          row: idx + 1,
          accountId,
          date: r.date,
        });
        mark(idx, worst(rowStatuses[idx]!, 'valid_warnings'));
      }
    });
  }

  // 8) ciclo de vida: payout inconsistente com status final
  const finalStatus = new Map<string, { status: string | null; hasPayout: boolean }>();
  records.forEach((r) => {
    const cur = finalStatus.get(r.accountId);
    finalStatus.set(r.accountId, {
      status: r.accountStatus,
      hasPayout: (cur?.hasPayout ?? false) || r.payoutEvent === true,
    });
  });
  for (const [accountId, { status, hasPayout }] of finalStatus) {
    if (status?.toLowerCase() === 'failed' && hasPayout) {
      issues.push({
        code: 'LIFECYCLE_INCONSISTENT',
        severity: 'review',
        message: `Conta ${accountId} termina 'failed' mas registra payout — revisar ciclo de vida.`,
        accountId,
      });
    }
    if (status?.toLowerCase() === 'paid_out' && !hasPayout) {
      issues.push({
        code: 'LIFECYCLE_INCONSISTENT',
        severity: 'warning',
        message: `Conta ${accountId} marcada 'paid_out' sem evento de payout registrado.`,
        accountId,
      });
    }
  }

  const errors = issues.filter((i) => i.severity === 'error').length;
  const warnings = issues.filter((i) => i.severity === 'warning').length;
  const reviews = issues.filter((i) => i.severity === 'review').length;
  const validRows = rowStatuses.filter((s) => s === 'valid').length;

  let status: ValidationStatus = 'valid';
  if (rowStatuses.some((s) => s === 'invalid') || errors > 0) status = 'invalid';
  else if (rowStatuses.some((s) => s === 'manual_review') || reviews > 0) status = 'manual_review';
  else if (warnings > 0 || rowStatuses.some((s) => s === 'valid_warnings')) status = 'valid_warnings';

  return {
    status,
    issues,
    rowStatuses,
    counts: { errors, warnings, reviews, validRows },
  };
}
