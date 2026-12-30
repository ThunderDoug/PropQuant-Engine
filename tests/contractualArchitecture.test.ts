/**
 * Stage B · Testes de ARQUITETURA da camada contratual (Firm/Program/Account):
 * identidade anti-colisão, evidência, cobertura, histórico append-only,
 * resolver puro, materializador, comportamento das fábricas (decisões
 * obrigatórias 1–3), preservação dos 49 presets (golden Stage 0) e escala.
 *
 * Escopo Stage B: NÃO adiciona firmas reais (lista de pilotos pendente) e
 * NÃO modifica registros dos 49 presets legados.
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import { DEFAULT_PROP_FIRMS_2026 } from '../src/data/propFirms2026';
import type {
  AccountSizeContractRecord,
  ContractualHistoryEntry,
  FirmScopeRules,
  PropFirmProgram,
} from '../src/types/contractualCatalog';
import type { DailyTradeEntry } from '../src/types/quant';
import {
  appendContractualHistory,
  buildEvidenceIndex,
  contractualRecordKeyString,
  coverageEntryId,
  coverageEntryIssues,
  evidenceContentHash,
  findDuplicateRecordKeys,
  isSpecificSourceUrl,
  makeCoverageEntry,
  makeEvidence,
  newAccountPresetId,
  programVersionKeyString,
  resolveEvidenceRefs,
} from '../src/utils/contractualCatalog';
import {
  SHARED_RULE_FACETS,
  materializePreset,
  programAppliesTo,
  resolveAndMaterialize,
  resolveContractualRecord,
} from '../src/utils/contractualResolver';
import {
  buildFirmPreset,
  buildStrictFirmPreset,
  makeConsistencyRule,
  makeDailyLossRule,
  makeDrawdownRule,
  makeVerified,
  validateFirmContract,
} from '../src/utils/contractual';
import { runDailySimulation } from '../src/utils/quantEngine';
import { STAGE0_VALIDATE_GOLDEN } from './fixtures/stage0ValidateGolden';

// ---------------------------------------------------------------------------
// Fixtures sintéticas (NÃO são firmas reais)
// ---------------------------------------------------------------------------

const COLLECTED = '2026-11-25';

function cv<T>(
  value: T | null,
  status: 'verified' | 'unverified' | 'missing' = 'verified',
  evidenceRefs: string[] = [],
) {
  return { value, status, evidenceRefs, collectedAt: COLLECTED };
}

const firmEvidence = makeEvidence({
  id: 'e-firm-dd',
  scope: 'firm',
  sourceType: 'official_terms',
  sourceUrl: 'https://acme.example/terms',
  sourceExcerpt: 'Drawdown measured end of day on balance',
  collectedAt: '2026-11-18',
});

const programEodEvidence = makeEvidence({
  id: 'e-prog-eod',
  scope: 'program',
  sourceType: 'official_program_page',
  sourceUrl: 'https://acme.example/rules',
  sourceExcerpt: 'Daily loss resets at 00:00 America/New_York, EOD basis',
  collectedAt: '2026-11-20',
  appliesToAccountSizes: [50000, 100000],
});

const acmeFirm: FirmScopeRules = {
  firmId: 'acme',
  firmName: 'Acme Capital',
  collectedAt: '2026-11-18',
  sharedRules: {
    drawdownMethodology: {
      value: 'trailing_eod',
      status: 'verified',
      evidenceRefs: ['e-firm-dd'],
      collectedAt: '2026-11-18',
    },
    drawdownBasis: {
      value: 'equity',
      status: 'verified',
      evidenceRefs: ['e-firm-dd'],
      collectedAt: '2026-11-18',
    },
    consistencyMethodology: {
      value: 'best_day_over_net_profit',
      status: 'verified',
      evidenceRefs: ['e-firm-dd'],
      collectedAt: '2026-11-18',
    },
  },
  evidence: [firmEvidence],
};

const acmeProgram: PropFirmProgram = {
  firmId: 'acme',
  programId: 'pro-1step',
  programName: 'Acme 1-Step',
  contractVersion: '2026.11',
  collectedAt: '2026-11-20',
  coveredAccountSizes: [50000, 100000],
  sharedRules: {
    dailyLossMethodology: {
      value: 'balance_based',
      status: 'verified',
      evidenceRefs: ['e-prog-eod'],
      collectedAt: '2026-11-20',
    },
  },
  evidence: [programEodEvidence],
  verificationStatus: 'verified',
  history: [],
};

function makeAccount(
  firmId: string,
  programId: string,
  accountSize: number,
  contractVersion = '2026.11',
): AccountSizeContractRecord {
  const feeId = `e-fee-${firmId}-${programId}-${accountSize}`;
  const fee = makeEvidence({
    id: feeId,
    scope: 'account_size',
    sourceType: 'official_program_page',
    sourceUrl: `https://acme.example/plans/${accountSize}`,
    sourceExcerpt: `Evaluation fee terms for ${accountSize}`,
    collectedAt: COLLECTED,
  });
  return {
    key: { firmId, programId, accountSize, contractVersion },
    collectedAt: COLLECTED,
    verificationStatus: 'verified',
    evidence: [fee],
    model: 'Synthetic CFD',
    category: 'CFD / Forex',
    evaluationType: '1-Step',
    viability: 'Moderada',
    rulesSummary: 'Fixture sintética Stage B',
    pricing: {
      evaluationFee: cv(99, 'verified', [feeId]),
      activationFee: cv(0, 'verified', [feeId]),
      resetFee: cv(0, 'verified', [feeId]),
      monthlySubscription: cv(0, 'verified', [feeId]),
    },
    evaluation: {
      phase1TargetUsd: cv(8000),
      phase2TargetUsd: cv(5000),
      minTradingDays: cv(5),
      maxTradingDays: cv(30),
      drawdownAmountUsd: cv(2000),
      dailyLossAmountUsd: cv(4000),
      consistencyPct: cv(30),
    },
    funded: {
      drawdownAmountUsd: cv(2000),
      dailyLossAmountUsd: cv(4000),
      consistencyPct: cv(30),
      profitBufferUsd: cv(0),
      minProfitableDays: cv(5),
      minDailyProfitUsd: cv(0),
      minWithdrawalUsd: cv(100),
      maxPayoutUsd: cv(100000),
      maxWithdrawalPct: cv(20),
      payoutFrequency: 'On demand',
      payoutCycleDays: cv(14),
      profitSplitPct: cv(90),
      refundOnFirstPayout: cv(false),
    },
    dailyLossResetClock: {
      time: '00:00',
      timezone: 'America/New_York',
      clockStatus: 'evidenced',
    },
  };
}

const acct50 = makeAccount('acme', 'pro-1step', 50000);
const acct100 = makeAccount('acme', 'pro-1step', 100000);
const acct10 = makeAccount('acme', 'pro-1step', 10000);

// ---------------------------------------------------------------------------
// 1 · Identidade e anti-colisão (decisão obrigatória 4)
// ---------------------------------------------------------------------------

describe('identidade contratuais (Stage B)', () => {
  it('chave explícita firmId+programId+accountSize+contractVersion — planId fora', () => {
    const key = { firmId: 'ftmo', programId: '1step', accountSize: 50000, contractVersion: '2026.11' };
    assert.equal(contractualRecordKeyString(key), 'ftmo::1step::50000::2026.11');
    assert.ok(!contractualRecordKeyString(key).includes('planId'));
    assert.equal(
      programVersionKeyString({ firmId: 'ftmo', programId: '1step', contractVersion: '2026.11' }),
      'ftmo::1step::2026.11',
    );
  });

  it('mesmo planId em firmas diferentes não colide (regressão 1step-50k-cfd)', () => {
    // A colisão real do Stage 0: FTMO e OneFunded usam o MESMO planId.
    const ftmo = { firmId: 'ftmo', programId: '1step-50k-cfd', accountSize: 50000, contractVersion: '2026.11' };
    const one = { firmId: 'onefunded', programId: '1step-50k-cfd', accountSize: 50000, contractVersion: '2026.11' };
    assert.notEqual(contractualRecordKeyString(ftmo), contractualRecordKeyString(one));
    assert.deepEqual(findDuplicateRecordKeys([ftmo, one, ftmo]), [ftmo]);
    assert.equal(newAccountPresetId(ftmo), 'ftmo-1step-50k-cfd-50k');
    assert.equal(newAccountPresetId(one), 'onefunded-1step-50k-cfd-50k');
  });

  it('SHARED_RULE_FACETS é a lista fechada de 8 facetas', () => {
    assert.equal(SHARED_RULE_FACETS.length, 8);
    assert.deepEqual([...SHARED_RULE_FACETS].sort(), [
      'breachMode',
      'consistencyMethodology',
      'dailyLossMethodology',
      'drawdownBasis',
      'drawdownMethodology',
      'newsTradingRestricted',
      'permittedStrategies',
      'weekendHoldingRestricted',
    ]);
  });
});

// ---------------------------------------------------------------------------
// 2 · Evidência estruturada
// ---------------------------------------------------------------------------

describe('ContractualEvidence (Stage B)', () => {
  it('contentHash SHA-256 é reprodutível e sensível ao conteúdo', () => {
    const a = evidenceContentHash('https://x.example/rules', ' excerpt ');
    const b = evidenceContentHash('https://x.example/rules', 'excerpt');
    const c = evidenceContentHash('https://x.example/rules', 'outro');
    assert.equal(a, b); // trim canônico
    assert.notEqual(a, c);
    assert.match(a, /^[0-9a-f]{64}$/);
    // Reprodutível: mesma entrada ⇒ mesmo hash (sem data/envolvimento).
    assert.equal(a, evidenceContentHash('https://x.example/rules', ' excerpt '));
  });

  it('makeEvidence não fabrica campos ausentes e calcula o hash', () => {
    const ev = makeEvidence({
      id: 'e1',
      scope: 'program',
      sourceType: 'official_faq',
      sourceUrl: 'https://x.example/faq',
      collectedAt: '2026-12-01',
    });
    assert.equal(ev.archiveUrl, undefined);
    assert.equal(ev.effectiveDate, undefined);
    assert.equal(ev.sourceExcerpt, undefined);
    assert.equal(ev.contentHash, evidenceContentHash('https://x.example/faq', ''));
    assert.equal(ev.collectedAt, '2026-12-01');
    // collectedAt ≠ effectiveDate quando a vigência é declarada.
    const withEffective = makeEvidence({
      id: 'e2',
      scope: 'program',
      sourceType: 'official_terms',
      sourceUrl: 'https://x.example/t',
      collectedAt: '2026-12-01',
      effectiveDate: '2026-11-01',
    });
    assert.equal(withEffective.effectiveDate, '2026-11-01');
    assert.notEqual(withEffective.effectiveDate, withEffective.collectedAt);
  });

  it('fonte não identifica a página específica quando é só a homepage', () => {
    assert.equal(isSpecificSourceUrl('https://prop.example/'), false);
    assert.equal(isSpecificSourceUrl('https://prop.example'), false);
    assert.equal(isSpecificSourceUrl('https://prop.example/rules/drawdown'), true);
    assert.equal(isSpecificSourceUrl('não-é-url'), false);
  });

  it('refs resolvem para os MESMOS objetos (evidência nunca é copiada)', () => {
    const index = buildEvidenceIndex(acmeFirm.evidence, acmeProgram.evidence, acct50.evidence);
    const resolved = resolveEvidenceRefs(['e-prog-eod', 'inexistente'], index);
    assert.equal(resolved.length, 1);
    assert.equal(resolved[0], acmeProgram.evidence[0]); // identidade, não cópia
  });
});

// ---------------------------------------------------------------------------
// 3 · Resolver puro — cobertura, herança, conflito, missing
// ---------------------------------------------------------------------------

describe('resolver puro (Stage B)', () => {
  it('tamanho coberto herda EOD do programa com a evidência do programa', () => {
    const resolved = resolveContractualRecord({ firm: acmeFirm, program: acmeProgram, account: acct50 });
    const rule = resolved.sharedRules.dailyLossMethodology;
    assert.equal(rule.value, 'balance_based');
    assert.equal(rule.status, 'verified');
    assert.equal(rule.source, 'program');
    assert.deepEqual(rule.evidenceRefs, ['e-prog-eod']);
    assert.deepEqual(resolved.programRef, {
      firmId: 'acme',
      programId: 'pro-1step',
      contractVersion: '2026.11',
    });
  });

  it('tamanho NÃO coberto nunca herda (missing explícito, sem inferir)', () => {
    const resolved = resolveContractualRecord({ firm: acmeFirm, program: acmeProgram, account: acct10 });
    const rule = resolved.sharedRules.dailyLossMethodology;
    assert.equal(rule.status, 'missing');
    assert.equal(rule.source, 'none');
    assert.equal(rule.value, null);
    assert.equal(resolved.programRef, null);
    // Regras de escopo FIRM continuam aplicáveis (independem de cobertura).
    assert.equal(resolved.sharedRules.drawdownMethodology.source, 'firm');
    assert.equal(resolved.sharedRules.drawdownMethodology.inheritedFrom?.scope, 'firm');
  });

  it('programa de OUTRA firma não é aplicado (proteção cross-firm)', () => {
    const otherFirmProgram: PropFirmProgram = { ...acmeProgram, firmId: 'outra-firma' };
    assert.equal(programAppliesTo(otherFirmProgram, 'acme', '2026.11', 50000), false);
    const resolved = resolveContractualRecord({
      firm: acmeFirm,
      program: otherFirmProgram,
      account: acct50,
    });
    assert.equal(resolved.sharedRules.dailyLossMethodology.status, 'missing');
    assert.equal(resolved.programRef, null);
  });

  it('programa de versão divergente não é aplicado', () => {
    const oldVersion: PropFirmProgram = { ...acmeProgram, contractVersion: '2026.10' };
    assert.equal(programAppliesTo(oldVersion, 'acme', '2026.11', 50000), false);
  });

  it('firma só participa com status verified (universalidade exige evidência)', () => {
    const weakFirm: FirmScopeRules = {
      ...acmeFirm,
      sharedRules: {
        ...acmeFirm.sharedRules,
        drawdownMethodology: { ...acmeFirm.sharedRules.drawdownMethodology!, status: 'unverified' },
      },
    };
    const resolved = resolveContractualRecord({ firm: weakFirm, program: null, account: acct50 });
    assert.equal(resolved.sharedRules.drawdownMethodology.status, 'missing');
    assert.equal(resolved.sharedRules.drawdownMethodology.source, 'none');
  });

  it('override verificado do tamanho vence programa e firma', () => {
    const override: AccountSizeContractRecord = {
      ...acct50,
      sharedRuleOverrides: {
        dailyLossMethodology: {
          value: 'equity_based',
          status: 'verified',
          evidenceRefs: ['e-fee-50000'],
          collectedAt: COLLECTED,
        },
      },
    };
    const resolved = resolveContractualRecord({ firm: acmeFirm, program: acmeProgram, account: override });
    const rule = resolved.sharedRules.dailyLossMethodology;
    assert.equal(rule.value, 'equity_based');
    assert.equal(rule.source, 'account_size');
    assert.equal(rule.status, 'verified');
    assert.equal(rule.conflictSources, undefined);
  });

  it('override NÃO verificado que diverge vira conflict explícito com fontes', () => {
    const divergent: AccountSizeContractRecord = {
      ...acct50,
      sharedRuleOverrides: {
        dailyLossMethodology: {
          value: 'equity_based',
          status: 'unverified',
          evidenceRefs: [],
          collectedAt: COLLECTED,
        },
      },
    };
    const resolved = resolveContractualRecord({ firm: acmeFirm, program: acmeProgram, account: divergent });
    const rule = resolved.sharedRules.dailyLossMethodology;
    assert.equal(rule.status, 'conflict');
    assert.equal(rule.value, null);
    assert.ok(rule.conflictSources && rule.conflictSources.length === 2);
    const scopes = rule.conflictSources!.map((c) => c.scope).sort();
    assert.deepEqual(scopes, ['account_size', 'program']);
  });

  it('override missing explícito retém o desconhecido (regra 7)', () => {
    const missing: AccountSizeContractRecord = {
      ...acct50,
      sharedRuleOverrides: {
        dailyLossMethodology: {
          value: null,
          status: 'missing',
          evidenceRefs: [],
          collectedAt: COLLECTED,
        },
      },
    };
    const resolved = resolveContractualRecord({ firm: acmeFirm, program: acmeProgram, account: missing });
    const rule = resolved.sharedRules.dailyLossMethodology;
    assert.equal(rule.status, 'missing');
    assert.equal(rule.source, 'account_size');
    assert.equal(rule.value, null);
  });

  it('sem data/hora implícitas: resolução é determinística', () => {
    const a = resolveContractualRecord({ firm: acmeFirm, program: acmeProgram, account: acct50 });
    const b = resolveContractualRecord({ firm: acmeFirm, program: acmeProgram, account: acct50 });
    assert.deepEqual(a, b);
  });
});

// ---------------------------------------------------------------------------
// 4 · Demonstração obrigatória: EOD do programa herdado SEM duplicar evidência
// ---------------------------------------------------------------------------

describe('demonstração obrigatória — herança EOD do programa', () => {
  it('materializa EOD nos dois tamanhos cobertos com a evidência única do programa', () => {
    const r50 = resolveContractualRecord({ firm: acmeFirm, program: acmeProgram, account: acct50 });
    const r100 = resolveContractualRecord({ firm: acmeFirm, program: acmeProgram, account: acct100 });
    const m50 = materializePreset({ resolved: r50, account: acct50, program: acmeProgram, firm: acmeFirm });
    const m100 = materializePreset({ resolved: r100, account: acct100, program: acmeProgram, firm: acmeFirm });
    assert.ok(m50.ok && m100.ok);
    if (!m50.ok || !m100.ok) return;

    // Regra EOD aplicada em cada tamanho…
    assert.equal(m50.preset.evaluationRules.dailyLossLimit.methodology, 'balance_based');
    assert.equal(m50.preset.fundedRules.dailyLossLimit.methodology, 'balance_based');
    assert.equal(m100.preset.evaluationRules.dailyLossLimit.methodology, 'balance_based');
    // …com a evidência do programa REFERENCIADA, nunca copiada:
    assert.equal(acmeProgram.evidence.length, 1);
    assert.deepEqual(r50.sharedRules.dailyLossMethodology.evidenceRefs, ['e-prog-eod']);
    assert.deepEqual(r100.sharedRules.dailyLossMethodology.evidenceRefs, ['e-prog-eod']);
    const index = buildEvidenceIndex(acmeFirm.evidence, acmeProgram.evidence, acct50.evidence, acct100.evidence);
    const refs50 = resolveEvidenceRefs(r50.sharedRules.dailyLossMethodology.evidenceRefs, index);
    const refs100 = resolveEvidenceRefs(r100.sharedRules.dailyLossMethodology.evidenceRefs, index);
    assert.equal(refs50[0], acmeProgram.evidence[0]);
    assert.equal(refs100[0], acmeProgram.evidence[0]);
    // URL da regra do programa aparece uma vez por preset (dedupe) e a
    // evidência-fonte continua existindo em um único lugar.
    assert.equal(
      m50.preset.sourceUrls.filter((u) => u === 'https://acme.example/rules').length,
      1,
    );
  });

  it('tamanho não coberto SEM override falha visivelmente (não recebe EOD)', () => {
    const result = resolveAndMaterialize({ firm: acmeFirm, program: acmeProgram, account: acct10 });
    assert.equal(result.ok, false);
    if (result.ok) return;
    assert.ok(
      result.issues.some((i) => i.includes('daily loss')),
      `issues devem mencionar daily loss: ${JSON.stringify(result.issues)}`,
    );
  });

  it('tamanho não coberto COM override explícito materializa sem EOD do programa', () => {
    const own10: AccountSizeContractRecord = {
      ...acct10,
      sharedRuleOverrides: {
        dailyLossMethodology: {
          value: 'balance_based',
          status: 'verified',
          evidenceRefs: acct10.evidence.map((e) => e.id),
          collectedAt: COLLECTED,
        },
      },
    };
    const result = resolveAndMaterialize({ firm: acmeFirm, program: acmeProgram, account: own10 });
    assert.ok(result.ok, result.ok ? '' : JSON.stringify(result.issues));
    if (!result.ok) return;
    assert.equal(result.preset.evaluationRules.dailyLossLimit.methodology, 'balance_based');
  });
});

// ---------------------------------------------------------------------------
// 5 · Decisão obrigatória 1 — relógio de reset nunca parece verificado
// ---------------------------------------------------------------------------

describe('reset-clock — fallback técnico vs evidência (decisão 1)', () => {
  it('fábrica sem argumento de relógio marca technical_default', () => {
    const rule = makeDailyLossRule(4000, 'balance_based');
    assert.equal(rule.resetClockStatus, 'technical_default');
    assert.equal(rule.resetTime, '17:00');
    assert.equal(rule.timezone, 'America/New_York');
  });

  it('fábrica com relógio explícito marca unevidenced (sem evidência)', () => {
    const rule = makeDailyLossRule(4000, 'balance_based', 'verified', '00:00', 'America/New_York');
    assert.equal(rule.resetClockStatus, 'unevidenced');
  });

  it('materializador propaga o clockStatus declarado no registro do tamanho', () => {
    const result = resolveAndMaterialize({ firm: acmeFirm, program: acmeProgram, account: acct50 });
    assert.ok(result.ok, result.ok ? '' : JSON.stringify(result.issues));
    if (!result.ok) return;
    const evalRule = result.preset.evaluationRules.dailyLossLimit;
    const fundedRule = result.preset.fundedRules.dailyLossLimit;
    assert.equal(evalRule.resetClockStatus, 'evidenced');
    assert.equal(fundedRule.resetClockStatus, 'evidenced');
    assert.equal(evalRule.resetTime, '00:00');
    assert.equal(evalRule.timezone, 'America/New_York');
  });

  it('basis do drawdown segue a mesma semântica (technical vs explícito)', () => {
    assert.equal(makeDrawdownRule(2000, 'trailing_eod').basis, 'equity');
    assert.equal(makeDrawdownRule(2000, 'trailing_eod').basisStatus, 'technical_default');
    assert.equal(
      makeDrawdownRule(2000, 'trailing_eod', 'balance').basisStatus,
      'unevidenced',
    );
  });
});

// ---------------------------------------------------------------------------
// 6 · Decisão obrigatória 2 — methodology 'none' não nasce verified
// ---------------------------------------------------------------------------

describe('methodology none — sem verified de fábrica (decisão 2)', () => {
  it("makeDailyLossRule('none') sem status explícito não é verified", () => {
    const rule = makeDailyLossRule(null, 'none');
    assert.notEqual(rule.amountUsd.status, 'verified');
    assert.equal(rule.amountUsd.status, 'unverified');
  });

  it("makeConsistencyRule('none') sem status explícito não é verified", () => {
    const rule = makeConsistencyRule(null, 'none');
    assert.notEqual(rule.pct.status, 'verified');
    assert.equal(rule.pct.status, 'unverified');
  });

  it('status explícito é preservado (chamadas legadas continuam idênticas)', () => {
    assert.equal(makeDailyLossRule(null, 'none', 'verified').amountUsd.status, 'verified');
    assert.equal(makeConsistencyRule(null, 'none', 'user_assumed').pct.status, 'user_assumed');
    // Não-'none' mantém o default legado (fora do escopo da decisão 2).
    assert.equal(makeDailyLossRule(4000, 'balance_based').amountUsd.status, 'verified');
  });
});

// ---------------------------------------------------------------------------
// 7 · Decisão obrigatória 3 — registro incompleto NUNCA vira 0/80
// ---------------------------------------------------------------------------

describe('builder estrito — sem defaults silenciosos (decisão 3)', () => {
  const baseSpec = (): Parameters<typeof buildStrictFirmPreset>[0] => ({
    id: 'acme-pro-1step-50k',
    firmId: 'acme',
    planId: 'acme-pro-1step-50k',
    name: 'Acme Capital',
    model: 'Synthetic CFD',
    category: 'CFD / Forex',
    evaluationType: '1-Step',
    accountSize: 50000,
    contractVersion: '2026.11',
    pricing: {
      currency: 'USD',
      evaluationFee: makeVerified(99),
      activationFee: makeVerified(0),
      resetFee: makeVerified(0),
      monthlySubscription: makeVerified(0),
    },
    evaluationRules: {
      phase1TargetUsd: makeVerified(8000),
      phase2TargetUsd: makeVerified(5000),
      minTradingDays: makeVerified(5),
      maxTradingDays: makeVerified(30),
      dailyLossLimit: makeDailyLossRule(4000, 'balance_based', 'verified', '00:00', 'America/New_York'),
      maxDrawdown: makeDrawdownRule(2000, 'trailing_eod', 'equity'),
      consistency: makeConsistencyRule(30, 'best_day_over_net_profit'),
      permittedStrategies: [],
      newsTradingRestricted: null,
      weekendHoldingRestricted: null,
    },
    fundedRules: {
      profitSplitPct: makeVerified(90),
      dailyLossLimit: makeDailyLossRule(4000, 'balance_based', 'verified', '00:00', 'America/New_York'),
      maxDrawdown: makeDrawdownRule(2000, 'trailing_eod', 'equity'),
      consistency: makeConsistencyRule(30, 'best_day_over_net_profit'),
      profitBufferUsd: makeVerified(0),
      minProfitableDays: makeVerified(5),
      minDailyProfitUsd: makeVerified(0),
      minWithdrawalUsd: makeVerified(100),
      maxPayoutUsd: makeVerified(100000),
      maxWithdrawalPct: makeVerified(20),
      payoutFrequency: 'On demand',
      payoutCycleDays: makeVerified(14),
      refundOnFirstPayout: makeVerified(false),
    },
    viability: 'Moderada',
    rulesSummary: 'Fixture Stage B',
  });

  it('fee de avaliação ausente ⇒ falha visível, sem materializar 0', () => {
    const spec = baseSpec();
    spec.pricing.evaluationFee = { value: null, status: 'missing', effectiveDate: '2026-11-01' };
    const result = buildStrictFirmPreset(spec);
    assert.equal(result.ok, false);
    if (result.ok) return;
    assert.ok(result.issues.length > 0);
    assert.ok(result.issues.some((i) => i.includes('Taxa de Avaliação')));
    // O preset com 0 NUNCA sai do builder estrito.
    assert.ok(!('preset' in result));
  });

  it('meta fase 1 ausente ⇒ falha visível (nunca 0)', () => {
    const spec = baseSpec();
    spec.evaluationRules.phase1TargetUsd = { value: null, status: 'missing', effectiveDate: '2026-11-01' };
    const result = buildStrictFirmPreset(spec);
    assert.equal(result.ok, false);
    if (result.ok) return;
    assert.ok(result.issues.some((i) => i.includes('Meta Fase 1')));
  });

  it('profit split ausente ⇒ falha visível (nunca 80)', () => {
    const spec = baseSpec();
    spec.fundedRules.profitSplitPct = { value: null, status: 'missing', effectiveDate: '2026-11-01' };
    const result = buildStrictFirmPreset(spec);
    assert.equal(result.ok, false);
    if (result.ok) return;
    assert.ok(result.issues.some((i) => i.includes('Profit Split')));
  });

  it('spec completo ⇒ materializa e passa em validateFirmContract', () => {
    const result = buildStrictFirmPreset(baseSpec());
    assert.ok(result.ok, result.ok ? '' : JSON.stringify(result.issues));
    if (!result.ok) return;
    const validation = validateFirmContract(result.preset);
    assert.equal(validation.isCompleteForSimulation, true);
    assert.deepEqual(validation.missingCriticalFields, []);
  });

  it('buildFirmPreset legado permanece intocado (compatibilidade dos 49)', () => {
    const spec = baseSpec();
    spec.pricing.evaluationFee = { value: null, status: 'missing', effectiveDate: '2026-11-01' };
    // O builder legado continua permitindo presets legados/migração:
    const legacyPreset = buildFirmPreset(spec);
    assert.equal(legacyPreset.evaluationFeeUsd, 0); // comportamento legado PRESERVADO
  });
});

// ---------------------------------------------------------------------------
// 8 · Materializador — completude, proveniência e engines inalterados
// ---------------------------------------------------------------------------

describe('materializador de preset', () => {
  it('preset materializado é completo e preserva viabilidade do tamanho (§3.9)', () => {
    const result = resolveAndMaterialize({ firm: acmeFirm, program: acmeProgram, account: acct50 });
    assert.ok(result.ok, result.ok ? '' : JSON.stringify(result.issues));
    if (!result.ok) return;
    const preset = result.preset;
    assert.equal(validateFirmContract(preset).isCompleteForSimulation, true);
    assert.equal(preset.viability, 'Moderada'); // nunca herdada de programa/firma
    assert.equal(preset.id, 'acme-pro-1step-50k');
    assert.equal(preset.accountSize, 50000);
    assert.equal(preset.contractVersion, '2026.11');
    assert.equal(preset.verificationStatus, 'verified');
  });

  it('cálculos dos engines são idênticos ao preset flat legado', () => {
    const result = resolveAndMaterialize({ firm: acmeFirm, program: acmeProgram, account: acct50 });
    assert.ok(result.ok, result.ok ? '' : JSON.stringify(result.issues));
    if (!result.ok) return;
    const materialized = result.preset;

    const legacy = buildFirmPreset({
      id: 'legacy-50k',
      firmId: 'acme',
      planId: 'legacy-50k',
      name: 'Acme Capital',
      model: 'Synthetic CFD',
      category: 'CFD / Forex',
      evaluationType: '1-Step',
      accountSize: 50000,
      contractVersion: '2026.11',
      pricing: {
        currency: 'USD',
        evaluationFee: makeVerified(99),
        activationFee: makeVerified(0),
        resetFee: makeVerified(0),
        monthlySubscription: makeVerified(0),
      },
      evaluationRules: {
        phase1TargetUsd: makeVerified(8000),
        phase2TargetUsd: makeVerified(5000),
        minTradingDays: makeVerified(5),
        maxTradingDays: makeVerified(30),
        dailyLossLimit: makeDailyLossRule(4000, 'balance_based', 'verified', '00:00', 'America/New_York'),
        maxDrawdown: makeDrawdownRule(2000, 'trailing_eod', 'equity'),
        consistency: makeConsistencyRule(30, 'best_day_over_net_profit'),
        permittedStrategies: [],
        newsTradingRestricted: null,
        weekendHoldingRestricted: null,
      },
      fundedRules: {
        profitSplitPct: makeVerified(90),
        dailyLossLimit: makeDailyLossRule(4000, 'balance_based', 'verified', '00:00', 'America/New_York'),
        maxDrawdown: makeDrawdownRule(2000, 'trailing_eod', 'equity'),
        consistency: makeConsistencyRule(30, 'best_day_over_net_profit'),
        profitBufferUsd: makeVerified(0),
        minProfitableDays: makeVerified(5),
        minDailyProfitUsd: makeVerified(0),
        minWithdrawalUsd: makeVerified(100),
        maxPayoutUsd: makeVerified(100000),
        maxWithdrawalPct: makeVerified(20),
        payoutFrequency: 'On demand',
        payoutCycleDays: makeVerified(14),
        refundOnFirstPayout: makeVerified(false),
      },
      viability: 'Moderada',
      rulesSummary: 'Fixture Stage B',
    });

    // Mesmas regras materiais nos dois caminhos:
    assert.equal(
      materialized.evaluationRules.dailyLossLimit.methodology,
      legacy.evaluationRules.dailyLossLimit.methodology,
    );
    assert.equal(materialized.evaluationRules.maxDrawdown.basis, legacy.evaluationRules.maxDrawdown.basis);
    assert.equal(materialized.evaluationRules.maxDrawdown.amountUsd.value, legacy.evaluationRules.maxDrawdown.amountUsd.value);
    assert.equal(materialized.evaluationRules.dailyLossLimit.resetTime, legacy.evaluationRules.dailyLossLimit.resetTime);

    const arb = {
      hedgeFactorMode: 'include_dd' as const,
      drawdownUsd: 2000,
      evaluationFeeUsd: 99,
      activationFeeUsd: 0,
      additionalProfitUsd: 0,
      totalTargetUsd: 8000,
      payoutGrossProfitUsd: 0,
      profitSplitPct: 90,
      refundOnFirstPayout: false,
    };
    const entries: DailyTradeEntry[] = [
      { id: 'd1', mesaPnlUsd: 1200, intradayPeakOffsetUsd: 50 },
      { id: 'd2', mesaPnlUsd: -800, intradayPeakOffsetUsd: 0 },
      { id: 'd3', mesaPnlUsd: 2500, intradayPeakOffsetUsd: 100 },
    ];
    const simMaterialized = runDailySimulation(entries, materialized, arb, 0.15, true, undefined, true);
    const simLegacy = runDailySimulation(entries, legacy, arb, 0.15, true, undefined, true);
    // Simulação idêntica ⇒ engines não foram alterados pela nova camada.
    assert.deepEqual(simMaterialized, simLegacy);
  });

  it('registro incompleto nunca é materializado (gate estrito no resolver)', () => {
    const broken: AccountSizeContractRecord = {
      ...acct50,
      pricing: { ...acct50.pricing, evaluationFee: cv(null, 'missing') },
    };
    const result = resolveAndMaterialize({ firm: acmeFirm, program: acmeProgram, account: broken });
    assert.equal(result.ok, false);
    if (result.ok) return;
    assert.ok(result.issues.some((i) => i.includes('Taxa de Avaliação')));
  });
});

// ---------------------------------------------------------------------------
// 9 · Histórico append-only e cobertura (§3.10)
// ---------------------------------------------------------------------------

describe('histórico append-only e cobertura (Stage B)', () => {
  const subject: ContractualHistoryEntry = {
    id: 'h-acme-1',
    subject: { kind: 'program', key: { firmId: 'acme', programId: 'pro-1step', contractVersion: '2026.11' } },
    contractVersion: '2026.11',
    recordedAt: '2026-12-01',
    changeSummary: 'Registro inicial do programa',
  };

  it('append acrescenta sem mutar e congela a entrada', () => {
    const base: ContractualHistoryEntry[] = [];
    const first = appendContractualHistory(base, subject);
    assert.equal(first.error, undefined);
    assert.equal(first.history.length, 1);
    assert.equal(base.length, 0); // input não mutado
    assert.ok(Object.isFrozen(first.history[0]));
  });

  it('id reutilizado é RECUSADO (nunca reescrito)', () => {
    const first = appendContractualHistory([], subject);
    const second = appendContractualHistory(first.history, { ...subject, changeSummary: 'outra' });
    assert.equal(second.history.length, 1);
    assert.ok(second.error && second.error.includes('já utilizado'));
  });

  it('entrada sem changeSummary/recordedAt é recusada', () => {
    const noSummary = appendContractualHistory([], { ...subject, id: 'h2', changeSummary: '  ' });
    assert.ok(noSummary.error);
    const noDate = appendContractualHistory([], { ...subject, id: 'h3', recordedAt: '' });
    assert.ok(noDate.error);
  });

  it('cobertura account-size usa a identidade completa (anti cross-firm)', () => {
    const a = coverageEntryId(
      makeCoverageEntry({
        scope: 'account_size',
        firmId: 'ftmo',
        programId: '1step',
        accountSize: 50000,
        contractVersion: '2026.11',
        status: 'partial',
        checkedAt: '2026-12-01',
      }),
    );
    const b = coverageEntryId(
      makeCoverageEntry({
        scope: 'account_size',
        firmId: 'onefunded',
        programId: '1step',
        accountSize: 50000,
        contractVersion: '2026.11',
        status: 'partial',
        checkedAt: '2026-12-01',
      }),
    );
    assert.notEqual(a, b);
    assert.ok(a.includes('ftmo') && a.includes('50000'));
  });

  it('validação de cobertura exige identificadores do nível', () => {
    const bad = coverageEntryIssues({
      scope: 'program',
      firmId: 'acme',
      status: 'complete',
      checkedAt: '2026-12-01',
    });
    assert.ok(bad.some((i) => i.includes('programId')));
    const sizeBad = coverageEntryIssues({
      scope: 'account_size',
      firmId: 'acme',
      programId: 'pro-1step',
      status: 'nope' as never,
      checkedAt: '2026-12-01',
    });
    assert.ok(sizeBad.some((i) => i.includes('accountSize')));
    assert.ok(sizeBad.some((i) => i.includes('contractVersion')));
    assert.ok(sizeBad.some((i) => i.includes('status de cobertura inválido')));
  });
});

// ---------------------------------------------------------------------------
// 10 · Regressão dos 49 presets legados (golden Stage 0)
// ---------------------------------------------------------------------------

describe('preservação dos 49 presets legados (golden Stage 0)', () => {
  it('catálogo contém exatamente os 49 ids do golden', () => {
    assert.equal(DEFAULT_PROP_FIRMS_2026.length, 49);
    const ids = new Set(DEFAULT_PROP_FIRMS_2026.map((p) => p.id));
    assert.equal(ids.size, 49);
    for (const golden of STAGE0_VALIDATE_GOLDEN) {
      assert.ok(ids.has(golden.id), `preset legado ausente: ${golden.id}`);
    }
  });

  it('validateFirmContract dos 49 é idêntico ao snapshot Stage 0', () => {
    const byId = new Map(DEFAULT_PROP_FIRMS_2026.map((p) => [p.id, p]));
    for (const golden of STAGE0_VALIDATE_GOLDEN) {
      const preset = byId.get(golden.id);
      assert.ok(preset, `preset ausente: ${golden.id}`);
      if (!preset) continue;
      const result = validateFirmContract(preset);
      assert.equal(result.isCompleteForSimulation, golden.isCompleteForSimulation, golden.id);
      assert.deepEqual(result.missingCriticalFields, golden.missingCriticalFields, golden.id);
      assert.deepEqual(result.unverifiedWarnings, golden.unverifiedWarnings, golden.id);
      assert.deepEqual(result.userAssumedFields, golden.userAssumedFields, golden.id);
      // Identidade/metadados intactos:
      assert.equal(preset.firmId, golden.firmId, golden.id);
      assert.equal(preset.planId, golden.planId, golden.id);
      assert.equal(preset.accountSize, golden.accountSize, golden.id);
      assert.equal(preset.name, golden.name, golden.id);
      assert.equal(preset.model, golden.model, golden.id);
      assert.equal(preset.verificationStatus, golden.verificationStatus, golden.id);
      assert.equal(preset.viability, golden.viability, golden.id);
      assert.equal(preset.contractVersion, golden.contractVersion, golden.id);
    }
  });

  it('presets legados prontos exceto contratos com valores críticos ausentes', () => {
    const incomplete = DEFAULT_PROP_FIRMS_2026.filter(
      (p) => !validateFirmContract(p).isCompleteForSimulation,
    );
    assert.deepEqual(incomplete.map((p) => p.id), [
      'apex-50k-eod-pa',
      'uprofit-25k-eod',
      'apex-25k-eod',
    ]);
    for (const preset of incomplete) {
      const fields = validateFirmContract(preset).missingCriticalFields;
      if (preset.id === 'uprofit-25k-eod') {
        assert.ok(fields.some((field) => field.includes('Drawdown Máximo (Funded)')), preset.id);
      } else {
        assert.ok(
          fields.some((field) => field.includes('Taxa de Ativação Funded')),
          `${preset.id}: a taxa ausente deve ser crítica e explícita`,
        );
      }
    }
  });
});

// ---------------------------------------------------------------------------
// 11 · Escala: 150–300 presets resolvidos e materializados
// ---------------------------------------------------------------------------

describe('escala do catálogo versionado (150–300 presets)', () => {
  it('resolve e materializa 180 registros sintéticos de forma determinística', () => {
    const sizes = Array.from({ length: 180 }, (_, i) => 10000 + i * 500);
    const scaleFirm: FirmScopeRules = {
      firmId: 'scale',
      firmName: 'Scale Fixture',
      collectedAt: COLLECTED,
      sharedRules: {},
      evidence: [],
    };
    const scaleProgram: PropFirmProgram = {
      firmId: 'scale',
      programId: 'all',
      programName: 'Scale Program',
      contractVersion: '2026.11',
      collectedAt: COLLECTED,
      coveredAccountSizes: sizes,
      sharedRules: {
        dailyLossMethodology: {
          value: 'balance_based',
          status: 'verified',
          evidenceRefs: ['e-scale'],
          collectedAt: COLLECTED,
        },
        drawdownMethodology: {
          value: 'trailing_eod',
          status: 'verified',
          evidenceRefs: ['e-scale'],
          collectedAt: COLLECTED,
        },
        drawdownBasis: {
          value: 'equity',
          status: 'verified',
          evidenceRefs: ['e-scale'],
          collectedAt: COLLECTED,
        },
        consistencyMethodology: {
          value: 'best_day_over_net_profit',
          status: 'verified',
          evidenceRefs: ['e-scale'],
          collectedAt: COLLECTED,
        },
      },
      evidence: [
        makeEvidence({
          id: 'e-scale',
          scope: 'program',
          sourceType: 'official_program_page',
          sourceUrl: 'https://scale.example/rules',
          collectedAt: COLLECTED,
        }),
      ],
      verificationStatus: 'verified',
      history: [],
    };

    const records = sizes.map((size) => makeAccount('scale', 'all', size));
    assert.deepEqual(findDuplicateRecordKeys(records.map((r) => r.key)), []);

    let okCount = 0;
    for (const account of records) {
      const result = resolveAndMaterialize({ firm: scaleFirm, program: scaleProgram, account });
      if (result.ok) {
        okCount += 1;
        assert.equal(result.preset.evaluationRules.dailyLossLimit.methodology, 'balance_based');
      }
    }
    assert.equal(okCount, 180);
    assert.ok(okCount >= 150 && okCount <= 300, `escala fora da faixa: ${okCount}`);
  });
});
