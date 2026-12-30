import { AlertTriangle, Activity, Dices, MessageSquare, ShieldCheck, TrendingUp } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArbitrageInputs,
  ConsultIntent,
  FundedMethod101Inputs,
  MonteCarloSummary,
  PayoutCycleHistory,
  PropFirmPreset,
  RandomSizingMode,
} from '../types/quant';
import { validateFirmContract } from '../utils/contractual';
import {
  formatFactor,
  formatUsd,
  getFundedContractMinDays,
  runMonteCarloSimulation,
} from '../utils/quantEngine';
import { buildContractWarningDisplay, buildMonteCarloKpiDisplay } from './monteCarlo/displayModel';
import { StatisticalReportPanel } from './monteCarlo/StatisticalReportPanel';
import { buildMonteCarloStatisticalReport } from '../utils/quant/statisticalReporting';
import { buildScenarioEvidence } from '../utils/quant/provenance';
import { APP_VERSION, historyConfigHash, safeAppendHistoryRecord } from '../utils/history';
import { ENGINE_VERSION, joinRuleCaveats } from '../utils/quant/savedScenarioEvidence';
import { payoutCashFromMonteCarlo } from '../utils/payoutCash';
import { HedgeStatusTag } from './HedgeStatusTag';
import { PayoutCashPanel } from './PayoutCashPanel';
import { numericInputValue, parseNumericInput, validationErrorMessage } from './input';
import { getMonteCarloFailureSnapshot } from './monteCarloHistory';

interface MonteCarloModuleProps {
  firm: PropFirmPreset;
  arbitrageInputs: ArbitrageInputs;
  hedgeFactor: number;
  desiredRiskUsd: number;
  hedgeDuringFunded: boolean;
  onToggleHedgeDuringFunded: () => void;
  protectDoubleLoss: boolean;
  onToggleProtectDoubleLoss: () => void;
  requireHedgeCoverageForPayout: boolean;
  onToggleRequireHedgeCoverageForPayout: () => void;
  funded101Enabled: boolean;
  onToggleFunded101: () => void;
  funded101Inputs: FundedMethod101Inputs;
  onChangeFunded101: (next: FundedMethod101Inputs) => void;
  onSummaryChange?: (summary: MonteCarloSummary | null) => void;
  onConsultIntent: (intent: ConsultIntent, prompt: string) => void;
  /** R6 · custo/dia controlado pelo App (paridade MC ↔ daily). Opcional p/ compatibilidade de testes. */
  executionCostPerDayUsd?: number;
  onChangeExecutionCost?: (value: number) => void;
  /** R6 · emite o snapshot das opções do MC para preservação em SavedSimulation. */
  onOptionsChange?: (opts: Record<string, unknown>) => void;
  /** Atomically preserves the options and result from the same render. */
  onEvidenceChange?: (
    opts: Record<string, unknown>,
    summary: MonteCarloSummary | null,
  ) => void;
}

const RUN_COUNTS = [500, 1000, 2500, 5000] as const;

export function MonteCarloModule({
  firm,
  arbitrageInputs,
  hedgeFactor,
  desiredRiskUsd,
  hedgeDuringFunded,
  onToggleHedgeDuringFunded,
  protectDoubleLoss,
  onToggleProtectDoubleLoss,
  requireHedgeCoverageForPayout,
  onToggleRequireHedgeCoverageForPayout,
  funded101Enabled,
  onToggleFunded101,
  funded101Inputs,
  onChangeFunded101,
  onSummaryChange,
  onConsultIntent,
  executionCostPerDayUsd = 0,
  onChangeExecutionCost,
  onOptionsChange,
  onEvidenceChange,
}: MonteCarloModuleProps) {
  const [numRuns, setNumRuns] = useState<number>(1000);
  const [sizingMode, setSizingMode] = useState<RandomSizingMode>('dd_max_meta_dias');
  const [winRatePct, setWinRatePct] = useState<number>(58);
  const [rewardToRisk, setRewardToRisk] = useState<number>(0.75);
  const [minDaysDivisor, setMinDaysDivisor] = useState<number>(Math.max(1, firm.minTradingDays));
  const [seedInput, setSeedInput] = useState<string>('202611');
  const [intradayAdverseOffsetUsd, setIntradayAdverseOffsetUsd] = useState<number>(0);
  // FundingPips · histórico do ciclo (Striking/On Demand): AUSENTE = desconhecido
  // e o On Demand fica bloqueado; ZERO só vale se declarado explicitamente.
  const [fpHistoryDeclared, setFpHistoryDeclared] = useState<boolean>(false);
  const [fpStrikeWarningsInput, setFpStrikeWarningsInput] = useState<string>('');
  const [fpBestDayBeforeInput, setFpBestDayBeforeInput] = useState<string>('');
  const payoutCycleHistory = useMemo<PayoutCycleHistory | undefined>(() => {
    if (firm.firmId !== 'funding-pips' || !fpHistoryDeclared) return undefined;
    const strikesRaw = fpStrikeWarningsInput.trim();
    const bestDayRaw = fpBestDayBeforeInput.trim();
    const strikes = strikesRaw === '' ? undefined : Number(strikesRaw);
    const bestDay = bestDayRaw === '' ? undefined : Number(bestDayRaw);
    // Preserve malformed values for the engine's field-level validation. An
    // empty optional field alone is absent; an invalid supplied value is not
    // silently converted into an unknown/zero history.
    return {
      ...(strikes === undefined ? {} : { strikeWarnings: strikes }),
      ...(bestDay === undefined ? {} : { bestDayBeforeCycleUsd: bestDay }),
    };
  }, [firm.firmId, fpHistoryDeclared, fpStrikeWarningsInput, fpBestDayBeforeInput]);
  const [runNonce, setRunNonce] = useState<number>(1);
  const [hoveredBinIndex, setHoveredBinIndex] = useState<number | null>(null);
  // R6 §8 · grade de sensibilidade de E em função do funded win rate (sob demanda)
  const [sensitivityGrid, setSensitivityGrid] = useState<Array<{ p: number; e: number }> | null>(null);

  useEffect(() => {
    setMinDaysDivisor(Math.max(1, firm.minTradingDays));
  }, [firm.id, firm.minTradingDays]);

  const contractValidation = useMemo(() => validateFirmContract(firm), [firm]);
  const scenarioEvidence = useMemo(() => buildScenarioEvidence(firm), [firm]);

  const seedParse = useMemo(() => {
    const trimmed = seedInput.trim();
    if (!trimmed) return { value: undefined as number | undefined, error: null as string | null };
    const value = Number(trimmed);
    if (!Number.isInteger(value) || value < 0 || value > 0xffff_ffff) {
      return {
        value: undefined as number | undefined,
        error: 'Seed deve ser um inteiro entre 0 e 4294967295; campo vazio usa uma seed automática.',
      };
    }
    return { value, error: null as string | null };
  }, [seedInput]);
  const parsedSeed = seedParse.value;

  const simulation = useMemo<{ summary: MonteCarloSummary | null; error: string | null }>(() => {
    // Fail-closed: o motor lança ContractIncompleteError para contrato
    // incompleto — nunca chega a rodar sem os campos críticos.
    if (!contractValidation.isCompleteForSimulation || arbitrageInputs.activationFeeUsd === null) {
      return { summary: null, error: null };
    }
    if (seedParse.error) return { summary: null, error: seedParse.error };
    try {
      const effectiveSeed = parsedSeed !== undefined ? parsedSeed + (runNonce - 1) : undefined;
      return {
        summary: runMonteCarloSimulation(firm, arbitrageInputs, hedgeFactor, {
          numRuns,
          seed: effectiveSeed,
          sizingMode,
          winRatePct,
          rewardToRisk,
          intradayAdverseOffsetUsd,
          minDaysDivisor,
          baseRiskUsd: desiredRiskUsd,
          hedgeDuringFunded,
          funded101Enabled,
          fundedShortTargetUsd: funded101Inputs.shortTargetUsd,
          fundedWinRatePct: funded101Inputs.statisticalWinRatePct,
          fundedActiveDaysTarget: funded101Inputs.activeDaysTarget,
          fundedStopMaxUsd: funded101Inputs.remainingDrawdownUsd,
          protectDoubleLoss,
          requireHedgeCoverageForPayout,
          executionCostPerDayUsd,
          payoutCycleHistory,
        }),
        error: null,
      };
    } catch (error) {
      return { summary: null, error: validationErrorMessage(error) };
    }
  }, [
    contractValidation,
    parsedSeed,
    seedParse.error,
    runNonce,
    firm,
    arbitrageInputs,
    hedgeFactor,
    numRuns,
    sizingMode,
    winRatePct,
    rewardToRisk,
    intradayAdverseOffsetUsd,
    minDaysDivisor,
    desiredRiskUsd,
    hedgeDuringFunded,
    funded101Enabled,
    funded101Inputs.shortTargetUsd,
    funded101Inputs.statisticalWinRatePct,
    funded101Inputs.activeDaysTarget,
    funded101Inputs.remainingDrawdownUsd,
    protectDoubleLoss,
    requireHedgeCoverageForPayout,
    executionCostPerDayUsd,
    payoutCycleHistory,
  ]);
  const summary = simulation.summary;
  const simulationError = simulation.error;

  // R3.8 · relatório de confiabilidade (IC por métrica, população, n, método).
  const statisticalReport = useMemo(
    () => (summary ? buildMonteCarloStatisticalReport(summary) : null),
    [summary]
  );

  useEffect(() => {
    onSummaryChange?.(summary);
  }, [summary, onSummaryChange]);

  // Histórico · Simulation History — registra execuções EXPLÍCITAS do MC (os botões
  // "Gerar Nova Amostra" e a troca de seed alteram runNonce). O preview por
  // memo, a cada edição de input, NÃO cria registro (evita spam de histórico).
  const lastRecordedRunNonce = useRef<number | null>(null);
  useEffect(() => {
    if (lastRecordedRunNonce.current === null) {
      lastRecordedRunNonce.current = runNonce;
      return; // primeira renderização = preview inicial, não uma execução nova.
    }
    if (runNonce === lastRecordedRunNonce.current) return;
    lastRecordedRunNonce.current = runNonce;

    // Config estável da execução (sem runNonce): reruns com a mesma config
    // geram registros NOVOS vinculados ao original via rerunOf.
    const configHash = historyConfigHash({
      firmId: firm.id,
      numRuns,
      seed: parsedSeed ?? null,
      sizingMode,
      winRatePct,
      rewardToRisk,
      intradayAdverseOffsetUsd,
      minDaysDivisor,
      baseRiskUsd: desiredRiskUsd,
      hedgeDuringFunded,
      funded101Enabled,
      funded101Inputs,
      protectDoubleLoss,
      requireHedgeCoverageForPayout,
      executionCostPerDayUsd,
    });
    const sourceRef = { kind: 'firm' as const, id: firm.id, name: firm.name };

    if (!summary) {
      // Contrato incompleto = execução que NÃO ocorreu — registrada como falha.
      safeAppendHistoryRecord({
        type: 'mc_run',
        status: 'failed',
        configHash,
        sourceRef,
        snapshot: {
          firmName: firm.name,
          plan: firm.model,
          contractVersion: firm.contractVersion,
          ...getMonteCarloFailureSnapshot(simulationError, contractValidation.missingCriticalFields),
          ruleCaveats: joinRuleCaveats(contractValidation.ruleCaveats),
          versions: { app: APP_VERSION, engine: ENGINE_VERSION },
        },
      });
      return;
    }

    safeAppendHistoryRecord({
      type: 'mc_run',
      status: 'completed',
      configHash,
      sourceRef,
      snapshot: {
        firmName: firm.name,
        plan: firm.model,
        contractVersion: firm.contractVersion,
        ruleCaveats: joinRuleCaveats(contractValidation.ruleCaveats),
        config: {
          numRuns: summary.numRuns,
          seed: summary.seedUsed,
          journeyMode: summary.journeyMode,
          horizonDays: summary.horizonDays,
          sizingMode,
          winRatePct,
          rewardToRisk,
          intradayAdverseOffsetUsd,
          minDaysDivisor,
          baseRiskUsd: desiredRiskUsd,
          hedgeDuringFunded,
          funded101Enabled,
          protectDoubleLoss,
          requireHedgeCoverageForPayout,
          executionCostPerDayUsd,
          independentSeeds: summary.independentSeeds,
          runSeedStrategy: summary.runSeedStrategy,
        },
        result: {
          expectedNetUsd: summary.expectedNetUsd,
          ...(summary.expectedExternalCashNetUsd === undefined
            ? {}
            : { expectedExternalCashNetUsd: summary.expectedExternalCashNetUsd }),
          medianNetUsd: summary.medianNetUsd,
          evalPassRatePct: summary.evalPassRatePct,
          payoutSuccessRatePct: summary.payoutSuccessRatePct,
          stopOutRatePct: summary.stopOutRatePct,
          closedByPayoutCount: summary.closedByPayoutCount,
          avgAssumedPaidNetPayoutUsd: summary.avgAssumedPaidNetPayoutUsd,
          avgGrossAccountDebitUsd: summary.avgGrossAccountDebitUsd,
          avgEndingTradingEquityUsd: summary.avgEndingTradingEquityUsd,
          payoutReceiptAssumption: summary.payoutReceiptAssumption,
          cashAccountingDisclosure: summary.cashAccountingDisclosure,
          avgPayoutsPerRun: summary.avgPayoutsPerRun,
          payoutCount: summary.payoutCount,
          incompleteCount: summary.incompleteCount,
          invalidCount: summary.invalidCount ?? 0,
          payoutSuccessDenominator: summary.payoutSuccessDenominator ?? summary.numRuns,
          statSampleSize: summary.statSampleSize,
          statPopulation: summary.statPopulation,
          meanCi95LowUsd: summary.meanCi95LowUsd,
          meanCi95HighUsd: summary.meanCi95HighUsd,
        },
        versions: { app: APP_VERSION, engine: ENGINE_VERSION },
      },
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- runNonce é o
    // gatilho; summary e inputs vêm do mesmo render da execução.
  }, [runNonce, summary, simulationError]);

  // R6 · snapshot das opções para evidência do cenário salvo (estável:
  // igualdade por JSON evita loop de setState no App).
  useEffect(() => {
    const options = {
      numRuns,
      seedInput,
      seedUsed: summary?.seedUsed ?? null,
      journeyMode: summary?.journeyMode ?? 'lifecycle',
      runSeedStrategy: summary?.runSeedStrategy ?? 'shared_stream',
      independentSeeds: summary?.independentSeeds ?? 1,
      sizingMode,
      winRatePct,
      rewardToRisk,
      minDaysDivisor,
      intradayAdverseOffsetUsd,
      fundedWinRatePct: funded101Inputs.statisticalWinRatePct,
      fundedShortTargetUsd: funded101Inputs.shortTargetUsd,
      fundedStopMaxUsd: funded101Inputs.remainingDrawdownUsd,
      executionCostPerDayUsd,
      hedgeFactorMode: arbitrageInputs.hedgeFactorMode ?? 'include_dd',
      protectDoubleLoss,
      requireHedgeCoverageForPayout,
      hedgeDuringFunded,
      funded101Enabled,
      payoutCycleHistory:
        payoutCycleHistory === undefined
          ? undefined
          : {
              strikeWarnings: payoutCycleHistory.strikeWarnings ?? null,
              bestDayBeforeCycleUsd: payoutCycleHistory.bestDayBeforeCycleUsd ?? null,
            },
    };
    onOptionsChange?.(options);
    onEvidenceChange?.(options, summary);
  }, [
    numRuns,
    seedInput,
    summary,
    sizingMode,
    winRatePct,
    rewardToRisk,
    minDaysDivisor,
    intradayAdverseOffsetUsd,
    funded101Inputs.statisticalWinRatePct,
    funded101Inputs.shortTargetUsd,
    funded101Inputs.remainingDrawdownUsd,
    executionCostPerDayUsd,
    arbitrageInputs.hedgeFactorMode,
    protectDoubleLoss,
    requireHedgeCoverageForPayout,
    hedgeDuringFunded,
    funded101Enabled,
    payoutCycleHistory,
    onOptionsChange,
    onEvidenceChange,
  ]);

  // Fail-closed: sem contrato completo não há resultado Monte Carlo.
  // (Todos os hooks já executaram acima — retorno seguro aqui.)
  if (!summary) {
    return (
      <div className="space-y-6">
        <div
          role="alert"
          className="rounded-xl border border-red-500/40 bg-red-500/10 px-5 py-4 text-sm text-red-700 dark:text-red-300 flex items-start gap-3"
        >
          <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0" />
          <div>
            {simulationError ? (
              <>
                <span className="font-semibold">Simulação Monte Carlo bloqueada — entrada inválida:</span>{' '}
                {simulationError}{' '}
                <button
                  type="button"
                  className="mt-2 underline"
                  onClick={() => {
                    setNumRuns(1000);
                    setWinRatePct(58);
                    setRewardToRisk(0.75);
                    setMinDaysDivisor(Math.max(1, firm.minTradingDays));
                    setIntradayAdverseOffsetUsd(0);
                    setSeedInput('202611');
                    onChangeExecutionCost?.(0);
                    onChangeFunded101({
                      ...funded101Inputs,
                      shortTargetUsd: 150,
                      remainingDrawdownUsd: Math.min(firm.maxDrawdownUsd, 1500),
                      stopLossPoints: 100,
                      activeDaysTarget: getFundedContractMinDays(firm),
                      statisticalWinRatePct: 92,
                    });
                  }}
                >
                  Restaurar prémissas válidas
                </button>
              </>
            ) : (
              <>
                <span className="font-semibold">Simulação Monte Carlo bloqueada — contrato incompleto (fail-closed):</span>{' '}
                {contractValidation.missingCriticalFields.join(' · ')}
                {arbitrageInputs.activationFeeUsd === null
                  ? ' Taxa de Ativação Funded não informada; confirme explicitamente zero ou informe o valor.'
                  : contractValidation.missingCriticalFields.length === 0
                    ? ' Campos críticos do contrato ausentes.'
                    : ''}{' '}
                Complete os dados contratuais para habilitar a simulação.
              </>
            )}
          </div>
        </div>
        <div
          role="status"
          data-testid="mc-evidence-summary"
          className="rounded-lg border border-slate-300 bg-slate-50 px-4 py-2.5 text-xs text-slate-600 dark:border-slate-700 dark:bg-[#0B0F17] dark:text-slate-300"
        >
          <span className="font-semibold">Premissas do cenário:</span> {scenarioEvidence.label} ·
          registro <span className="font-mono">{scenarioEvidence.registryVersion}</span>
        </div>
        {contractValidation.ruleCaveats.length > 0 && (
          <div
            role="status"
            className="rounded-xl border border-dashed border-amber-500/50 bg-amber-500/5 px-4 py-3 text-xs text-amber-800 dark:border-amber-500/50 dark:text-amber-200"
          >
            <span className="font-semibold">Regras e premissas a confirmar:</span>{' '}
            {contractValidation.ruleCaveats.join(' · ')}
          </div>
        )}
      </div>
    );
  }

  // SVG Fan Chart Geometry
  const fanW = 720;
  const fanH = 250;
  const padX = 56;
  const padY = 22;
  const innerW = fanW - padX * 2;
  const innerH = fanH - padY * 2;

  const allY = [
    0,
    ...summary.samplePaths.flatMap((p) => p.points),
    ...summary.percentilesByDay.flatMap((d) => [d.p10, d.p50, d.p90]),
  ];
  const yMin = Math.min(...allY);
  const yMax = Math.max(100, ...allY);
  const ySpan = Math.max(1, yMax - yMin);
  const maxDay = Math.max(1, summary.percentilesByDay.length);

  const toX = (day: number) =>
    maxDay === 1 ? padX : padX + ((day - 1) / (maxDay - 1)) * innerW;
  const toY = (val: number) => padY + ((yMax - val) / ySpan) * innerH;
  const zeroY = toY(0);

  const buildCurve = (pts: number[]) =>
    pts.map((v, idx) => `${toX(idx + 1).toFixed(1)},${toY(v).toFixed(1)}`).join(' ');

  const p10Curve = summary.percentilesByDay
    .map((p) => `${toX(p.day).toFixed(1)},${toY(p.p10).toFixed(1)}`)
    .join(' ');
  const p50Curve = summary.percentilesByDay
    .map((p) => `${toX(p.day).toFixed(1)},${toY(p.p50).toFixed(1)}`)
    .join(' ');
  const p90Curve = summary.percentilesByDay
    .map((p) => `${toX(p.day).toFixed(1)},${toY(p.p90).toFixed(1)}`)
    .join(' ');

  const p10p90BandPath =
    summary.percentilesByDay.length > 1
      ? [
          `M ${summary.percentilesByDay
            .map((p) => `${toX(p.day).toFixed(1)} ${toY(p.p90).toFixed(1)}`)
            .join(' L ')}`,
          `L ${[...summary.percentilesByDay]
            .reverse()
            .map((p) => `${toX(p.day).toFixed(1)} ${toY(p.p10).toFixed(1)}`)
            .join(' L ')}`,
          'Z',
        ].join(' ')
      : '';

  const maxHistCount = Math.max(1, ...summary.histogram.map((b) => b.count));
  const kpi = buildMonteCarloKpiDisplay(summary);
  const isFirstPayout = summary.journeyMode === 'first_payout';
  const outcomeDenominator = isFirstPayout
    ? summary.payoutSuccessDenominator ?? summary.statSampleSize
    : summary.numRuns;
  const contractWarning = buildContractWarningDisplay(contractValidation.unverifiedWarnings);
  return (
    <div className="space-y-8">
      <div
        role="status"
        data-testid="mc-evidence-summary"
        className="rounded-lg border border-slate-300 bg-slate-50 px-4 py-2.5 text-xs leading-relaxed text-slate-600 dark:border-slate-700 dark:bg-[#0B0F17] dark:text-slate-300"
        title="R3 · proveniência dos insumos do cenário (registro + campos contratuais do firmante)"
      >
        <span className="font-semibold text-slate-700 dark:text-slate-200">Premissas do cenário:</span>{' '}
        {scenarioEvidence.label} · registro{' '}
        <span className="font-mono">{scenarioEvidence.registryVersion}</span> · matriz de
        evidências em <span className="font-mono">docs/audit/r3-scenario-evidence-matrix.md</span>
      </div>
      {firm.firmId === 'funding-pips' && (
        <div
          role="status"
          data-testid="mc-fundingpips-history"
          className="rounded-lg border border-slate-300 bg-slate-50 px-4 py-2.5 text-xs leading-relaxed text-slate-600 dark:border-slate-700 dark:bg-[#0B0F17] dark:text-slate-300"
        >
          <span className="font-semibold text-slate-700 dark:text-slate-200">
            FundingPips · Striking System / histórico do ciclo:
          </span>{' '}
          a Striking conta avisos por trade idea com perda ≥ 1% da conta Master — as simulações
          nunca inventam avisos a partir de perdas genéricas. Avisos são cumulativos por toda a
          vida da conta e nunca somem; sem declaração explícita, o On Demand fica bloqueado
          (ausente ≠ zero). Tabela do ciclo: escolhido a partir de 07/12/2026 →
          1º aviso corta o split pela metade, 2º deixa 20%, 3º encerra; escolhido antes →
          1º aviso só é registrado, 2º metade, 3º 20%, 4º encerra. O lucro de trade ideas
          avisadas é deduzido pela mesa (não modelado aqui). Sem máximo de recompensa publicado
          para Standard/Pro — tetos permanecem desconhecidos, nunca ilimitados.
          <div className="mt-2 flex flex-wrap items-center gap-3">
            <label className="flex items-center gap-1.5">
              <input
                type="checkbox"
                data-testid="mc-fp-history-declared"
                checked={fpHistoryDeclared}
                onChange={(event) => setFpHistoryDeclared(event.target.checked)}
              />
              Declaro o histórico da conta
            </label>
            <label className="flex items-center gap-1.5">
              Avisos Striking acumulados
              <input
                type="number"
                min={0}
                step={1}
                data-testid="mc-fp-strike-warnings"
                value={fpStrikeWarningsInput}
                onChange={(event) => setFpStrikeWarningsInput(event.target.value)}
                disabled={!fpHistoryDeclared}
                placeholder="não declarado"
                className="w-28 rounded border border-slate-300 bg-white px-1.5 py-0.5 dark:border-slate-600 dark:bg-slate-900"
              />
            </label>
            <label className="flex items-center gap-1.5">
              Melhor dia antes do ciclo (US$)
              <input
                type="number"
                min={0}
                step={1}
                data-testid="mc-fp-best-day-before"
                value={fpBestDayBeforeInput}
                onChange={(event) => setFpBestDayBeforeInput(event.target.value)}
                disabled={!fpHistoryDeclared}
                placeholder="não informado"
                className="w-32 rounded border border-slate-300 bg-white px-1.5 py-0.5 dark:border-slate-600 dark:bg-slate-900"
              />
            </label>
          </div>
          <p className="mt-1.5">
            {fpHistoryDeclared
              ? payoutCycleHistory?.strikeWarnings !== undefined
                ? `Avisos declarados: ${payoutCycleHistory.strikeWarnings} (vale para todas as simulações; nunca inferido).`
                : 'Marque a declaração e informe os avisos acumulados — vazio continua desconhecido e bloqueia o On Demand.'
              : 'Histórico não declarado: avisos desconhecidos (nunca presumidos zero); On Demand bloqueado.'}
          </p>
        </div>
      )}
      {contractWarning.show && (
        <div
          role="status"
          className="flex items-start gap-2.5 rounded-xl border border-dashed border-amber-500/50 bg-amber-500/5 px-4 py-3 text-xs text-amber-800 dark:text-amber-200"
        >
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
          <div>
            <span className="font-semibold">Regras e premissas a confirmar:</span>{' '}
            {contractWarning.message}
          </div>
        </div>
      )}
      {/* R6 §8 · análise CONDICIONAL + sensibilidade ao funded win rate */}
      <div
        role="status"
        data-testid="mc-conditional-banner"
        className="rounded-lg border border-slate-300 bg-slate-50 px-4 py-2.5 text-xs leading-relaxed text-slate-600 dark:border-slate-700 dark:bg-[#0B0F17] dark:text-slate-300"
      >
        <span className="font-semibold text-slate-700 dark:text-slate-200">
          Resultados CONDICIONAIS às premissas selecionadas:
        </span>{' '}
        fundedWinRate = {funded101Inputs.statisticalWinRatePct}% (ilustrativo, não calibrado · R4/R5) ·
        winRate eval = {winRatePct}% · R:R = {rewardToRisk} · custo execução = $
        {executionCostPerDayUsd}/dia (banda de cenário, não medição) · modo{' '}
        {summary.journeyMode === 'lifecycle' ? 'jornada completa' : 'até o 1º receipt reservado'}. Isto é análise
        de cenário condicional — <strong>não é previsão nem recomendação financeira</strong>.{' '}
        <button
          type="button"
          onClick={() => {
            if (!contractValidation.isCompleteForSimulation) return;
            const pts = [80, 85, 90, 92, 95, 99].map((pw) => {
              const s = runMonteCarloSimulation(firm, arbitrageInputs, hedgeFactor, {
                numRuns: Math.min(numRuns, 500),
                seed: parsedSeed !== undefined ? parsedSeed + (runNonce - 1) : undefined,
                sizingMode,
                winRatePct,
                rewardToRisk,
                intradayAdverseOffsetUsd,
                minDaysDivisor,
                baseRiskUsd: desiredRiskUsd,
                hedgeDuringFunded,
                funded101Enabled,
                fundedShortTargetUsd: funded101Inputs.shortTargetUsd,
                fundedWinRatePct: pw,
                fundedActiveDaysTarget: funded101Inputs.activeDaysTarget,
                fundedStopMaxUsd: funded101Inputs.remainingDrawdownUsd,
                protectDoubleLoss,
                requireHedgeCoverageForPayout,
                executionCostPerDayUsd,
                payoutCycleHistory,
              });
              return { p: pw, e: s.expectedNetUsd };
            });
            setSensitivityGrid(pts);
          }}
          className="ml-1 rounded-md border border-slate-300 px-2 py-0.5 text-[11px] font-semibold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
        >
          Grade de sensibilidade (p = 80…99)
        </button>
        {sensitivityGrid && (
          <span className="mt-1.5 block font-mono text-[11px]">
            {sensitivityGrid.map((pt) => (
              <span key={pt.p} className="mr-3">
                p={pt.p}% → E {formatUsd(pt.e, true)}
                {pt.p === 92 ? ' ◀ atual' : ''}
              </span>
            ))}
          </span>
        )}
      </div>

      {/* Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-50 sm:text-3xl text-balance">
            Simulação de Monte Carlo (Estresse Probabilístico)
          </h1>
          <p className="mt-1.5 max-w-3xl text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
            Executa{' '}
            <span className="font-mono font-semibold text-slate-800 dark:text-slate-200">
              {numRuns.toLocaleString('pt-BR')}
            </span>{' '}
            {isFirstPayout ? 'jornadas até o 1º receipt reservado' : 'jornadas completas aleatórias'} na mesa{' '}
            <span className="font-semibold">{firm.name} ({firm.model})</span>, aplicando exatamente
            as regras de drawdown ({firm.drawdownType}), consistência, hedge na corretora e transição
            pós-aprovação{funded101Enabled ? ' via Método 10:1' : ''}.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setRunNonce((n) => n + 1)}
            className="inline-flex h-10 items-center gap-2 rounded-lg bg-emerald-600 px-4 text-xs font-semibold text-white transition-colors hover:bg-emerald-500 active:scale-[0.99] whitespace-nowrap shrink-0"
          >
            <Dices className="h-4 w-4" />
            Gerar Nova Amostra ({numRuns.toLocaleString('pt-BR')}x)
          </button>

          <button
            type="button"
            onClick={() =>
              onConsultIntent(
                'A',
                `Audite esta simulação Monte Carlo (${summary.numRuns} rodadas) para a mesa ${firm.name} (${firm.model}): ${
                  summary.journeyMode === 'lifecycle'
                    ? `Resultado da Jornada completa — incondicional, fim por stop ou horizonte de ${summary.horizonDays}d (${kpi.statDisclosure}) ${kpi.expectedNet}; líquido médio AO 1º PAYOUT (estimativa distinta, só quem pagou): ${summary.avgNetAtFirstPayoutUsd !== null ? formatUsd(summary.avgNetAtFirstPayoutUsd, true) : '—'}; payouts por jornada: ${summary.avgPayoutsPerRun.toFixed(2)}; `
                    : `Média do líquido ATÉ o 1º receipt (paths válidos, com interim explícito; não é a jornada completa) (${kpi.statDisclosure}) ${kpi.expectedNet}; `
                }Taxa de paths com 1º receipt reservado ${kpi.payoutSuccessPct} (${kpi.payoutPopulationDisclosure}), Passam da Avaliação ${kpi.evalPassPct}, Mediana P50 ${kpi.medianNet}, P10 ${kpi.p10Net}, P90 ${kpi.p90Net}, Probabilidade de resultado < $0 sobre os paths válidos (inclui interim quando houver) de ${kpi.negativeOutcomePct} e positivas > $0 de ${kpi.positiveOutcomePct}. Precisão da média: ${kpi.uncertaintyDisclosure}. Distribuição: P25 ${kpi.p25Net} / P75 ${kpi.p75Net}. Capital Real P95 exigido na corretora de ${kpi.p95Outlay}. Proteção Anti-Loss Duplo: ${protectDoubleLoss ? 'ATIVA' : 'DESATIVADA'}. Funded 10:1: ${funded101Enabled ? `ATIVO (alvo ${formatUsd(funded101Inputs.shortTargetUsd)}, win ${funded101Inputs.statisticalWinRatePct}%)` : 'DESATIVADO'}. Avalie se a estratégia tem expectativa matemática positiva e onde estão os maiores riscos.`
              )
            }
            className="inline-flex h-10 items-center gap-2 rounded-lg border border-slate-300 bg-white px-4 text-xs font-semibold text-slate-800 transition-colors hover:bg-slate-50 dark:border-slate-700 dark:bg-[#111827] dark:text-slate-100 dark:hover:bg-slate-800 whitespace-nowrap shrink-0"
          >
            <MessageSquare className="h-3.5 w-3.5 text-emerald-500" />
            Auditar Monte Carlo com IA
          </button>
        </div>
      </div>

      {!contractValidation.isCompleteForSimulation && (
        <div
          role="alert"
          className="rounded-xl border border-amber-500/40 bg-amber-500/10 px-5 py-3 text-xs text-amber-800 dark:text-amber-200 flex items-start gap-2.5"
        >
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
          <div>
            <span className="font-semibold">Contrato incompleto para simulação estrita:</span>{' '}
            {contractValidation.missingCriticalFields.join(' · ')}.
          </div>
        </div>
      )}

      {/* R3.8 · confiabilidade: IC exato por probabilidade, n e método */}
      {statisticalReport ? <StatisticalReportPanel report={statisticalReport} /> : null}

      {/* 4-Column KPI Strip */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-[#111827]">
          <div className="text-xs text-slate-500 dark:text-slate-400">
            Taxa de paths com 1º Receipt Reservado
          </div>
          <div className="mt-1.5 font-mono text-2xl font-bold tabular-nums text-emerald-600 dark:text-emerald-400">
            {kpi.payoutSuccessPct}
          </div>
          <div className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            {kpi.payoutPopulationDisclosure}
          </div>
          <div className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Passam da Avaliação:{' '}
            <span className="font-mono font-medium text-slate-700 dark:text-slate-200">
              {kpi.evalPassPct}
            </span>{' '}
            · Stop: <span className="font-mono">{kpi.stopOutPct}</span>
          </div>
          <div
            data-testid="mc-probability-ci"
            className="mt-1 text-[10px] leading-snug font-mono text-sky-700 dark:text-sky-400"
            title="R3.8 · intervalo binomial exato (Clopper–Pearson) — incerteza amostral, não predição"
          >
            1º payout: {kpi.payoutSuccessCi}
            <br />
            Avaliação: {kpi.evalPassCi}
            <br />
            Stop: {kpi.stopOutCi}
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-[#111827]">
          <div className="text-xs text-slate-500 dark:text-slate-400">
            {kpi.expectedNetLabel}
          </div>
          <HedgeStatusTag firmId={firm.firmId} className="mt-1" />
          <div
            className={`mt-1.5 font-mono text-2xl font-bold tabular-nums ${
              kpi.expectedNetIsPositive
                ? 'text-emerald-600 dark:text-emerald-400'
                : 'text-amber-600 dark:text-amber-400'
            }`}
          >
            {kpi.expectedNet}
          </div>
          <div className="mt-1 text-[11px] leading-snug text-slate-500 dark:text-slate-400">
            {kpi.statDisclosure}
          </div>
          {/* R3.9 · a fronteira do horizonte é dita ao lado do número */}
          <div
            data-testid="mc-horizon-valuation"
            className="mt-1 text-[10px] leading-snug text-amber-700 dark:text-amber-400"
          >
            {kpi.horizonValuationDisclosure}
          </div>
          {/* R3.10 · o pico intradiário é premissa sintética: dito aqui, não escondido */}
          <div
            data-testid="mc-intraday-peak"
            className="mt-1 text-[10px] leading-snug text-fuchsia-700 dark:text-fuchsia-400"
            title="R3.10 · pico intradiário sintético × dado observado"
          >
            {kpi.intradayPeakDisclosure}
          </div>
          <div
            className="mt-1 text-[11px] leading-snug font-mono text-sky-700 dark:text-sky-400"
            data-testid="mc-uncertainty"
            title="R2/R3.5 · incerteza da média: IC95 Student-t sobre a população estatística exibida"
          >
            {kpi.uncertaintyDisclosure}
          </div>
          <div className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Mediana (P50):{' '}
            <span className="font-mono font-medium text-slate-700 dark:text-slate-200">
              {kpi.medianNet}
            </span>
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-[#111827]">
          <div className="text-xs text-slate-500 dark:text-slate-400">
            Intervalo P10 — P90 (Líquido)
          </div>
          <div className="mt-1.5 font-mono text-lg font-bold tabular-nums text-slate-900 dark:text-slate-50">
            {kpi.p10Net}{' '}
            <span className="text-slate-400 font-normal">a</span>{' '}
            {kpi.p90Net}
          </div>
          <div className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            P25 — P75 (meio da distribuição):{' '}
            <span className="font-mono font-medium text-slate-700 dark:text-slate-200">
              {kpi.p25Net} a {kpi.p75Net}
            </span>
          </div>
          <div className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Saídas negativas (&lt;$0 · todos os runs válidos):{' '}
            <span
              className={`font-mono font-medium ${
                kpi.negativeOutcomeIsLow
                  ? 'text-emerald-600 dark:text-emerald-400'
                  : 'text-amber-600 dark:text-amber-400'
              }`}
            >
              {kpi.negativeOutcomePct}
            </span>{' '}
            · positivas (&gt;$0):{' '}
            <span className="font-mono font-medium text-emerald-600 dark:text-emerald-400">
              {kpi.positiveOutcomePct}
            </span>
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-[#111827]">
          <div className="text-xs text-slate-500 dark:text-slate-400">
            Desembolso Real P95 (Taxa + Corretora)
          </div>
          <HedgeStatusTag firmId={firm.firmId} className="mt-1" />
          <div className="mt-1.5 font-mono text-2xl font-bold tabular-nums text-slate-900 dark:text-slate-50">
            {kpi.p95Outlay}
          </div>
          <div className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Médio:{' '}
            <span className="font-mono">{kpi.avgOutlay}</span> ·{' '}
            <span className="font-mono">{kpi.avgDays}</span> duração
          </div>
        </div>
      </div>

      <PayoutCashPanel figures={payoutCashFromMonteCarlo(summary)} />

      {/* Main Grid: Parameters (4 cols) + Visual Analytics (8 cols) */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 items-start">
        {/* Left: Simulation Controls */}
        <div className="lg:col-span-4 space-y-6">
          <div className="rounded-xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-[#111827] space-y-5">
            <div>
              <h2 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
                Parâmetros Estocásticos
              </h2>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                Qualquer ajuste recalcula imediatamente toda a distribuição probabilística.
              </p>
            </div>

            {/* Number of runs */}
            <div>
              <span className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                Quantidade de Jornadas (N)
              </span>
              <div className="mt-1.5 grid grid-cols-4 gap-1.5">
                {RUN_COUNTS.map((count) => {
                  const active = numRuns === count;
                  return (
                    <button
                      key={count}
                      type="button"
                      onClick={() => setNumRuns(count)}
                      className={`h-9 rounded-lg border font-mono text-xs font-semibold transition-colors ${
                        active
                          ? 'border-emerald-500 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                          : 'border-slate-200 bg-slate-50 text-slate-600 hover:border-slate-300 dark:border-slate-800 dark:bg-[#0B0F17] dark:text-slate-400'
                      }`}
                    >
                      {count.toLocaleString('pt-BR')}
                    </button>
                  );
                })}
              </div>
              <div className="mt-3 flex items-center justify-between gap-2">
                <label
                  htmlFor="mc-seed-input"
                  className="text-[11px] text-slate-500 dark:text-slate-400"
                >
                  Seed PRNG (reprodutibilidade)
                </label>
                <div className="flex items-center gap-2">
                  <input
                    id="mc-seed-input"
                    type="number"
                    value={seedInput}
                    onChange={(e) => {
                      setSeedInput(e.target.value);
                      setRunNonce(1);
                    }}
                    placeholder="Aleatória"
                    className="h-8 w-28 rounded-md border border-slate-300 bg-slate-50 px-2 font-mono text-xs text-slate-900 focus:border-emerald-500 focus:outline-none dark:border-slate-700 dark:bg-[#0B0F17] dark:text-slate-100"
                  />
                  <span className="font-mono text-[10px] text-slate-400">
                    #{summary.seedUsed}
                  </span>
                </div>
              </div>
            </div>

            {/* Stage 1: Evaluation Rules */}
            <div className="border-t border-slate-200 pt-4 dark:border-slate-800 space-y-3">
              <span className="block text-xs font-semibold text-slate-800 dark:text-slate-200">
                Etapa 1 · Avaliação (Fase 1 / 2)
              </span>

              <div className="grid grid-cols-2 gap-1.5">
                {(
                  [
                    { id: 'dd_max_meta_dias', label: 'DD Máx + Meta ÷ Dias' },
                    { id: 'dd_max_rr', label: 'DD Máx + R:R (0.75)' },
                    { id: 'meta_dias_rr', label: 'Meta ÷ Dias + R:R' },
                    { id: 'fixed_risk', label: 'Risco Fixo ($)' },
                  ] as const
                ).map((mode) => {
                  const active = sizingMode === mode.id;
                  return (
                    <button
                      key={mode.id}
                      type="button"
                      onClick={() => setSizingMode(mode.id)}
                      className={`rounded-md border px-2.5 py-1.5 text-left text-[11px] font-medium transition-colors whitespace-nowrap truncate ${
                        active
                          ? 'border-emerald-500 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                          : 'border-slate-200 bg-slate-50 text-slate-600 hover:border-slate-300 dark:border-slate-800 dark:bg-[#0B0F17] dark:text-slate-400'
                      }`}
                    >
                      {mode.label}
                    </button>
                  );
                })}
              </div>

              <p className="mb-2 text-[11px] leading-relaxed text-slate-500 dark:text-slate-400">
                <span className="font-semibold text-slate-600 dark:text-slate-300">
                  Parâmetros estilizados:
                </span>{' '}
                Win Rate 58% (eval), 92% (funded, quando o Funded 10:1 está desligado) e
                Risco/Retorno 0,75 são padrões heurísticos de conveniência — não
                verificados em dados do firmante. Ajuste-os à sua estratégia antes de
                confiar nos resultados (Q-10).
              </p>

              <div className="grid grid-cols-3 gap-2.5">
                <div>
                  <label
                    htmlFor="mc-win-rate"
                    className="block text-[11px] text-slate-500 dark:text-slate-400"
                  >
                    Win Rate (% · padrão 58)
                  </label>
                  <input
                    id="mc-win-rate"
                    type="number"
                    min={10}
                    max={95}
                    step={2}
                    value={numericInputValue(winRatePct)}
                    onChange={(e) => setWinRatePct(parseNumericInput(e.target.value))}
                    className="mt-1 h-9 w-full rounded-lg border border-slate-300 bg-slate-50 px-2 font-mono text-xs text-slate-900 focus:border-emerald-500 focus:outline-none dark:border-slate-700 dark:bg-[#0B0F17] dark:text-slate-100"
                  />
                </div>
                <div>
                  <label
                    htmlFor="mc-rr"
                    className="block text-[11px] text-slate-500 dark:text-slate-400"
                  >
                    Risco/Retorno (padrão 0,75)
                  </label>
                  <input
                    id="mc-rr"
                    type="number"
                    min={0.1}
                    max={5}
                    step={0.05}
                    value={numericInputValue(rewardToRisk)}
                    onChange={(e) => setRewardToRisk(parseNumericInput(e.target.value))}
                    className="mt-1 h-9 w-full rounded-lg border border-slate-300 bg-slate-50 px-2 font-mono text-xs text-slate-900 focus:border-emerald-500 focus:outline-none dark:border-slate-700 dark:bg-[#0B0F17] dark:text-slate-100"
                  />
                </div>
                <div>
                  <label
                    htmlFor="mc-days-divisor"
                    className="block text-[11px] text-slate-500 dark:text-slate-400"
                  >
                    Dias p/ TP
                  </label>
                  <input
                    id="mc-days-divisor"
                    type="number"
                    min={1}
                    max={30}
                    step={1}
                    value={numericInputValue(minDaysDivisor)}
                    onChange={(e) => setMinDaysDivisor(parseNumericInput(e.target.value))}
                    className="mt-1 h-9 w-full rounded-lg border border-slate-300 bg-slate-50 px-2 font-mono text-xs text-slate-900 focus:border-emerald-500 focus:outline-none dark:border-slate-700 dark:bg-[#0B0F17] dark:text-slate-100"
                  />
                </div>
                <div>
                  <label
                    htmlFor="mc-adverse-offset"
                    className="block text-[11px] text-slate-500 dark:text-slate-400"
                  >
                    Excursão Adversa (−USD)
                  </label>
                  <input
                    id="mc-adverse-offset"
                    type="number"
                    min={0}
                    step={50}
                    value={numericInputValue(intradayAdverseOffsetUsd)}
                    onChange={(e) => setIntradayAdverseOffsetUsd(parseNumericInput(e.target.value))}
                    className="mt-1 h-9 w-full rounded-lg border border-slate-300 bg-slate-50 px-2 font-mono text-xs text-slate-900 focus:border-emerald-500 focus:outline-none dark:border-slate-700 dark:bg-[#0B0F17] dark:text-slate-100"
                  />
                </div>
              </div>
            </div>

            {/* Stage 2: Funded 10:1 & Anti-Double-Loss */}
            <div className="rounded-lg border border-slate-200 bg-slate-50 p-3.5 space-y-3 dark:border-slate-800 dark:bg-[#0B0F17]">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <div className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                    Etapa 2 · Funded 10:1 Automático
                  </div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400">
                    Assume após passar na avaliação
                  </div>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={funded101Enabled}
                  aria-label="Ativar Método 10:1 na fase Funded"
                  onClick={onToggleFunded101}
                  className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors ${
                    funded101Enabled ? 'bg-emerald-600' : 'bg-slate-300 dark:bg-slate-700'
                  }`}
                >
                  <span
                    className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform ${
                      funded101Enabled ? 'translate-x-6' : 'translate-x-1'
                    }`}
                  />
                </button>
              </div>

              {funded101Enabled && (
                <div className="grid grid-cols-2 gap-2 pt-2 border-t border-slate-200 dark:border-slate-800">
                  <div>
                    <label
                      htmlFor="mc-101-target"
                      className="block text-[10px] text-slate-500 dark:text-slate-400"
                    >
                      TP Prop Firm ($)
                    </label>
                    <input
                      id="mc-101-target"
                      type="number"
                      min={50}
                      max={1000}
                      step={25}
                      value={numericInputValue(funded101Inputs.shortTargetUsd)}
                      onChange={(e) =>
                        onChangeFunded101({
                          ...funded101Inputs,
                          shortTargetUsd: parseNumericInput(e.target.value),
                        })
                      }
                      className="mt-1 h-8 w-full rounded border border-slate-300 bg-white px-2 font-mono text-xs text-slate-900 focus:border-emerald-500 focus:outline-none dark:border-slate-700 dark:bg-[#111827] dark:text-slate-100"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="mc-101-sl"
                      className="block text-[10px] text-slate-500 dark:text-slate-400"
                    >
                      SL Prop Firm (1:10) ($)
                    </label>
                    <input
                      id="mc-101-sl"
                      type="number"
                      min={100}
                      step={100}
                      value={numericInputValue(funded101Inputs.remainingDrawdownUsd)}
                      onChange={(e) =>
                        onChangeFunded101({
                          ...funded101Inputs,
                          remainingDrawdownUsd: parseNumericInput(e.target.value),
                        })
                      }
                      className="mt-1 h-8 w-full rounded border border-slate-300 bg-white px-2 font-mono text-xs text-slate-900 focus:border-emerald-500 focus:outline-none dark:border-slate-700 dark:bg-[#111827] dark:text-slate-100"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="mc-101-win"
                      className="block text-[10px] text-slate-500 dark:text-slate-400"
                    >
                      Win Funded (%)
                    </label>
                    <input
                      id="mc-101-win"
                      type="number"
                      min={50}
                      max={99}
                      step={1}
                      value={numericInputValue(funded101Inputs.statisticalWinRatePct)}
                      onChange={(e) =>
                        onChangeFunded101({
                          ...funded101Inputs,
                          statisticalWinRatePct: parseNumericInput(e.target.value),
                        })
                      }
                      className="mt-1 h-8 w-full rounded border border-slate-300 bg-white px-2 font-mono text-xs text-slate-900 focus:border-emerald-500 focus:outline-none dark:border-slate-700 dark:bg-[#111827] dark:text-slate-100"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="mc-101-days"
                      className="block text-[10px] text-slate-500 dark:text-slate-400"
                    >
                      Dias Ativos
                    </label>
                    <input
                      id="mc-101-days"
                      type="number"
                      min={1}
                      max={30}
                      step={1}
                      value={numericInputValue(funded101Inputs.activeDaysTarget)}
                      onChange={(e) =>
                        onChangeFunded101({
                          ...funded101Inputs,
                          activeDaysTarget: parseNumericInput(e.target.value),
                        })
                      }
                      className="mt-1 h-8 w-full rounded border border-slate-300 bg-white px-2 font-mono text-xs text-slate-900 focus:border-emerald-500 focus:outline-none dark:border-slate-700 dark:bg-[#111827] dark:text-slate-100"
                    />
                    <span className="mt-1 block text-[10px] text-slate-500 dark:text-slate-400">
                      Piso contratual: {getFundedContractMinDays(firm)}d · Efetivo:{' '}
                      {Math.max(getFundedContractMinDays(firm), funded101Inputs.activeDaysTarget)}d
                    </span>
                  </div>
                </div>
              )}

              <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-200 dark:border-slate-800">
                <span className="text-[11px] text-slate-600 dark:text-slate-300">
                  Seguro Hedge na Funded
                </span>
                <button
                  type="button"
                  role="switch"
                  aria-checked={hedgeDuringFunded}
                  aria-label="Ativar hedge na fase Funded"
                  onClick={onToggleHedgeDuringFunded}
                  className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors ${
                    hedgeDuringFunded ? 'bg-emerald-600' : 'bg-slate-300 dark:bg-slate-700'
                  }`}
                >
                  <span
                    className={`inline-block h-3.5 w-3.5 transform rounded-full bg-white transition-transform ${
                      hedgeDuringFunded ? 'translate-x-4.5' : 'translate-x-1'
                    }`}
                  />
                </button>
              </div>

              <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-200 dark:border-slate-800">
                <div>
                  <span className="block text-[11px] font-medium text-slate-700 dark:text-slate-200">
                    Proteção Anti-Loss Duplo (F Dinâmico)
                  </span>
                  <span className="block text-[10px] text-slate-500 dark:text-slate-400">
                    Zera risco de prejuízo simultâneo na mesa e corretora
                  </span>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={protectDoubleLoss}
                  aria-label="Ativar proteção anti-loss duplo"
                  onClick={onToggleProtectDoubleLoss}
                  className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors ${
                    protectDoubleLoss ? 'bg-emerald-600' : 'bg-slate-300 dark:bg-slate-700'
                  }`}
                >
                  <span
                    className={`inline-block h-3.5 w-3.5 transform rounded-full bg-white transition-transform ${
                      protectDoubleLoss ? 'translate-x-4.5' : 'translate-x-1'
                    }`}
                  />
                </button>
              </div>

              <div className="pt-2 border-t border-slate-200 dark:border-slate-800">
                <label
                  htmlFor="mc-exec-cost"
                  className="block text-[11px] font-medium text-slate-700 dark:text-slate-200"
                >
                  Custo de Execução do Hedge (por dia ativo)
                </label>
                <select
                  id="mc-exec-cost"
                  value={numericInputValue(executionCostPerDayUsd)}
                  onChange={(e) => onChangeExecutionCost?.(parseNumericInput(e.target.value))}
                  className="mt-1 w-full rounded-md border border-slate-300 bg-white px-2 py-1.5 text-xs text-slate-700 dark:border-slate-700 dark:bg-[#0B0F17] dark:text-slate-200"
                >
                  <option value={0}>0 — Idealizado (sem custos, padrão)</option>
                  <option value={2}>2 — Banda MNQ (1 RT taxas + 1 tick/lado)</option>
                  <option value={15}>15 — Banda NQ (1 RT + 1 tick/lado)</option>
                  <option value={30}>30 — Stress NQ (2 RT + slippage)</option>
                </select>
                <span className="mt-1 block text-[10px] text-slate-500 dark:text-slate-400">
                  Bandas explícitas derivadas de faixas publicadas de custos de futuros
                  (2026) — cenários, não medições do nosso hedge.
                </span>
              </div>

              <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-200 dark:border-slate-800">
                <div>
                  <span className="block text-[11px] font-medium text-slate-700 dark:text-slate-200">
                    Continuar Ciclos até Ficar Positivo
                  </span>
                  <span className="block text-[10px] text-slate-500 dark:text-slate-400">
                    Executa saques intermediários e segue na Funded até consolidado &gt; $0
                  </span>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={requireHedgeCoverageForPayout}
                  aria-label="Continuar ciclos de saque na Funded até o saldo consolidado ficar positivo"
                  onClick={onToggleRequireHedgeCoverageForPayout}
                  className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors ${
                    requireHedgeCoverageForPayout
                      ? 'bg-emerald-600'
                      : 'bg-slate-300 dark:bg-slate-700'
                  }`}
                >
                  <span
                    className={`inline-block h-3.5 w-3.5 transform rounded-full bg-white transition-transform ${
                      requireHedgeCoverageForPayout ? 'translate-x-4.5' : 'translate-x-1'
                    }`}
                  />
                </button>
              </div>

              {requireHedgeCoverageForPayout && hedgeDuringFunded && (
                <div className="rounded-lg border border-sky-500/30 bg-sky-500/10 px-2.5 py-2 text-[10px] text-sky-900 dark:text-sky-200">
                  <strong>Multi-ciclos ativo:</strong> cada saque intermediário na Funded abate o
                  custo acumulado do hedge e reduz o fator <strong>F</strong> no ciclo seguinte até
                  o consolidado ficar positivo (&gt; $0).
                </div>
              )}
            </div>

            <div className="rounded-lg border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-[11px] text-slate-600 dark:border-slate-800 dark:bg-[#0B0F17] dark:text-slate-400 flex items-center justify-between">
              <span>Fator Base (F):</span>
              <span className="font-mono font-semibold text-slate-900 dark:text-slate-100">
                {formatFactor(hedgeFactor)}x
              </span>
            </div>
          </div>
        </div>

        {/* Right: Fan Chart + Histogram + Outcome Breakdown */}
        <div className="lg:col-span-8 space-y-6">
          {/* Fan Chart */}
          <div className="rounded-xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-[#111827]">
            <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <h2 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-2">
                  <TrendingUp className="h-4 w-4 text-emerald-500" />
                  Cone de Patrimônio Líquido (P10 / Mediana P50 / P90)
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Evolução diária do caixa consolidado (Mesa + Corretora − Taxa) em{' '}
                  {summary.samplePaths.length} trajetórias representativas.
                </p>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  Percentis diários (P10/P50/P90) · {kpi.statDisclosure}
                </p>
                <HedgeStatusTag firmId={firm.firmId} className="mt-1" />
              </div>

              <div className="flex flex-wrap items-center gap-3 text-[11px]">
                <span className="inline-flex items-center gap-1.5 text-emerald-600 dark:text-emerald-400">
                  <span className="h-2 w-3 rounded-sm bg-emerald-500" />
                  P90
                </span>
                <span className="inline-flex items-center gap-1.5 text-slate-700 dark:text-slate-200">
                  <span className="h-2 w-3 rounded-sm bg-sky-500" />
                  Mediana (P50)
                </span>
                <span className="inline-flex items-center gap-1.5 text-amber-600 dark:text-amber-400">
                  <span className="h-2 w-3 rounded-sm bg-amber-500" />
                  P10
                </span>
              </div>
            </div>

            <div className="mt-4 overflow-x-auto">
              <svg
                viewBox={`0 0 ${fanW} ${fanH}`}
                className="w-full min-w-[540px]"
                role="img"
                aria-label="Gráfico de cone Monte Carlo com percentis P10, P50 e P90"
              >
                {/* Horizontal Reference Lines */}
                {[yMax, (yMax + yMin) / 2, yMin].map((val, idx) => (
                  <g key={idx}>
                    <line
                      x1={padX}
                      x2={fanW - padX}
                      y1={toY(val)}
                      y2={toY(val)}
                      className="stroke-slate-200 dark:stroke-slate-800"
                      strokeWidth={1}
                    />
                    <text
                      x={padX - 6}
                      y={toY(val) + 3}
                      textAnchor="end"
                      className="fill-slate-400 font-mono text-[10px]"
                    >
                      {val >= 0 ? `+$${Math.round(val)}` : `-$${Math.round(Math.abs(val))}`}
                    </text>
                  </g>
                ))}

                {/* Zero Baseline */}
                {zeroY >= padY && zeroY <= fanH - padY && (
                  <line
                    x1={padX}
                    x2={fanW - padX}
                    y1={zeroY}
                    y2={zeroY}
                    stroke="#64748b"
                    strokeDasharray="4 4"
                    strokeWidth={1.2}
                  />
                )}

                {/* Shaded P10-P90 Fan */}
                {p10p90BandPath && (
                  <path
                    d={p10p90BandPath}
                    fill="#10b981"
                    fillOpacity={0.09}
                  />
                )}

                {/* Sample trajectories */}
                {summary.samplePaths.map((path) => (
                  <polyline
                    key={path.id}
                    fill="none"
                    stroke={
                      path.outcome === 'Aprovado para Saque'
                        ? '#10b981'
                        : path.outcome === 'Reprovado (Stop)'
                        ? '#f59e0b'
                        : '#94a3b8'
                    }
                    strokeOpacity={0.28}
                    strokeWidth={1.2}
                    points={buildCurve(path.points)}
                  />
                ))}

                {/* Percentile Lines */}
                <polyline
                  fill="none"
                  stroke="#f59e0b"
                  strokeWidth={2}
                  strokeDasharray="4 3"
                  points={p10Curve}
                />
                <polyline
                  fill="none"
                  stroke="#0ea5e9"
                  strokeWidth={2.5}
                  points={p50Curve}
                />
                <polyline
                  fill="none"
                  stroke="#10b981"
                  strokeWidth={2.2}
                  points={p90Curve}
                />

                {/* Day axis labels */}
                {[1, Math.ceil(maxDay / 2), maxDay].map((dayVal, idx) => (
                  <text
                    key={idx}
                    x={toX(dayVal)}
                    y={fanH - 4}
                    textAnchor="middle"
                    className="fill-slate-400 font-mono text-[10px]"
                  >
                    D{dayVal}
                  </text>
                ))}
              </svg>
            </div>
          </div>

          {/* Histogram Distribution */}
          <div className="rounded-xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-[#111827]">
            <div className="flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <h2 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-2">
                  <Activity className="h-4 w-4 text-sky-500" />
                  Distribuição dos Resultados Finais ($ USD)
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Mínimo observado:{' '}
                  <span className="font-mono font-semibold text-slate-700 dark:text-slate-200">
                    {formatUsd(summary.minNetUsd, true)}
                  </span>{' '}
                  · Máximo observado:{' '}
                  <span className="font-mono font-semibold text-emerald-600 dark:text-emerald-400">
                    {formatUsd(summary.maxNetUsd, true)}
                  </span>
                </p>
              </div>
              {hoveredBinIndex !== null && summary.histogram[hoveredBinIndex] && (
                <div className="font-mono text-xs text-slate-700 dark:text-slate-200">
                  Faixa {formatUsd(summary.histogram[hoveredBinIndex].minUsd, true)} a{' '}
                  {formatUsd(summary.histogram[hoveredBinIndex].maxUsd, true)}:{' '}
                  <strong>{summary.histogram[hoveredBinIndex].count}</strong> (
                  {summary.histogram[hoveredBinIndex].pct.toFixed(1)}%)
                </div>
              )}
            </div>

            <div className="mt-5 grid grid-cols-9 gap-2 items-end h-40">
              {summary.histogram.map((bin, idx) => {
                const barHeightPct = Math.max(4, (bin.count / maxHistCount) * 100);
                const mid = (bin.minUsd + bin.maxUsd) / 2;
                const isPositive = mid >= 0;
                return (
                  <div
                    key={idx}
                    onMouseEnter={() => setHoveredBinIndex(idx)}
                    onMouseLeave={() => setHoveredBinIndex(null)}
                    className="flex h-full flex-col items-center justify-end gap-1.5 group cursor-default"
                  >
                    <span className="font-mono text-[10px] text-slate-500 dark:text-slate-400">
                      {bin.pct >= 1 ? `${bin.pct.toFixed(0)}%` : bin.count > 0 ? '<1%' : '0%'}
                    </span>
                    <div className="w-full flex-1 flex items-end">
                      <div
                        style={{ height: `${barHeightPct}%` }}
                        className={`w-full rounded-t-md transition-opacity ${
                          isPositive
                            ? 'bg-emerald-500/80 group-hover:bg-emerald-500'
                            : 'bg-amber-500/80 group-hover:bg-amber-500'
                        }`}
                      />
                    </div>
                    <span className="font-mono text-[10px] text-slate-500 dark:text-slate-400 truncate max-w-full">
                      {bin.label}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Outcome Breakdown Table */}
          <div className="rounded-xl border border-slate-200 bg-white overflow-hidden dark:border-slate-800 dark:bg-[#111827]">
            <div className="border-b border-slate-200 px-6 py-4 dark:border-slate-800 flex items-center justify-between">
              <h2 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-2">
                <ShieldCheck className="h-4 w-4 text-emerald-500" />
                Detalhamento por Desfecho ({summary.numRuns.toLocaleString('pt-BR')} Simulações)
              </h2>
              <span className="text-xs text-slate-500 dark:text-slate-400">
                Anti-Loss Duplo:{' '}
                <strong className={protectDoubleLoss ? 'text-emerald-600 dark:text-emerald-400' : 'text-amber-600 dark:text-amber-400'}>
                  {protectDoubleLoss ? 'Ativo' : 'Desativado'}
                </strong>
              </span>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 text-slate-500 dark:bg-[#0B0F17] dark:text-slate-400">
                  <tr>
                    <th className="px-6 py-3 font-medium">Desfecho</th>
                    <th className="px-4 py-3 font-medium text-right">Jornadas</th>
                    <th className="px-4 py-3 font-medium text-right">Probabilidade</th>
                    <th className="px-6 py-3 font-medium text-right">Resultado Médio / Leitura</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                  <tr>
                    <td className="px-6 py-3.5 font-semibold text-emerald-600 dark:text-emerald-400">
                      {summary.journeyMode === 'lifecycle'
                        ? '1º Receipt · Líquido acumulado (Cenário B)'
                        : '1º Receipt Reservado (evidência de sucesso)'}
                    </td>
                    <td className="px-4 py-3.5 text-right font-mono tabular-nums text-slate-700 dark:text-slate-200">
                      {summary.payoutCount.toLocaleString('pt-BR')}
                    </td>
                    <td className="px-4 py-3.5 text-right font-mono tabular-nums font-semibold text-emerald-600 dark:text-emerald-400">
                      {kpi.payoutSuccessPct}
                    </td>
                    <td className="px-6 py-3.5 text-right font-mono tabular-nums text-slate-700 dark:text-slate-200">
                      {summary.payoutCount > 0 ? formatUsd(summary.avgPayoutNetUsd, true) : '—'}
                    </td>
                  </tr>

                  {summary.journeyMode === 'lifecycle' && (
                    <tr>
                      <td className="px-6 py-3.5 font-semibold text-emerald-600 dark:text-emerald-400">
                        Payouts líquidos com receipt (por jornada)
                      </td>
                      <td className="px-4 py-3.5 text-right font-mono tabular-nums text-slate-700 dark:text-slate-200">
                        {summary.avgPayoutsPerRun.toFixed(2)} / jornada
                      </td>
                      <td className="px-4 py-3.5 text-right font-mono tabular-nums text-slate-600 dark:text-slate-300">
                        —
                      </td>
                      <td className="px-6 py-3.5 text-right font-mono tabular-nums text-slate-700 dark:text-slate-200">
                        {summary.payoutCount > 0
                          ? formatUsd(summary.avgAssumedPaidNetPayoutUsd / Math.max(1, summary.avgPayoutsPerRun), true)
                          : '—'}
                      </td>
                    </tr>
                  )}

                  {summary.journeyMode === 'lifecycle' && (
                    <tr>
                      <td className="px-6 py-3.5 font-semibold text-sky-700 dark:text-sky-400">
                        Jornada Concluída (horizonte · sem stop)
                      </td>
                      <td className="px-4 py-3.5 text-right font-mono tabular-nums text-slate-700 dark:text-slate-200">
                        {summary.completedAtHorizonCount.toLocaleString('pt-BR')}
                      </td>
                      <td className="px-4 py-3.5 text-right font-mono tabular-nums text-sky-700 dark:text-sky-400">
                        {((summary.completedAtHorizonCount / Math.max(1, outcomeDenominator)) * 100).toFixed(1)}%
                      </td>
                      <td className="px-6 py-3.5 text-right text-slate-500 dark:text-slate-400">
                        fim por horizonte de {summary.horizonDays}d (censura tratada como desfecho)
                      </td>
                    </tr>
                  )}

                  <tr>
                    <td className="px-6 py-3.5 font-semibold text-slate-800 dark:text-slate-200">
                      Stop na Avaliação (Fase 1 / 2 · Cenário A)
                    </td>
                    <td className="px-4 py-3.5 text-right font-mono tabular-nums text-slate-700 dark:text-slate-200">
                      {summary.stopInEvalCount.toLocaleString('pt-BR')}
                    </td>
                    <td className="px-4 py-3.5 text-right font-mono tabular-nums text-slate-600 dark:text-slate-300">
                      {((summary.stopInEvalCount / Math.max(1, outcomeDenominator)) * 100).toFixed(1)}%
                    </td>
                    <td className="px-6 py-3.5 text-right font-mono tabular-nums text-slate-600 dark:text-slate-300">
                      {summary.stopInEvalCount + summary.stopInFundedCount > 0
                        ? formatUsd(summary.avgStopNetUsd, true)
                        : '—'}
                    </td>
                  </tr>

                  <tr>
                    <td className="px-6 py-3.5 font-semibold text-amber-600 dark:text-amber-400">
                      Stop na Conta Funded (Cisne Negro)
                      {summary.closedByPayoutCount > 0 && (
                        <span className="block text-xs font-normal text-slate-500 dark:text-slate-400">
                          {summary.closedByPayoutCount.toLocaleString('pt-BR')} de{' '}
                          {summary.stopInFundedCount.toLocaleString('pt-BR')} porque o próprio saque levou a conta ao piso
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-3.5 text-right font-mono tabular-nums text-slate-700 dark:text-slate-200">
                      {summary.stopInFundedCount.toLocaleString('pt-BR')}
                    </td>
                    <td className="px-4 py-3.5 text-right font-mono tabular-nums text-amber-600 dark:text-amber-400">
                      {((summary.stopInFundedCount / Math.max(1, outcomeDenominator)) * 100).toFixed(1)}%
                    </td>
                    <td className="px-6 py-3.5 text-right text-slate-500 dark:text-slate-400">
                      {protectDoubleLoss
                        ? 'Coberto por F dinâmico'
                        : hedgeDuringFunded
                        ? 'Risco de Trailing/Split sem ajuste F'
                        : 'Sem hedge na Funded'}
                    </td>
                  </tr>

                  {summary.incompleteCount > 0 && (
                    <tr>
                      <td className="px-6 py-3.5 font-medium text-slate-500 dark:text-slate-400">
                        {isFirstPayout ? 'Em Andamento (interim)' : 'Em Andamento (censurados)'}
                      </td>
                      <td className="px-4 py-3.5 text-right font-mono tabular-nums text-slate-500 dark:text-slate-400">
                        {summary.incompleteCount.toLocaleString('pt-BR')}
                      </td>
                      <td className="px-4 py-3.5 text-right font-mono tabular-nums text-slate-500 dark:text-slate-400">
                        {((summary.incompleteCount / Math.max(1, outcomeDenominator)) * 100).toFixed(1)}%
                      </td>
                      <td className="px-6 py-3.5 text-right text-slate-500 dark:text-slate-400">
                        {isFirstPayout
                          ? 'Incluídos na média/percentis com líquido interim (R3.5)'
                          : 'Excluídos de médias/percentis (B-14 lifecycle)'}
                      </td>
                    </tr>
                  )}

                  {kpi.invalidPathCount > 0 && (
                    <tr>
                      <td className="px-6 py-3.5 font-medium text-amber-600 dark:text-amber-400">
                        Inválidos, ausentes ou excedentes
                      </td>
                      <td className="px-4 py-3.5 text-right font-mono tabular-nums text-amber-600 dark:text-amber-400">
                        {kpi.invalidPathCount.toLocaleString('pt-BR')}
                      </td>
                      <td className="px-4 py-3.5 text-right font-mono tabular-nums text-amber-600 dark:text-amber-400">
                        —
                      </td>
                      <td className="px-6 py-3.5 text-right text-slate-500 dark:text-slate-400">
                        Fora da população válida; nunca convertido em zero
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-2">
                {kpi.payoutPopulationDisclosure}. {isFirstPayout
                  ? 'Receipt, stop e interim podem coexistir no mesmo path; os eventos não formam uma partição mutuamente exclusiva.'
                  : 'Lifecycle preserva a política B-14 de distribuições terminais.'}
              </p>
              {summary.incompleteCount > 0 && (
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-2">
                  {isFirstPayout
                    ? 'Paths incompletos entram nas médias, percentis, histograma e curva diária com o líquido interim; sem receipt não contam como sucesso.'
                    : 'Runs censurados (sem estado terminal no limite de dias): contam nos totais, mas ficam fora das distribuições terminais (B-14 lifecycle).'}
                </p>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
