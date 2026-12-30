/**
 * Stage H · G5 — Economic compatibility contract.
 *
 * Interface padrão entre dados contratuais e o motor econômico. Para cada
 * preset, declara — por domínio (drawdown, daily loss, lifecycle, payout,
 * costs) — o que o motor SUPORTA, com limitações, o que NÃO está
 * implementado, o que está BLOQUEADO por input contratual ausente e o que
 * não se aplica. Nenhuma capacidade é inventada: cada nível deriva de
 * fatos verificáveis do preset + da implementação real dos motores
 * (daily.ts / monteCarlo.ts / eligibility.ts — Stage G).
 *
 * Regra de materialidade: uma regra MATERIAL não implementada impede
 * `simulation_compatible`. `blocked_contractual_input` material alinha-se
 * com `validateFirmContract` (fail-closed já existente).
 */
import { getModelCoverage } from '../../data/firmPolicies';
import type { PropFirmPreset } from '../../types/quant';
import { validateFirmContract } from '../contractual';
import { UNCERTAINTY_REGISTER } from '../contractualTransparencyData';
import { describeFundedFloorRule } from '../quant/drawdown';

export type CompatibilityLevel =
  | 'supported'
  | 'supported_with_limitations'
  | 'not_implemented'
  | 'blocked_contractual_input'
  | 'not_applicable';

export type CompatibilityDomain = 'drawdown' | 'daily_loss' | 'lifecycle' | 'payout' | 'costs';

export type CompatibilityOverall =
  | 'simulation_compatible'
  | 'compatible_with_limitations'
  | 'blocked';

export interface DomainCapability {
  domain: CompatibilityDomain;
  /** Capacidade concreta avaliada (rótulo estável). */
  capability: string;
  level: CompatibilityLevel;
  reason: string;
  /** Lacuna material muda o resultado econômico/simulação de forma relevante. */
  material: boolean;
}

export interface EconomicCompatibilityReport {
  presetId: string;
  overall: CompatibilityOverall;
  domains: DomainCapability[];
  /** Lacunas materiais (strings estáveis) — drives do overall. */
  materialGaps: string[];
  /** Entradas do registro Stage E afetadas a este preset (fonte única). */
  uncertaintyEntryIds: string[];
}

/**
 * Declarações de pesquisa FORA do schema do preset (o catálogo não ganha
 * campos novos). Usadas pelo gerador sintético e por pesquisas reais que
 * conhecem features não modeladas (ex.: programa com2 tiers publicados).
 */
export interface CompatibilityContext {
  /** Nº de tiers de payout publicados no contrato (preset carrega só 1 cap). */
  declaredPayoutTiers?: number;
  /** Programa publica scaling model (não simulado pelo engine). */
  declaredScaling?: boolean;
  /** Programa publica transição LiveSim/Live (não simulada pelo engine). */
  declaredLiveTransition?: boolean;
}

const TIER_FIELD_RE = /(payout|cap|tier|withdrawal)/i;

/**
 * Mapeia um ContractualValue num nível de compatibilidade seguindo o
 * vocabulário de apresentação (PRESENTATION_STATUS_META.contractualUse):
 * - missing/sem valor → `blocked_contractual_input` (desconhecido real);
 * - verified → `supported`;
 * - demais (unverified/user_assumed/calibrated/historical) →
 *   `supported_with_limitations` com lacuna MATERIAL (valor conhecido mas
 *   não confirmado por fonte oficial).
 */
function valueLevel(
  field: { value: number | null; status: string } | null | undefined,
  label: string,
): { level: CompatibilityLevel; material: boolean; reason: string } {
  if (!field || field.status === 'missing' || field.value == null) {
    return {
      level: 'blocked_contractual_input',
      material: true,
      reason: `${label} ausente no contrato (desconhecido — nunca defaultado)`,
    };
  }
  if (field.status === 'verified') {
    return { level: 'supported', material: false, reason: `${label} = ${field.value} (verified)` };
  }
  return {
    level: 'supported_with_limitations',
    material: true,
    reason: `${label} = ${field.value} (${field.status} — sem confirmação oficial)`,
  };
}

function cap(preset: PropFirmPreset): DomainCapability[] {
  const out: DomainCapability[] = [];
  const dd = preset.fundedRules.maxDrawdown;
  const evalDd = preset.evaluationRules.maxDrawdown;

  // --- Drawdown -----------------------------------------------------------
  const ddMethodologies = [evalDd.methodology, dd.methodology];
  const unknownDd = ddMethodologies.some((m) => !m || m === ('unknown' as never));
  if (unknownDd) {
    out.push({
      domain: 'drawdown',
      capability: 'drawdown_methodology',
      level: 'blocked_contractual_input',
      reason: 'metodologia de drawdown desconhecida em alguma fase',
      material: true,
    });
  } else {
    const locked = ddMethodologies.some((m) => String(m).endsWith('_locked'));
    const trailing = ddMethodologies.some((m) => String(m).startsWith('trailing'));
    out.push({
      domain: 'drawdown',
      capability: 'drawdown_methodology',
      level: 'supported',
      reason: `motor cobre ${ddMethodologies.join(' / ')}${locked ? ' (lock cap via lockOffsetUsd)' : ''}${trailing ? ' com âncora HWM' : ''}`,
      material: false,
    });
  }
  out.push({
    domain: 'drawdown',
    capability: 'hwm_post_payout_floor',
    level: 'supported',
    reason: describeFundedFloorRule(preset) ?? 'piso pós-saque ancorado no HWM real da fase (correção Stage G)',
    material: false,
  });
  out.push({
    domain: 'drawdown',
    capability: 'floor_basis',
    level: 'supported',
    reason: `fechamento/EOD por metodologia; basis ${evalDd.basis}/${dd.basis} no contrato`,
    material: false,
  });

  // --- Daily loss ---------------------------------------------------------
  for (const [phase, rule] of [
    ['avaliação', preset.evaluationRules.dailyLossLimit],
    ['funded', preset.fundedRules.dailyLossLimit],
  ] as const) {
    const key = `daily_loss_${phase}` as string;
    if (rule.methodology === 'unknown') {
      out.push({
        domain: 'daily_loss',
        capability: key,
        level: 'blocked_contractual_input',
        reason: `metodologia de DLL desconhecida na fase ${phase}`,
        material: true,
      });
      continue;
    }
    if (rule.methodology !== 'none' && (rule.amountUsd.value == null || rule.amountUsd.status === 'missing')) {
      out.push({
        domain: 'daily_loss',
        capability: key,
        level: 'blocked_contractual_input',
        reason: `valor de DLL ausente na fase ${phase} (methodology ${rule.methodology})`,
        material: true,
      });
      continue;
    }
    if (rule.methodology === 'none') {
      out.push({
        domain: 'daily_loss',
        capability: key,
        level: 'not_applicable',
        reason: 'contrato sem daily loss (limit 0) — nunca breacha',
        material: false,
      });
      continue;
    }
    out.push({
      domain: 'daily_loss',
      capability: key,
      level: 'supported',
      reason: `base ${rule.methodology} (G3/3A: balance = realizado; equity inclui excursão; max_balance_equity = referência max(saldo, equity) na abertura)`,
      material: false,
    });
    if (rule.breachMode === 'soft' && (rule.softBreach?.maxOccurrences ?? null) == null) {
      out.push({
        domain: 'daily_loss',
        capability: `${key}_soft_termination`,
        level: 'supported_with_limitations',
        reason: 'soft sem maxOccurrences: breach registra e nunca termina a conta (semântica documentada)',
        material: false,
      });
    }
  }
  out.push({
    domain: 'daily_loss',
    capability: 'reset_clock_modeling',
    level: 'supported_with_limitations',
    reason: 'sessões atômicas por dia — relógio/timezone/DST não alteram a aritmética do sim',
    material: false,
  });

  // --- Lifecycle ----------------------------------------------------------
  out.push({
    domain: 'lifecycle',
    capability: 'evaluation_funded_transition',
    level: 'supported',
    reason: `${preset.evaluationType}: avaliação→ativação→funded com taxas (transições validadas)`,
    material: false,
  });
  out.push({
    domain: 'lifecycle',
    capability: 'breach_termination',
    level: 'supported',
    reason: 'Reprovado (Stop) terminal; nada paga após breach',
    material: false,
  });
  out.push({
    domain: 'lifecycle',
    capability: 'reset_purchase_flow',
    level: 'not_implemented',
    reason: 'o sim modela uma tentativa — compra de reset de avaliação não é simulada',
    material: false,
  });

  // --- Payouts ------------------------------------------------------------
  const splitL = valueLevel(preset.fundedRules.profitSplitPct, 'profit split');
  out.push({
    domain: 'payout',
    capability: 'profit_split',
    level: splitL.level,
    material: splitL.material,
    reason:
      splitL.level === 'supported'
        ? `split ${preset.fundedRules.profitSplitPct.value}% aplicado após o teto (ordem Stage G)`
        : splitL.reason,
  });

  const pct = preset.fundedRules.maxWithdrawalPct;
  const payoutCap = preset.fundedRules.maxPayoutUsd;
  const capVerified =
    payoutCap.status === 'verified' && payoutCap.value != null && payoutCap.value > 0;
  if (pct.status === 'missing') {
    if (capVerified) {
      out.push({
        domain: 'payout',
        capability: 'withdrawal_cap_basis',
        level: 'supported',
        reason: 'sem % publicado + teto verified → contrato cap-governed (Stage G), pct=100% no cálculo',
        material: false,
      });
    } else {
      out.push({
        domain: 'payout',
        capability: 'withdrawal_cap_basis',
        level: 'blocked_contractual_input',
        reason: 'sem % e sem teto verificado — limite real de saque desconhecido',
        material: true,
      });
    }
  } else {
    out.push({
      domain: 'payout',
      capability: 'withdrawal_cap_basis',
      level: pct.status === 'verified' ? 'supported' : 'supported_with_limitations',
      reason: `percentual máximo ${[pct.value ?? '—', ...(preset.fundedRules.withdrawalPctSchedule ?? []).map((t) => t.pct.value)].join('/')}% (${pct.status})`,
      material: pct.status !== 'verified',
    });
  }

  const cons = preset.fundedRules.consistency;
  if (cons.methodology === 'unknown') {
    out.push({
      domain: 'payout',
      capability: 'consistency',
      level: 'blocked_contractual_input',
      reason: 'metodologia de consistência desconhecida',
      material: true,
    });
  } else if (cons.methodology === 'none') {
    out.push({
      domain: 'payout',
      capability: 'consistency',
      level: 'not_applicable',
      reason: 'contrato sem regra de consistência',
      material: false,
    });
  } else {
    const pctL = valueLevel(cons.pct, 'limite de consistência');
    out.push({
      domain: 'payout',
      capability: 'consistency',
      level: pctL.level,
      material: pctL.material,
      reason:
        pctL.level === 'supported'
          ? `${cons.methodology} com limite ${cons.pct.value}% (fail-closed em unknown)`
          : `${cons.methodology}: ${pctL.reason}`,
    });
  }

  const cycleL = valueLevel(preset.fundedRules.payoutCycleDays, 'ciclo de payout');
  out.push({
    domain: 'payout',
    capability: 'payout_cycle_window',
    level: cycleL.level,
    material: cycleL.material,
    reason:
      cycleL.level === 'supported'
        ? `janela de ${preset.fundedRules.payoutCycleDays.value} dia(s) por ciclo`
        : cycleL.reason,
  });

  const minWdL = valueLevel(preset.fundedRules.minWithdrawalUsd, 'mínimo de saque');
  out.push({
    domain: 'payout',
    capability: 'minimum_withdrawal',
    level: minWdL.level,
    material: minWdL.material,
    reason:
      minWdL.level === 'supported'
        ? `mínimo $${preset.fundedRules.minWithdrawalUsd.value} por solicitação`
        : minWdL.reason,
  });

  const refund = preset.fundedRules.refundOnFirstPayout;
  out.push({
    domain: 'payout',
    capability: 'refund_gate',
    level: 'supported',
    reason: refund.value
      ? 'reembolso só com flag verificada (gate de autorização)'
      : 'sem reembolso contratado — nenhum fluxo de reembolso é gerado',
    material: false,
  });

  out.push({
    domain: 'payout',
    capability: 'payout_eligibility_sequence',
    level: 'supported',
    reason: 'buffer→mínimo→dias→ciclo→consistência→teto→mín→split (ordem verificada Stage G)',
    material: false,
  });

  if (preset.fundedRules.cycleProfitGoalUsd) {
    const { first, subsequent } = preset.fundedRules.cycleProfitGoalUsd;
    out.push({
      domain: 'payout',
      capability: 'cycle_profit_goal',
      level: 'supported',
      reason: `meta de lucro por ciclo: $${first.value} no 1º e $${subsequent.value} nos seguintes`,
      material: false,
    });
  }

  // --- Costs --------------------------------------------------------------
  const evalFeeL = valueLevel(preset.pricing.evaluationFee, 'taxa de avaliação');
  out.push({
    domain: 'costs',
    capability: 'evaluation_fee',
    level: evalFeeL.level,
    material: evalFeeL.material,
    reason:
      evalFeeL.level === 'supported'
        ? `T = $${preset.pricing.evaluationFee.value} cobrada no início da jornada`
        : evalFeeL.reason,
  });
  const actFeeL = valueLevel(preset.pricing.activationFee, 'taxa de ativação');
  out.push({
    domain: 'costs',
    capability: 'activation_fee',
    level: actFeeL.level,
    material: actFeeL.material,
    reason:
      actFeeL.level === 'supported'
        ? preset.evaluationType === 'Instant'
          ? `ativação $${preset.pricing.activationFee.value} cobrada no start (instant)`
          : `ativação $${preset.pricing.activationFee.value} cobrada na transição eval→funded`
        : actFeeL.reason,
  });
  const sub = preset.pricing.monthlySubscription;
  const subMissing = sub.status === 'missing' || sub.value == null;
  out.push({
    domain: 'costs',
    capability: 'recurring_subscription',
    level: subMissing
      ? 'blocked_contractual_input'
      : (sub.value ?? 0) > 0
        ? 'supported_with_limitations'
        : 'not_applicable',
    reason: subMissing
      ? 'assinatura mensal não informada'
      : (sub.value ?? 0) > 0
        ? `assinatura $${sub.value}/mês vem do input de cenário (arbitrageInputs), não do preset`
        : 'sem assinatura contratada',
    material: subMissing,
  });
  const resetFee = preset.pricing.resetFee;
  out.push({
    domain: 'costs',
    capability: 'reset_fee',
    level:
      resetFee.status === 'missing' || resetFee.value == null
        ? 'supported_with_limitations'
        : (resetFee.value ?? 0) > 0
          ? 'not_implemented'
          : 'not_applicable',
    reason:
      resetFee.status === 'missing' || resetFee.value == null
        ? 'taxa de reset não informada (fluxo de reset não simulado — não bloqueia a tentativa única)'
        : (resetFee.value ?? 0) > 0
          ? `reset $${resetFee.value} existe no contrato mas o fluxo de reset não é simulado`
          : 'sem taxa de reset',
    material: false, // reset é fluxo alternativo; a tentativa única é modelada
  });
  out.push({
    domain: 'costs',
    capability: 'hedge_execution_costs',
    level: 'not_applicable',
    reason: 'custos de hedge pertencem ao módulo arbitrage (input de cenário), não ao preset',
    material: false,
  });

  return out;
}

/** Avalia a compatibilidade econômica de um preset (puro, determinístico). */
export function assessEconomicCompatibility(
  preset: PropFirmPreset,
  ctx: CompatibilityContext = {},
): EconomicCompatibilityReport {
  const domains = cap(preset);

  // --- Declarações de pesquisa fora do schema ----------------------------
  if ((ctx.declaredPayoutTiers ?? 1) > 1) {
    domains.push({
      domain: 'payout',
      capability: 'payout_tier_progression',
      level: 'not_implemented',
      reason: `contrato publica ${ctx.declaredPayoutTiers} tiers; o preset carrega apenas o teto registrado (1 cap no schema)`,
      material: true,
    });
  } else {
    domains.push({
      domain: 'payout',
      capability: 'payout_tier_progression',
      level: 'supported_with_limitations',
      reason: 'preset modela um teto por solicitação; progressão de tiers exige campo no catálogo',
      material: false,
    });
  }
  if (ctx.declaredScaling) {
    domains.push({
      domain: 'lifecycle',
      capability: 'scaling_model',
      level: 'not_implemented',
      reason: 'modelo de scaling publicado não é simulado pelo engine',
      material: true,
    });
  }
  if (ctx.declaredLiveTransition) {
    domains.push({
      domain: 'lifecycle',
      capability: 'livesim_live_transition',
      level: 'not_implemented',
      reason: 'transição LiveSim/Live (review pool/escrow) não é simulada — fora do escopo eval+funded',
      material: false, // documentado no registro; não altera o sim eval+funded
    });
  }

  // --- Lacunas materiais da firma que o preset não representa ------------
  for (const gap of getModelCoverage(preset)) {
    if (!gap.materialId) continue;
    domains.push({
      domain: gap.materialDomain ?? 'lifecycle',
      capability: gap.materialId,
      level: gap.support,
      reason:
        gap.support === 'not_implemented'
          ? `não simulado: ${gap.feature}`
          : `${gap.feature}: ${gap.note ?? 'suporte parcial'}`,
      material: true,
    });
  }

  // --- Validação fail-closed existente (fonte de verdade do gate) --------
  const validation = validateFirmContract(preset);
  if (!validation.isCompleteForSimulation) {
    domains.push({
      domain: 'lifecycle',
      capability: 'contract_validation_gate',
      level: 'blocked_contractual_input',
      reason: `validateFirmContract: ${validation.missingCriticalFields.join('; ')}`,
      material: true,
    });
  }

  // --- Incertezas do registro Stage E (fonte única) -----------------------
  const uncertaintyEntryIds = UNCERTAINTY_REGISTER.entries
    .filter((e) => e.affectedPresetIds.includes(preset.id))
    .map((e) => e.id);

  // Incerteza material de teto/tier via registro (ex.: tier ≥6 unresolved)
  // eleva a progressão de tier a lacuna material mesmo sem ctx.
  const tierUncertainty = UNCERTAINTY_REGISTER.entries.some(
    (e) => e.affectedPresetIds.includes(preset.id) && TIER_FIELD_RE.test(e.field),
  );
  if (tierUncertainty) {
    const tier = domains.find((d) => d.capability === 'payout_tier_progression');
    if (tier) {
      tier.material = true;
      tier.reason += ' | registro Stage E: cap/tier não resolvido para este preset';
    }
  }

  const materialGaps = domains
    .filter(
      (d) =>
        d.material &&
        (d.level === 'blocked_contractual_input' ||
          d.level === 'not_implemented' ||
          d.level === 'supported_with_limitations'),
    )
    .map((d) => `${d.domain}.${d.capability}`);

  const hasMaterialBlock = domains.some(
    (d) => d.material && d.level === 'blocked_contractual_input',
  );
  const overall: CompatibilityOverall = hasMaterialBlock
    ? 'blocked'
    : materialGaps.length > 0
      ? 'compatible_with_limitations'
      : 'simulation_compatible';

  return {
    presetId: preset.id,
    overall,
    domains,
    materialGaps,
    uncertaintyEntryIds,
  };
}

/** Invariante: blocked ⟹ contrato incompleto OU lacuna material bloqueante. */
export function compatibilityConsistencyIssues(
  preset: PropFirmPreset,
  report: EconomicCompatibilityReport = assessEconomicCompatibility(preset),
): string[] {
  const issues: string[] = [];
  const validation = validateFirmContract(preset);
  if (report.overall === 'simulation_compatible' && !validation.isCompleteForSimulation) {
    issues.push(`${preset.id}: overall simulation_compatible com contrato incompleto`);
  }
  if (report.overall === 'blocked' && validation.isCompleteForSimulation) {
    const hasMaterialBlock = report.domains.some(
      (d) => d.material && d.level === 'blocked_contractual_input',
    );
    if (!hasMaterialBlock) {
      issues.push(`${preset.id}: overall blocked sem lacuna material bloqueante`);
    }
  }
  if (report.overall === 'simulation_compatible' && report.materialGaps.length > 0) {
    issues.push(`${preset.id}: simulation_compatible com materialGaps`);
  }
  for (const d of report.domains) {
    if (!d.reason.trim()) issues.push(`${preset.id}: capacidade ${d.capability} sem reason`);
  }
  return issues;
}
