import {
  Download,
  Edit3,
  MessageSquare,
  Plus,
  RotateCcw,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { useState } from 'react';
import {
  ArbitrageViability,
  ConsistencyMethodology,
  ConsultIntent,
  DrawdownMethodology,
  PropFirmCategory,
  PropFirmPreset,
  SavedSimulation,
  VerificationStatus,
} from '../types/quant';
import {
  buildFirmPreset,
  makeConsistencyRule,
  makeDailyLossRule,
  makeDrawdownRule,
  makeMissing,
  makeUserAssumed,
  validateFirmContract,
} from '../utils/contractual';
import { firmIdFromName, getPolicyBadges } from '../data/firmPolicies';
import { mergeFormEdit } from '../utils/presetEdit';
import { describeFundedFloorRule, exportSimulationsToCsv, formatFactor, formatLot, formatUsd } from '../utils/quantEngine';
import { deriveEvidenceBadge, getEngineMismatchNotice } from '../utils/quant/savedScenarioEvidence';
import { safeAppendHistoryRecord } from '../utils/history';
// Stage F · transparência contratual (camada de apresentação + painéis + exports)
import { presentPresetContractStatus, presentationBadge, type PresentationStatus } from '../utils/contractualPresentation';
import { buildTransparencyExportPayload, classifySimulations } from '../utils/contractualExports';
import { UNCERTAINTY_REGISTER } from '../utils/contractualTransparencyData';

const UNCERTAINTY_ENTRY_COUNT = UNCERTAINTY_REGISTER.entries.length;
import {
  ContractualTransparencySummary,
  EconomicCompatibilityBadge,
  EvidenceExplorer,
  LucidProgramStatusCards,
  ScenarioClassificationPanel,
  UncertaintyRegisterPanel,
} from './contractual';
import { FirmRatingsList } from './FirmRatingsList';
import { PAYOUT_CASH_DISCLOSURE, payoutCashFromKeyOutputs } from '../utils/payoutCash';
import { HedgeStatusTag } from './HedgeStatusTag';

interface PropFirmsModuleProps {
  firms: PropFirmPreset[];
  selectedFirmId: string;
  onApplyFirm: (firm: PropFirmPreset) => void;
  onSaveFirm: (firm: PropFirmPreset) => void;
  onDeleteFirm: (firmId: string) => void;
  onResetFirms: () => void;
  simulations: SavedSimulation[];
  onLoadSimulation: (sim: SavedSimulation) => void;
  onDeleteSimulation: (simId: string) => void;
  onClearSimulations: () => void;
  onConsultIntent: (intent: ConsultIntent, prompt: string) => void;
}

interface FirmFormState {
  id: string;
  isCustom: boolean;
  name: string;
  model: string;
  category: PropFirmCategory;
  accountSize: number;
  phase1TargetUsd: number;
  phase2TargetUsd: number;
  dailyLossLimitUsd: number;
  evalMaxDrawdownUsd: number;
  evalDrawdownMethod: DrawdownMethodology;
  fundedMaxDrawdownUsd: number;
  fundedDrawdownMethod: DrawdownMethodology;
  minTradingDays: number;
  evalConsistencyPct: string;
  fundedConsistencyPct: string;
  evaluationFeeUsd: number;
  activationFeeUsd: number;
  /** True means the official amount is unpublished; zero is not a substitute. */
  activationFeeMissing?: boolean;
  profitSplitPct: number;
  refundOnFirstPayout: boolean;
  profitBufferUsd: number;
  minProfitableDays: number;
  minDailyProfitUsd: number;
  minWithdrawalUsd: number;
  maxPayoutUsd: string;
  viability: ArbitrageViability;
  rulesSummary: string;
  operationalAlert: string;
}

function createEmptyForm(): FirmFormState {
  return {
    id: `custom-${Date.now()}`,
    isCustom: true,
    name: '',
    model: '',
    category: 'CFD / Forex',
    accountSize: 100000,
    phase1TargetUsd: 8000,
    phase2TargetUsd: 5000,
    dailyLossLimitUsd: 5000,
    evalMaxDrawdownUsd: 10000,
    evalDrawdownMethod: 'static',
    fundedMaxDrawdownUsd: 10000,
    fundedDrawdownMethod: 'static',
    minTradingDays: 0,
    evalConsistencyPct: '',
    fundedConsistencyPct: '',
    evaluationFeeUsd: 400,
    // Zero é apenas placeholder enquanto missing=true; não é taxa conhecida.
    activationFeeUsd: 0,
    activationFeeMissing: true,
    profitSplitPct: 80,
    refundOnFirstPayout: true,
    profitBufferUsd: 0,
    minProfitableDays: 1,
    minDailyProfitUsd: 0,
    minWithdrawalUsd: 100,
    maxPayoutUsd: '',
    viability: 'Não avaliada',
    rulesSummary: '',
    operationalAlert: '',
  };
}

export function presetToForm(firm: PropFirmPreset): FirmFormState {
  return {
    id: firm.id,
    isCustom: Boolean(firm.isCustom),
    name: firm.name,
    model: firm.model,
    category: firm.category,
    accountSize: firm.accountSize,
    phase1TargetUsd: firm.evaluationRules.phase1TargetUsd.value ?? firm.phase1TargetUsd,
    phase2TargetUsd: firm.evaluationRules.phase2TargetUsd.value ?? firm.phase2TargetUsd,
    dailyLossLimitUsd: firm.evaluationRules.dailyLossLimit.amountUsd.value ?? firm.dailyLossLimitUsd,
    evalMaxDrawdownUsd: firm.evaluationRules.maxDrawdown.amountUsd.value ?? firm.maxDrawdownUsd,
    evalDrawdownMethod: firm.evaluationRules.maxDrawdown.methodology,
    fundedMaxDrawdownUsd: firm.fundedRules.maxDrawdown.amountUsd.value ?? firm.maxDrawdownUsd,
    fundedDrawdownMethod: firm.fundedRules.maxDrawdown.methodology,
    minTradingDays: firm.evaluationRules.minTradingDays.value ?? firm.minTradingDays,
    evalConsistencyPct:
      firm.evaluationRules.consistency.pct.value !== null
        ? String(firm.evaluationRules.consistency.pct.value)
        : '',
    fundedConsistencyPct:
      firm.fundedRules.consistency.pct.value !== null
        ? String(firm.fundedRules.consistency.pct.value)
        : '',
    evaluationFeeUsd: firm.pricing.evaluationFee.value ?? firm.evaluationFeeUsd,
    // Placeholder do formulário; missing=true impede que ele vire taxa zero.
    activationFeeUsd: firm.pricing.activationFee.value ?? 0,
    activationFeeMissing:
      firm.pricing.activationFee.status === 'missing' || firm.pricing.activationFee.value === null,
    profitSplitPct: firm.fundedRules.profitSplitPct.value ?? firm.profitSplitPct,
    refundOnFirstPayout: firm.fundedRules.refundOnFirstPayout.value ?? firm.refundOnFirstPayout,
    profitBufferUsd: firm.fundedRules.profitBufferUsd.value ?? 0,
    minProfitableDays: firm.fundedRules.minProfitableDays.value ?? 1,
    minDailyProfitUsd: firm.fundedRules.minDailyProfitUsd.value ?? 0,
    minWithdrawalUsd: firm.fundedRules.minWithdrawalUsd.value ?? 100,
    maxPayoutUsd:
      firm.fundedRules.maxPayoutUsd.value !== null
        ? String(firm.fundedRules.maxPayoutUsd.value)
        : '',
    viability: firm.viability,
    rulesSummary: firm.rulesSummary,
    operationalAlert: firm.operationalAlert ?? '',
  };
}

/**
 * Sem `previous`, cria o preset a partir do formulário. Ao editar, só o que o
 * usuário mudou é aplicado sobre o preset original (ver `mergeFormEdit`).
 */
export function formToPreset(form: FirmFormState, previous?: PropFirmPreset): PropFirmPreset {
  const today = new Date().toISOString().slice(0, 10);
  const edited = buildFromForm(form, today, previous);
  if (!previous) return edited;
  return mergeFormEdit(previous, buildFromForm(presetToForm(previous), today, previous), edited);
}

function buildFromForm(form: FirmFormState, today: string, previous?: PropFirmPreset): PropFirmPreset {
  // Campos que o formulário deriva de outro: se no preset original eram
  // independentes, ficam como estavam.
  const ownResetFee =
    previous && previous.pricing.resetFee.value !== previous.pricing.evaluationFee.value
      ? previous.pricing.resetFee
      : undefined;
  // Em plano por assinatura a taxa é a própria mensalidade, então uma acompanha a outra.
  const feeIsSubscription =
    previous !== undefined &&
    (previous.pricing.monthlySubscription.value ?? 0) > 0 &&
    previous.pricing.monthlySubscription.value === previous.pricing.evaluationFee.value;
  const ownPayoutCycle =
    previous &&
    previous.fundedRules.payoutCycleDays.value !== previous.fundedRules.minProfitableDays.value
      ? previous.fundedRules.payoutCycleDays
      : undefined;
  const ownFundedDailyLoss =
    previous &&
    (previous.fundedRules.dailyLossLimit.methodology !==
      previous.evaluationRules.dailyLossLimit.methodology ||
      previous.fundedRules.dailyLossLimit.amountUsd.value !==
        previous.evaluationRules.dailyLossLimit.amountUsd.value)
      ? previous.fundedRules.dailyLossLimit
      : undefined;
  const parseOptionalPositive = (raw: string): number | null => {
    const trimmed = raw.trim();
    if (!trimmed) return null;
    const num = Number(trimmed);
    return Number.isFinite(num) && num > 0 ? num : null;
  };

  const evalConsPct = parseOptionalPositive(form.evalConsistencyPct);
  const fundedConsPct = parseOptionalPositive(form.fundedConsistencyPct);
  const maxPayout = parseOptionalPositive(form.maxPayoutUsd);
  const evalConsMethod: ConsistencyMethodology = evalConsPct ? 'best_day_over_net_profit' : 'none';
  const fundedConsMethod: ConsistencyMethodology = fundedConsPct
    ? 'best_day_over_net_profit'
    : 'none';
  const evalType =
    form.phase1TargetUsd <= 0 && form.phase2TargetUsd <= 0
      ? 'Instant'
      : form.phase2TargetUsd > 0
      ? '2-Step'
      : '1-Step';

  return buildFirmPreset({
    id: form.id,
    firmId: firmIdFromName(form.name),
    planId: form.id,
    name: form.name.trim(),
    model: form.model.trim(),
    category: form.category,
    evaluationType: evalType,
    accountSize: Math.max(1000, form.accountSize),
    contractVersion: `user-${today}`,
    effectiveDate: today,
    lastVerificationDate: today,
    verificationStatus: 'user_assumed',
    pricing: {
      currency: 'USD',
      evaluationFee: makeUserAssumed(Math.max(0, form.evaluationFeeUsd), 'Definido pelo usuário', today),
      activationFee:
        form.activationFeeMissing
          ? previous &&
            (previous.pricing.activationFee.status === 'missing' ||
              previous.pricing.activationFee.value == null)
            ? previous.pricing.activationFee
            : makeMissing(
                'Valor removido ou não publicado; a taxa de ativação não é zero nem herda o valor anterior',
                today
              )
          : makeUserAssumed(Math.max(0, form.activationFeeUsd), 'Definido pelo usuário', today),
      resetFee:
        ownResetFee ??
        makeUserAssumed(Math.max(0, form.evaluationFeeUsd), 'Estimado igual à taxa', today),
      monthlySubscription: makeUserAssumed(
        feeIsSubscription ? Math.max(0, form.evaluationFeeUsd) : 0,
        'Definido pelo usuário',
        today
      ),
    },
    evaluationRules: {
      phase1TargetUsd: makeUserAssumed(Math.max(0, form.phase1TargetUsd), undefined, today),
      phase2TargetUsd: makeUserAssumed(Math.max(0, form.phase2TargetUsd), undefined, today),
      dailyLossLimit: makeDailyLossRule(
        form.dailyLossLimitUsd > 0 ? form.dailyLossLimitUsd : null,
        form.dailyLossLimitUsd > 0 ? 'balance_based' : 'none',
        'user_assumed',
        '17:00',
        'America/New_York',
        today
      ),
      maxDrawdown: makeDrawdownRule(
        Math.max(100, form.evalMaxDrawdownUsd),
        form.evalDrawdownMethod,
        form.evalDrawdownMethod.includes('intraday') ? 'equity' : 'balance',
        form.evalDrawdownMethod.includes('locked') ? 100 : null,
        'user_assumed',
        today
      ),
      minTradingDays: makeUserAssumed(Math.max(0, form.minTradingDays), undefined, today),
      maxTradingDays: makeUserAssumed(null, 'Sem limite máximo definido', today),
      consistency: makeConsistencyRule(evalConsPct, evalConsMethod, 'user_assumed', today),
      permittedStrategies: ['Configuração definida pelo usuário'],
      newsTradingRestricted: null,
      weekendHoldingRestricted: null,
    },
    fundedRules: {
      dailyLossLimit:
        ownFundedDailyLoss ??
        makeDailyLossRule(
          form.dailyLossLimitUsd > 0 ? form.dailyLossLimitUsd : null,
          form.dailyLossLimitUsd > 0 ? 'balance_based' : 'none',
          'user_assumed',
          '17:00',
          'America/New_York',
          today
        ),
      maxDrawdown: makeDrawdownRule(
        Math.max(100, form.fundedMaxDrawdownUsd),
        form.fundedDrawdownMethod,
        form.fundedDrawdownMethod.includes('intraday') ? 'equity' : 'balance',
        form.fundedDrawdownMethod.includes('locked') ? 100 : null,
        'user_assumed',
        today
      ),
      consistency: makeConsistencyRule(fundedConsPct, fundedConsMethod, 'user_assumed', today),
      profitBufferUsd: makeUserAssumed(Math.max(0, form.profitBufferUsd), undefined, today),
      minProfitableDays: makeUserAssumed(Math.max(1, form.minProfitableDays), undefined, today),
      minDailyProfitUsd: makeUserAssumed(Math.max(0, form.minDailyProfitUsd), undefined, today),
      minWithdrawalUsd: makeUserAssumed(Math.max(0, form.minWithdrawalUsd), undefined, today),
      maxPayoutUsd: makeUserAssumed(maxPayout, undefined, today),
      maxWithdrawalPct: makeUserAssumed(100, undefined, today),
      payoutFrequency: 'Definido pelo usuário',
      payoutCycleDays:
        ownPayoutCycle ?? makeUserAssumed(Math.max(1, form.minProfitableDays), undefined, today),
      profitSplitPct: makeUserAssumed(Math.max(1, Math.min(100, form.profitSplitPct)), undefined, today),
      refundOnFirstPayout: makeUserAssumed(form.refundOnFirstPayout, undefined, today),
    },
    viability: form.viability,
    rulesSummary: form.rulesSummary.trim(),
    operationalAlert: form.operationalAlert.trim() || undefined,
    isCustom: form.isCustom,
  });
}

function getVerificationBadge(status: VerificationStatus, isComplete: boolean) {
  // Stage F · a lógica de status vive na camada de apresentação (fonte única);
  // este badge apenas delega. Status desconhecido nunca vira "Verificado".
  return presentationBadge(presentPresetContractStatus(status, isComplete));
}

export function PropFirmsModule({
  firms,
  selectedFirmId,
  onApplyFirm,
  onSaveFirm,
  onDeleteFirm,
  onResetFirms,
  simulations,
  onLoadSimulation,
  onDeleteSimulation,
  onClearSimulations,
  onConsultIntent,
}: PropFirmsModuleProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<'Todas' | PropFirmCategory>('Todas');
  const [companyFilter, setCompanyFilter] = useState<string>('Todas');
  const [statusFilter, setStatusFilter] = useState<'Todos' | PresentationStatus>('Todos');
  const [editingFirm, setEditingFirm] = useState<FirmFormState | null>(null);

  const uniqueCompanies = Array.from(new Set(firms.map((f) => f.name)));
  const presetStatusOf = (firm: PropFirmPreset): PresentationStatus =>
    presentPresetContractStatus(firm.verificationStatus, validateFirmContract(firm).isCompleteForSimulation);
  const availableStatuses = Array.from(new Set(firms.map(presetStatusOf)));

  const filteredFirms = firms.filter((firm) => {
    const matchesCategory = categoryFilter === 'Todas' || firm.category === categoryFilter;
    const matchesCompany = companyFilter === 'Todas' || firm.name === companyFilter;
    const matchesStatus = statusFilter === 'Todos' || presetStatusOf(firm) === statusFilter;
    const q = searchQuery.trim().toLowerCase();
    const matchesSearch =
      !q ||
      firm.name.toLowerCase().includes(q) ||
      firm.model.toLowerCase().includes(q) ||
      firm.drawdownType.toLowerCase().includes(q);
    return matchesCategory && matchesCompany && matchesStatus && matchesSearch;
  });

  const handleOpenCreate = () => {
    setEditingFirm(createEmptyForm());
  };

  const handleSubmitEdit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingFirm || !editingFirm.name.trim()) return;
    onSaveFirm(formToPreset(editingFirm, firms.find((f) => f.id === editingFirm.id)));
    setEditingFirm(null);
  };

  const handleDownloadTransparency = () => {
    const payload = buildTransparencyExportPayload();
    safeAppendHistoryRecord({
      type: 'export_event',
      status: 'completed',
      snapshot: { kind: 'contractual_transparency_json', recordCount: payload.register.entries.length },
    });
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `propquant-transparencia-${new Date().toISOString().slice(0, 10)}.json`;
    link.click();
    URL.revokeObjectURL(url);
  };

  const handleDownloadCsv = () => {
    if (simulations.length === 0) return;
    const csv = exportSimulationsToCsv(simulations);
    // Histórico · Audit — exportação de cenários registrada.
    safeAppendHistoryRecord({
      type: 'export_event',
      status: 'completed',
      snapshot: { kind: 'simulations_csv', recordCount: simulations.length },
    });
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `propquant-simulacoes-${new Date().toISOString().slice(0, 10)}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  };

  const handleDownloadJson = () => {
    if (simulations.length === 0) return;
    safeAppendHistoryRecord({
      type: 'export_event',
      status: 'completed',
      snapshot: { kind: 'simulations_json', recordCount: simulations.length },
    });
    // Stage F · classificação explícita — simulação de usuário nunca é preset contratual.
    const blob = new Blob([JSON.stringify(classifySimulations(simulations), null, 2)], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `propquant-simulacoes-${new Date().toISOString().slice(0, 10)}.json`;
    link.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-10">
      {/* Header & Controls */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-50 sm:text-3xl text-balance">
            Banco de Regras de Prop Firms (2026) e Histórico
          </h1>
          <p className="mt-1.5 max-w-3xl text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
            Consulte, edite ou cadastre regras de mesas proprietárias para aplicar diretamente na simulação. Modelos com <strong className="text-red-600 dark:text-red-400">Trailing Intradiário</strong> são sinalizados por incompatibilidade com arbitragem.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() =>
              onConsultIntent(
                'D',
                'Compare as regras da mesa selecionada atualmente com as melhores alternativas para arbitragem em 2026 (ex: Lucid Trading, Funding Pips, FTMO), destacando riscos de consistência e drawdown.'
              )
            }
            className="inline-flex h-10 items-center gap-2 rounded-lg border border-slate-300 bg-white px-3.5 text-xs font-semibold text-slate-800 transition-colors hover:bg-slate-50 dark:border-slate-700 dark:bg-[#111827] dark:text-slate-100 dark:hover:bg-slate-800 whitespace-nowrap"
          >
            <MessageSquare className="h-3.5 w-3.5 text-emerald-500" />
            Analisar Viabilidade com IA
          </button>

          <button
            type="button"
            onClick={handleOpenCreate}
            className="inline-flex h-10 items-center gap-2 rounded-lg bg-emerald-600 px-3.5 text-xs font-semibold text-white transition-colors hover:bg-emerald-500 whitespace-nowrap"
          >
            <Plus className="h-3.5 w-3.5" />
            Nova Mesa
          </button>

          <button
            type="button"
            onClick={onResetFirms}
            title="Restaurar banco de regras padrão 2026"
            className="inline-flex h-10 items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 text-xs font-medium text-slate-600 transition-colors hover:bg-slate-50 dark:border-slate-700 dark:bg-[#111827] dark:text-slate-300 dark:hover:bg-slate-800 whitespace-nowrap"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            Restaurar 2026
          </button>
        </div>
      </div>

      {/* Filters */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-1 rounded-lg bg-slate-200/70 p-1 dark:bg-[#111827] dark:border dark:border-slate-800 w-fit">
          {(['Todas', 'CFD / Forex', 'Futuros'] as const).map((cat) => (
            <button
              key={cat}
              type="button"
              onClick={() => setCategoryFilter(cat)}
              className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                categoryFilter === cat
                  ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-800 dark:text-slate-50'
                  : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
              }`}
            >
              {cat}
            </button>
          ))}
        </div>

        <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center">
          <select
            aria-label="Filtrar por Prop Firm"
            value={companyFilter}
            onChange={(e) => setCompanyFilter(e.target.value)}
            className="h-10 rounded-lg border border-slate-300 bg-white px-3 text-xs font-medium text-slate-900 focus:border-emerald-500 focus:outline-none dark:border-slate-700 dark:bg-[#111827] dark:text-slate-100"
          >
            <option value="Todas">Todas as Prop Firms ({uniqueCompanies.length})</option>
            {uniqueCompanies.map((name) => (
              <option key={name} value={name}>
                {name}
              </option>
            ))}
          </select>

          <select
            aria-label="Filtrar por status contratual"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as 'Todos' | PresentationStatus)}
            className="h-10 rounded-lg border border-slate-300 bg-white px-3 text-xs font-medium text-slate-900 focus:border-emerald-500 focus:outline-none dark:border-slate-700 dark:bg-[#111827] dark:text-slate-100"
            data-testid="status-filter"
          >
            <option value="Todos">Status contratual: Todos ({firms.length})</option>
            {availableStatuses.map((st) => (
              <option key={st} value={st}>
                {presentationBadge(st).label} ({firms.filter((f) => presetStatusOf(f) === st).length})
              </option>
            ))}
          </select>

          <div className="relative w-full sm:w-64">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Filtrar plano ou drawdown..."
              className="h-10 w-full rounded-lg border border-slate-300 bg-white pl-9 pr-3 text-xs text-slate-900 focus:border-emerald-500 focus:outline-none dark:border-slate-700 dark:bg-[#111827] dark:text-slate-100"
            />
          </div>
        </div>
      </div>

      {/* Prop Firms Table */}
      <div className="rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-[#111827]">
        {filteredFirms.length === 0 ? (
          <div className="p-8 text-center">
            <p className="text-sm text-slate-600 dark:text-slate-400">
              Nenhuma mesa encontrada para os filtros aplicados.
            </p>
            <button
              type="button"
              onClick={() => {
                setSearchQuery('');
                setCategoryFilter('Todas');
                setCompanyFilter('Todas');
              }}
              className="mt-3 text-xs font-semibold text-emerald-600 hover:underline dark:text-emerald-400"
            >
              Limpar filtros
            </button>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-slate-200 text-xs font-medium text-slate-500 dark:border-slate-800 dark:text-slate-400">
                  <th className="px-5 py-3">Mesa & Modelo</th>
                  <th className="px-4 py-3 text-right">Conta</th>
                  <th className="px-4 py-3 text-right">Meta Total</th>
                  <th className="px-4 py-3 text-right">Drawdown (DD)</th>
                  <th className="px-4 py-3">Tipo de Drawdown</th>
                  <th className="px-4 py-3 text-right">Taxa (T)</th>
                  <th className="px-4 py-3 text-right">Split</th>
                  <th className="px-4 py-3">Avaliações</th>
                  <th className="px-5 py-3 text-right">Ações</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800/80">
                {filteredFirms.map((firm) => {
                  const isSelected = firm.id === selectedFirmId;
                  const totalTarget = firm.phase1TargetUsd + firm.phase2TargetUsd;
                  const validation = validateFirmContract(firm);
                  const badge = getVerificationBadge(
                    firm.verificationStatus,
                    validation.isCompleteForSimulation
                  );
                  const ddSwitchesInFunded =
                    firm.evaluationRules.maxDrawdown.methodology !==
                    firm.fundedRules.maxDrawdown.methodology;
                  const fundedFloorRule = describeFundedFloorRule(firm);
                  const activationFee = firm.pricing.activationFee.value;
                  return (
                    <tr
                      key={firm.id}
                      className={
                        isSelected
                          ? 'bg-emerald-500/5'
                          : 'hover:bg-slate-50 dark:hover:bg-slate-800/40'
                      }
                    >
                      <td className="px-5 py-3.5">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-semibold text-slate-900 dark:text-slate-100">
                            {firm.name}
                          </span>
                          <span
                            className={`rounded border px-1.5 py-0.5 text-[10px] font-medium ${badge.className}`}
                          >
                            {badge.label}
                          </span>
                          {/* Stage H · G8 — compatibilidade econômica do preset
                              (fonte única: assessEconomicCompatibility). */}
                          <EconomicCompatibilityBadge preset={firm} />
                          {getPolicyBadges(firm.firmId).map((text) => (
                            <span
                              key={text}
                              className="rounded border border-amber-500/30 bg-amber-500/10 px-1.5 py-0.5 text-[10px] font-medium text-amber-700 dark:text-amber-300"
                            >
                              {text}
                            </span>
                          ))}
                        </div>
                        <div className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                          {firm.model} · {firm.category} · {firm.evaluationType}
                          {firm.evaluationRules.consistency.pct.value
                            ? ` · Consist. Eval ${firm.evaluationRules.consistency.pct.value}%`
                            : ''}
                          {firm.fundedRules.consistency.pct.value
                            ? ` · Funded ${firm.fundedRules.consistency.pct.value}%`
                            : ''}
                          {firm.fundedRules.profitBufferUsd.value
                            ? ` · Buffer ${formatUsd(firm.fundedRules.profitBufferUsd.value)}`
                            : ''}
                        </div>
                        {firm.operationalAlert && (
                          <div className="mt-1 text-[11px] text-amber-700 dark:text-amber-300/90 max-w-md">
                            {firm.operationalAlert}
                          </div>
                        )}
                        {validation.ruleCaveats.map((text) => (
                          <div key={text} className="mt-1 max-w-md text-[11px] text-amber-700 dark:text-amber-300/90">
                            {text}
                          </div>
                        ))}
                      </td>
                      <td className="px-4 py-3.5 text-right font-mono text-slate-800 dark:text-slate-200">
                        {formatUsd(firm.accountSize)}
                      </td>
                      <td className="px-4 py-3.5 text-right font-mono text-slate-800 dark:text-slate-200">
                        {formatUsd(totalTarget)}
                      </td>
                      <td className="px-4 py-3.5 text-right font-mono text-slate-800 dark:text-slate-200">
                        {formatUsd(firm.maxDrawdownUsd)}
                      </td>
                      <td className="px-4 py-3.5 text-xs text-slate-700 dark:text-slate-300 whitespace-nowrap">
                        <div>{firm.drawdownType}</div>
                        {ddSwitchesInFunded && (
                          <div className="text-[10px] text-amber-600 dark:text-amber-400">
                            Muda na Funded
                          </div>
                        )}
                        {fundedFloorRule && (
                          <div className="mt-0.5 max-w-44 whitespace-normal text-[10px] text-slate-500 dark:text-slate-400">
                            Funded: {fundedFloorRule}
                          </div>
                        )}
                      </td>
                      <td className="px-4 py-3.5 text-right font-mono text-slate-800 dark:text-slate-200 whitespace-nowrap">
                        <div>{formatUsd(firm.evaluationFeeUsd)}</div>
                        {activationFee === null ? (
                          <div className="text-[10px] text-amber-600 dark:text-amber-400">
                            ativ. não publicada
                          </div>
                        ) : activationFee > 0 ? (
                          <div className="text-[10px] text-slate-500 dark:text-slate-400">
                            +{formatUsd(activationFee)} ativ.
                          </div>
                        ) : null}
                      </td>
                      <td className="px-4 py-3.5 text-right font-mono text-slate-800 dark:text-slate-200">
                        {firm.profitSplitPct}%
                      </td>
                      <td className="px-4 py-3.5 text-xs font-semibold whitespace-nowrap">
                        <FirmRatingsList firm={firm} />
                      </td>
                      <td className="px-5 py-3.5 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => onApplyFirm(firm)}
                            className={`rounded-md px-2.5 py-1.5 text-xs font-semibold transition-colors ${
                              isSelected
                                ? 'bg-emerald-600 text-white'
                                : 'border border-slate-300 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700'
                            }`}
                          >
                            {isSelected ? 'Ativa' : 'Aplicar'}
                          </button>
                          <button
                            type="button"
                            aria-label={`Editar ${firm.name}`}
                            onClick={() => setEditingFirm(presetToForm(firm))}
                            className="rounded-md p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100"
                          >
                            <Edit3 className="h-3.5 w-3.5" />
                          </button>
                          {firm.isCustom && (
                            <button
                              type="button"
                              aria-label={`Excluir ${firm.name}`}
                              onClick={() => onDeleteFirm(firm.id)}
                              className="rounded-md p-1.5 text-red-500 hover:bg-red-500/10"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Stage F · Transparência contratual — evidência, registro, cenários, cards */}
      <div className="space-y-6" data-testid="propfirms-transparency-section">
        <div className="rounded-xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-[#111827]">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
                Transparência Contratual — Evidência, Incerteza e Cenários
              </h2>
              <p className="mt-0.5 max-w-3xl text-xs text-slate-500 dark:text-slate-400">
                Status, fontes e pendências vêm do registro de incerteza e da evidência oficial (fonte única em
                docs/audit). LucidDaily permanece visível com conflito de consistência não resolvido (0 presets) —
                nunca é removido silenciosamente. Cenários hipotéticos são marcados e não entram no catálogo.
              </p>
            </div>
            <button
              type="button"
              onClick={handleDownloadTransparency}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-50 dark:border-slate-700 dark:bg-[#0F1624] dark:text-slate-200"
              data-testid="export-transparency"
            >
              <Download className="h-3.5 w-3.5" />
              Exportar transparência (.json)
            </button>
          </div>
          <ContractualTransparencySummary />
        </div>

        <LucidProgramStatusCards />

        <div className="rounded-xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-[#111827]">
          <h2 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
            Explorador de Evidência Contratual
          </h2>
          <p className="mb-4 mt-0.5 text-xs text-slate-500 dark:text-slate-400">
            Cada fonte informa programa, escopo (compartilhada vs programa), campos citados no registro e link
            oficial. Conflitos exibem TODAS as fontes em disputa — nenhuma é selecionada automaticamente.
          </p>
          <EvidenceExplorer />
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-[#111827]">
          <h2 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
            Registro de Incerteza Contratual ({UNCERTAINTY_ENTRY_COUNT} entradas)
          </h2>
          <p className="mb-4 mt-0.5 text-xs text-slate-500 dark:text-slate-400">
            Cada campo abre com firma, programa, tamanho, status, valor (quando verificado), fontes, questão, presets
            impactados e última verificação — sem precisar abrir os JSONs.
          </p>
          <UncertaintyRegisterPanel />
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-[#111827]">
          <h2 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
            Classificação de Cenários — Hipotético vs Documentado
          </h2>
          <p className="mb-4 mt-0.5 text-xs text-slate-500 dark:text-slate-400">
            Cenários de sensibilidade da Stage E: hipotéticos nunca viram presets; o documentado é aritmética de
            tabela, não garantia futura.
          </p>
          <ScenarioClassificationPanel />
        </div>
      </div>

      {/* Saved Simulations History */}
      <div className="rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-[#111827]">
        <div className="flex flex-col gap-3 border-b border-slate-200 px-6 py-4 sm:flex-row sm:items-center sm:justify-between dark:border-slate-800">
          <div>
            <h2 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
              Histórico de Simulações Salvas ({simulations.length})
            </h2>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
              Persistido localmente no navegador para comparação rápida entre setups e corretoras.
            </p>
            <p className="mt-1 max-w-3xl text-xs text-slate-500 dark:text-slate-400">
              Cenários A e B são resultados no caixa externo. {PAYOUT_CASH_DISCLOSURE}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={simulations.length === 0}
              onClick={handleDownloadCsv}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 disabled:opacity-40 dark:border-slate-700 dark:bg-[#0B0F17] dark:text-slate-200 dark:hover:bg-slate-800"
            >
              <Download className="h-3.5 w-3.5" />
              Exportar CSV
            </button>
            <button
              type="button"
              disabled={simulations.length === 0}
              onClick={handleDownloadJson}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 disabled:opacity-40 dark:border-slate-700 dark:bg-[#0B0F17] dark:text-slate-200 dark:hover:bg-slate-800"
            >
              <Download className="h-3.5 w-3.5" />
              JSON
            </button>
            {simulations.length > 0 && (
              <button
                type="button"
                onClick={onClearSimulations}
                className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-red-500/30 px-3 text-xs font-medium text-red-600 hover:bg-red-500/10 dark:text-red-400"
              >
                Limpar histórico
              </button>
            )}
          </div>
        </div>

        {simulations.length === 0 ? (
          <div className="p-8 text-center">
            <p className="text-sm text-slate-600 dark:text-slate-400">
              Nenhuma simulação salva ainda. Ajuste os parâmetros na barra superior e clique em{' '}
              <strong className="text-slate-800 dark:text-slate-200">Salvar simulação</strong> para registrar cenários aqui.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-slate-200 text-xs font-medium text-slate-500 dark:border-slate-800 dark:text-slate-400">
                  <th className="px-6 py-3">Data / Mesa</th>
                  <th className="px-4 py-3 text-right">Fator F</th>
                  <th className="px-4 py-3 text-right">Cenário A</th>
                  <th className="px-4 py-3 text-right">Cenário B (1º)</th>
                  <th className="px-4 py-3 text-right">Saques por jornada (Monte Carlo)</th>
                  <th className="px-4 py-3 text-right">L_M / L_C ({simulations[0]?.instrumentId})</th>
                  <th className="px-4 py-3 text-right">Depósito Real</th>
                  <th className="px-6 py-3 text-right">Ações</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800/80">
                {simulations.map((sim) => (
                  <tr key={sim.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                    <td className="px-6 py-3">
                      <div className="font-medium text-slate-900 dark:text-slate-100">
                        {sim.firmName} — {sim.firmModel}
                        <HedgeStatusTag firmId={firmIdFromName(sim.firmName)} className="ml-1.5" />
                      </div>
                      <div className="text-xs text-slate-500 dark:text-slate-400">
                        {new Date(sim.createdAt).toLocaleString('pt-BR')} · Bônus {sim.bonusPct}%
                      </div>
                      {(() => {
                        // R6 · selo de qualidade de evidência — ilustrativo nunca é verde.
                        const badge = deriveEvidenceBadge(sim);
                        const tone =
                          badge.tone === 'emerald'
                            ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                            : badge.tone === 'sky'
                              ? 'bg-sky-500/15 text-sky-700 dark:text-sky-300'
                              : badge.tone === 'amber'
                                ? 'bg-amber-500/15 text-amber-700 dark:text-amber-300'
                                : badge.tone === 'rose'
                                  ? 'bg-red-500/15 text-red-700 dark:text-red-300'
                                  : 'bg-slate-500/15 text-slate-600 dark:text-slate-400';
                        return (
                          <span
                            title={
                              sim.calibrationSnapshot
                                ? `Registro ${sim.calibrationSnapshot.registryVersion} · engine ${sim.engineVersion ?? 'pré-R6'}`
                                : 'Cenário pré-R6: evidência desconhecida (nunca inferida)'
                            }
                            className={`mt-1 inline-block rounded-full px-2 py-0.5 text-[10px] font-bold ${tone}`}
                          >
                            {badge.label}
                          </span>
                        );
                      })()}
                      {sim.keyOutputs && getEngineMismatchNotice(sim.engineVersion) && (
                        <div className="mt-1 text-[10px] text-amber-700 dark:text-amber-300">
                          {getEngineMismatchNotice(sim.engineVersion)}
                        </div>
                      )}
                      {sim.evidenceSnapshot?.ruleCaveats?.map((text) => (
                        <div key={text} className="mt-1 max-w-xs text-[10px] text-amber-700 dark:text-amber-300">
                          {text}
                        </div>
                      ))}
                    </td>
                    <td className="px-4 py-3 text-right font-mono text-slate-800 dark:text-slate-200">
                      {formatFactor(sim.hedgeFactor)}x
                    </td>
                    <td className="px-4 py-3 text-right font-mono text-emerald-600 dark:text-emerald-400">
                      {formatUsd(sim.scenarioANet, true)}
                    </td>
                    <td
                      className={`px-4 py-3 text-right font-mono ${
                        sim.scenarioBFirstNet >= 0
                          ? 'text-emerald-600 dark:text-emerald-400'
                          : 'text-amber-600 dark:text-amber-400'
                      }`}
                    >
                      {formatUsd(sim.scenarioBFirstNet, true)}
                    </td>
                    <td className="px-4 py-3 text-right font-mono text-xs text-slate-800 dark:text-slate-200">
                      {(() => {
                        const cash = payoutCashFromKeyOutputs(sim.keyOutputs);
                        const show = (value: number | null | undefined) =>
                          value == null ? 'não registrado' : formatUsd(value);
                        // R3.10 · keyOutputs passou a carregar também rótulos
                        // textuais: números são lidos só quando são números.
                        const num = (key: string): number | null => {
                          const value = sim.keyOutputs?.[key];
                          return typeof value === 'number' ? value : null;
                        };
                        const openCount = num('openAtHorizonCount');
                        const openRate = num('openAtHorizonRatePct');
                        const terminalValue = num('terminalAccountValueUsd');
                        const peakSource = sim.keyOutputs?.intradayPeakSource;
                        const peakDays = num('syntheticIntradayPeakDays');
                        const peakAvg = num('avgSyntheticIntradayPeakOffsetUsd');
                        return (
                          <>
                            <div>bruto debitado: {show(cash?.grossAccountDebitUsd)}</div>
                            <div>líquido recebido: {show(cash?.netPayoutReceiptUsd)}</div>
                            <div>equity de trading final: {show(cash?.endingTradingEquityUsd)}</div>
                            <div>
                              abertas no horizonte:{' '}
                              {openCount == null
                                ? 'não registrado'
                                : `${openCount} (${
                                    openRate?.toFixed(1) ?? '0.0'
                                  }%) · valor terminal ${formatUsd(terminalValue ?? 0)}`}
                            </div>
                            {/* R3.10 · premissa sintética do pico intradiário, sem eufemismo */}
                            <div data-testid="saved-intraday-peak">
                              pico intradiário:{' '}
                              {peakSource == null
                                ? 'não registrado'
                                : peakSource === 'synthetic_uniform_of_tp'
                                  ? `SINTÉTICO · ${(peakDays ?? 0).toLocaleString(
                                      'pt-BR'
                                    )} dias-runs · média ${formatUsd(
                                      peakAvg ?? 0
                                    )} (premissa, não observação)`
                                  : 'não se aplica (sem drawdown trailing intradiário)'}
                            </div>
                          </>
                        );
                      })()}
                    </td>
                    <td className="px-4 py-3 text-right font-mono text-slate-800 dark:text-slate-200">
                      {formatLot(sim.propFirmLot)} / {formatLot(sim.brokerHedgeLot)} ({sim.instrumentId})
                    </td>
                    <td className="px-4 py-3 text-right font-mono text-slate-900 dark:text-slate-100">
                      {formatUsd(sim.realDepositUsd)}
                    </td>
                    <td className="px-6 py-3 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => onLoadSimulation(sim)}
                          className="rounded-md border border-slate-300 px-2.5 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                        >
                          Carregar
                        </button>
                        <button
                          type="button"
                          aria-label="Excluir simulação"
                          onClick={() => onDeleteSimulation(sim.id)}
                          className="rounded-md p-1.5 text-red-500 hover:bg-red-500/10"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Edit / Create Firm Modal */}
      {editingFirm && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
          aria-labelledby="edit-firm-title"
        >
          <form
            onSubmit={handleSubmitEdit}
            className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-xl border border-slate-200 bg-white p-6 shadow-xl dark:border-slate-800 dark:bg-[#111827]"
          >
            <div className="flex items-center justify-between border-b border-slate-200 pb-4 dark:border-slate-800">
              <h3
                id="edit-firm-title"
                className="font-display text-lg font-semibold text-slate-900 dark:text-slate-50"
              >
                {editingFirm.name ? `Editar Regra — ${editingFirm.name}` : 'Cadastrar Nova Mesa'}
              </h3>
              <button
                type="button"
                aria-label="Fechar modal"
                onClick={() => setEditingFirm(null)}
                className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Nome da Mesa
                </label>
                <input
                  required
                  type="text"
                  value={editingFirm.name}
                  onChange={(e) => setEditingFirm({ ...editingFirm, name: e.target.value })}
                  className="mt-1.5 h-10 w-full rounded-lg border border-slate-300 bg-slate-50 px-3 text-sm text-slate-900 dark:border-slate-700 dark:bg-[#0B0F17] dark:text-slate-100"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Modelo / Plano
                </label>
                <input
                  required
                  type="text"
                  value={editingFirm.model}
                  onChange={(e) => setEditingFirm({ ...editingFirm, model: e.target.value })}
                  className="mt-1.5 h-10 w-full rounded-lg border border-slate-300 bg-slate-50 px-3 text-sm text-slate-900 dark:border-slate-700 dark:bg-[#0B0F17] dark:text-slate-100"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Categoria
                </label>
                <select
                  value={editingFirm.category}
                  onChange={(e) =>
                    setEditingFirm({
                      ...editingFirm,
                      category: e.target.value as PropFirmCategory,
                    })
                  }
                  className="mt-1.5 h-10 w-full rounded-lg border border-slate-300 bg-slate-50 px-3 text-sm text-slate-900 dark:border-slate-700 dark:bg-[#0B0F17] dark:text-slate-100"
                >
                  <option value="CFD / Forex">CFD / Forex</option>
                  <option value="Futuros">Futuros</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Tamanho da Conta ($)
                </label>
                <input
                  type="number"
                  min={1000}
                  value={editingFirm.accountSize}
                  onChange={(e) =>
                    setEditingFirm({ ...editingFirm, accountSize: Number(e.target.value) })
                  }
                  className="mt-1.5 h-10 w-full rounded-lg border border-slate-300 bg-slate-50 px-3 font-mono text-sm text-slate-900 dark:border-slate-700 dark:bg-[#0B0F17] dark:text-slate-100"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Taxa de Avaliação (T_eval $)
                </label>
                <input
                  type="number"
                  min={0}
                  value={editingFirm.evaluationFeeUsd}
                  onChange={(e) =>
                    setEditingFirm({ ...editingFirm, evaluationFeeUsd: Number(e.target.value) })
                  }
                  className="mt-1.5 h-10 w-full rounded-lg border border-slate-300 bg-slate-50 px-3 font-mono text-sm text-slate-900 dark:border-slate-700 dark:bg-[#0B0F17] dark:text-slate-100"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Taxa de Ativação Funded (T_act $)
                </label>
                <input
                  type="number"
                  min={0}
                  value={editingFirm.activationFeeMissing ? '' : editingFirm.activationFeeUsd}
                  placeholder={editingFirm.activationFeeMissing ? 'não publicada' : undefined}
                  onChange={(e) =>
                    setEditingFirm({
                      ...editingFirm,
                      activationFeeUsd: e.target.value === '' ? 0 : Number(e.target.value),
                      activationFeeMissing: e.target.value === '',
                    })
                  }
                  className="mt-1.5 h-10 w-full rounded-lg border border-slate-300 bg-slate-50 px-3 font-mono text-sm text-slate-900 dark:border-slate-700 dark:bg-[#0B0F17] dark:text-slate-100"
                />
                {editingFirm.activationFeeMissing && (
                  <div className="mt-1 text-[10px] text-amber-600 dark:text-amber-400">
                    Valor oficial não publicado; deixe em branco para preservar “ausente”.
                  </div>
                )}
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Meta Fase 1 ($)
                </label>
                <input
                  type="number"
                  min={0}
                  value={editingFirm.phase1TargetUsd}
                  onChange={(e) =>
                    setEditingFirm({ ...editingFirm, phase1TargetUsd: Number(e.target.value) })
                  }
                  className="mt-1.5 h-10 w-full rounded-lg border border-slate-300 bg-slate-50 px-3 font-mono text-sm text-slate-900 dark:border-slate-700 dark:bg-[#0B0F17] dark:text-slate-100"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Meta Fase 2 ($)
                </label>
                <input
                  type="number"
                  min={0}
                  value={editingFirm.phase2TargetUsd}
                  onChange={(e) =>
                    setEditingFirm({ ...editingFirm, phase2TargetUsd: Number(e.target.value) })
                  }
                  className="mt-1.5 h-10 w-full rounded-lg border border-slate-300 bg-slate-50 px-3 font-mono text-sm text-slate-900 dark:border-slate-700 dark:bg-[#0B0F17] dark:text-slate-100"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Drawdown Avaliação ($)
                </label>
                <input
                  type="number"
                  min={100}
                  value={editingFirm.evalMaxDrawdownUsd}
                  onChange={(e) =>
                    setEditingFirm({ ...editingFirm, evalMaxDrawdownUsd: Number(e.target.value) })
                  }
                  className="mt-1.5 h-10 w-full rounded-lg border border-slate-300 bg-slate-50 px-3 font-mono text-sm text-slate-900 dark:border-slate-700 dark:bg-[#0B0F17] dark:text-slate-100"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Metodologia DD (Avaliação)
                </label>
                <select
                  value={editingFirm.evalDrawdownMethod}
                  onChange={(e) =>
                    setEditingFirm({
                      ...editingFirm,
                      evalDrawdownMethod: e.target.value as DrawdownMethodology,
                    })
                  }
                  className="mt-1.5 h-10 w-full rounded-lg border border-slate-300 bg-slate-50 px-3 text-sm text-slate-900 dark:border-slate-700 dark:bg-[#0B0F17] dark:text-slate-100"
                >
                  <option value="static">Estático</option>
                  <option value="trailing_eod">Trailing EOD</option>
                  <option value="trailing_eod_locked">Trailing EOD com trava (padrão +$100)</option>
                  <option value="trailing_intraday">Trailing Intradiário</option>
                  <option value="trailing_intraday_locked">Trailing Intradiário com trava (padrão +$100)</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Drawdown Funded ($)
                </label>
                <input
                  type="number"
                  min={100}
                  value={editingFirm.fundedMaxDrawdownUsd}
                  onChange={(e) =>
                    setEditingFirm({ ...editingFirm, fundedMaxDrawdownUsd: Number(e.target.value) })
                  }
                  className="mt-1.5 h-10 w-full rounded-lg border border-slate-300 bg-slate-50 px-3 font-mono text-sm text-slate-900 dark:border-slate-700 dark:bg-[#0B0F17] dark:text-slate-100"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Metodologia DD (Funded)
                </label>
                <select
                  value={editingFirm.fundedDrawdownMethod}
                  onChange={(e) =>
                    setEditingFirm({
                      ...editingFirm,
                      fundedDrawdownMethod: e.target.value as DrawdownMethodology,
                    })
                  }
                  className="mt-1.5 h-10 w-full rounded-lg border border-slate-300 bg-slate-50 px-3 text-sm text-slate-900 dark:border-slate-700 dark:bg-[#0B0F17] dark:text-slate-100"
                >
                  <option value="static">Estático</option>
                  <option value="trailing_eod">Trailing EOD</option>
                  <option value="trailing_eod_locked">Trailing EOD com trava (padrão +$100)</option>
                  <option value="trailing_intraday">Trailing Intradiário</option>
                  <option value="trailing_intraday_locked">Trailing Intradiário com trava (padrão +$100)</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Perda Máxima Diária (0 = Sem limite)
                </label>
                <input
                  type="number"
                  min={0}
                  value={editingFirm.dailyLossLimitUsd}
                  onChange={(e) =>
                    setEditingFirm({ ...editingFirm, dailyLossLimitUsd: Number(e.target.value) })
                  }
                  className="mt-1.5 h-10 w-full rounded-lg border border-slate-300 bg-slate-50 px-3 font-mono text-sm text-slate-900 dark:border-slate-700 dark:bg-[#0B0F17] dark:text-slate-100"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Buffer de Lucro Funded ($)
                </label>
                <input
                  type="number"
                  min={0}
                  value={editingFirm.profitBufferUsd}
                  onChange={(e) =>
                    setEditingFirm({ ...editingFirm, profitBufferUsd: Number(e.target.value) })
                  }
                  className="mt-1.5 h-10 w-full rounded-lg border border-slate-300 bg-slate-50 px-3 font-mono text-sm text-slate-900 dark:border-slate-700 dark:bg-[#0B0F17] dark:text-slate-100"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Consistência Eval (% · vazio = livre)
                </label>
                <input
                  type="number"
                  min={1}
                  max={100}
                  value={editingFirm.evalConsistencyPct}
                  onChange={(e) =>
                    setEditingFirm({ ...editingFirm, evalConsistencyPct: e.target.value })
                  }
                  placeholder="Livre"
                  className="mt-1.5 h-10 w-full rounded-lg border border-slate-300 bg-slate-50 px-3 font-mono text-sm text-slate-900 dark:border-slate-700 dark:bg-[#0B0F17] dark:text-slate-100"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Consistência Funded (% · vazio = livre)
                </label>
                <input
                  type="number"
                  min={1}
                  max={100}
                  value={editingFirm.fundedConsistencyPct}
                  onChange={(e) =>
                    setEditingFirm({ ...editingFirm, fundedConsistencyPct: e.target.value })
                  }
                  placeholder="Livre"
                  className="mt-1.5 h-10 w-full rounded-lg border border-slate-300 bg-slate-50 px-3 font-mono text-sm text-slate-900 dark:border-slate-700 dark:bg-[#0B0F17] dark:text-slate-100"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Mín. Dias Lucrativos (Payout)
                </label>
                <input
                  type="number"
                  min={1}
                  value={editingFirm.minProfitableDays}
                  onChange={(e) =>
                    setEditingFirm({ ...editingFirm, minProfitableDays: Number(e.target.value) })
                  }
                  className="mt-1.5 h-10 w-full rounded-lg border border-slate-300 bg-slate-50 px-3 font-mono text-sm text-slate-900 dark:border-slate-700 dark:bg-[#0B0F17] dark:text-slate-100"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Lucro Mín. Diário Qualificado ($)
                </label>
                <input
                  type="number"
                  min={0}
                  value={editingFirm.minDailyProfitUsd}
                  onChange={(e) =>
                    setEditingFirm({ ...editingFirm, minDailyProfitUsd: Number(e.target.value) })
                  }
                  className="mt-1.5 h-10 w-full rounded-lg border border-slate-300 bg-slate-50 px-3 font-mono text-sm text-slate-900 dark:border-slate-700 dark:bg-[#0B0F17] dark:text-slate-100"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Saque Mínimo ($)
                </label>
                <input
                  type="number"
                  min={0}
                  value={editingFirm.minWithdrawalUsd}
                  onChange={(e) =>
                    setEditingFirm({ ...editingFirm, minWithdrawalUsd: Number(e.target.value) })
                  }
                  className="mt-1.5 h-10 w-full rounded-lg border border-slate-300 bg-slate-50 px-3 font-mono text-sm text-slate-900 dark:border-slate-700 dark:bg-[#0B0F17] dark:text-slate-100"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Teto de Payout ($ · vazio = não informado)
                </label>
                <input
                  type="number"
                  min={0}
                  value={editingFirm.maxPayoutUsd}
                  onChange={(e) =>
                    setEditingFirm({ ...editingFirm, maxPayoutUsd: e.target.value })
                  }
                  placeholder="Não informado"
                  className="mt-1.5 h-10 w-full rounded-lg border border-slate-300 bg-slate-50 px-3 font-mono text-sm text-slate-900 dark:border-slate-700 dark:bg-[#0B0F17] dark:text-slate-100"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Profit Split (%)
                </label>
                <input
                  type="number"
                  min={1}
                  max={100}
                  value={editingFirm.profitSplitPct}
                  onChange={(e) =>
                    setEditingFirm({ ...editingFirm, profitSplitPct: Number(e.target.value) })
                  }
                  className="mt-1.5 h-10 w-full rounded-lg border border-slate-300 bg-slate-50 px-3 font-mono text-sm text-slate-900 dark:border-slate-700 dark:bg-[#0B0F17] dark:text-slate-100"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Rótulo próprio (não altera as avaliações)
                </label>
                <select
                  value={editingFirm.viability}
                  onChange={(e) =>
                    setEditingFirm({
                      ...editingFirm,
                      viability: e.target.value as ArbitrageViability,
                    })
                  }
                  className="mt-1.5 h-10 w-full rounded-lg border border-slate-300 bg-slate-50 px-3 text-sm text-slate-900 dark:border-slate-700 dark:bg-[#0B0F17] dark:text-slate-100"
                >
                  <option value="Ideal">Ideal</option>
                  <option value="Moderada">Moderada</option>
                  <option value="Incompatível">Incompatível</option>
                  <option value="Não avaliada">Não avaliada</option>
                </select>
              </div>

              <div className="sm:col-span-2 flex items-center gap-3 pt-1">
                <input
                  id="edit-refund"
                  type="checkbox"
                  checked={editingFirm.refundOnFirstPayout}
                  onChange={(e) =>
                    setEditingFirm({ ...editingFirm, refundOnFirstPayout: e.target.checked })
                  }
                  className="h-4 w-4 rounded border-slate-300 text-emerald-600 focus:ring-emerald-500"
                />
                <label
                  htmlFor="edit-refund"
                  className="text-xs font-medium text-slate-700 dark:text-slate-300"
                >
                  Reembolsa taxa de avaliação (+T_eval) no 1º payout
                </label>
              </div>

              <div className="sm:col-span-2">
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Resumo das Regras e Notas Contratuais
                </label>
                <textarea
                  rows={2}
                  value={editingFirm.rulesSummary}
                  onChange={(e) =>
                    setEditingFirm({ ...editingFirm, rulesSummary: e.target.value })
                  }
                  className="mt-1.5 w-full rounded-lg border border-slate-300 bg-slate-50 p-3 text-sm text-slate-900 dark:border-slate-700 dark:bg-[#0B0F17] dark:text-slate-100"
                />
              </div>

              <div className="sm:col-span-2">
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Alerta Operacional (Opcional)
                </label>
                <input
                  type="text"
                  value={editingFirm.operationalAlert}
                  onChange={(e) =>
                    setEditingFirm({ ...editingFirm, operationalAlert: e.target.value })
                  }
                  placeholder="Ex: Regra de consistência de 30% ou Trailing EOD"
                  className="mt-1.5 h-10 w-full rounded-lg border border-slate-300 bg-slate-50 px-3 text-sm text-slate-900 dark:border-slate-700 dark:bg-[#0B0F17] dark:text-slate-100"
                />
              </div>
            </div>

            <div className="mt-6 flex items-center justify-end gap-3 border-t border-slate-200 pt-4 dark:border-slate-800">
              <button
                type="button"
                onClick={() => setEditingFirm(null)}
                className="rounded-lg border border-slate-300 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
              >
                Cancelar
              </button>
              <button
                type="submit"
                className="rounded-lg bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-500"
              >
                Salvar Regra (Premissa Usuário)
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
