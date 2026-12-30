/**
 * R6 · Evidência de cenários salvos (Workstream C).
 *
 * Preserva, ao salvar: parâmetros + proveniência + status de calibração +
 * contexto MC + saídas-chave + referência de dataset + versão do engine.
 * Migração de cenários antigos: campos ausentes ⇒ `evidenceStatus =
 * 'unknown_legacy'` — NUNCA se infere verificação a partir dos valores.
 */
import type { HistoryRecord } from '../../types/history';
import type { MonteCarloSummary, SavedSimulation } from '../../types/quant';
import { STORAGE_KEYS } from '../catalogStorage';
import {
  PROVENANCE_REGISTRY_VERSION,
  SCENARIO_INPUTS,
  type ParameterProvenance,
} from './provenance';

// Resultados de versões diferentes não são comparáveis: a r8 bloqueia saques da
// Funding Pips sem teto conhecido e debita o bruto da conta; a r9 encerra, no
// Monte Carlo, a conta que o próprio saque deixa no piso ou abaixo dele; a r10
// recomeça ou trava o piso da funded como diz o contrato em 9 presets (e corrige
// valores em outros campos de alguns): post-payout-drawdown-contractual-verification.md.
// R3.5 muda a evidência de first-payout success e a população estatística;
// R3.6 separa o caixa externo do resultado econômico de stop e corrige a closure
// pelo saque. R3.7 fail-closed numeric validation também torna resultados de
// entradas malformadas não comparáveis com snapshots anteriores.
export const ENGINE_VERSION = 'r37-2026-12-23';

/** Aviso quando os resultados vêm de versões diferentes do motor; `null` = mesma versão. */
export function getEngineMismatchNotice(a?: string | null, b: string | null | undefined = ENGINE_VERSION): string | null {
  if (a && a === b) return null;
  return `Motor ${a ?? 'sem versão'} × ${b ?? 'sem versão'}: as regras podem ser outras, então os resultados não são comparáveis.`;
}

type SavedSnapshot = Pick<HistoryRecord, 'snapshot'>;

/** Aviso quando só um dos cenários depende de uma regra incerta, ou cada um de uma diferente. */
function getRuleCaveatNotice(a: SavedSnapshot, b: SavedSnapshot): string | null {
  // `null` = gravado sem ressalva; ausente = gravado antes de existir o campo.
  const caveats = [a, b].map(({ snapshot }) => snapshot.ruleCaveats as string | null | undefined);
  if ((caveats[0] ?? null) === (caveats[1] ?? null)) return null;
  const [textA, textB] = caveats.map((text) => text ?? (text === null ? 'sem ressalvas' : 'ressalvas não registradas'));
  return `As regras não têm a mesma certeza nos dois cenários. A: ${textA}. B: ${textB}.`;
}

function getRecordedReceiptAssumption({ snapshot }: SavedSnapshot): string | undefined {
  const evidence = snapshot.evidence as
    | { payoutReceiptAssumption?: unknown }
    | undefined;
  const outputs = snapshot.outputs as
    | { monteCarlo?: { payoutReceiptAssumption?: unknown } }
    | undefined;
  const value = evidence?.payoutReceiptAssumption ?? outputs?.monteCarlo?.payoutReceiptAssumption;
  return typeof value === 'string' ? value : undefined;
}

/** Avisos para dois cenários salvos no histórico: motor, regras e evidência de receipt. */
export function getScenarioComparisonNotice(a: SavedSnapshot, b: SavedSnapshot): string | null {
  const engine = ({ snapshot }: SavedSnapshot) =>
    (snapshot.evidence as { engineVersion?: string | null } | undefined)?.engineVersion ?? null;
  const notices = [getEngineMismatchNotice(engine(a), engine(b)), getRuleCaveatNotice(a, b)];
  const assumptions = [getRecordedReceiptAssumption(a), getRecordedReceiptAssumption(b)];
  if (assumptions.some((value) => value !== undefined) && assumptions[0] !== assumptions[1]) {
    notices.push(
      `A evidência de receipt não é comparável: A=${assumptions[0] ?? 'não registrada'}; B=${assumptions[1] ?? 'não registrada'}.`,
    );
  }
  return notices.filter(Boolean).join(' ') || null;
}

/** As ressalvas em texto corrido, como vão para o snapshot do histórico e para o CSV. */
export const joinRuleCaveats = (caveats: readonly string[] | undefined): string | null =>
  caveats?.join(' · ') || null;

export interface McContextSnapshot {
  numRuns: number;
  seedUsed: number | null;
  journeyMode: string;
  runSeedStrategy: string;
  sizingMode: string;
  winRatePct: number;
  rewardToRisk: number;
  minDaysDivisor: number;
  fundedWinRatePct: number;
  executionCostPerDayUsd: number;
  hedgeFactorMode: string;
  protectDoubleLoss: boolean;
  hedgeDuringFunded: boolean;
  funded101Enabled: boolean;
  independentSeeds: number;
  /** R3.5 metadata; optional so pre-R3.5 snapshots remain readable. */
  payoutReceiptAssumption?: MonteCarloSummary['payoutReceiptAssumption'];
  cashAccountingDisclosure?: string;
  statPopulation?: MonteCarloSummary['statPopulation'];
  statSampleSize?: number;
  invalidCount?: number;
  payoutSuccessDenominator?: number;
  payoutCount?: number;
  incompleteCount?: number;
}

export interface KeyOutputsSnapshot {
  expectedNetUsd: number;
  /** Ausente em snapshots anteriores à R3.6; nunca deriva dele o caixa. */
  expectedExternalCashNetUsd?: number;
  meanCi95LowUsd: number;
  meanCi95HighUsd: number;
  payoutSuccessRatePct: number;
  negativeOutcomeRatePct: number;
  stopOutRatePct: number;
  avgDaysToFinish: number;
  avgMaxBrokerOutlayUsd: number;
  executionCostPerDayUsd: number;
  /** R3.5 · numerator, valid denominator and population accounting. */
  payoutCount: number;
  incompleteCount: number;
  invalidCount: number;
  payoutSuccessDenominator: number;
  statSampleSize: number;
  /** Saques por jornada, em média. Ausentes em registros anteriores à r8. */
  avgAssumedPaidNetPayoutUsd?: number;
  avgGrossAccountDebitUsd?: number;
  avgEndingTradingEquityUsd?: number;
  /** R3.9 · contas abertas no horizonte e seu equity (informativo, fora do caixa). */
  openAtHorizonCount?: number;
  openAtHorizonRatePct?: number;
  avgOpenAccountTradingEquityUsd?: number;
  /** R3.9 · valor terminal atribuído (sempre 0 — nenhum modelo de avaliação). */
  terminalAccountValueUsd?: number;
  /** R3.10 · o pico intradiário foi sorteado? ('synthetic_uniform_of_tp' = premissa). */
  intradayPeakSource?: 'synthetic_uniform_of_tp' | 'not_applicable';
  /** R3.10 · dias-runs com pico sintético (0 com `not_applicable`). */
  syntheticIntradayPeakDays?: number;
  /** R3.10 · pico sintético médio por dia, informativo. */
  avgSyntheticIntradayPeakOffsetUsd?: number;
  /** R3.10 · texto que nomeia a premissa do pico. */
  intradayPeakModelDisclosure?: string;
}

export interface CalibrationParamSnapshot {
  id: string;
  value: string;
  status: string;
  origin: string;
}

export interface CalibrationSnapshot {
  registryVersion: string;
  /** Status retirado do REGISTRO de proveniência — nunca inferido de valores. */
  params: CalibrationParamSnapshot[];
}

export interface SavedEvidenceBundle {
  evidenceStatus: 'captured' | 'unknown_legacy';
  engineVersion: string;
  registryVersion: string;
  calibrationSnapshot?: CalibrationSnapshot;
  mcContext?: McContextSnapshot;
  keyOutputs?: KeyOutputsSnapshot;
  datasetRef?: {
    id: string;
    name: string;
    version: string;
    fingerprint: string;
    periodStart: string | null;
    periodEnd: string | null;
    nAccountDays: number;
    nAccounts: number;
    sourceClass: string;
  };
}

/** Parâmetros estocásticos relevantes preservados no snapshot de calibração. */
const CALIBRATION_PARAM_IDS = [
  'sim.fundedWinRatePct',
  'trading.winRatePct',
  'trading.rewardToRisk',
  'hedge.executionCosts',
  'hedge.hedgeDuringFundedDefault',
  'hedge.protectDoubleLossDefault',
] as const;

export function buildCalibrationSnapshot(): CalibrationSnapshot {
  const params: CalibrationParamSnapshot[] = [];
  for (const id of CALIBRATION_PARAM_IDS) {
    const entry: ParameterProvenance | undefined = SCENARIO_INPUTS.find((i) => i.id === id);
    if (entry) {
      params.push({ id: entry.id, value: entry.value, status: entry.status, origin: entry.origin });
    }
  }
  return { registryVersion: PROVENANCE_REGISTRY_VERSION, params };
}

export function buildKeyOutputs(summary: MonteCarloSummary): KeyOutputsSnapshot {
  return {
    expectedNetUsd: summary.expectedNetUsd,
    ...(summary.expectedExternalCashNetUsd === undefined
      ? {}
      : { expectedExternalCashNetUsd: summary.expectedExternalCashNetUsd }),
    meanCi95LowUsd: summary.meanCi95LowUsd,
    meanCi95HighUsd: summary.meanCi95HighUsd,
    payoutSuccessRatePct: summary.payoutSuccessRatePct,
    negativeOutcomeRatePct: summary.negativeOutcomeRatePct,
    stopOutRatePct: summary.stopOutRatePct,
    avgDaysToFinish: summary.avgDaysToFinish,
    avgMaxBrokerOutlayUsd: summary.avgMaxBrokerOutlayUsd,
    executionCostPerDayUsd: summary.executionCostPerDayUsd,
    payoutCount: summary.payoutCount ?? 0,
    incompleteCount: summary.incompleteCount ?? 0,
    invalidCount: summary.invalidCount ?? 0,
    payoutSuccessDenominator: summary.payoutSuccessDenominator ?? summary.numRuns ?? 0,
    statSampleSize: summary.statSampleSize ?? summary.numRuns ?? 0,
    avgAssumedPaidNetPayoutUsd: summary.avgAssumedPaidNetPayoutUsd,
    avgGrossAccountDebitUsd: summary.avgGrossAccountDebitUsd,
    avgEndingTradingEquityUsd: summary.avgEndingTradingEquityUsd,
    // R3.9 · só aparecem quando o resumo tem a contagem (resultados novos).
    ...(summary.openAtHorizonCount === undefined
      ? {}
      : {
          openAtHorizonCount: summary.openAtHorizonCount,
          openAtHorizonRatePct: summary.openAtHorizonRatePct ?? 0,
          avgOpenAccountTradingEquityUsd: summary.avgOpenAccountTradingEquityUsd ?? 0,
          terminalAccountValueUsd: summary.terminalAccountValueUsd ?? 0,
        }),
    // R3.10 · premissa do pico intradiário, gravada com o resultado.
    ...(summary.intradayPeakSource === undefined
      ? {}
      : {
          intradayPeakSource: summary.intradayPeakSource,
          syntheticIntradayPeakDays: summary.syntheticIntradayPeakDays ?? 0,
          avgSyntheticIntradayPeakOffsetUsd: summary.avgSyntheticIntradayPeakOffsetUsd ?? 0,
          intradayPeakModelDisclosure: summary.intradayPeakModelDisclosure ?? '',
        }),
  };
}

/** Monta a bundle completa para um novo salvamento. */
export function captureSavedEvidence(input: {
  mcContext?: McContextSnapshot | Record<string, unknown>;
  summary?: MonteCarloSummary | null;
  datasetRef?: SavedEvidenceBundle['datasetRef'];
}): SavedEvidenceBundle {
  const summary = input.summary;
  const summaryContext: McContextSnapshot | Record<string, unknown> = summary
    ? {
        payoutReceiptAssumption: summary.payoutReceiptAssumption,
        cashAccountingDisclosure: summary.cashAccountingDisclosure,
        statPopulation: summary.statPopulation,
        statSampleSize: summary.statSampleSize ?? summary.numRuns ?? 0,
        invalidCount: summary.invalidCount ?? 0,
        payoutSuccessDenominator: summary.payoutSuccessDenominator ?? summary.numRuns ?? 0,
        payoutCount: summary.payoutCount ?? 0,
        incompleteCount: summary.incompleteCount ?? 0,
      }
    : {};
  const hasContext = input.mcContext !== undefined || summary != null;
  return {
    evidenceStatus: 'captured',
    engineVersion: ENGINE_VERSION,
    registryVersion: PROVENANCE_REGISTRY_VERSION,
    calibrationSnapshot: buildCalibrationSnapshot(),
    mcContext: hasContext
      ? ({ ...(input.mcContext ?? {}), ...summaryContext } as McContextSnapshot)
      : undefined,
    keyOutputs: summary ? buildKeyOutputs(summary) : undefined,
    datasetRef: input.datasetRef,
  };
}

/**
 * Migração/normalização de registros lidos do storage.
 * - Registro sem campos R6 ⇒ `unknown_legacy` (evidência EXPLICITAMENTE
 *   desconhecida; nenhum status é inferido dos valores).
 * - Registro R6 ⇒ preservado como está.
 * - Registro corrompido ⇒ lança erro (nunca reescrito em silêncio).
 */
function isValidCalibrationSnapshot(value: unknown): boolean {
  if (!value || typeof value !== 'object') return false;
  const snap = value as { registryVersion?: unknown; params?: unknown };
  if (typeof snap.registryVersion !== 'string' || !Array.isArray(snap.params)) return false;
  return snap.params.every(
    (p) =>
      p &&
      typeof p === 'object' &&
      typeof (p as { id?: unknown }).id === 'string' &&
      typeof (p as { value?: unknown }).value === 'string' &&
      typeof (p as { status?: unknown }).status === 'string' &&
      typeof (p as { origin?: unknown }).origin === 'string',
  );
}

export function normalizeSavedSimulation(raw: unknown): Record<string, unknown> & {
  evidenceStatus: 'captured' | 'unknown_legacy';
} {
  if (!raw || typeof raw !== 'object' || typeof (raw as { id?: unknown }).id !== 'string') {
    throw new Error('Registro de simulação inválido.');
  }
  const rec = { ...(raw as Record<string, unknown>) };
  const status = rec.evidenceStatus;
  if (status !== 'captured' && status !== 'unknown_legacy') {
    rec.evidenceStatus = 'unknown_legacy';
  }
  // R7 · integridade: snapshot malformado (JSON editado à mão) é REMOVIDO —
  // adulteração só consegue DOWNGRADE (badge cai para 'desconhecido'), nunca
  // promover a 'calibrado'.
  if (rec.calibrationSnapshot !== undefined && !isValidCalibrationSnapshot(rec.calibrationSnapshot)) {
    delete rec.calibrationSnapshot;
  }
  return rec as Record<string, unknown> & { evidenceStatus: 'captured' | 'unknown_legacy' };
}

export function migrateSavedSimulations(list: unknown): Array<
  Record<string, unknown> & { evidenceStatus: 'captured' | 'unknown_legacy' }
> {
  if (!Array.isArray(list)) return [];
  return list.map((item) => normalizeSavedSimulation(item));
}

const REQUIRED_TEXT = ['id', 'createdAt', 'firmName', 'firmModel', 'instrumentId'] as const;
const REQUIRED_NUMBERS = [
  'hedgeFactor', 'scenarioANet', 'scenarioBFirstNet', 'propFirmLot', 'brokerHedgeLot',
  'requiredEquityUsd', 'realDepositUsd', 'bonusPct',
] as const;
const REQUIRED_INPUTS = ['drawdownUsd', 'evaluationFeeUsd', 'additionalProfitUsd', 'totalTargetUsd'] as const;

/** Tem tudo o que a tabela e o CSV formatam; campos opcionais antigos podem faltar. */
function isRestorableSimulation(item: unknown): boolean {
  if (!item || typeof item !== 'object') return false;
  const rec = item as Record<string, unknown>;
  const inputs = rec.arbitrageInputs as Record<string, unknown> | null | undefined;
  return (
    REQUIRED_TEXT.every((key) => typeof rec[key] === 'string') &&
    REQUIRED_NUMBERS.every((key) => Number.isFinite(rec[key])) &&
    typeof inputs === 'object' && inputs !== null &&
    REQUIRED_INPUTS.every((key) => Number.isFinite(inputs[key]))
  );
}

/**
 * Lê os cenários salvos. O App regrava a lista logo depois, então o que não dá
 * para restaurar é copiado antes para `simulationsCorruptBackup`: um registro
 * ilegível não derruba o app nem some, e nenhum valor é inventado para ele.
 */
export function restoreSavedSimulations(storage: Pick<Storage, 'getItem' | 'setItem'>): SavedSimulation[] {
  const raw = storage.getItem(STORAGE_KEYS.simulations);
  if (!raw) return [];
  let list: unknown;
  try {
    list = JSON.parse(raw);
  } catch {
    list = undefined;
  }
  const rejected: unknown[] = Array.isArray(list) ? list.filter((item) => !isRestorableSimulation(item)) : [raw];
  if (rejected.length > 0) {
    const previous = storage.getItem(STORAGE_KEYS.simulationsCorruptBackup);
    const entry = JSON.stringify({ at: new Date().toISOString(), rejected });
    storage.setItem(STORAGE_KEYS.simulationsCorruptBackup, previous ? `${previous}\n${entry}` : entry);
    console.warn(
      `[PropQuant] ${rejected.length} cenário(s) salvo(s) ilegível(is) movido(s) para ${STORAGE_KEYS.simulationsCorruptBackup}.`,
    );
  }
  return migrateSavedSimulations(
    Array.isArray(list) ? list.filter(isRestorableSimulation) : [],
  ) as unknown as SavedSimulation[];
}

export type EvidenceBadgeKind =
  | 'calibrated'
  | 'verified'
  | 'unverified'
  | 'user_assumed'
  | 'illustrative'
  | 'missing';

export interface EvidenceBadge {
  kind: EvidenceBadgeKind;
  label: string;
  /** Classe CSS de cor — nunca verde para ilustrativo. */
  tone: 'emerald' | 'sky' | 'amber' | 'slate' | 'rose';
}

/**
 * Deriva o selo exibido na UI a partir do snapshot salvo.
 * Ilustrativo NUNCA recebe selo verde de calibrado.
 */
/**
 * R7 · O selo deriva do REGISTRO DE PROVENIÊNCIA AO VIVO (SCENARIO_INPUTS),
 * nunca do snapshot armazenado no JSON do cenário — um registro editado à mão
 * não consegue falsificar 'calibrado' (o snapshot continua arquivado para
 * auditoria histórica). 'calibrated' só aparece se o REGISTRO um dia aprovar.
 */
export function deriveEvidenceBadge(evidence: {
  evidenceStatus?: string;
  calibrationSnapshot?: CalibrationSnapshot;
  datasetRef?: { sourceClass: string } | null;
}): EvidenceBadge {
  if (evidence.evidenceStatus !== 'captured' || !evidence.calibrationSnapshot) {
    return { kind: 'missing', label: 'Evidência desconhecida (cenário legado)', tone: 'slate' };
  }
  const params = buildCalibrationSnapshot().params; // fonte da verdade: registro vivo
  if (params.some((p) => p.status === 'calibrated')) {
    return { kind: 'calibrated', label: 'Calibrado', tone: 'emerald' };
  }
  if (evidence.datasetRef?.sourceClass === 'official' && params.every((p) => p.status === 'verified')) {
    return { kind: 'verified', label: 'Verificado', tone: 'sky' };
  }
  if (params.some((p) => p.origin === 'user_assumed' || p.status === 'user_assumed')) {
    return { kind: 'user_assumed', label: 'Pressuposto do usuário', tone: 'amber' };
  }
  if (params.some((p) => p.status === 'unverified')) {
    return { kind: 'illustrative', label: 'Ilustrativo (não calibrado)', tone: 'amber' };
  }
  return { kind: 'missing', label: 'Sem evidência declarada', tone: 'slate' };
}
