import { BookmarkPlus, Check, Moon, Sun, AlertTriangle } from 'lucide-react';
import { useState } from 'react';
import {
  getEditedPresetNotice,
  getFirmPolicyAlert,
  getHedgingAssessment,
  getModelGapsNotice,
} from '../data/firmPolicies';
import { FacetEvidenceStatus, PropFirmPreset, ThemeMode } from '../types/quant';
import { formatFactor, formatLot, formatUsd, getScalingLimit } from '../utils/quantEngine';
import { DEFAULT_PRESET_ID, getDefaultPreset, getStalePresetNotice } from '../data/catalogBase';
import { FirmRatingsList } from './FirmRatingsList';
import { HedgeStatusTag } from './HedgeStatusTag';

/**
 * Stage B · decisão obrigatória 1: o relógio de reset exibido nunca pode
 * parecer informação contratual verificada quando é fallback técnico.
 * Ausência de status = registro pré-Stage-B → tratado como não verificado.
 */
function clockProvenanceNote(status: FacetEvidenceStatus | undefined): string {
  if (status === 'evidenced') return '';
  if (status === 'technical_default') return ' · padrão técnico (não verificado)';
  return ' · não verificado';
}

interface ContextToolbarProps {
  firms: PropFirmPreset[];
  selectedFirmId: string;
  onSelectFirm: (firmId: string) => void;
  theme: ThemeMode;
  onToggleTheme: () => void;
  onSaveSimulation: () => void;
  hedgeFactor: number;
  propFirmLot: number;
  /** Lote da mesa em minis de futuros; ausente quando o ativo não tem conversão. */
  propFirmMinis?: number | null;
  brokerHedgeLot: number;
  realDepositUsd: number;
}

export function ContextToolbar({
  firms,
  selectedFirmId,
  onSelectFirm,
  theme,
  onToggleTheme,
  onSaveSimulation,
  hedgeFactor,
  propFirmLot,
  propFirmMinis = null,
  brokerHedgeLot,
  realDepositUsd,
}: ContextToolbarProps) {
  const [savedFeedback, setSavedFeedback] = useState(false);
  const activeFirm = firms.find((f) => f.id === selectedFirmId) ?? getDefaultPreset(firms);
  const policyAlert = getFirmPolicyAlert(activeFirm?.firmId);
  const modelGaps = getModelGapsNotice(activeFirm);
  const editedNotice = activeFirm ? getEditedPresetNotice(activeFirm) : undefined;

  const staleNotice = activeFirm ? getStalePresetNotice(activeFirm) : undefined;

  const firmNames = Array.from(new Set(firms.map((f) => f.name)));
  const selectedCompanyName = activeFirm?.name ?? firmNames[0] ?? '';
  const plansForCompany = firms.filter((f) => f.name === selectedCompanyName);

  // Funded nova: o Scaling Plan começa na primeira faixa.
  const fundedStart = activeFirm ? getScalingLimit(activeFirm, 0) : undefined;
  const miniLimits = [
    { label: 'limite da mesa', minis: activeFirm?.positionLimits?.maxMiniLots },
    { label: 'início da funded', minis: fundedStart?.maxMiniLots },
  ].filter((l): l is { label: string; minis: number } => l.minis != null);

  const handleSelectCompany = (companyName: string) => {
    const plans = firms.filter((f) => f.name === companyName);
    // A Lucid tem um registro legado mais permissivo na frente da lista.
    const firstPlan = plans.find((f) => f.id === DEFAULT_PRESET_ID) ?? plans[0];
    if (firstPlan) {
      onSelectFirm(firstPlan.id);
    }
  };

  const handleSave = () => {
    onSaveSimulation();
    setSavedFeedback(true);
    window.setTimeout(() => setSavedFeedback(false), 1800);
  };

  return (
    <section
      aria-label="Barra de contexto da simulação"
      className="border-b border-slate-200 bg-slate-100/70 dark:border-slate-800/80 dark:bg-[#0D1320]"
    >
      <div className="mx-auto flex max-w-[1440px] flex-col gap-4 px-4 py-4 sm:px-6 lg:flex-row lg:items-center lg:justify-between lg:px-8">
        <div className="flex flex-wrap items-end gap-3">
          <div className="flex flex-col gap-1 min-w-[180px] sm:min-w-[200px]">
            <label
              htmlFor="active-firm-company-select"
              className="text-xs font-medium text-slate-500 dark:text-slate-400"
            >
              Prop Firm
            </label>
            <select
              id="active-firm-company-select"
              value={selectedCompanyName}
              onChange={(e) => handleSelectCompany(e.target.value)}
              className="h-10 rounded-lg border border-slate-300 bg-white px-3 text-sm font-medium text-slate-900 transition-colors focus:border-emerald-500 focus:outline-none dark:border-slate-700 dark:bg-[#111827] dark:text-slate-100"
            >
              {firmNames.map((name) => (
                <option key={name} value={name}>
                  {name}
                </option>
              ))}
            </select>
          </div>

          <div className="flex flex-col gap-1 min-w-[210px] sm:min-w-[250px]">
            <label
              htmlFor="active-plan-select"
              className="text-xs font-medium text-slate-500 dark:text-slate-400"
            >
              Plano ({plansForCompany.length})
            </label>
            <select
              id="active-plan-select"
              value={activeFirm?.id ?? ''}
              onChange={(e) => onSelectFirm(e.target.value)}
              className="h-10 rounded-lg border border-slate-300 bg-white px-3 text-sm font-medium text-slate-900 transition-colors focus:border-emerald-500 focus:outline-none dark:border-slate-700 dark:bg-[#111827] dark:text-slate-100"
            >
              {plansForCompany.map((plan) => (
                <option key={plan.id} value={plan.id}>
                  {plan.model} ({plan.drawdownType})
                </option>
              ))}
            </select>
          </div>

          {activeFirm && (
            <div className="flex items-center gap-2 pb-2.5 text-xs text-slate-600 dark:text-slate-400">
              <span>{activeFirm.category}</span>
              <span aria-hidden="true">·</span>
              <span className="font-mono">{formatUsd(activeFirm.accountSize)}</span>
              <span aria-hidden="true">·</span>
              <FirmRatingsList firm={activeFirm} />
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-4 lg:gap-6">
          <div className="grid grid-cols-2 gap-4 sm:grid-cols-4 sm:gap-6">
            <div>
              <div className="text-xs text-slate-500 dark:text-slate-400">Fator de Hedge (F)</div>
              <div className="font-mono text-sm font-semibold text-slate-900 dark:text-slate-50">
                {formatFactor(hedgeFactor)}x
              </div>
            </div>
            <div>
              <div className="text-xs text-slate-500 dark:text-slate-400">Lote Mesa (L_M)</div>
              <div className="font-mono text-sm font-semibold text-slate-900 dark:text-slate-50">
                {formatLot(propFirmLot)}
              </div>
              {miniLimits.map(({ label, minis }) => {
                const exceeds = propFirmMinis !== null && propFirmMinis > minis + 1e-9;
                return (
                  <div
                    key={label}
                    className={
                      exceeds
                        ? 'text-[10px] font-semibold text-amber-600 dark:text-amber-400'
                        : 'text-[10px] text-slate-400 dark:text-slate-500'
                    }
                  >
                    {exceeds
                      ? `⚠ ≈ ${formatLot(propFirmMinis!)} minis: excede ${label} de ${minis}`
                      : `${label}: ${minis} minis`}
                  </div>
                );
              })}
              {activeFirm?.positionLimits?.maxLots !== undefined && (
                <div className="text-[10px] text-slate-400 dark:text-slate-500">
                  {activeFirm.positionLimits.maxLots == null
                    ? 'sem teto de lote (firmante)'
                    : `limite do firmante: ${activeFirm.positionLimits.maxLots} lots`}
                </div>
              )}
            </div>
            <div>
              <div className="text-xs text-slate-500 dark:text-slate-400">Lote Corretora (L_C)</div>
              <div className="font-mono text-sm font-semibold text-emerald-600 dark:text-emerald-400">
                {formatLot(brokerHedgeLot)}
              </div>
              <HedgeStatusTag firmId={activeFirm?.firmId} className="mt-0.5" />
            </div>
            <div>
              <div className="text-xs text-slate-500 dark:text-slate-400">Depósito Real</div>
              <div className="font-mono text-sm font-semibold text-slate-900 dark:text-slate-50">
                {formatUsd(realDepositUsd)}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleSave}
              className="inline-flex h-10 items-center gap-2 rounded-lg border border-slate-300 bg-white px-3.5 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-50 dark:border-slate-700 dark:bg-[#111827] dark:text-slate-200 dark:hover:bg-slate-800 whitespace-nowrap shrink-0"
            >
              {savedFeedback ? (
                <>
                  <Check className="h-3.5 w-3.5 text-emerald-500" />
                  Salvo no histórico
                </>
              ) : (
                <>
                  <BookmarkPlus className="h-3.5 w-3.5" />
                  Salvar simulação
                </>
              )}
            </button>

            <button
              type="button"
              onClick={onToggleTheme}
              aria-label={theme === 'dark' ? 'Ativar modo claro' : 'Ativar modo escuro'}
              title={theme === 'dark' ? 'Alternar para modo claro' : 'Alternar para modo escuro'}
              className="inline-flex h-10 w-10 items-center justify-center rounded-lg border border-slate-300 bg-white text-slate-700 transition-colors hover:bg-slate-50 dark:border-slate-700 dark:bg-[#111827] dark:text-slate-200 dark:hover:bg-slate-800 shrink-0"
            >
              {theme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </button>
          </div>
        </div>
      </div>

      {activeFirm && (policyAlert || modelGaps || staleNotice || activeFirm.operationalAlert) && (
        <div
          role="alert"
          className={`border-t px-4 py-2.5 sm:px-6 lg:px-8 ${
            getHedgingAssessment(activeFirm.firmId).status === 'PROHIBITED'
              ? 'border-red-500/30 bg-red-500/10 text-red-700 dark:text-red-300'
              : 'border-amber-500/30 bg-amber-500/10 text-amber-800 dark:text-amber-300'
          }`}
        >
          <div className="mx-auto flex max-w-[1440px] items-start gap-2.5 text-xs leading-relaxed">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
            <div className="space-y-1">
              {policyAlert && (
                <p>
                  <strong className="font-semibold">Política {activeFirm.name}:</strong>{' '}
                  {policyAlert}
                </p>
              )}
              {activeFirm.operationalAlert && (
                <p>
                  <strong className="font-semibold">{activeFirm.name}:</strong>{' '}
                  {activeFirm.operationalAlert}
                </p>
              )}
              {modelGaps && <p>{modelGaps}</p>}
              {editedNotice && <p>{editedNotice}</p>}
              {staleNotice && <p className="font-semibold">{staleNotice}</p>}
            </div>
          </div>
        </div>
      )}

      {activeFirm && (
        <div className="border-t border-slate-200 px-4 py-2 sm:px-6 lg:px-8 dark:border-slate-800">
          <div className="mx-auto flex max-w-[1440px] flex-wrap items-center gap-x-5 gap-y-1 text-[11px] leading-relaxed text-slate-500 dark:text-slate-400">
            {activeFirm.evaluationRules.dailyLossLimit.methodology !== 'none' && (
              <span>
                <strong className="font-semibold text-slate-700 dark:text-slate-300">Janela daily loss (eval):</strong>{' '}
                {activeFirm.evaluationRules.dailyLossLimit.resetTime} ({activeFirm.evaluationRules.dailyLossLimit.timezone})
                {clockProvenanceNote(activeFirm.evaluationRules.dailyLossLimit.resetClockStatus)}
              </span>
            )}
            {activeFirm.fundedRules.dailyLossLimit.methodology !== 'none' && (
              <span>
                <strong className="font-semibold text-slate-700 dark:text-slate-300">Janela daily loss (funded):</strong>{' '}
                {activeFirm.fundedRules.dailyLossLimit.resetTime} ({activeFirm.fundedRules.dailyLossLimit.timezone})
                {clockProvenanceNote(activeFirm.fundedRules.dailyLossLimit.resetClockStatus)}
              </span>
            )}
            {activeFirm.evaluationRules.dailyLossLimit.breachMode === 'soft' && (
              <span className="text-sky-600 dark:text-sky-400">
                <strong className="font-semibold">Soft breach (eval):</strong>{' '}
                {activeFirm.evaluationRules.dailyLossLimit.softBreach?.maxOccurrences
                  ? `${activeFirm.evaluationRules.dailyLossLimit.softBreach.maxOccurrences}× em ${activeFirm.evaluationRules.dailyLossLimit.softBreach.windowDays} dias encerram a conta`
                  : 'nunca encerra a conta'}
              </span>
            )}
            {activeFirm.fundedRules.dailyLossLimit.breachMode === 'soft' && (
              <span className="text-sky-600 dark:text-sky-400">
                <strong className="font-semibold">Soft breach (funded):</strong>{' '}
                {activeFirm.fundedRules.dailyLossLimit.softBreach?.maxOccurrences
                  ? `${activeFirm.fundedRules.dailyLossLimit.softBreach.maxOccurrences}× em ${activeFirm.fundedRules.dailyLossLimit.softBreach.windowDays} dias encerram a conta`
                  : 'nunca encerra a conta'}
              </span>
            )}
            {activeFirm.fundedRules.scalingPlan && (
              <span title={activeFirm.fundedRules.scalingPlan.notes}>
                <strong className="font-semibold text-slate-700 dark:text-slate-300">
                  Scaling Plan (funded
                  {activeFirm.fundedRules.scalingPlan.status === 'verified' ? '' : ', não verificado'}):
                </strong>{' '}
                {activeFirm.fundedRules.scalingPlan.tiers
                  .map((t) => `${t.maxMiniLots} mini a partir de ${formatUsd(t.fromProfitUsd)}`)
                  .join(' · ')}
              </span>
            )}
            {activeFirm.positionLimits && (
              <span>
                <strong className="font-semibold text-slate-700 dark:text-slate-300">Limite de contratos:</strong>{' '}
                {activeFirm.positionLimits.maxLots !== undefined
                  ? activeFirm.positionLimits.maxLots == null
                    ? 'sem teto de lote'
                    : `${activeFirm.positionLimits.maxLots} lots`
                  : `${activeFirm.positionLimits.maxMiniLots ?? '—'} mini / ${activeFirm.positionLimits.maxMicroLots ?? '—'} micro`}
              </span>
            )}
          </div>
        </div>
      )}
    </section>
  );
}
