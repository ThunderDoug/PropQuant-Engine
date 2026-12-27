/**
 * R3.7 · Validação de entrada e segurança numérica.
 *
 * Regra única: **nenhum valor inválido entra num motor e nenhum valor válido é
 * trocado silenciosamente por outro**. O que era "clamp" invisível passa a ser
 * (a) erro de campo com mensagem própria, ou (b) ajuste DISCLOSED (contrato ou
 * matemática), devolvido em `notices` com valor de/para.
 *
 * Distinções mantidas:
 * - ausente (`undefined`/`null`/string vazia) ≠ zero explícito ≠ inválido;
 * - ausente-OPCIONAL usa o padrão documentado do motor (o padrão é divulgado em
 *   `notices`, nunca implícito);
 * - ausente-OBRIGATÓRIO é erro (`code: 'missing'`);
 * - `NaN`, `±Infinity`, número fora da faixa, não-inteiro onde se exige inteiro,
 *   tipo errado e enum desconhecido são erros de campo — nunca arredondados
 *   para dentro da faixa.
 *
 * Este módulo não decide economia: só aceita ou rejeita. As faixas ficam em
 * `INPUT_LIMITS` para que a UI, a documentação e os testes citem os MESMOS
 * números, e cada faixa é justificada por escrito (contrato, inteireza
 * aritmética ou limite de recurso declarado).
 */
import type {
  ArbitrageInputs,
  DailyTradeEntry,
  PayoutCycleHistory,
  PropFirmPreset,
} from '../../types/quant.ts';
import type { Funded101StageConfig } from './eligibility';
import type { RandomSimulationOptions } from './trajectories';
import type { MonteCarloOptions } from './monteCarlo';

// ---------------------------------------------------------------------------
// Tipos de erro
// ---------------------------------------------------------------------------

export type InputIssueCode =
  /** Campo obrigatório ausente (undefined / null / string vazia). */
  | 'missing'
  /** Valor não é numérico ("abc", [], {} …). */
  | 'not_a_number'
  /** NaN ou ±Infinity. */
  | 'not_finite'
  /** Número abaixo do mínimo aceito (ou igual, quando o mínimo é exclusivo). */
  | 'below_minimum'
  /** Número acima do máximo aceito (ou igual, quando o máximo é exclusivo). */
  | 'above_maximum'
  /** Campo inteiro recebeu valor fracionário. */
  | 'not_integer'
  /** Tipo errado (ex.: boolean onde se espera número, string onde se espera boolean). */
  | 'wrong_type'
  /** Valor fora do conjunto permitido (enum / união literal). */
  | 'not_allowed';

export interface InputIssue {
  /** Caminho estável do campo (ex.: `trading.winRatePct`, `entries[3].mesaPnlUsd`). */
  field: string;
  /** Rótulo pt-BR que a UI mostra ao lado do campo. */
  label: string;
  code: InputIssueCode;
  /** Mensagem específica, sem jargão: o que foi recebido e o que é aceito. */
  message: string;
  /** Valor recebido, já descriptografado para leitura (`NaN`, `"abc"`, `-3`). */
  received?: string;
  /** Faixa/conjunto aceito, em pt-BR. */
  expected: string;
}

/**
 * Ajuste aplicado DEPOIS da validação, com valor de/para. Nunca é erro: é a
 * divulgação de um piso contratual (ex.: dias mínimos da conta) ou de um padrão
 * documentado do motor.
 */
export interface InputNotice {
  field: string;
  label: string;
  message: string;
  from?: string;
  to?: string;
  /**
   * `contract` = piso/regra da mesa; `default` = padrão documentado do motor;
   * `degenerate` = valor VÁLIDO porém degenerado (ex.: win rate 0% ou 100%),
   * divulgado para que um cenário determinístico não pareça um resultado.
   */
  kind: 'contract' | 'default' | 'degenerate';
}

/** Lançado quando uma simulação recebe entrada inválida. Fail-closed. */
export class InputValidationError extends Error {
  readonly issues: InputIssue[];

  constructor(issues: InputIssue[]) {
    super(
      `Entrada inválida — simulação bloqueada: ${issues
        .map((i) => `${i.label}: ${i.message}`)
        .join(' · ')}`
    );
    this.name = 'InputValidationError';
    this.issues = issues;
  }
}

export function isInputValidationError(error: unknown): error is InputValidationError {
  return error instanceof InputValidationError;
}

/** Texto de uma linha (logs, histórico, CSV) — nunca esconde campo. */
export function formatInputIssues(issues: readonly InputIssue[]): string {
  return issues.map((i) => `${i.field} (${i.code}): ${i.message}`).join('; ');
}

// ---------------------------------------------------------------------------
// Faixas aceitas — fonte única para UI, testes e documentação
// ---------------------------------------------------------------------------

export interface NumberLimit {
  min?: number;
  max?: number;
  /** Se true, o mínimo/máximo não são aceitos (intervalo aberto). */
  exclusiveMin?: boolean;
  exclusiveMax?: boolean;
  integer?: boolean;
  unit?: string;
  /** Por que a faixa existe (contrato, aritmética, recurso). */
  rationale: string;
}

export const INPUT_LIMITS = {
  /** Runs por simulação: 1 é uma jornada (legítima, n=1); 10.000 é o teto de recurso do navegador. */
  numRuns: { min: 1, max: 10_000, integer: true, rationale: '1 jornada a 10.000 runs (teto de recurso declarado)' },
  /** Horizonte em dias: 1 dia é legítimo; 3.650 (10 anos) é o teto de recurso. */
  maxDays: { min: 1, max: 3_650, integer: true, rationale: '1 a 3.650 dias (teto de recurso declarado)' },
  winRatePct: { min: 0, max: 100, rationale: 'probabilidade em % — 0 e 100 são legítimos e avaliados' },
  rewardToRisk: {
    min: 0,
    max: 1_000,
    exclusiveMin: true,
    rationale: 'R:R deve ser finito e > 0 (0 não define alvo); 1.000 é o teto de sanidade',
  },
  minDaysDivisor: { min: 1, max: 3_650, integer: true, rationale: 'divisor de dias ≥ 1 e inteiro' },
  baseRiskUsd: { min: 0, exclusiveMin: true, rationale: 'risco base em USD deve ser > 0' },
  fundedWinRatePct: { min: 0, max: 100, rationale: 'probabilidade em % — sem piso artificial de 50%' },
  fundedActiveDaysTarget: { min: 1, max: 3_650, integer: true, rationale: 'dias ativos ≥ 1 e inteiros' },
  fundedShortTargetUsd: { min: 0, exclusiveMin: true, rationale: 'alvo curto em USD deve ser > 0' },
  fundedStopMaxUsd: { min: 0, exclusiveMin: true, rationale: 'stop máximo em USD deve ser > 0' },
  intradayAdverseOffsetUsd: { min: 0, rationale: 'excursão adversa é magnitude (≥ 0)' },
  executionCostPerDayUsd: { min: 0, rationale: 'custo é magnitude (≥ 0); zero explícito é válido' },
  seed: { min: 0, max: 4_294_967_295, integer: true, rationale: 'semente de 32 bits sem sinal' },
  payoutGrossProfitUsd: { min: 0, rationale: 'lucro bruto sacado é magnitude; 0 explícito significa "sem saque"' },
  profitSplitPct: {
    min: 0,
    max: 100,
    exclusiveMin: true,
    rationale: 'split em % — 1 a 100 (0 não paga nada e não é contrato)',
  },
  feeUsd: { min: 0, rationale: 'taxas são magnitudes (≥ 0); zero explícito é válido' },
  evaluationCycles: { min: 1, max: 120, integer: true, rationale: 'ciclos de cobrança inteiros ≥ 1' },
  refundOnPayoutNumber: { min: 1, max: 10_000, integer: true, rationale: 'N-ésimo saque inteiro ≥ 1' },
  hedgeFactor: { min: 0, rationale: 'fator de hedge ≥ 0 (negativo inverteria o espelho)' },
  drawdownUsd: { min: 0, exclusiveMin: true, rationale: 'limite de drawdown em USD deve ser > 0' },
  mesaPnlUsd: { rationale: 'P&L do dia é qualquer número finito (lucro ou perda)' },
  intradayPeakOffsetUsd: { min: 0, rationale: 'pico intradiário é magnitude (≥ 0)' },
  openingFloatingPnlUsd: { rationale: 'P&L flutuante de abertura é qualquer número finito' },
  commissionAndFeesUsd: { min: 0, rationale: 'custos do dia são magnitude (≥ 0)' },
  strikeWarnings: { min: 0, max: 1_000, integer: true, rationale: 'contagem inteira ≥ 0' },
  bestDayBeforeCycleUsd: { min: 0, rationale: 'melhor dia anterior é magnitude (≥ 0)' },
} as const satisfies Record<string, NumberLimit>;

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

export function describeValue(value: unknown): string {
  if (value === undefined) return 'ausente';
  if (value === null) return 'null';
  if (typeof value === 'number') {
    if (Number.isNaN(value)) return 'NaN';
    if (value === Infinity) return 'Infinity';
    if (value === -Infinity) return '-Infinity';
    return String(value);
  }
  if (typeof value === 'string') return `"${value}"`;
  if (typeof value === 'boolean') return value ? 'true' : 'false';
  if (Array.isArray(value)) return 'lista';
  if (typeof value === 'object') return 'objeto';
  return String(value);
}

function expectedText(limit: NumberLimit): string {
  const unit = limit.unit ? ` ${limit.unit}` : '';
  const parts: string[] = [];
  if (limit.min !== undefined && limit.max !== undefined) {
    const openMin = limit.exclusiveMin ? 'aberto em ' : '';
    const openMax = limit.exclusiveMax ? ' aberto' : '';
    parts.push(`${openMin}${limit.min}${openMax} a ${limit.max}${unit}`);
  } else if (limit.min !== undefined) {
    parts.push(limit.exclusiveMin ? `> ${limit.min}${unit}` : `≥ ${limit.min}${unit}`);
  } else if (limit.max !== undefined) {
    parts.push(limit.exclusiveMax ? `< ${limit.max}${unit}` : `≤ ${limit.max}${unit}`);
  } else {
    parts.push('número finito');
  }
  if (limit.integer) parts.push('inteiro');
  return parts.join(' · ');
}

export interface NumberFieldSpec {
  field: string;
  label: string;
  limit: NumberLimit;
  /** Obrigatório: ausência é erro. Opcional: ausência é aceita. */
  required?: boolean;
}

/**
 * Valida um número e devolve o valor normalizado (ou `undefined` quando
 * ausente-opcional). Nunca ajusta para dentro da faixa.
 */
export function acceptNumber(
  value: unknown,
  spec: NumberFieldSpec,
  issues: InputIssue[]
): number | undefined {
  const { field, label, limit } = spec;
  const missing =
    value === undefined || value === null || (typeof value === 'string' && value.trim() === '');
  if (missing) {
    if (spec.required) {
      issues.push({
        field,
        label,
        code: 'missing',
        message: 'campo obrigatório não informado',
        received: describeValue(value),
        expected: expectedText(limit),
      });
    }
    return undefined;
  }
  if (typeof value === 'boolean' || typeof value !== 'number') {
    const numericString = typeof value === 'string' ? Number(value.trim()) : NaN;
    issues.push({
      field,
      label,
      code: 'not_a_number',
      message:
        typeof value === 'string'
          ? `"${value}" não é um número${Number.isFinite(numericString) ? ' aceito nesta interface' : ''}`
          : 'valor não numérico',
      received: describeValue(value),
      expected: expectedText(limit),
    });
    return undefined;
  }
  if (!Number.isFinite(value)) {
    issues.push({
      field,
      label,
      code: 'not_finite',
      message: `${describeValue(value)} não é um número finito`,
      received: describeValue(value),
      expected: expectedText(limit),
    });
    return undefined;
  }
  if (limit.integer && !Number.isInteger(value)) {
    issues.push({
      field,
      label,
      code: 'not_integer',
      message: `${value} não é inteiro`,
      received: describeValue(value),
      expected: expectedText(limit),
    });
    return undefined;
  }
  if (limit.min !== undefined) {
    const below = limit.exclusiveMin ? value <= limit.min : value < limit.min;
    if (below) {
      issues.push({
        field,
        label,
        code: 'below_minimum',
        message: `${value} está abaixo do mínimo aceito (${limit.exclusiveMin ? '>' : '≥'} ${limit.min})`,
        received: describeValue(value),
        expected: expectedText(limit),
      });
      return undefined;
    }
  }
  if (limit.max !== undefined) {
    const above = limit.exclusiveMax ? value >= limit.max : value > limit.max;
    if (above) {
      issues.push({
        field,
        label,
        code: 'above_maximum',
        message: `${value} está acima do máximo aceito (${limit.exclusiveMax ? '<' : '≤'} ${limit.max})`,
        received: describeValue(value),
        expected: expectedText(limit),
      });
      return undefined;
    }
  }
  return value;
}

export function acceptBoolean(
  value: unknown,
  spec: { field: string; label: string; required?: boolean },
  issues: InputIssue[]
): boolean | undefined {
  if (value === undefined || value === null) {
    if (spec.required) {
      issues.push({
        field: spec.field,
        label: spec.label,
        code: 'missing',
        message: 'campo obrigatório não informado',
        received: describeValue(value),
        expected: 'true ou false',
      });
    }
    return undefined;
  }
  if (typeof value !== 'boolean') {
    issues.push({
      field: spec.field,
      label: spec.label,
      code: 'wrong_type',
      message: `${describeValue(value)} não é booleano`,
      received: describeValue(value),
      expected: 'true ou false',
    });
    return undefined;
  }
  return value;
}

export function acceptEnum<T extends string>(
  value: unknown,
  spec: { field: string; label: string; allowed: readonly T[]; required?: boolean },
  issues: InputIssue[]
): T | undefined {
  if (value === undefined || value === null) {
    if (spec.required) {
      issues.push({
        field: spec.field,
        label: spec.label,
        code: 'missing',
        message: 'campo obrigatório não informado',
        received: describeValue(value),
        expected: spec.allowed.join(' | '),
      });
    }
    return undefined;
  }
  if (typeof value !== 'string' || !spec.allowed.includes(value as T)) {
    issues.push({
      field: spec.field,
      label: spec.label,
      code: 'not_allowed',
      message: `${describeValue(value)} não é um valor permitido`,
      received: describeValue(value),
      expected: spec.allowed.join(' | '),
    });
    return undefined;
  }
  return value as T;
}

/**
 * Lê um campo numérico da UI: `''` (vazio) e texto não numérico devolvem `null`
 * — distinto de `0` digitado. Aceita vírgula decimal (pt-BR). Recusa
 * `Infinity`/`NaN` digitados como texto.
 */
export function parseNumericInput(raw: string): number | null {
  const trimmed = raw.trim();
  if (trimmed === '') return null;
  const normalized = trimmed.replace(/\s/g, '').replace(',', '.');
  if (!/^[+-]?(\d+(\.\d*)?|\.\d+)([eE][+-]?\d+)?$/.test(normalized)) return null;
  const value = Number(normalized);
  return Number.isFinite(value) ? value : null;
}

// ---------------------------------------------------------------------------
// Arbitragem (entrada econômica compartilhada por MC / diário / portfólio)
// ---------------------------------------------------------------------------

export interface ArbitrageValidationOptions {
  /** `true` = os campos monetários são obrigatórios (não há valor da mesa para herdar). */
  requireFees?: boolean;
}

/**
 * Valida `ArbitrageInputs` campo a campo. Ausente-opcional é aceito (o motor
 * herda o valor da mesa — comportamento documentado) e vira `notice`; inválido
 * é erro.
 */
export function validateArbitrageInputs(
  inputs: Partial<ArbitrageInputs> | null | undefined,
  options: ArbitrageValidationOptions = {}
): { issues: InputIssue[]; notices: InputNotice[] } {
  const issues: InputIssue[] = [];
  const notices: InputNotice[] = [];
  if (!inputs || typeof inputs !== 'object') {
    issues.push({
      field: 'arbitrage',
      label: 'Premissas de arbitragem',
      code: 'missing',
      message: 'premissas de arbitragem não informadas',
      received: describeValue(inputs),
      expected: 'objeto ArbitrageInputs',
    });
    return { issues, notices };
  }
  acceptEnum(
    inputs.hedgeFactorMode,
    {
      field: 'arbitrage.hedgeFactorMode',
      label: 'Modo do fator de hedge',
      allowed: ['include_dd', 'fee_only'] as const,
      required: true,
    },
    issues
  );
  acceptNumber(
    inputs.drawdownUsd,
    { field: 'arbitrage.drawdownUsd', label: 'Limite de drawdown', limit: INPUT_LIMITS.drawdownUsd, required: true },
    issues
  );
  const feeFields: Array<[keyof ArbitrageInputs, string, boolean]> = [
    ['evaluationFeeUsd', 'Taxa de avaliação', true],
    ['activationFeeUsd', 'Taxa de ativação', false],
    ['additionalProfitUsd', 'Lucro adicional alvo', false],
    ['totalTargetUsd', 'Meta total', false],
    ['monthlySubscriptionUsd', 'Assinatura mensal', false],
    ['payoutTransferFeeUsd', 'Taxa por saque', false],
  ];
  for (const [key, label, required] of feeFields) {
    const value = acceptNumber(
      inputs[key],
      {
        field: `arbitrage.${String(key)}`,
        label,
        limit: INPUT_LIMITS.feeUsd,
        required: required || options.requireFees === true,
      },
      issues
    );
    if (value === undefined && issues.every((i) => i.field !== `arbitrage.${String(key)}`)) {
      notices.push({
        field: `arbitrage.${String(key)}`,
        label,
        message: 'ausente — herdado do contrato da mesa',
        kind: 'default',
      });
    }
  }
  acceptNumber(
    inputs.payoutGrossProfitUsd,
    {
      field: 'arbitrage.payoutGrossProfitUsd',
      label: 'Lucro bruto por saque',
      limit: INPUT_LIMITS.payoutGrossProfitUsd,
      required: true,
    },
    issues
  );
  acceptNumber(
    inputs.profitSplitPct,
    {
      field: 'arbitrage.profitSplitPct',
      label: 'Profit split',
      limit: INPUT_LIMITS.profitSplitPct,
      required: true,
    },
    issues
  );
  acceptBoolean(
    inputs.refundOnFirstPayout,
    { field: 'arbitrage.refundOnFirstPayout', label: 'Reembolso no 1º saque', required: true },
    issues
  );
  acceptNumber(
    inputs.evaluationCycles,
    {
      field: 'arbitrage.evaluationCycles',
      label: 'Ciclos de avaliação',
      limit: INPUT_LIMITS.evaluationCycles,
    },
    issues
  );
  acceptNumber(
    inputs.refundOnPayoutNumber,
    {
      field: 'arbitrage.refundOnPayoutNumber',
      label: 'Reembolso no N-ésimo saque',
      limit: INPUT_LIMITS.refundOnPayoutNumber,
    },
    issues
  );
  return { issues, notices };
}

/**
 * Piso OPERACIONAL do alvo de saque usado pelo sizing quando o Funded 10:1 está
 * desligado. `$100` é o menor alvo que produz TP diário executável no passo do
 * motor (TP = alvo / divisor de dias, depois arredondado). Não é regra de
 * contrato: é mínimo operacional e é divulgado em `notices` quando muda o valor.
 */
export const FUNDED_PAYOUT_TARGET_FLOOR_USD = 100;

export function operationalFundedPayoutTargetUsd(
  funded101Enabled: boolean,
  payoutGrossProfitUsd: number
): number {
  if (funded101Enabled) return 0;
  return Math.max(FUNDED_PAYOUT_TARGET_FLOOR_USD, payoutGrossProfitUsd);
}

export function acceptHedgeFactor(value: unknown, issues: InputIssue[]): number | undefined {
  return acceptNumber(
    value,
    { field: 'hedgeFactor', label: 'Fator de hedge', limit: INPUT_LIMITS.hedgeFactor, required: true },
    issues
  );
}

// ---------------------------------------------------------------------------
// Monte Carlo
// ---------------------------------------------------------------------------

export interface ResolvedMonteCarloInputs {
  numRuns: number;
  maxDays: number;
  journeyMode: 'lifecycle' | 'first_payout';
  runSeedStrategy: 'shared_stream' | 'per_run';
  sizingMode: RandomSimulationOptions['sizingMode'];
  winRatePct: number;
  rewardToRisk: number;
  minDaysDivisor: number;
  baseRiskUsd: number;
  hedgeDuringFunded: boolean;
  funded101Enabled: boolean;
  fundedShortTargetUsd: number;
  fundedStopMaxUsd: number;
  fundedWinRatePct: number;
  /** Já com o piso contratual aplicado (divulgado em `notices` quando muda). */
  fundedActiveDaysTarget: number;
  protectDoubleLoss: boolean;
  requireHedgeCoverageForPayout: boolean;
  executionCostPerDayUsd: number;
  intradayAdverseOffsetUsd: number;
  /** Alvo de saque usado pelo sizing: 0 quando o Funded 10:1 dimensiona por dia. */
  fundedPayoutTargetUsd: number;
  seed: number | undefined;
  payoutCycleHistory?: PayoutCycleHistory;
}

const SIZING_MODES = ['dd_max_meta_dias', 'dd_max_rr', 'meta_dias_rr', 'fixed_risk'] as const;

/**
 * Valida e resolve as opções do Monte Carlo. Sem clamps: cada valor fora da
 * faixa é um erro; cada ausência-opcional devolve o padrão DOCUMENTADO do motor
 * em `notices`.
 */
export function resolveMonteCarloInputs(
  firm: PropFirmPreset,
  arbitrageInputs: ArbitrageInputs,
  hedgeFactor: number,
  options: MonteCarloOptions,
  context: { fundedContractMinDays: number }
): { inputs: ResolvedMonteCarloInputs; issues: InputIssue[]; notices: InputNotice[] } {
  const issues: InputIssue[] = [];
  const notices: InputNotice[] = [];
  const opts = options ?? {};

  const arb = validateArbitrageInputs(arbitrageInputs);
  issues.push(...arb.issues);
  notices.push(...arb.notices);
  acceptHedgeFactor(hedgeFactor, issues);

  const defaultFor = (field: string, label: string, to: number, note: string) => {
    notices.push({ field, label, message: note, to: String(to), kind: 'default' });
    return to;
  };

  const numRuns =
    acceptNumber(opts.numRuns, {
      field: 'options.numRuns',
      label: 'Runs',
      limit: INPUT_LIMITS.numRuns,
    }, issues) ??
    defaultFor('options.numRuns', 'Runs', 1_000, 'ausente — padrão documentado do motor');

  const requireHedgeCoverageForPayout =
    acceptBoolean(
      opts.requireHedgeCoverageForPayout,
      { field: 'options.requireHedgeCoverageForPayout', label: 'Exigir cobertura de hedge' },
      issues
    ) ?? false;

  const funded101Enabled =
    acceptBoolean(
      opts.funded101Enabled,
      { field: 'options.funded101Enabled', label: 'Funded 10:1' },
      issues
    ) ?? true;

  const fundedContractMinDays = Math.max(1, Math.round(context.fundedContractMinDays));
  let fundedActiveDaysTarget = fundedContractMinDays;
  if (funded101Enabled && opts.fundedActiveDaysTarget !== undefined && opts.fundedActiveDaysTarget !== null) {
    const explicit = acceptNumber(
      opts.fundedActiveDaysTarget,
      {
        field: 'options.fundedActiveDaysTarget',
        label: 'Dias ativos alvo',
        limit: INPUT_LIMITS.fundedActiveDaysTarget,
      },
      issues
    );
    if (explicit !== undefined) {
      // Piso CONTRATUAL: a conta não paga antes dos dias mínimos do contrato.
      // Não é clamp de conveniência — é a regra da mesa, divulgada quando muda.
      if (explicit < fundedContractMinDays) {
        notices.push({
          field: 'options.fundedActiveDaysTarget',
          label: 'Dias ativos alvo',
          message: 'elevado ao mínimo contratual de dias lucrativos/ciclo da conta',
          from: String(explicit),
          to: String(fundedContractMinDays),
          kind: 'contract',
        });
        fundedActiveDaysTarget = fundedContractMinDays;
      } else {
        fundedActiveDaysTarget = explicit;
      }
    }
  }

  const defaultMaxDays = requireHedgeCoverageForPayout ? 90 : 50;
  const scaledDefaultMaxDays =
    fundedActiveDaysTarget > fundedContractMinDays
      ? Math.max(defaultMaxDays, fundedActiveDaysTarget * 3)
      : defaultMaxDays;
  const maxDays =
    acceptNumber(opts.maxDays, {
      field: 'options.maxDays',
      label: 'Horizonte (dias)',
      limit: INPUT_LIMITS.maxDays,
    }, issues) ?? defaultFor('options.maxDays', 'Horizonte (dias)', scaledDefaultMaxDays, 'ausente — padrão documentado do motor');

  const journeyMode =
    acceptEnum(opts.journeyMode, {
      field: 'options.journeyMode',
      label: 'Modo da jornada',
      allowed: ['lifecycle', 'first_payout'] as const,
    }, issues) ?? 'lifecycle';

  const runSeedStrategy =
    acceptEnum(opts.runSeedStrategy, {
      field: 'options.runSeedStrategy',
      label: 'Estratégia de semente',
      allowed: ['shared_stream', 'per_run'] as const,
    }, issues) ?? 'shared_stream';

  const sizingMode =
    acceptEnum(opts.sizingMode, {
      field: 'options.sizingMode',
      label: 'Modo de dimensionamento',
      allowed: SIZING_MODES,
    }, issues) ?? 'dd_max_meta_dias';

  const winRatePct =
    acceptNumber(opts.winRatePct, {
      field: 'options.winRatePct',
      label: 'Win rate (avaliação)',
      limit: INPUT_LIMITS.winRatePct,
    }, issues) ?? defaultFor('options.winRatePct', 'Win rate (avaliação)', 58, 'ausente — padrão heurístico divulgado');

  const rewardToRisk =
    acceptNumber(opts.rewardToRisk, {
      field: 'options.rewardToRisk',
      label: 'Risco/retorno',
      limit: INPUT_LIMITS.rewardToRisk,
    }, issues) ?? defaultFor('options.rewardToRisk', 'Risco/retorno', 0.75, 'ausente — padrão heurístico divulgado');

  const evalMinDays = firm.evaluationRules.minTradingDays.value ?? firm.minTradingDays;
  const minDaysDivisor =
    acceptNumber(opts.minDaysDivisor, {
      field: 'options.minDaysDivisor',
      label: 'Dias para o TP',
      limit: INPUT_LIMITS.minDaysDivisor,
    }, issues) ?? defaultFor('options.minDaysDivisor', 'Dias para o TP', Math.max(1, evalMinDays), 'ausente — padrão do contrato');

  const evalDdLimit = arbitrageInputs?.drawdownUsd;
  const fundedDdLimitRaw = firm.fundedRules.maxDrawdown.amountUsd.value;
  const fundedDdLimit =
    typeof fundedDdLimitRaw === 'number' && Number.isFinite(fundedDdLimitRaw) && fundedDdLimitRaw > 0
      ? fundedDdLimitRaw
      : typeof evalDdLimit === 'number'
        ? evalDdLimit
        : 0;
  const ddReferenceUsd =
    typeof evalDdLimit === 'number' && Number.isFinite(evalDdLimit) && evalDdLimit > 0
      ? evalDdLimit
      : firm.accountSize;
  const fallbackRiskFromDd = Math.max(50, Math.round(ddReferenceUsd * 0.2));

  const baseRiskUsd =
    acceptNumber(opts.baseRiskUsd, {
      field: 'options.baseRiskUsd',
      label: 'Risco base',
      limit: INPUT_LIMITS.baseRiskUsd,
    }, issues) ?? defaultFor('options.baseRiskUsd', 'Risco base', fallbackRiskFromDd, 'ausente — derivado do drawdown (padrão documentado)');

  const hedgeDuringFunded =
    acceptBoolean(opts.hedgeDuringFunded, { field: 'options.hedgeDuringFunded', label: 'Hedge na funded' }, issues) ?? true;
  const protectDoubleLoss =
    acceptBoolean(opts.protectDoubleLoss, { field: 'options.protectDoubleLoss', label: 'Proteger dupla perda' }, issues) ?? true;

  const fundedShortTargetUsd =
    acceptNumber(opts.fundedShortTargetUsd, {
      field: 'options.fundedShortTargetUsd',
      label: 'Alvo curto (funded)',
      limit: INPUT_LIMITS.fundedShortTargetUsd,
    }, issues) ?? defaultFor('options.fundedShortTargetUsd', 'Alvo curto (funded)', 150, 'ausente — padrão heurístico divulgado');

  const fundedStopMaxUsd =
    acceptNumber(opts.fundedStopMaxUsd, {
      field: 'options.fundedStopMaxUsd',
      label: 'Stop máximo (funded)',
      limit: INPUT_LIMITS.fundedStopMaxUsd,
    }, issues) ??
    defaultFor(
      'options.fundedStopMaxUsd',
      'Stop máximo (funded)',
      Math.min(fundedDdLimit, fundedShortTargetUsd * 10) || fundedShortTargetUsd,
      'ausente — derivado do drawdown da conta (padrão documentado)'
    );

  const fundedWinRatePct =
    acceptNumber(opts.fundedWinRatePct, {
      field: 'options.fundedWinRatePct',
      label: 'Win rate (funded)',
      limit: INPUT_LIMITS.fundedWinRatePct,
    }, issues) ?? defaultFor('options.fundedWinRatePct', 'Win rate (funded)', 92, 'ausente — padrão heurístico divulgado');

  const executionCostPerDayUsd =
    acceptNumber(opts.executionCostPerDayUsd, {
      field: 'options.executionCostPerDayUsd',
      label: 'Custo de execução por dia',
      limit: INPUT_LIMITS.executionCostPerDayUsd,
    }, issues) ?? 0;

  const intradayAdverseOffsetUsd =
    acceptNumber(opts.intradayAdverseOffsetUsd, {
      field: 'options.intradayAdverseOffsetUsd',
      label: 'Excursão adversa intradiária',
      limit: INPUT_LIMITS.intradayAdverseOffsetUsd,
    }, issues) ?? 0;

  // Piso OPERACIONAL do alvo de saque quando o sizing usa a meta contratual
  // (Funded 10:1 desligado): alvo < $100 não produz TP executável no passo do
  // motor. Não é regra de contrato — é um mínimo operacional, divulgado.
  let fundedPayoutTargetUsd = 0;
  if (!funded101Enabled) {
    const payoutTarget =
      typeof arbitrageInputs?.payoutGrossProfitUsd === 'number' &&
      Number.isFinite(arbitrageInputs.payoutGrossProfitUsd)
        ? arbitrageInputs.payoutGrossProfitUsd
        : 0;
    fundedPayoutTargetUsd = operationalFundedPayoutTargetUsd(false, payoutTarget);
    if (payoutTarget < 100 && issues.every((i) => i.field !== 'arbitrage.payoutGrossProfitUsd')) {
      notices.push({
        field: 'arbitrage.payoutGrossProfitUsd',
        label: 'Lucro bruto por saque',
        message: `abaixo do mínimo operacional do sizing de TP — alvo de saque elevado para $${FUNDED_PAYOUT_TARGET_FLOOR_USD}`,
        from: String(payoutTarget),
        to: String(FUNDED_PAYOUT_TARGET_FLOOR_USD),
        kind: 'default',
      });
    }
  }

  let seed: number | undefined;
  if (opts.seed !== undefined && opts.seed !== null) {
    seed = acceptNumber(opts.seed, {
      field: 'options.seed',
      label: 'Semente',
      limit: INPUT_LIMITS.seed,
    }, issues);
  }

  let payoutCycleHistory: PayoutCycleHistory | undefined;
  if (opts.payoutCycleHistory !== undefined && opts.payoutCycleHistory !== null) {
    if (typeof opts.payoutCycleHistory !== 'object' || Array.isArray(opts.payoutCycleHistory)) {
      issues.push({
        field: 'options.payoutCycleHistory',
        label: 'Histórico do ciclo de saque',
        code: 'wrong_type',
        message: 'não é um objeto de histórico',
        received: describeValue(opts.payoutCycleHistory),
        expected: 'objeto { strikeWarnings?, bestDayBeforeCycleUsd? }',
      });
    } else {
      const history = opts.payoutCycleHistory;
      const strikeWarnings = acceptNumber(history.strikeWarnings, {
        field: 'options.payoutCycleHistory.strikeWarnings',
        label: 'Avisos do Striking System',
        limit: INPUT_LIMITS.strikeWarnings,
      }, issues);
      const bestDay = acceptNumber(history.bestDayBeforeCycleUsd, {
        field: 'options.payoutCycleHistory.bestDayBeforeCycleUsd',
        label: 'Melhor dia do ciclo anterior',
        limit: INPUT_LIMITS.bestDayBeforeCycleUsd,
      }, issues);
      payoutCycleHistory = {
        ...(strikeWarnings !== undefined ? { strikeWarnings } : {}),
        ...(bestDay !== undefined ? { bestDayBeforeCycleUsd: bestDay } : {}),
      };
    }
  }

  // Cenários degenerados são VÁLIDOS (0% e 100% são probabilidades legítimas)
  // e não são ajustados; só são rotulados, para que um resultado determinístico
  // (SD = 0) não seja lido como análise de risco.
  for (const [field, label, value] of [
    ['options.winRatePct', 'Win rate (avaliação)', winRatePct],
    ['options.fundedWinRatePct', 'Win rate (funded)', fundedWinRatePct],
  ] as const) {
    if (value === 0 || value === 100) {
      notices.push({
        field,
        label,
        message:
          value === 0
            ? 'cenário degenerado: nenhum dia vencedor — o resultado é determinístico'
            : 'cenário degenerado: todos os dias vencedores — o resultado é determinístico',
        to: String(value),
        kind: 'degenerate',
      });
    }
  }

  return {
    inputs: {
      numRuns,
      maxDays,
      journeyMode,
      runSeedStrategy,
      sizingMode,
      winRatePct,
      rewardToRisk,
      minDaysDivisor,
      baseRiskUsd,
      hedgeDuringFunded,
      funded101Enabled,
      fundedShortTargetUsd,
      fundedStopMaxUsd,
      fundedWinRatePct,
      fundedActiveDaysTarget,
      protectDoubleLoss,
      requireHedgeCoverageForPayout,
      executionCostPerDayUsd,
      intradayAdverseOffsetUsd,
      fundedPayoutTargetUsd,
      seed,
      payoutCycleHistory,
    },
    issues,
    notices,
  };
}

// ---------------------------------------------------------------------------
// Simulação diária
// ---------------------------------------------------------------------------

export interface DailyInputSpecs {
  entries: readonly Partial<DailyTradeEntry>[] | null | undefined;
  hedgeFactor: number;
  executionCostPerDayUsd?: number;
  funded101?: Partial<Funded101StageConfig> | null;
  payoutCycleHistory?: PayoutCycleHistory;
  arbitrageInputs: ArbitrageInputs;
}

/** Valida as entradas do motor diário (dias + parâmetros). */
export function validateDailyInputs(specs: DailyInputSpecs): {
  issues: InputIssue[];
  notices: InputNotice[];
} {
  const issues: InputIssue[] = [];
  const notices: InputNotice[] = [];
  const arb = validateArbitrageInputs(specs.arbitrageInputs);
  issues.push(...arb.issues);
  notices.push(...arb.notices);
  acceptHedgeFactor(specs.hedgeFactor, issues);
  acceptNumber(
    specs.executionCostPerDayUsd,
    {
      field: 'executionCostPerDayUsd',
      label: 'Custo de execução por dia',
      limit: INPUT_LIMITS.executionCostPerDayUsd,
    },
    issues
  );

  const entries = specs.entries ?? [];
  if (!Array.isArray(entries)) {
    issues.push({
      field: 'entries',
      label: 'Dias simulados',
      code: 'wrong_type',
      message: 'a lista de dias não é uma lista',
      received: describeValue(entries),
      expected: 'lista de dias { mesaPnlUsd, intradayPeakOffsetUsd, … }',
    });
    return { issues, notices };
  }
  entries.forEach((entry, index) => {
    const prefix = `entries[${index}]`;
    if (!entry || typeof entry !== 'object') {
      issues.push({
        field: prefix,
        label: `Dia ${index + 1}`,
        code: 'wrong_type',
        message: 'dia não é um objeto',
        received: describeValue(entry),
        expected: 'objeto { mesaPnlUsd, intradayPeakOffsetUsd, … }',
      });
      return;
    }
    acceptNumber(entry.mesaPnlUsd, {
      field: `${prefix}.mesaPnlUsd`,
      label: `Dia ${index + 1} · P&L da mesa`,
      limit: INPUT_LIMITS.mesaPnlUsd,
      required: true,
    }, issues);
    acceptNumber(entry.intradayPeakOffsetUsd, {
      field: `${prefix}.intradayPeakOffsetUsd`,
      label: `Dia ${index + 1} · pico intradiário`,
      limit: INPUT_LIMITS.intradayPeakOffsetUsd,
    }, issues);
    acceptNumber(entry.intradayAdverseOffsetUsd, {
      field: `${prefix}.intradayAdverseOffsetUsd`,
      label: `Dia ${index + 1} · excursão adversa`,
      limit: INPUT_LIMITS.intradayAdverseOffsetUsd,
    }, issues);
    acceptNumber(entry.openingFloatingPnlUsd, {
      field: `${prefix}.openingFloatingPnlUsd`,
      label: `Dia ${index + 1} · flutuante de abertura`,
      limit: INPUT_LIMITS.openingFloatingPnlUsd,
    }, issues);
    acceptNumber(entry.commissionAndFeesUsd, {
      field: `${prefix}.commissionAndFeesUsd`,
      label: `Dia ${index + 1} · corretagem`,
      limit: INPUT_LIMITS.commissionAndFeesUsd,
    }, issues);
    acceptNumber(entry.strikeWarningsToDate, {
      field: `${prefix}.strikeWarningsToDate`,
      label: `Dia ${index + 1} · avisos do Striking System`,
      limit: INPUT_LIMITS.strikeWarnings,
    }, issues);
  });

  if (specs.funded101 !== undefined && specs.funded101 !== null) {
    const f = specs.funded101;
    acceptBoolean(f.enabled, { field: 'funded101.enabled', label: 'Funded 10:1' }, issues);
    acceptNumber(f.activeDaysTarget, {
      field: 'funded101.activeDaysTarget',
      label: 'Funded 10:1 · dias ativos alvo',
      limit: INPUT_LIMITS.fundedActiveDaysTarget,
    }, issues);
    acceptNumber(f.shortTargetUsd, {
      field: 'funded101.shortTargetUsd',
      label: 'Funded 10:1 · alvo curto',
      limit: INPUT_LIMITS.fundedShortTargetUsd,
    }, issues);
    acceptNumber(f.stopMaxUsd, {
      field: 'funded101.stopMaxUsd',
      label: 'Funded 10:1 · stop máximo',
      limit: INPUT_LIMITS.fundedStopMaxUsd,
    }, issues);
  }

  if (specs.payoutCycleHistory !== undefined && specs.payoutCycleHistory !== null) {
    acceptNumber(specs.payoutCycleHistory.strikeWarnings, {
      field: 'payoutCycleHistory.strikeWarnings',
      label: 'Avisos do Striking System',
      limit: INPUT_LIMITS.strikeWarnings,
    }, issues);
    acceptNumber(specs.payoutCycleHistory.bestDayBeforeCycleUsd, {
      field: 'payoutCycleHistory.bestDayBeforeCycleUsd',
      label: 'Melhor dia do ciclo anterior',
      limit: INPUT_LIMITS.bestDayBeforeCycleUsd,
    }, issues);
  }

  return { issues, notices };
}

/** Lança `InputValidationError` quando há qualquer erro. */
export function assertNoInputIssues(issues: readonly InputIssue[]): void {
  if (issues.length > 0) throw new InputValidationError([...issues]);
}
