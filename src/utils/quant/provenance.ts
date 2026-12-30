/**
 * R3 · Proveniência de cenário — o motor sabe o que sabe, o que assume e o
 * que não pode substantiar.
 *
 * Arquitetura (R3 §8):
 * - `ParameterProvenance`: metadados estruturados por input material
 *   (valor, status de evidência, fonte, datas, calibração, limitações);
 * - `SCENARIO_INPUTS`: registro versionado dos inputs de SIMULAÇÃO
 *   (contratuais vivem nos presets e são coletados por
 *   `collectContractEvidence`);
 * - `validateProvenance`: regras de validação fail-closed (fonte exigida
 *   para 'verified', método+amostra para 'calibrated', limitação declarada
 *   para 'unverified'/'missing', nota para 'user_assumed');
 * - `summarizeEvidence`: resumo honesto — um cenário com qualquer input
 *   sem evidência completa NUNCA recebe veredito de previsão validada.
 *
 * Status (R3 §4 — formaliza e estende o VerificationStatus do contrato):
 * - 'verified': evidência autoritativa rastreável (fonte + data);
 * - 'unverified': valor existe, evidência insuficiente;
 * - 'user_assumed': fornecido/selecionado pelo usuário (declarado);
 * - 'calibrated': estimado de dataset com método documentado (NÃO é
 *   automaticamente verified);
 * - 'missing' / 'historical': ausente (fail-closed) / regra histórica
 *   (nunca misturada com a vigente).
 */
import type {
  EvidenceCounts,
  EvidenceSummary,
  EvidenceVerdict,
  PropFirmPreset,
  UncertainApplicability,
  VerificationStatus,
} from '../../types/quant';
import { validateFirmContract } from '../contractual';

export type { EvidenceCounts, EvidenceSummary, EvidenceVerdict };

export type EvidenceStatus = VerificationStatus;

export type EvidenceOrigin =
  | 'preset_contract'
  | 'engine_default'
  | 'ui_default'
  | 'user_input'
  | 'illustrative_default'
  | 'design_decision'
  | 'model_gap';

export interface CalibrationMetadata {
  /** Método documentado (ex.: 'maximum likelihood em série diária'). */
  method: string;
  /** Dataset identificável. */
  dataset: string;
  sampleSize: number;
  uncertainty?: string;
}

export interface ParameterProvenance {
  id: string;
  label: string;
  /** Representação canônica do valor (string — JSON estável). */
  value: string;
  unit?: string;
  status: EvidenceStatus;
  origin: EvidenceOrigin;
  /** Referência documental (caminho de doc, PR, arquivo-fonte). */
  source?: string;
  sourceUrl?: string;
  /** Data de observação/coleta (ISO YYYY-MM-DD). */
  observedDate?: string;
  /** Vigência (ISO) — regras históricas nunca misturam com vigentes. */
  effectiveDate?: string;
  expiresDate?: string;
  firmId?: string;
  limitations?: string;
  notes?: string;
  calibration?: CalibrationMetadata;
}

/** Versão do registro — cenários salvos guardam a versão da época. */
export const PROVENANCE_REGISTRY_VERSION = 'r4-2026-12-10';

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

/**
 * Regras de validação (fail-closed por estrutura):
 * retorna a lista de violações (vazia = válido).
 */
export function validateProvenance(p: ParameterProvenance): string[] {
  const violations: string[] = [];
  if (!p.id || !p.label) violations.push('id/label obrigatórios');
  if (!p.status) {
    violations.push('status obrigatório');
    return violations;
  }
  const dates: Array<[string, string | undefined]> = [
    ['observedDate', p.observedDate],
    ['effectiveDate', p.effectiveDate],
    ['expiresDate', p.expiresDate],
  ];
  for (const [name, v] of dates) {
    if (v !== undefined && !ISO_DATE.test(v)) {
      violations.push(`${name} deve ser ISO YYYY-MM-DD (recebido: ${v})`);
    }
  }
  if (p.effectiveDate && p.expiresDate && p.expiresDate < p.effectiveDate) {
    violations.push('expiresDate anterior a effectiveDate');
  }
  switch (p.status) {
    case 'verified':
      // rastreabilidade: fonte + data de vigência/observação
      if (!p.source && !p.sourceUrl) violations.push('verified exige source ou sourceUrl');
      if (!p.effectiveDate && !p.observedDate) {
        violations.push('verified exige effectiveDate ou observedDate');
      }
      break;
    case 'calibrated':
      if (!p.calibration) {
        violations.push('calibrated exige bloco calibration');
      } else {
        if (!p.calibration.method) violations.push('calibration.method obrigatório');
        if (!p.calibration.dataset) violations.push('calibration.dataset obrigatório');
        if (!Number.isFinite(p.calibration.sampleSize) || p.calibration.sampleSize < 1) {
          violations.push('calibration.sampleSize deve ser ≥ 1');
        }
      }
      if (!p.source && !p.sourceUrl) violations.push('calibrated exige fonte do dataset');
      break;
    case 'user_assumed':
      if (!p.notes && !p.limitations) {
        violations.push('user_assumed exige notes/limitations declarando a suposição');
      }
      break;
    case 'unverified':
      if (!p.limitations && !p.notes) {
        violations.push('unverified exige limitations/notes declarando a lacuna');
      }
      break;
    case 'missing':
      if (!p.limitations && !p.notes) {
        violations.push('missing exige notes/limitations (motivo da ausência)');
      }
      break;
    default:
      break;
  }
  return violations;
}

function emptyCounts(): EvidenceCounts {
  return {
    verified: 0,
    unverified: 0,
    user_assumed: 0,
    calibrated: 0,
    missing: 0,
    historical: 0,
  };
}

export function summarizeEvidence(items: readonly ParameterProvenance[]): EvidenceSummary {
  const counts = emptyCounts();
  const gapIds: string[] = [];
  let lastVerifiedDate: string | null = null;
  for (const item of items) {
    if (item.status in counts) {
      counts[item.status as keyof EvidenceCounts] += 1;
    } else {
      counts.unverified += 1;
    }
    if (item.status !== 'verified' && item.status !== 'historical') {
      gapIds.push(item.id);
    }
    if (item.status === 'verified') {
      const d = item.observedDate ?? item.effectiveDate;
      if (d && (lastVerifiedDate === null || d > lastVerifiedDate)) lastVerifiedDate = d;
    }
  }
  const total = items.length;
  const unsupported =
    counts.unverified + counts.user_assumed + counts.calibrated + counts.missing;
  const hasUnsupported = unsupported > 0;
  const verdict: EvidenceVerdict =
    counts.verified === 0 && total > 0
      ? 'illustrative'
      : hasUnsupported
        ? 'mixed'
        : 'empirical';

  let label: string;
  if (total === 0) {
    label = 'Sem insumos de evidência registrados';
  } else if (verdict === 'empirical') {
    label = `Evidência completa: ${counts.verified} insumos verificados${
      lastVerifiedDate ? ` · última verificação ${lastVerifiedDate}` : ''
    }`;
  } else if (verdict === 'illustrative') {
    label = `Cenário ilustrativo: ${total} insumos sem evidência verificável — não é previsão validada`;
  } else {
    label = `${counts.verified} verificados${
      counts.historical ? ` · ${counts.historical} de documento histórico` : ''
    } · ${unsupported} sem evidência completa (${
      [
        counts.unverified ? `${counts.unverified} não verificados` : '',
        counts.calibrated ? `${counts.calibrated} calibrados` : '',
        counts.user_assumed ? `${counts.user_assumed} assumidos pelo usuário` : '',
        counts.missing ? `${counts.missing} ausentes` : '',
      ]
        .filter(Boolean)
        .join(', ')
    })${lastVerifiedDate ? ` · última verificação ${lastVerifiedDate}` : ''} — não é previsão validada`;
  }

  return {
    registryVersion: PROVENANCE_REGISTRY_VERSION,
    total,
    counts,
    hasUnsupported,
    verdict,
    label,
    lastVerifiedDate,
    gapIds: gapIds.slice(0, 12),
  };
}

// ---------------------------------------------------------------------------
// Registro dos inputs materiais de SIMULAÇÃO (contratuais → presets).
// Classificação honesta (R3 §6): defaults ilustrativos NUNCA são 'verified'.
// ---------------------------------------------------------------------------

export const SCENARIO_INPUTS: readonly ParameterProvenance[] = [
  // ---- A · performance de trading ----
  {
    id: 'trading.winRatePct',
    label: 'Win rate da avaliação (default da UI)',
    value: '58',
    unit: '%',
    status: 'unverified',
    origin: 'illustrative_default',
    source: 'src/components/MonteCarloModule.tsx (useState 58) — default do Ciclo B, sem dataset',
    observedDate: '2026-12-10',
    limitations:
      'Ilustrativo: não é amostra de traders reais; R3.7 aceita 0–100% e rejeita valores fora desse domínio; sensibilidade em docs/audit/r3-scenario-provenance-and-calibration.md. ' +
      'R4: nenhuma fonte publica win rate DIÁRIO de avaliação — manter ilustrativo (dataset necessário: trades diários de avaliação por firmante)',
    notes: 'Selecionado pelo usuário na UI (user input quando alterado).',
  },
  {
    id: 'trading.rewardToRisk',
    label: 'Relação risco/retorno (R:R) default',
    value: '0.75',
    status: 'unverified',
    origin: 'illustrative_default',
    source: 'src/components/MonteCarloModule.tsx (useState 0.75)',
    observedDate: '2026-12-10',
    limitations:
      'Ilustrativo; interage com o sizing (TP/SL diários) — não calibrado. ' +
      'R4: FundedNext Fev/2026 reporta R:R mediano 1,49 por trade entre recipients de payout (semântica ≠ TP/SL diário do sizing); inerte no modo de sizing padrão (R3 §7.2)',
  },
  {
    id: 'trading.dailyModel',
    label: 'Modelo diário (Bernoulli win/loss com TP/SL fixos)',
    value: 'bernoulli_tp_sl_fixo',
    status: 'unverified',
    origin: 'design_decision',
    source: 'src/utils/quant/monteCarlo.ts (loop diário)',
    observedDate: '2026-12-10',
    limitations:
      'Sem distribuição de retornos intra-dia, sem correlação entre dias/estratégias/contas — simplificação documentada (Ciclo H §gaps)',
  },
  {
    id: 'trading.intradayAdverseOffsetUsd',
    label: 'Excursão adversa intradiária (offset)',
    value: '0',
    unit: 'USD',
    status: 'user_assumed',
    origin: 'ui_default',
    source: 'MonteCarloModule (mc-adverse-offset, default 0 = desligado)',
    observedDate: '2026-12-10',
    notes: 'Controle do usuário; default 0 significa que a excursão não é modelada.',
  },
  // ---- C · hedge ----
  {
    id: 'hedge.protectDoubleLossDefault',
    label: 'Proteção anti-loss duplo (F dinâmico) default ON',
    value: 'true',
    status: 'verified',
    origin: 'design_decision',
    source: 'docs/audit/r1-economic-result-semantics-and-correction.md §5 (correção do F dinâmico + testes B-06)',
    effectiveDate: '2026-12-10',
    limitations:
      'Espelho idealizado: sem slippage, spread, comissões ou custo de financiamento — não é P&L realizável em mercado real',
  },
  {
    id: 'hedge.executionCosts',
    label: 'Custos de execução do hedge (slippage/spread/comissão)',
    value: '0',
    unit: 'USD',
    status: 'unverified',
    origin: 'illustrative_default',
    source: 'src/utils/quant/monteCarlo.ts (brokerDailyPnl sem custos)',
    observedDate: '2026-12-10',
    limitations:
      'Assume execução perfeita — otimista; qualquer custo real reduz o resultado consolidado. ' +
      'R4: opção executionCostPerDayUsd (default 0 = idealizado) com bandas EXPLÍCITAS 2/15/30 USD/dia derivadas de faixas publicadas de custos de futuros 2026 ' +
      '(MNQ RT $0,60–1,10 + 1 tick/lado; NQ RT $3,30–5,30 + 1 tick/lado) — cenários rotulados, NUNCA medições do nosso hedge; ver docs/audit/r4-evidence-based-calibration-and-robustness.md',
  },
  {
    id: 'hedge.hedgeDuringFundedDefault',
    label: 'Espelho de hedge na fase funded (default ON)',
    value: 'true',
    status: 'unverified',
    origin: 'engine_default',
    source: 'monteCarlo.ts (hedgeDuringFunded ?? true) — tensão documentada com o arbitrage (subsequentes puros) em R1 §4',
    observedDate: '2026-12-10',
    limitations:
      'O módulo arbitrage precifica subsequentes sem hedge; o MC espelha até o break-even — reconciliação nomeada em R1',
  },
  // ---- D · simulação ----
  {
    id: 'sim.fundedWinRatePct',
    label: 'Win rate da fase funded (default do engine)',
    value: '92',
    unit: '%',
    status: 'unverified',
    origin: 'illustrative_default',
    source: 'src/utils/quant/monteCarlo.ts (fundedWinRatePct ?? 92; R3.7 valida 0–100, sem clamp)',
    observedDate: '2026-12-10',
    limitations:
      'Global e ilustrativo (não é por firmante); separado do win rate do usuário (só avaliação). ' +
      'R4 (bounding, NÃO calibra): FundedNext Fev/2026 — win rate por trade mediano 50% CFD / 63% futuros entre recipients, 82,1% com ≥1 semana perdedora; Topstep 2025 — 33,3% dos funded recebem payout; FPFX (300k contas) — 45% dos funded pagam. ' +
      'Nenhuma fonte publica win rate DIÁRIO de funded → 92% preservado como ilustrativo. Dataset necessário: resultado diário de contas funded reais por firmante/plano. Bounding em docs/audit/r4-evidence-based-calibration-and-robustness.md',
  },
  {
    id: 'sim.horizonDays',
    label: 'Horizonte da jornada (maxDays default)',
    value: '50',
    unit: 'dias',
    status: 'user_assumed',
    origin: 'ui_default',
    source: 'monteCarlo.ts (maxDays ?? 50) — semântica definida em R1',
    observedDate: '2026-12-10',
    notes: 'Escolha de método ajustável pelo usuário; o horizonte é sempre reportado no resumo.',
  },
  {
    id: 'sim.numRuns',
    label: 'Nº de runs por simulação',
    value: '1000',
    status: 'user_assumed',
    origin: 'ui_default',
    source: 'MonteCarloModule (useState 1000) — incerteza medida em R2',
    observedDate: '2026-12-10',
    notes: 'Parâmetro de método (não empírico); IC95 e SEM disponíveis desde R2.',
  },
  {
    id: 'sim.seed',
    label: 'Seed do PRNG (default da UI)',
    value: '202611',
    status: 'user_assumed',
    origin: 'ui_default',
    source: 'MonteCarloModule (seedInput 202611); PRNG Mulberry32 em prng.ts',
    observedDate: '2026-12-10',
    notes: 'Controle de reprodutibilidade; determinismo testado (R2-6/R2-9).',
  },
  {
    id: 'sim.journeyMode',
    label: 'Modo de jornada default (lifecycle)',
    value: 'lifecycle',
    status: 'verified',
    origin: 'design_decision',
    source: 'docs/audit/r1-economic-result-semantics-and-correction.md §3 (estimador + goldens)',
    effectiveDate: '2026-12-10',
    limitations: 'Uma jornada = uma tentativa; sem reset/recompra após stop (limitação R1).',
  },
  {
    id: 'sim.prng',
    label: 'Gerador pseudoaleatório (Mulberry32, seed fixa)',
    value: 'mulberry32',
    status: 'verified',
    origin: 'design_decision',
    source: 'src/utils/quant/prng.ts + testes de determinismo R1-S9/R2-6',
    effectiveDate: '2026-11-01',
    limitations: 'Sequencial compartilhado no modo legado; sub-streams por run no CRN (R2).',
  },
  {
    id: 'sim.jointScenarioProbabilities',
    label: 'Probabilidades padrão da matriz de cenários (p=0,52 / 0,28 / 0,14)',
    value: '0.52/0.28/0.14',
    status: 'unverified',
    origin: 'illustrative_default',
    source: 'src/components/PortfolioQuantModule.tsx (defaults da Fase 8)',
    observedDate: '2026-12-10',
    limitations:
      'Ilustrativas (Ciclo H: autoria do usuário, sem proveniência) — nunca usar como taxas empíricas. ' +
      'R4: literatura mostra correlação entre estratégias temporalmente variável (≈1–25% entre estratégias distintas) e dependência em cauda em crises — matriz constante é simplificação hipotética rótulada',
  },
  {
    id: 'sim.accountResetBehavior',
    label: 'Reset/recompra de conta após stop',
    value: 'nao_modelado',
    status: 'missing',
    origin: 'model_gap',
    source: 'R1 §9 (limitações)',
    observedDate: '2026-12-10',
    limitations:
      'Jornada única sem tentativas sucessivas — recomendação de calibração futura; não confundir com resultado de carreira',
  },
  {
    id: 'sim.crossAccountCorrelation',
    label: 'Correlação entre contas/estratégias',
    value: 'nao_modelado',
    status: 'missing',
    origin: 'model_gap',
    source: 'Ciclo H §gaps (matriz de correlação inexistente)',
    observedDate: '2026-12-10',
    limitations: 'Contas simuladas são independentes por construção — subestima risco conjunto',
  },
];

/** Coleta recursiva dos campos contratuais (ContractualValue) de um preset. */
export function collectContractEvidence(firm: PropFirmPreset): ParameterProvenance[] {
  const out: ParameterProvenance[] = [];
  const source = firm.sourceUrls?.[0];

  const isContractualValue = (n: unknown): n is { value: unknown; status: VerificationStatus; effectiveDate: string; lastVerifiedDate?: string; missingReason?: string; sourceUrl?: string; uncertainApplicability?: UncertainApplicability } =>
    typeof n === 'object' &&
    n !== null &&
    'value' in n &&
    'status' in n &&
    'effectiveDate' in n;

  const walk = (node: unknown, path: string): void => {
    if (Array.isArray(node)) {
      node.forEach((child, i) => walk(child, `${path}[${i}]`));
      return;
    }
    if (typeof node !== 'object' || node === null) return;
    if (isContractualValue(node)) {
      out.push({
        id: `${firm.id}.${path}`,
        label: `${firm.name} · ${path}`,
        value: node.value === null ? 'null' : String(node.value),
        status: node.status,
        origin: 'preset_contract',
        // R4 · evidência por campo: URL do ContractualValue tem precedência
        // sobre a fonte genérica do preset.
        source: node.sourceUrl ?? source,
        sourceUrl: node.sourceUrl,
        observedDate: node.lastVerifiedDate,
        // Vigência não publicada não vira a data de referência do catálogo.
        effectiveDate: node.uncertainApplicability
          ? node.uncertainApplicability.effectiveFrom ?? undefined
          : node.effectiveDate,
        firmId: firm.id,
        limitations:
          [node.missingReason, node.uncertainApplicability?.reason].filter(Boolean).join(' · ') || undefined,
        notes:
          node.status === 'unverified'
            ? 'Campo contratual pendente de verificação oficial — ver matriz de evidências'
            : undefined,
      });
      return;
    }
    for (const [k, v] of Object.entries(node)) {
      if (k === 'sourceUrls' || k === 'verificationStatus') continue;
      walk(v, path ? `${path}.${k}` : k);
    }
  };

  walk(firm, '');
  // status geral do preset (cobertura de fonte)
  out.push({
    id: `${firm.id}._contractOverall`,
    label: `${firm.name} · contrato (status geral)`,
    value: firm.verificationStatus,
    status: firm.verificationStatus,
    origin: 'preset_contract',
    source,
    effectiveDate: firm.effectiveDate,
    firmId: firm.id,
    limitations:
      firm.sourceUrls?.length
        ? undefined
        : 'Preset sem sourceUrls registradas — rastreabilidade da verificação incompleta',
    // R4: mesmo com fonte(s) registrada(s), status geral segue declarado —
    // URL por preset NÃO cobre todos os campos (fail-closed exige a nota).
    notes: firm.sourceUrls?.length
      ? 'Fonte(s) registrada(s) no preset; status geral unverified — URL por preset não cobre todos os campos (lacunas na matriz R4)'
      : 'Re-verificação manual pendente (workflow em docs/audit/r3-scenario-provenance-and-calibration.md)',
  });

  return out;
}

/**
 * Resumo de evidência de um CENÁRIO de simulação: registro estático de
 * inputs de simulação + campos contratuais do firmante ativo.
 */
export function buildScenarioEvidence(
  firm: PropFirmPreset,
  extra: readonly ParameterProvenance[] = []
): EvidenceSummary {
  return {
    ...summarizeEvidence([...SCENARIO_INPUTS, ...collectContractEvidence(firm), ...extra]),
    ruleCaveats: validateFirmContract(firm).ruleCaveats,
  };
}

/**
 * Clone profundo de um registro que carrega snapshot de evidência —
 * proveniência sobrevive a salvar/comparar (JSON é a forma canônica).
 */
export function cloneWithProvenance<T extends { evidenceSnapshot?: EvidenceSummary }>(
  record: T
): T {
  return JSON.parse(JSON.stringify(record)) as T;
}
