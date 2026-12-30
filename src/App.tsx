import { useCallback, useEffect, useMemo, useState } from 'react';
import { AiConsultantDrawer } from './components/AiConsultantDrawer';
import { ArbitrageModule } from './components/ArbitrageModule';
import { CapitalBonusModule } from './components/CapitalBonusModule';
import { ContextToolbar } from './components/ContextToolbar';
import { DailySimulationModule } from './components/DailySimulationModule';
import { validationErrorMessage } from './components/input';
import { getCurrentMonteCarloEvidence } from './components/monteCarloHistory';
import { Header } from './components/Header';
import { MonteCarloModule } from './components/MonteCarloModule';
import {
  PortfolioQuantModule,
  type PortfolioQuantSummarySnapshot,
} from './components/PortfolioQuantModule';
import { PropFirmsModule } from './components/PropFirmsModule';
import { TradeSizingModule } from './components/TradeSizingModule';
import { DatasetModule } from './components/DatasetModule';
import { HistoryModule } from './components/HistoryModule';
import { BASE_CATALOG, getDefaultPreset } from './data/catalogBase';
import { getFirmPolicyAlert, getHedgingAssessment } from './data/firmPolicies';
import { rateFirm } from './data/firmRatings';
import { buildScenarioEvidence } from './utils/quant/provenance';
import {
  captureSavedEvidence,
  restoreSavedSimulations,
  ENGINE_VERSION,
  joinRuleCaveats,
} from './utils/quant/savedScenarioEvidence';
import {
  APP_VERSION,
  compactDailySteps,
  dailyRunSourceFromKind,
  historyConfigHash,
  LOCAL_PAPER_EXECUTION,
  newHistoryId,
  safeAppendHistoryRecord,
} from './utils/history';
import { PAYOUT_CASH_DISCLOSURE, payoutCashFromDaily, payoutCashFromMonteCarlo } from './utils/payoutCash';
import {
  ArbitrageInputs,
  CapitalBonusInputs,
  ConsultIntent,
  DailyTradeEntry,
  FundedMethod101Inputs,
  MonteCarloSummary,
  PropFirmPreset,
  SavedSimulation,
  ThemeMode,
  TradeSizingInputs,
  WorkspaceSection,
} from './types/quant';
import { validateFirmContract } from './utils/contractual';
import { CURRENT_CATALOG_VERSION, migrateFirmsCatalog, STORAGE_KEYS } from './utils/catalogStorage';
import {
  calculateArbitrage,
  calculateCapitalBonus,
  calculateFundedMethod101,
  calculateTradeSizing,
  toFuturesMinis,
  generateApprovalTrajectory,
  generateRandomTrajectory,
  generateStopOutTrajectory,
  getFundedContractMinDays,
  runDailySimulation,
} from './utils/quantEngine';

function loadStoredJson<T>(key: string, fallback: T): T {
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function loadMergedFirms(): PropFirmPreset[] {
  const stored = loadStoredJson<Array<Partial<PropFirmPreset> & { id: string; name: string; model: string }> | null>(
    STORAGE_KEYS.firms,
    null
  );
  const version = window.localStorage.getItem(STORAGE_KEYS.firmsCatalogVersion);
  const { firms, migratedFrom } = migrateFirmsCatalog(stored, version);
  // Carimbo da versão preserva o comportamento anterior: grava quando não há
  // dados persistidos ou quando a versão diverge do catálogo atual.
  if (!stored || !Array.isArray(stored) || stored.length === 0 || version !== CURRENT_CATALOG_VERSION) {
    window.localStorage.setItem(STORAGE_KEYS.firmsCatalogVersion, CURRENT_CATALOG_VERSION);
  }
  if (migratedFrom !== null) {
    console.info(`[PropQuant] Catálogo migrado de "${migratedFrom}" para ${CURRENT_CATALOG_VERSION}.`);
  }
  return firms;
}

export default function App() {
  const [theme, setTheme] = useState<ThemeMode>(() => {
    const stored = window.localStorage.getItem(STORAGE_KEYS.theme);
    return stored === 'light' ? 'light' : 'dark';
  });

  const [activeSection, setActiveSection] = useState<WorkspaceSection>('arbitrage');

  const [firms, setFirms] = useState<PropFirmPreset[]>(loadMergedFirms);

  // Mesmo preset na seleção e nas entradas: nunca divergem na abertura.
  const [initialPreset] = useState(() => getDefaultPreset(firms));

  const [selectedFirmId, setSelectedFirmId] = useState<string>(initialPreset.id);

  const activeFirm = useMemo(
    () => firms.find((f) => f.id === selectedFirmId) ?? getDefaultPreset(firms),
    [firms, selectedFirmId]
  );

  const [arbitrageInputs, setArbitrageInputs] = useState<ArbitrageInputs>(() => {
    const first = initialPreset;
    return {
      hedgeFactorMode: 'include_dd',
      drawdownUsd: first.maxDrawdownUsd,
      evaluationFeeUsd: first.evaluationFeeUsd,
        activationFeeUsd: first.pricing.activationFee.value,
      additionalProfitUsd: 150,
      totalTargetUsd: first.phase1TargetUsd + first.phase2TargetUsd,
      payoutGrossProfitUsd: 4000,
      profitSplitPct: first.profitSplitPct,
      refundOnFirstPayout: first.refundOnFirstPayout,
    };
  });

  const [tradeSizingInputs, setTradeSizingInputs] = useState<TradeSizingInputs>({
    instrumentId: 'US100',
    customPointValueUsd: 1.0,
    desiredRiskUsd: 500,
    stopLossPoints: 25,
  });

  const [capitalBonusInputs, setCapitalBonusInputs] = useState<CapitalBonusInputs>(() => ({
    basis: 'dd_buffer_15',
    phase1TargetUsd: initialPreset.phase1TargetUsd,
    bonusType: 'bonus_100',
    customBonusPct: 50,
  }));

  const [simulations, setSimulations] = useState<SavedSimulation[]>(() =>
    // R6 · migração: registros pré-R6 ganham evidenceStatus='unknown_legacy'
    // (evidência explicitamente desconhecida — nunca inferida dos valores).
    restoreSavedSimulations(window.localStorage)
  );

  const [hedgeDuringFunded, setHedgeDuringFunded] = useState(true);

  const [protectDoubleLoss, setProtectDoubleLoss] = useState(true);

  const [requireHedgeCoverageForPayout, setRequireHedgeCoverageForPayout] = useState(true);

  const [funded101Enabled, setFunded101Enabled] = useState(true);

  const [funded101Inputs, setFunded101Inputs] = useState<FundedMethod101Inputs>(() => ({
    shortTargetUsd: 150,
    remainingDrawdownUsd: Math.min(initialPreset.maxDrawdownUsd, 150 * 10),
    stopLossPoints: 100,
    activeDaysTarget: getFundedContractMinDays(initialPreset),
    statisticalWinRatePct: 92,
  }));

  const [dailyEntries, setDailyEntries] = useState<DailyTradeEntry[]>(() =>
    // Fail-closed: preset salvo incompleto abre sem trajetória.
    !validateFirmContract(initialPreset).isCompleteForSimulation
      ? []
      : generateApprovalTrajectory(
      initialPreset,
      {
        hedgeFactorMode: 'include_dd',
        drawdownUsd: initialPreset.maxDrawdownUsd,
        evaluationFeeUsd: initialPreset.evaluationFeeUsd,
        activationFeeUsd: initialPreset.pricing.activationFee.value,
        additionalProfitUsd: 150,
        totalTargetUsd:
          initialPreset.phase1TargetUsd + initialPreset.phase2TargetUsd,
        payoutGrossProfitUsd: 4000,
        profitSplitPct: initialPreset.profitSplitPct,
        refundOnFirstPayout: initialPreset.refundOnFirstPayout,
      },
      {
        enabled: true,
        activeDaysTarget: getFundedContractMinDays(initialPreset),
        shortTargetUsd: 150,
      },
      {
        hedgeDuringFunded: true,
        protectDoubleLoss: true,
        requireHedgeCoverageForPayout: true,
      }
    )
  );

  const [monteCarloSummary, setMonteCarloSummary] = useState<MonteCarloSummary | null>(null);
  // R6 · custo/dia compartilhado entre Monte Carlo e simulação daily (paridade)
  const [executionCostPerDayUsd, setExecutionCostPerDayUsd] = useState<number>(0);
  // R6 · snapshot das opções do MC para evidência do cenário salvo
  const [monteCarloContext, setMonteCarloContext] = useState<Record<string, unknown> | null>(null);
  // R6 · dataset ativo (após validação/análise) — anexado ao próximo salvamento
  const [activeDatasetRef, setActiveDatasetRef] = useState<SavedSimulation['datasetRef'] | null>(null);
  const [portfolioSummary, setPortfolioSummary] = useState<PortfolioQuantSummarySnapshot | null>(
    null
  );

  const clearMonteCarloEvidence = () => {
    setMonteCarloSummary(null);
    setMonteCarloContext(null);
  };
  const handleArbitrageInputsChange = (next: ArbitrageInputs) => {
    clearMonteCarloEvidence();
    setArbitrageInputs(next);
  };
  const handleFunded101InputsChange = (next: FundedMethod101Inputs) => {
    clearMonteCarloEvidence();
    setFunded101Inputs(next);
  };
  const handleTradeSizingInputsChange = (next: TradeSizingInputs) => {
    clearMonteCarloEvidence();
    setTradeSizingInputs(next);
  };
  const toggleHedgeDuringFunded = () => {
    clearMonteCarloEvidence();
    setHedgeDuringFunded((value) => !value);
  };
  const toggleProtectDoubleLoss = () => {
    clearMonteCarloEvidence();
    setProtectDoubleLoss((value) => !value);
  };
  const toggleRequireHedgeCoverageForPayout = () => {
    clearMonteCarloEvidence();
    setRequireHedgeCoverageForPayout((value) => !value);
  };
  const toggleFunded101Enabled = () => {
    clearMonteCarloEvidence();
    setFunded101Enabled((value) => !value);
  };
  const handleExecutionCostChange = (value: number) => {
    clearMonteCarloEvidence();
    setExecutionCostPerDayUsd(value);
  };

  const [isConsultantOpen, setIsConsultantOpen] = useState(false);
  const [pendingTrigger, setPendingTrigger] = useState<{
    intent: ConsultIntent;
    prompt: string;
    nonce: number;
  } | null>(null);

  useEffect(() => {
    document.documentElement.classList.toggle('dark', theme === 'dark');
    window.localStorage.setItem(STORAGE_KEYS.theme, theme);
  }, [theme]);

  useEffect(() => {
    window.localStorage.setItem(STORAGE_KEYS.firms, JSON.stringify(firms));
  }, [firms]);

  useEffect(() => {
    window.localStorage.setItem(STORAGE_KEYS.simulations, JSON.stringify(simulations));
  }, [simulations]);

  const arbitrageOutputs = useMemo(
    () => calculateArbitrage(arbitrageInputs),
    [arbitrageInputs]
  );

  const tradeSizingOutputs = useMemo(
    () => calculateTradeSizing(tradeSizingInputs, arbitrageOutputs.hedgeFactor),
    [tradeSizingInputs, arbitrageOutputs.hedgeFactor]
  );

  const capitalBonusOutputs = useMemo(
    () =>
      calculateCapitalBonus(
        capitalBonusInputs,
        arbitrageInputs.drawdownUsd,
        arbitrageOutputs.hedgeFactor
      ),
    [capitalBonusInputs, arbitrageInputs.drawdownUsd, arbitrageOutputs.hedgeFactor]
  );

  const funded101Config = useMemo(
    () => ({
      enabled: funded101Enabled,
      activeDaysTarget: funded101Inputs.activeDaysTarget,
      shortTargetUsd: funded101Inputs.shortTargetUsd,
      stopMaxUsd: funded101Inputs.remainingDrawdownUsd,
    }),
    [
      funded101Enabled,
      funded101Inputs.activeDaysTarget,
      funded101Inputs.shortTargetUsd,
      funded101Inputs.remainingDrawdownUsd,
    ]
  );

  const contractValidation = useMemo(
    () => (activeFirm ? validateFirmContract(activeFirm) : null),
    [activeFirm]
  );

  const dailySimulation = useMemo(() => {
    if (
      !activeFirm ||
      !contractValidation?.isCompleteForSimulation ||
      arbitrageInputs.activationFeeUsd === null
    ) {
      return { summary: null, error: null as string | null };
    }
    try {
      return {
        summary: runDailySimulation(
          dailyEntries,
          activeFirm,
          arbitrageInputs,
          arbitrageOutputs.hedgeFactor,
          hedgeDuringFunded,
          funded101Config,
          protectDoubleLoss,
          requireHedgeCoverageForPayout,
          executionCostPerDayUsd,
        ),
        error: null as string | null,
      };
    } catch (error) {
      return { summary: null, error: validationErrorMessage(error) };
    }
  }, [
    dailyEntries,
    activeFirm,
    contractValidation,
    arbitrageInputs,
    arbitrageOutputs.hedgeFactor,
    hedgeDuringFunded,
    funded101Config,
    protectDoubleLoss,
    requireHedgeCoverageForPayout,
    executionCostPerDayUsd,
  ]);
  const dailySummary = dailySimulation.summary;
  const dailySimulationError = dailySimulation.error;

  const funded101Outputs = useMemo(
    () =>
      calculateFundedMethod101(
        funded101Inputs,
        tradeSizingInputs.instrumentId,
        tradeSizingInputs.customPointValueUsd,
        arbitrageInputs,
        arbitrageOutputs.hedgeFactor,
        protectDoubleLoss
      ),
    [
      funded101Inputs,
      tradeSizingInputs.instrumentId,
      tradeSizingInputs.customPointValueUsd,
      arbitrageInputs,
      arbitrageOutputs.hedgeFactor,
      protectDoubleLoss,
    ]
  );

  const applyFirmToSimulation = (firm: PropFirmPreset) => {
    clearMonteCarloEvidence();
    setSelectedFirmId(firm.id);
    const totalTarget = firm.phase1TargetUsd + firm.phase2TargetUsd;
    const nextArb: ArbitrageInputs = {
      ...arbitrageInputs,
      drawdownUsd: firm.maxDrawdownUsd,
      evaluationFeeUsd: firm.evaluationFeeUsd,
      activationFeeUsd: firm.pricing.activationFee.value,
      totalTargetUsd: totalTarget,
      profitSplitPct: firm.profitSplitPct,
      refundOnFirstPayout: firm.refundOnFirstPayout,
      monthlySubscriptionUsd: firm.pricing.monthlySubscription.value ?? 0,
      refundOnPayoutNumber: firm.fundedRules.refundOnPayoutNumber?.value ?? null,
      payoutTransferFeeUsd: firm.fundedRules.payoutTransferFeeUsd?.value ?? 0,
    };
    setArbitrageInputs(nextArb);
    setCapitalBonusInputs((prev) => ({
      ...prev,
      phase1TargetUsd: firm.phase1TargetUsd > 0 ? firm.phase1TargetUsd : totalTarget,
    }));
    const nextDays = getFundedContractMinDays(firm);
    setFunded101Inputs((prev) => ({
      ...prev,
      remainingDrawdownUsd: Math.min(firm.maxDrawdownUsd, Math.max(100, prev.shortTargetUsd * 10)),
      activeDaysTarget: nextDays,
    }));
    // Fail-closed: nunca gerar trajetória para contrato incompleto (os
    // motores jogam ContractIncompleteError); começa sem trajetória até o
    // contrato ser completado.
    setDailyEntries(
      validateFirmContract(firm).isCompleteForSimulation
        ? generateApprovalTrajectory(
            firm,
            nextArb,
            {
              enabled: funded101Enabled,
              activeDaysTarget: nextDays,
              shortTargetUsd: funded101Inputs.shortTargetUsd,
            },
            {
              hedgeDuringFunded,
              protectDoubleLoss,
              requireHedgeCoverageForPayout,
            }
          )
        : []
    );
  };

  const handleSelectFirm = (firmId: string) => {
    const found = firms.find((f) => f.id === firmId);
    if (found) {
      // Histórico · Audit — mudança de configuração operacional (mesa ativa).
      if (firmId !== selectedFirmId) {
        safeAppendHistoryRecord({
          type: 'config_change',
          status: 'completed',
          snapshot: {
            setting: 'selectedFirm',
            firmId: found.id,
            firmName: found.name,
            plan: found.model,
            contractVersion: found.contractVersion,
          },
        });
      }
      applyFirmToSimulation(found);
    }
  };

  const handleSaveFirm = (firm: PropFirmPreset) => {
    setFirms((prev) => {
      const exists = prev.some((item) => item.id === firm.id);
      if (exists) {
        return prev.map((item) => (item.id === firm.id ? firm : item));
      }
      return [firm, ...prev];
    });
    if (firm.id === selectedFirmId) {
      applyFirmToSimulation(firm);
    }
  };

  const handleDeleteFirm = (firmId: string) => {
    setFirms((prev) => {
      const remaining = prev.filter((item) => item.id !== firmId);
      if (selectedFirmId === firmId && remaining[0]) {
        applyFirmToSimulation(getDefaultPreset(remaining));
      }
      return remaining;
    });
  };

  const handleResetFirms = () => {
    setFirms([...BASE_CATALOG]);
    applyFirmToSimulation(getDefaultPreset());
  };

  const handleSaveSimulation = () => {
    if (!activeFirm || !arbitrageOutputs.isValid) return;
    const currentMcEvidence = getCurrentMonteCarloEvidence(
      monteCarloContext,
      monteCarloSummary,
    );
    const record: SavedSimulation = {
      id: `sim-${Date.now()}`,
      createdAt: new Date().toISOString(),
      firmName: activeFirm.name,
      firmModel: activeFirm.model,
      contractVersion: activeFirm.contractVersion,
      unverifiedWarningCount: contractValidation?.unverifiedWarnings.length ?? 0,
      // R3 · proveniência preservada no registro salvo (sobrevive a load/clone)
      evidenceSnapshot: activeFirm ? buildScenarioEvidence(activeFirm) : undefined,
      arbitrageInputs: { ...arbitrageInputs },
      hedgeFactor: arbitrageOutputs.hedgeFactor,
      scenarioANet: arbitrageOutputs.scenarioA.netResult,
      scenarioBFirstNet: arbitrageOutputs.scenarioB.firstPayoutNet,
      instrumentId: tradeSizingInputs.instrumentId,
      propFirmLot: tradeSizingOutputs.propFirmLot,
      brokerHedgeLot: tradeSizingOutputs.brokerHedgeLot,
      requiredEquityUsd: capitalBonusOutputs.requiredEquityUsd,
      realDepositUsd: capitalBonusOutputs.realDepositUsd,
      bonusPct: capitalBonusOutputs.bonusCreditPct,
      // R6 · evidência preservada: opções MC + saídas-chave + status de
      // calibração (do REGISTRO, nunca inferido) + dataset associado.
      ...(() => {
        const evidence = captureSavedEvidence({
          mcContext: currentMcEvidence.mcContext ?? undefined,
          summary: currentMcEvidence.summary,
          datasetRef: activeDatasetRef ?? undefined,
        });
        return {
          evidenceStatus: evidence.evidenceStatus,
          engineVersion: evidence.engineVersion,
          registryVersion: evidence.registryVersion,
          calibrationSnapshot: evidence.calibrationSnapshot,
          mcContext: evidence.mcContext as Record<string, unknown> | undefined,
          keyOutputs: (evidence.keyOutputs as unknown as Record<string, number> | undefined),
          datasetRef: evidence.datasetRef,
        };
      })(),
    };
    setSimulations((prev) => [record, ...prev]);
    // Histórico · Scenario History — registro imutável com os params ORIGINAIS do
    // cenário no momento do salvamento (nunca sobrescreve nada anterior).
    safeAppendHistoryRecord({
      type: 'scenario_save',
      status: 'completed',
      id: newHistoryId('scenario_save'),
      sourceRef: { kind: 'scenario', id: record.id, name: `${record.firmName} · ${record.firmModel}` },
      configHash: historyConfigHash(record.arbitrageInputs),
      snapshot: {
        scenarioId: record.id,
        scenarioName: `${record.firmName} — ${record.contractVersion}`,
        firmName: record.firmName,
        plan: record.firmModel,
        contractVersion: record.contractVersion,
        ruleCaveats: joinRuleCaveats(record.evidenceSnapshot?.ruleCaveats),
        createdAt: record.createdAt,
        params: {
          arbitrageInputs: record.arbitrageInputs,
          hedgeFactor: record.hedgeFactor,
          instrumentId: record.instrumentId,
          propFirmLot: record.propFirmLot,
          brokerHedgeLot: record.brokerHedgeLot,
          requiredEquityUsd: record.requiredEquityUsd,
          realDepositUsd: record.realDepositUsd,
          bonusPct: record.bonusPct,
        },
        outputs: {
          scenarioANet: record.scenarioANet,
          scenarioBFirstNet: record.scenarioBFirstNet,
          monteCarlo: record.keyOutputs ?? null,
        },
        evidence: {
          evidenceStatus: record.evidenceStatus,
          engineVersion: record.engineVersion ?? null,
          registryVersion: record.registryVersion ?? null,
          payoutReceiptAssumption: record.mcContext?.payoutReceiptAssumption ?? null,
          cashAccountingDisclosure: record.mcContext?.cashAccountingDisclosure ?? null,
          statPopulation: record.mcContext?.statPopulation ?? null,
          statSampleSize: record.mcContext?.statSampleSize ?? null,
          invalidCount: record.mcContext?.invalidCount ?? null,
          payoutSuccessDenominator: record.mcContext?.payoutSuccessDenominator ?? null,
          payoutCount: record.mcContext?.payoutCount ?? null,
          incompleteCount: record.mcContext?.incompleteCount ?? null,
          calibrationParams: record.calibrationSnapshot?.params.length ?? 0,
          datasetName: record.datasetRef?.name ?? null,
          fingerprint: record.datasetRef?.fingerprint ?? null,
          fundingPipsCycleHistory: record.mcContext?.payoutCycleHistory ?? null,
        },
      },
    });
  };

  /**
   * Histórico · Paper Testing / Simulation History — grava uma SESSÃO diária como
   * registro imutável. Só é chamado em ações explícitas do usuário (geradores
   * de trajetória e "salvar sessão atual") — o preview por memo NÃO gera
   * registros (evita spam de histórico a cada tecla).
   */
  const recordDailyRun = (
    kind: 'random' | 'approval' | 'stopout' | 'manual',
    entries: DailyTradeEntry[],
  ) => {
    if (!activeFirm || !contractValidation?.isCompleteForSimulation) return;
    const id = newHistoryId('daily_run');
    try {
      const summary = runDailySimulation(
        entries,
        activeFirm,
        arbitrageInputs,
        arbitrageOutputs.hedgeFactor,
        hedgeDuringFunded,
        funded101Config,
        protectDoubleLoss,
        requireHedgeCoverageForPayout,
        executionCostPerDayUsd,
      );
      const timestamp = new Date().toISOString();
      safeAppendHistoryRecord({
        type: 'daily_run',
        status: 'completed',
        id,
        timestamp,
        sourceRef: { kind: 'firm', id: activeFirm.id, name: activeFirm.name },
        configHash: historyConfigHash({
          firmId: activeFirm.id,
          kind,
          entries: entries.map((e) => ({
            p: e.mesaPnlUsd,
            pk: e.intradayPeakOffsetUsd,
            ad: e.intradayAdverseOffsetUsd,
          })),
          hedgeFactor: arbitrageOutputs.hedgeFactor,
          hedgeDuringFunded,
          protectDoubleLoss,
          requireHedgeCoverageForPayout,
          funded101Enabled,
          executionCostPerDayUsd,
        }),
        snapshot: {
          sessionId: id,
          kind,
          // H1: fonte explícita preservada no snapshot imutável (classificação
          // gerado vs. manual); `kind` original mantido para retrocompat.
          source: dailyRunSourceFromKind(kind),
          // H1 req. 7: execução local de paper — nunca implica corretora.
          execution: { ...LOCAL_PAPER_EXECUTION },
          firmName: activeFirm.name,
          plan: activeFirm.model,
          contractVersion: activeFirm.contractVersion,
          ruleCaveats: joinRuleCaveats(contractValidation.ruleCaveats),
          ratings: rateFirm(activeFirm),
          startedAt: timestamp,
          finishedAt: timestamp,
          config: {
            hedgeFactor: arbitrageOutputs.hedgeFactor,
            hedgeDuringFunded,
            protectDoubleLoss,
            requireHedgeCoverageForPayout,
            funded101Enabled,
            executionCostPerDayUsd,
            drawdownUsd: arbitrageInputs.drawdownUsd,
          },
          result: {
            status: summary.status,
            lifecycleState: summary.lifecycleState,
            currentPhase: summary.currentPhase,
            totalDays: summary.totalDays,
            finalNetOutcomeUsd: summary.finalNetOutcomeUsd,
            ...(summary.externalCashNetUsd === undefined
              ? {}
              : { externalCashNetUsd: summary.externalCashNetUsd }),
            feesPaidTotalUsd: summary.feesPaidTotalUsd,
            payoutsCount: summary.payoutsCount,
            payoutsReceivedTotalUsd: summary.payoutsReceivedTotalUsd,
            payoutsGrossDebitedTotalUsd: summary.payoutsGrossDebitedTotalUsd,
            endingTradingEquityUsd: summary.endingTradingEquityUsd,
            payoutReceiptAssumption: summary.payoutReceiptAssumption,
            cashAccountingDisclosure: summary.cashAccountingDisclosure,
            brokerCumulativePnlUsd: summary.brokerCumulativePnlUsd,
            consistencyRatioPct: summary.consistencyRatioPct,
            consistencyViolated: summary.consistencyViolated,
            failureReason: summary.failureReason ?? null,
            softBreachCount: summary.softBreachEvents?.length ?? 0,
          },
          payoutEligibility: summary.payoutEligibility
            ? {
                isEligible: summary.payoutEligibility.isEligible,
                blockedReasons: summary.payoutEligibility.blockedReasons,
                qualifyingDaysCount: summary.payoutEligibility.qualifyingDaysCount,
                requiredProfitableDays: summary.payoutEligibility.requiredProfitableDays,
              }
            : null,
          events: {
            transitions: summary.transitions.length,
            steps: summary.steps.length,
          },
          steps: compactDailySteps(summary.steps),
          versions: { app: APP_VERSION, engine: ENGINE_VERSION },
        },
      });
    } catch (error) {
      // Falha registrada como falha (§6) — nunca apresentada como sucesso.
      safeAppendHistoryRecord({
        type: 'daily_run',
        status: 'failed',
        id,
        sourceRef: { kind: 'firm', id: activeFirm.id, name: activeFirm.name },
        snapshot: {
          sessionId: id,
          kind,
          source: dailyRunSourceFromKind(kind),
          execution: { ...LOCAL_PAPER_EXECUTION },
          firmName: activeFirm.name,
          plan: activeFirm.model,
          contractVersion: activeFirm.contractVersion,
          ruleCaveats: joinRuleCaveats(contractValidation.ruleCaveats),
          missingCriticalFields: contractValidation.missingCriticalFields,
          error: error instanceof Error ? error.message : String(error),
          versions: { app: APP_VERSION, engine: ENGINE_VERSION },
        },
      });
    }
  };

  // R6/R3.7 · options and summary are emitted together from the same MC render.
  // A failed preview or a mismatched pair invalidates both, never just one side.
  const handleMonteCarloEvidenceChange = useCallback(
    (opts: Record<string, unknown>, summary: MonteCarloSummary | null) => {
      const evidence = getCurrentMonteCarloEvidence(opts, summary);
      setMonteCarloSummary(evidence.summary);
      setMonteCarloContext((prev) =>
        evidence.mcContext &&
        prev &&
        JSON.stringify(prev) === JSON.stringify(evidence.mcContext)
          ? prev
          : evidence.mcContext,
      );
    },
    [],
  );

  const handleLoadSimulation = (sim: SavedSimulation) => {
    clearMonteCarloEvidence();
    setPortfolioSummary(null);
    setDailyEntries([]);
    setActiveDatasetRef(sim.datasetRef ?? null);
    setArbitrageInputs({
      ...sim.arbitrageInputs,
      activationFeeUsd: sim.arbitrageInputs.activationFeeUsd ?? null,
      hedgeFactorMode: sim.arbitrageInputs.hedgeFactorMode ?? 'include_dd',
    });
    setTradeSizingInputs((prev) => ({ ...prev, instrumentId: sim.instrumentId }));
    const matchingFirm = firms.find(
      (f) => f.name === sim.firmName && f.model === sim.firmModel
    );
    if (matchingFirm) setSelectedFirmId(matchingFirm.id);
    setActiveSection('arbitrage');
  };

  const handleConsultIntent = (intent: ConsultIntent, prompt: string) => {
    setPendingTrigger({ intent, prompt, nonce: Date.now() });
    setIsConsultantOpen(true);
  };

  const workspaceContext = useMemo(
    () => ({
      avisoSaquesECaixa: PAYOUT_CASH_DISCLOSURE,
      mesaSelecionada: activeFirm
        ? {
            nome: activeFirm.name,
            modelo: activeFirm.model,
            categoria: activeFirm.category,
            tipoAvaliacao: activeFirm.evaluationType,
            contaUSD: activeFirm.accountSize,
            drawdownAvaliacao: activeFirm.evaluationRules.maxDrawdown,
            drawdownFunded: activeFirm.fundedRules.maxDrawdown,
            consistenciaAvaliacao: activeFirm.evaluationRules.consistency,
            consistenciaFunded: activeFirm.fundedRules.consistency,
            taxaAtivacaoUSD: activeFirm.pricing.activationFee.value,
            taxaAtivacaoStatus: activeFirm.pricing.activationFee.status,
            taxaAtivacaoMotivo: activeFirm.pricing.activationFee.missingReason ?? null,
            bufferLucroFundedUSD: activeFirm.fundedRules.profitBufferUsd.value,
            diasMinimos: activeFirm.minTradingDays,
            // Independentes: proibição contratual não rebaixa a econômica.
            avaliacoes: rateFirm(activeFirm),
            statusVerificacao: activeFirm.verificationStatus,
            camposAusentesCriticos: contractValidation?.missingCriticalFields ?? [],
            ressalvasContrato: contractValidation?.ruleCaveats ?? [],
            avisosContrato: contractValidation?.unverifiedWarnings ?? [],
            camposPremissasDoUsuario: contractValidation?.userAssumedFields ?? [],
            politicaDaMesa:
              getFirmPolicyAlert(activeFirm.firmId) ?? getHedgingAssessment(activeFirm.firmId).notice,
          }
        : null,
      modulo1Arbitragem: {
        entradas: arbitrageInputs,
        fatorHedgeF: arbitrageOutputs.isValid ? Number(arbitrageOutputs.hedgeFactor.toFixed(4)) : null,
        cenarioAReprovacaoLiquido: arbitrageOutputs.isValid ? Number(arbitrageOutputs.scenarioA.netResult.toFixed(2)) : null,
        cenarioBPrimeiroPayoutLiquido: arbitrageOutputs.isValid
          ? Number(arbitrageOutputs.scenarioB.firstPayoutNet.toFixed(2))
          : null,
        cenarioBPayoutsSeguintes: arbitrageOutputs.isValid
          ? Number(arbitrageOutputs.scenarioB.subsequentPayoutNet.toFixed(2))
          : null,
      },
      modulo2TradeATrade: {
        ativo: tradeSizingInputs.instrumentId,
        riscoUSD: tradeSizingInputs.desiredRiskUsd,
        stopLoss: tradeSizingInputs.stopLossPoints,
        loteMesa_LM: Number(tradeSizingOutputs.propFirmLot.toFixed(2)),
        loteCorretora_LC: Number(tradeSizingOutputs.brokerHedgeLot.toFixed(2)),
      },
      modulo3CapitalBonus: {
        baseCalculo: capitalBonusInputs.basis,
        equidadeNecessariaUSD: Number(capitalBonusOutputs.requiredEquityUsd.toFixed(2)),
        bonusPct: capitalBonusOutputs.bonusCreditPct,
        depositoRealExigidoUSD: Number(capitalBonusOutputs.realDepositUsd.toFixed(2)),
      },
      simulacaoDiaria: dailySummary
        ? {
            status: dailySummary.status,
            estadoMaquina: dailySummary.lifecycleState,
            faseAtual: dailySummary.currentPhase,
            diasSimulados: dailySummary.totalDays,
            taxasPagasTotaisUSD: dailySummary.feesPaidTotalUsd,
            protecaoAntiLossDuplo: protectDoubleLoss,
            hedgeAcumuladoUSD: Number(dailySummary.brokerCumulativePnlUsd.toFixed(2)),
            resultadoLiquidoFinalUSD: Number(dailySummary.finalNetOutcomeUsd.toFixed(2)),
            consistenciaAtualPct: dailySummary.consistencyRatioPct
              ? Number(dailySummary.consistencyRatioPct.toFixed(1))
              : null,
            saquesExecutados: dailySummary.payoutsCount,
            saquesECaixa_USD: payoutCashFromDaily(dailySummary),
            elegibilidadePayout: dailySummary.payoutEligibility,
          }
        : null,
      modulo5Funded10_1: {
        funded101Ativo: funded101Enabled,
        seguroHedgeFundedAtivo: hedgeDuringFunded,
        alvoCurtoUSD: funded101Inputs.shortTargetUsd,
        stopSegurancaUSD: funded101Inputs.remainingDrawdownUsd,
        stopLossPontos: funded101Inputs.stopLossPoints,
        diasAtivosAlvo: funded101Inputs.activeDaysTarget,
        loteMesa_LM: Number(funded101Outputs.propFirmLot.toFixed(2)),
        loteCorretora_LC: Number(funded101Outputs.brokerHedgeLot.toFixed(2)),
        takePontos: Number(funded101Outputs.takeProfitPoints.toFixed(1)),
        diaNormalLiquidoUSD: Number(funded101Outputs.normalDay.netAfterSplitUsd.toFixed(2)),
        diaFalhaLiquidoSemTaxaUSD: Number(funded101Outputs.failureDay.netBeforeFeeUsd.toFixed(2)),
      },
      // R3 · qualidade de evidência das premissas (nunca 'validado' sem fonte)
      evidenciaCenario: activeFirm
        ? (() => {
            const ev = buildScenarioEvidence(activeFirm);
            return {
              veredito: ev.verdict,
              rotulo: ev.label,
              contagens: ev.counts,
              ultimaVerificacao: ev.lastVerifiedDate,
              registro: ev.registryVersion,
              lacunas: ev.gapIds,
              ressalvas: ev.ruleCaveats,
            };
          })()
        : null,
      monteCarlo: monteCarloSummary
        ? {
            rodadas: monteCarloSummary.numRuns,
            taxaPrimeiroPayoutPct: Number(monteCarloSummary.payoutSuccessRatePct.toFixed(1)),
            taxaAprovacaoAvaliacaoPct: Number(monteCarloSummary.evalPassRatePct.toFixed(1)),
            mediaLiquida_USD: Number(monteCarloSummary.expectedNetUsd.toFixed(2)),
            // R2 · precisão da média (IC95 Student-t sobre os runs completos)
            mediaLiquida_ic95_USD: {
              min: monteCarloSummary.meanCi95LowUsd,
              max: monteCarloSummary.meanCi95HighUsd,
            },
            mediaLiquida_erroPadrao_USD: monteCarloSummary.standardErrorUsd,
            desvioPadrao_USD: monteCarloSummary.sampleStdDevUsd,
            amostraRuns: monteCarloSummary.statSampleSize,
            runsInvalidosOuAusentes: monteCarloSummary.invalidCount ?? 0,
            denominadorTaxaPayout: monteCarloSummary.payoutSuccessDenominator ?? monteCarloSummary.numRuns,
            seedsIndependentes: monteCarloSummary.independentSeeds,
            seed: monteCarloSummary.seedUsed,
            estrategiaRng: monteCarloSummary.runSeedStrategy,
            distribuicao: {
              p10_USD: monteCarloSummary.p10NetUsd,
              p25_USD: monteCarloSummary.p25NetUsd,
              p50_USD: monteCarloSummary.medianNetUsd,
              p75_USD: monteCarloSummary.p75NetUsd,
              p90_USD: monteCarloSummary.p90NetUsd,
              min_USD: monteCarloSummary.minNetUsd,
              max_USD: monteCarloSummary.maxNetUsd,
              taxaNegativaPct: monteCarloSummary.negativeOutcomeRatePct,
              taxaPositivaPct: monteCarloSummary.positiveOutcomeRatePct,
              taxaZeroPct: monteCarloSummary.zeroOutcomeRatePct,
            },
            // R1 · nunca sem estimativa nomeada: o que a média representa
            mediaLiquida_estimativa:
              monteCarloSummary.journeyMode === 'lifecycle'
                ? 'jornada completa incondicional (stop ou horizonte)'
                : 'até o 1º receipt reservado; população válida com interim explícito',
            jornada: {
              modo: monteCarloSummary.journeyMode,
              horizonteDias: monteCarloSummary.horizonDays,
              liquidoMedio_ao1Payout_USD: monteCarloSummary.avgNetAtFirstPayoutUsd,
              payoutsPorJornada: monteCarloSummary.avgPayoutsPerRun,
              saquesECaixa_USD: payoutCashFromMonteCarlo(monteCarloSummary),
              payoutReceiptAssumption: monteCarloSummary.payoutReceiptAssumption,
              cashAccountingDisclosure: monteCarloSummary.cashAccountingDisclosure,
              jornadasConcluidasNoHorizonte: monteCarloSummary.completedAtHorizonCount,
              pathsComReceipt: monteCarloSummary.payoutCount,
              runsIncompletos: monteCarloSummary.incompleteCount,
              runsInvalidosOuAusentes: monteCarloSummary.invalidCount ?? 0,
              denominadorTaxaPayout: monteCarloSummary.payoutSuccessDenominator ?? monteCarloSummary.numRuns,
              contasEncerradasPeloSaque: monteCarloSummary.closedByPayoutCount,
            },
            populacaoEstatistica: monteCarloSummary.statPopulation,
            custoExecucaoDiarioUsd: monteCarloSummary.executionCostPerDayUsd,
            amostraEstatisticaN: monteCarloSummary.statSampleSize,
            runsCensurados: monteCarloSummary.incompleteCount,
            medianaP50_USD: Number(monteCarloSummary.medianNetUsd.toFixed(2)),
            p10_USD: Number(monteCarloSummary.p10NetUsd.toFixed(2)),
            p90_USD: Number(monteCarloSummary.p90NetUsd.toFixed(2)),
            capitalRealP95_USD: Number(monteCarloSummary.p95MaxBrokerOutlayUsd.toFixed(2)),
          }
        : null,
      portfolioMultiMesaFases1a11: portfolioSummary,
    }),
    [
      activeFirm,
      arbitrageInputs,
      arbitrageOutputs,
      tradeSizingInputs,
      tradeSizingOutputs,
      capitalBonusInputs,
      capitalBonusOutputs,
      dailySummary,
      contractValidation,
      protectDoubleLoss,
      funded101Enabled,
      hedgeDuringFunded,
      funded101Inputs,
      funded101Outputs,
      monteCarloSummary,
      portfolioSummary,
    ]
  );

  return (
    <div className="min-h-screen flex flex-col bg-slate-50 text-slate-900 dark:bg-[#090D16] dark:text-slate-100">
      <Header
        activeSection={activeSection}
        onSelectSection={setActiveSection}
        onOpenConsultant={() => setIsConsultantOpen(true)}
      />

      <ContextToolbar
        firms={firms}
        selectedFirmId={selectedFirmId}
        onSelectFirm={handleSelectFirm}
        theme={theme}
        onToggleTheme={() => setTheme((t) => (t === 'dark' ? 'light' : 'dark'))}
        onSaveSimulation={handleSaveSimulation}
        hedgeFactor={arbitrageOutputs.hedgeFactor}
        propFirmLot={tradeSizingOutputs.propFirmLot}
        propFirmMinis={toFuturesMinis(tradeSizingInputs.instrumentId, tradeSizingOutputs.propFirmLot)}
        brokerHedgeLot={tradeSizingOutputs.brokerHedgeLot}
        realDepositUsd={capitalBonusOutputs.realDepositUsd}
      />

      <main className="flex-1">
        <div className="mx-auto max-w-[1440px] px-4 py-8 sm:px-6 lg:px-8">
          {activeSection === 'arbitrage' && (
            <ArbitrageModule
              inputs={arbitrageInputs}
              outputs={arbitrageOutputs}
              contractValidation={contractValidation}
              firmId={activeFirm?.firmId}
              onChange={handleArbitrageInputsChange}
              onConsultIntent={handleConsultIntent}
            />
          )}

          {activeSection === 'sizing' && (
            <TradeSizingModule
              inputs={tradeSizingInputs}
              outputs={tradeSizingOutputs}
              hedgeFactor={arbitrageOutputs.hedgeFactor}
              firmId={activeFirm?.firmId}
              onChange={handleTradeSizingInputsChange}
              onConsultIntent={handleConsultIntent}
            />
          )}

          {activeSection === 'capital' && (
            <CapitalBonusModule
              inputs={capitalBonusInputs}
              outputs={capitalBonusOutputs}
              drawdownUsd={arbitrageInputs.drawdownUsd}
              hedgeFactor={arbitrageOutputs.hedgeFactor}
              firmId={activeFirm?.firmId}
              onChange={setCapitalBonusInputs}
              onConsultIntent={handleConsultIntent}
            />
          )}

          {activeSection === 'daily' && activeFirm && (dailySummary || dailySimulationError) && (
            <DailySimulationModule
              firm={activeFirm}
              entries={dailyEntries}
              summary={dailySummary}
              simulationError={dailySimulationError}
              arbitrageInputs={arbitrageInputs}
              hedgeFactor={arbitrageOutputs.hedgeFactor}
              drawdownUsd={arbitrageInputs.drawdownUsd}
              desiredRiskUsd={tradeSizingInputs.desiredRiskUsd}
              hedgeDuringFunded={hedgeDuringFunded}
              onToggleHedgeDuringFunded={toggleHedgeDuringFunded}
              protectDoubleLoss={protectDoubleLoss}
              onToggleProtectDoubleLoss={toggleProtectDoubleLoss}
              requireHedgeCoverageForPayout={requireHedgeCoverageForPayout}
              onToggleRequireHedgeCoverageForPayout={toggleRequireHedgeCoverageForPayout}
              funded101Enabled={funded101Enabled}
              onToggleFunded101={toggleFunded101Enabled}
              funded101Inputs={funded101Inputs}
              funded101Outputs={funded101Outputs}
              onChangeFunded101={handleFunded101InputsChange}
              instrumentId={tradeSizingInputs.instrumentId}
              customPointValueUsd={tradeSizingInputs.customPointValueUsd}
              onChangeInstrument={(id, customVal) => {
                clearMonteCarloEvidence();
                setTradeSizingInputs((prev) => ({
                  ...prev,
                  instrumentId: id,
                  customPointValueUsd:
                    customVal !== undefined ? customVal : prev.customPointValueUsd,
                }));
              }}
              onAddEntry={(entry) => setDailyEntries((prev) => [...prev, entry])}
              onUpdateEntry={(id, mesaPnlUsd, intradayPeakOffsetUsd, intradayAdverseOffsetUsd) =>
                setDailyEntries((prev) =>
                  prev.map((item) =>
                    item.id === id
                      ? { ...item, mesaPnlUsd, intradayPeakOffsetUsd, intradayAdverseOffsetUsd }
                      : item
                  )
                )
              }
              onRemoveEntry={(id) =>
                setDailyEntries((prev) => prev.filter((item) => item.id !== id))
              }
              onRunRandomSimulation={(options) => {
                if (!contractValidation?.isCompleteForSimulation) return;
                const entries = generateRandomTrajectory(
                  activeFirm,
                  arbitrageInputs,
                  arbitrageOutputs.hedgeFactor,
                  options
                );
                setDailyEntries(entries);
                // Histórico · Paper Testing History — sessão gerada é registrada.
                recordDailyRun('random', entries);
              }}
              onLoadApprovalPreset={() => {
                if (!contractValidation?.isCompleteForSimulation) return;
                const entries = generateApprovalTrajectory(activeFirm, arbitrageInputs, funded101Config, {
                  hedgeFactor: arbitrageOutputs.hedgeFactor,
                  hedgeDuringFunded,
                  protectDoubleLoss,
                  requireHedgeCoverageForPayout,
                });
                setDailyEntries(entries);
                recordDailyRun('approval', entries);
              }}
              onLoadStopOutPreset={() => {
                if (!contractValidation?.isCompleteForSimulation) return;
                const entries = generateStopOutTrajectory(activeFirm, arbitrageInputs);
                setDailyEntries(entries);
                recordDailyRun('stopout', entries);
              }}
              onClearEntries={() => setDailyEntries([])}
              onConsultIntent={handleConsultIntent}
            />
          )}

          {activeSection === 'montecarlo' && activeFirm && (
            <MonteCarloModule
              firm={activeFirm}
              arbitrageInputs={arbitrageInputs}
              hedgeFactor={arbitrageOutputs.hedgeFactor}
              desiredRiskUsd={tradeSizingInputs.desiredRiskUsd}
              hedgeDuringFunded={hedgeDuringFunded}
              onToggleHedgeDuringFunded={toggleHedgeDuringFunded}
              protectDoubleLoss={protectDoubleLoss}
              onToggleProtectDoubleLoss={toggleProtectDoubleLoss}
              requireHedgeCoverageForPayout={requireHedgeCoverageForPayout}
              onToggleRequireHedgeCoverageForPayout={toggleRequireHedgeCoverageForPayout}
              funded101Enabled={funded101Enabled}
              onToggleFunded101={toggleFunded101Enabled}
              funded101Inputs={funded101Inputs}
              onChangeFunded101={handleFunded101InputsChange}
              onEvidenceChange={handleMonteCarloEvidenceChange}
              onConsultIntent={handleConsultIntent}
              executionCostPerDayUsd={executionCostPerDayUsd}
              onChangeExecutionCost={handleExecutionCostChange}
            />
          )}

          {activeSection === 'portfolio' && activeFirm && (
            <PortfolioQuantModule
              firms={firms}
              activeFirm={activeFirm}
              arbitrageInputs={arbitrageInputs}
              hedgeFactor={arbitrageOutputs.hedgeFactor}
              onSummaryChange={setPortfolioSummary}
              onConsultIntent={handleConsultIntent}
            />
          )}

          {activeSection === 'dataset' && (
            <DatasetModule onDatasetReady={setActiveDatasetRef} activeDatasetRef={activeDatasetRef} />
          )}

          {activeSection === 'firms' && (
            <PropFirmsModule
              firms={firms}
              selectedFirmId={selectedFirmId}
              onApplyFirm={(firm) => {
                applyFirmToSimulation(firm);
                setActiveSection('arbitrage');
              }}
              onSaveFirm={handleSaveFirm}
              onDeleteFirm={handleDeleteFirm}
              onResetFirms={handleResetFirms}
              simulations={simulations}
              onLoadSimulation={handleLoadSimulation}
              onDeleteSimulation={(id) => {
                // Histórico · Audit — remoção de cenário registrada (o registro do
                // cenário original permanece no histórico — imutabilidade).
                const target = simulations.find((item) => item.id === id);
                if (target) {
                  safeAppendHistoryRecord({
                    type: 'scenario_delete',
                    status: 'completed',
                    sourceRef: { kind: 'scenario', id: target.id, name: `${target.firmName} · ${target.firmModel}` },
                    snapshot: {
                      scenarioId: target.id,
                      scenarioName: `${target.firmName} — ${target.contractVersion}`,
                      firmName: target.firmName,
                      plan: target.firmModel,
                      contractVersion: target.contractVersion,
                      createdAt: target.createdAt,
                    },
                  });
                }
                setSimulations((prev) => prev.filter((item) => item.id !== id));
              }}
              onClearSimulations={() => {
                safeAppendHistoryRecord({
                  type: 'scenario_delete',
                  status: 'completed',
                  snapshot: {
                    operation: 'clear_all',
                    clearedCount: simulations.length,
                    scenarioIds: simulations.map((item) => item.id),
                  },
                });
                setSimulations([]);
              }}
              onConsultIntent={handleConsultIntent}
            />
          )}

          {activeSection === 'history' && (
            <HistoryModule
              simulations={simulations}
              onLoadSimulation={handleLoadSimulation}
              onNavigate={setActiveSection}
              onSaveCurrentSession={
                dailySummary && dailyEntries.length > 0
                  ? () => recordDailyRun('manual', dailyEntries)
                  : undefined
              }
            />
          )}
        </div>
      </main>

      <footer className="border-t border-slate-200 bg-white py-5 dark:border-slate-800/80 dark:bg-[#090D16]">
        <div className="mx-auto flex max-w-[1440px] flex-col gap-2 px-4 text-xs text-slate-500 sm:flex-row sm:items-center sm:justify-between sm:px-6 lg:px-8 dark:text-slate-400">
          <span>
            PropQuant Engine — Modelagem Quantitativa de Arbitragem e Hedging Assimétrico (USD).
          </span>
          <span>
            Simulações financeiras para apoio operacional; valide sempre as regras contratuais vigentes da mesa e da corretora.
          </span>
        </div>
      </footer>

      <AiConsultantDrawer
        isOpen={isConsultantOpen}
        onClose={() => setIsConsultantOpen(false)}
        workspaceContext={workspaceContext}
        pendingTrigger={pendingTrigger}
      />
    </div>
  );
}
