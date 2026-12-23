/**
 * Stage F · UI de transparência contratual (F7 — componentes + integração).
 *
 * Render SSR puro (react-dom/server) com dados REAIS do registro, da
 * evidência e do catálogo. Cada teste valida comportamento (o que o usuário
 * vê e o que NÃO pode aparecer), não strings arbitrárias.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { renderToStaticMarkup } from 'react-dom/server';
import {
  ContractualFieldDetail,
  ContractualStatusBadge,
  ContractualUncertaintyNotice,
  ContractualTransparencySummary,
  EvidenceExplorer,
  LucidProgramStatusCards,
  ScenarioClassificationPanel,
  UncertaintyRegisterPanel,
} from '../src/components/contractual/index.ts';
import { PropFirmsModule } from '../src/components/PropFirmsModule.tsx';
import { PortfolioQuantModule } from '../src/components/PortfolioQuantModule.tsx';
import { BASE_CATALOG } from '../src/data/catalogBase.ts';
import { DEFAULT_PROP_FIRMS_2026 } from '../src/data/propFirms2026.ts';
import type { ArbitrageInputs } from '../src/types/quant.ts';
import {
  PRESENTATION_STATUS_META,
  type PresentationStatus,
} from '../src/utils/contractualPresentation.ts';
import {
  UNCERTAINTY_REGISTER,
  buildEconomicUncertaintyNotices,
  presentRegisterEntry,
} from '../src/utils/contractualTransparencyData.ts';

const stub = () => {};
const consultStub = (_intent: string, _prompt: string) => {};

const firm = DEFAULT_PROP_FIRMS_2026.find((item) => item.id === 'lucid-50k-flex');
assert.ok(firm);

const arb: ArbitrageInputs = {
  hedgeFactorMode: 'include_dd',
  drawdownUsd: 2000,
  evaluationFeeUsd: 49,
  activationFeeUsd: 149,
  additionalProfitUsd: 150,
  totalTargetUsd: 3000,
  payoutGrossProfitUsd: 2000,
  profitSplitPct: 90,
  refundOnFirstPayout: false,
};

function countOccurrences(haystack: string, needle: string): number {
  return haystack.split(needle).length - 1;
}

// ---------------------------------------------------------------------------
// F1 · badge de status
// ---------------------------------------------------------------------------

test('UI F1a · badge: todos os status mandados + fail-safe + technical_default não contratual', () => {
  const mandated: PresentationStatus[] = [
    'verified', 'partially_verified', 'conflict', 'unresolved',
    'needs_user_authorization', 'technical_default', 'not_applicable',
  ];
  for (const status of mandated) {
    const html = renderToStaticMarkup(<ContractualStatusBadge status={status} />);
    assert.ok(html.includes(PRESENTATION_STATUS_META[status].label), `label ausente: ${status}`);
    assert.ok(html.includes(`data-status="${status}"`));
    assert.ok(html.includes(PRESENTATION_STATUS_META[status].description.slice(0, 40)), `tooltip ausente: ${status}`);
  }
  // Status desconhecido falha seguro — NUNCA exibido como verificado.
  const unknown = renderToStaticMarkup(<ContractualStatusBadge status={'totally_new_status'} />);
  assert.ok(unknown.includes('Não Classificado'));
  assert.ok(unknown.includes('data-status="unknown"'));
  assert.ok(!unknown.includes('Verificado'));
  // technical_default explicita não-contratual no próprio rótulo.
  const td = renderToStaticMarkup(<ContractualStatusBadge status="technical_default" />);
  assert.ok(td.includes('não contratual'));
  assert.ok(td.includes('data-official-rule="false"'));
  // not_applicable ≠ unresolved nos dados do badge.
  const na = renderToStaticMarkup(<ContractualStatusBadge status="not_applicable" />);
  assert.ok(na.includes(PRESENTATION_STATUS_META.not_applicable.label));
  assert.ok(!na.includes(PRESENTATION_STATUS_META.unresolved.label));
  // verified é oficial e permitido.
  const v = renderToStaticMarkup(<ContractualStatusBadge status="verified" />);
  assert.ok(v.includes('data-official-rule="true"') && v.includes('data-contractual-use="allowed"'));
});

// ---------------------------------------------------------------------------
// F1/F2 · detalhe de campo + explorador de evidência
// ---------------------------------------------------------------------------

test('UI F1b · ContractualFieldDetail: status, fontes com papéis, valor ausente, presets', () => {
  const entry = UNCERTAINTY_REGISTER.entries.find((e) => e.id === 'unc-luciddaily-eval-consistency')!;
  const html = renderToStaticMarkup(<ContractualFieldDetail presentation={presentRegisterEntry(entry)} />);
  assert.ok(html.includes('Todos os tamanhos'));
  assert.ok(html.includes('phases.evaluation.consistencyPct'));
  assert.ok(html.includes('data-status="conflict"') || html.includes('Conflito'));
  // Valor não estabelecido explicitamente (nunca fabricado).
  assert.ok(html.includes('não estabelecido por esta entrada'));
  // Fontes:3 em disputa, com links oficiais e ids.
  assert.equal(countOccurrences(html, 'fonte conflitante'), 3);
  assert.ok(html.includes('href="https://support.lucidtrading.com/'));
  assert.ok(html.includes('ev-luciddaily-eval-15996664'));
  // Presets impactados:0 → texto honesto.
  assert.ok(html.includes('Nenhum (campo sem preset afetado ou programa sem presets)'));
  assert.ok(html.includes('Outcome D'));
  assert.ok(html.includes('2026-12-10'));

  // URL indisponível → referência exibida com limitação explicada.
  const noUrl = renderToStaticMarkup(
    <ContractualFieldDetail
      presentation={{
        ...presentRegisterEntry(entry),
        sources: [{ id: 'ev-x', title: 'Fonte sem URL', url: '', role: 'supporting' }],
      }}
    />,
  );
  assert.ok(noUrl.includes('URL não disponível; referência:'));
  assert.ok(noUrl.includes('ev-x'));
});

test('UI F2 · EvidenceExplorer: propriedade de programa, escopo, conflitos e ausência de vazamento', () => {
  const html = renderToStaticMarkup(<EvidenceExplorer />);
  // Fonte do Daily presente e rotulada com o DONO do programa.
  assert.ok(html.includes('data-evidence-id="ev-luciddaily-eval-15996664"'));
  assert.ok(html.includes('data-program="luciddaily"'));
  assert.ok(html.includes('Programa · LucidDaily'));
  assert.ok(html.includes('LucidDaily'));
  // Sem herança cross-program: nenhuma fonte Daily marcada como de outro programa.
  const dailyRows = html.split('data-program="luciddaily"').length - 1;
  const dailyScope = html.split('Programa · LucidDaily').length - 1;
  assert.ok(dailyRows >= 11, `esperado ≥11 fontes do Daily, obtido ${dailyRows}`);
  assert.ok(dailyScope >= 11, 'todas as fontes do Daily rotuladas com o dono');
  // Explicação de escopo compartilhado presente.
  assert.ok(html.includes('Compartilhada (firm)'));
  assert.ok(html.includes('sem herança cross-program'));
  // Conflitos com TODAS as fontes (ex.: DLL25K Pro) + não-seleção automática.
  assert.ok(html.includes('ev-lucidpro-dll-12890122'));
  assert.ok(html.includes('ev-lucidpro-funded-12890069'));
  assert.ok(html.includes('Nenhum valor é selecionado automaticamente.'));
  // Não resolvidos listados.
  assert.ok(html.includes('Não resolvidos / ausentes'));
  // Filtro programado: escopo compartilhado → nenhuma fonte firm-scoped existe
  // hoje (todas 'program') — o filtro não inventa linhas.
  const shared = renderToStaticMarkup(<EvidenceExplorer scopeFilter="shared" />);
  assert.ok(!shared.includes('data-evidence-id='));
  // Filtro por programa mantém só as fontes dele.
  const direct = renderToStaticMarkup(<EvidenceExplorer programFilter="luciddirect" />);
  assert.ok(direct.includes('data-evidence-id="ev-luciddirect-payouts-12890164"'));
  assert.ok(!direct.includes('data-evidence-id="ev-luciddaily-eval-15996664"'));
});

// ---------------------------------------------------------------------------
// F1 · registro de incerteza na UI
// ---------------------------------------------------------------------------

test('UI F1c · UncertaintyRegisterPanel: entradas reais, status, owners e decisão Daily', () => {
  const html = renderToStaticMarkup(<UncertaintyRegisterPanel />);
  assert.ok(html.includes('26 entradas')); // 13 Lucid + 13 FP (reconciliação)
  assert.ok(html.includes('conflict, missing, technical_default, unresolved, resolved'));
  // Entradas-chave presentes com status.
  assert.ok(html.includes('data-entry-id="unc-luciddaily-eval-consistency"'));
  assert.ok(html.includes('data-entry-id="unc-luciddirect-payout-tier-6plus"'));
  assert.ok(html.includes('data-entry-id="unc-lucidpro-refund"'));
  assert.ok(html.includes('data-entry-status="conflict"'));
  assert.ok(html.includes('data-entry-status="unresolved"'));
  assert.ok(html.includes('data-entry-status="needs_user_authorization"'));
  assert.ok(html.includes('data-entry-status="technical_default"'));
  // Sem arbitragem: decisão Outcome D + owner pendente.
  assert.ok(html.includes('Outcome D'));
  assert.ok(html.includes('owner: pending_user_decision'));
  // Refund Pro exige autorização.
  assert.ok(html.includes('unc-lucidflex-refund'));
  // Regras do registro visíveis.
  assert.ok(html.includes('cronologia') && html.includes('ilimitado'));
});

// ---------------------------------------------------------------------------
// F4 · cenários na UI
// ---------------------------------------------------------------------------

test('UI F4a · ScenarioClassificationPanel:5 hipotéticos marcados, C proibido, documentado auditado', () => {
  const html = renderToStaticMarkup(<ScenarioClassificationPanel />);
  // Hipotéticos:5 com marcação forte + contractual=false.
  assert.equal(countOccurrences(html, 'data-contractual="false"'), 5);
  assert.equal(countOccurrences(html, 'Hipotético — não contratual'), 5);
  assert.ok(html.includes('NÃO são presets contratuais'));
  // Cenário C: proibido de virar regra (ilimitado).
  assert.ok(html.includes('data-scenario-id="scen-direct-tier-c"'));
  assert.ok(html.includes('Proibido interpretar como regra contratual (ilimitado)'));
  assert.ok(html.includes('PROIBIDO interpretar como verdade contratual'));
  // Documentado:1, com aritmética e aviso de não-garantia.
  assert.equal(countOccurrences(html, 'data-contractual="true"'), 1);
  assert.ok(html.includes('scen-direct-documented-structure'));
  assert.ok(html.includes('3 × tier1 + 2 × tier2'));
  assert.ok(html.includes('$16.000'));
  assert.ok(html.includes('NÃO é garantia de payout futuro'));
  // Daily40/50 preservados como hipotéticos (nenhum é escolhido como regra).
  assert.ok(html.includes('scen-daily-consistency-40') && html.includes('scen-daily-consistency-50'));
  assert.ok(!html.includes('regra correta') && !html.includes('regra oficial do Daily'));
});

// ---------------------------------------------------------------------------
// F3 · resumo + cards + integração portfólio
// ---------------------------------------------------------------------------

test('UI F3a · ContractualTransparencySummary: contagens distintas + versão sem release', () => {
  const html = renderToStaticMarkup(<ContractualTransparencySummary />);
  assert.ok(html.includes('v2026-nov-contractual-v4 · sem release'));
  assert.ok(html.includes('Presets com status verificado'));
  assert.ok(html.includes('Parcialmente verificados (lacunas listadas)'));
  assert.ok(html.includes('Com conflito contratual não resolvido (Daily)'));
  assert.ok(html.includes('Com regra de payout não resolvida (Direct6+)'));
  assert.ok(html.includes('Hipotéticos (não contratuais — nunca presets)'));
  assert.ok(html.includes('Excluídos por configuração incompleta (Pro25K + Daily4)'));
  assert.ok(html.includes('contagens DISTINTAS'));
  // Unidades explícitas — programas/ presets/ cenários nunca confundidos.
  assert.ok(html.includes('presets de 60'));
  assert.equal(countOccurrences(html, 'programas'), 4);
  assert.ok(html.includes('Cenários hipotéticos nunca entram no catálogo'));
});

test('UI F3b · LucidProgramStatusCards: Daily visível, Direct tiers, Flex alternativa, refunds', () => {
  const html = renderToStaticMarkup(<LucidProgramStatusCards />);
  // Daily:0 presets, conflito visível, fontes, sem remoção silenciosa.
  assert.ok(html.includes('data-program="luciddaily"'));
  assert.ok(html.includes('data-status="conflict"'));
  assert.ok(html.includes('Não avaliado — conflito de consistência contratual não resolvido'));
  assert.ok(html.includes('0 presets'));
  assert.ok(html.includes('phases.evaluation.consistencyPct'));
  assert.ok(html.includes('50% vs40%'));
  assert.ok(html.includes('nunca é removido silenciosamente') || html.includes('NUNCA é removido') || html.includes('nunca é removido'));
  assert.ok(html.includes('ev-luciddaily-custom-16033858'));
  // Direct: faixas verified vs6+ unresolved; null ≠ zero ≠ ilimitado.
  assert.ok(html.includes('data-tier="Payouts 1–3" data-tier-status="verified"'));
  assert.ok(html.includes('data-tier="Payouts 4–5" data-tier-status="verified"'));
  assert.ok(html.includes('data-tier="Payout6+ (solicitações ≥6)" data-tier-status="unresolved"'));
  assert.ok(html.includes('Não publicado — limite contratual desconhecido (NÃO é zero, NÃO é ilimitado)'));
  assert.ok(html.includes('capUsd: null'));
  assert.ok(html.includes('A UI NUNCA pode exibir: Ilimitado · Sem teto de payout · Payout infinito · Continuação garantida.'));
  assert.ok(html.includes('100K: $2,500'), 'caps oficiais por tamanho exibidos');
  // Flex: padrão verificado vs alternativa DLL ON não-registrada.
  assert.ok(html.includes('Configuração verificada: padrão (DLL base) — 4 presets registrados'));
  assert.ok(html.includes('DLL ON (aditivo de configuração)'));
  assert.ok(html.includes('NÃO é preset contratual registrado'));
  // Refunds Pro/Flex: autorização, nunca garantido (2 cards).
  assert.equal(countOccurrences(html, 'NUNCA exibir como reembolso garantido'), 2);
  assert.equal(countOccurrences(html, 'data-testid="refund-authorization"'), 2);
  assert.ok(html.includes('Requer Autorização'));
});

test('UI F3c · integração PortfolioQuantModule: transparência no portfólio + Daily visível', () => {
  const html = renderToStaticMarkup(
    <PortfolioQuantModule
      firms={DEFAULT_PROP_FIRMS_2026}
      activeFirm={firm}
      arbitrageInputs={arb}
      hedgeFactor={1.5}
      onConsultIntent={consultStub}
    />,
  );
  // Seção de transparência presente com resumo e cards.
  assert.ok(html.includes('data-testid="portfolio-transparency"'));
  assert.ok(html.includes('data-testid="contractual-transparency-summary"'));
  assert.ok(html.includes('data-testid="lucid-program-status-cards"'));
  // Daily visível com o motivo de0 presets.
  assert.ok(html.includes('Não avaliado — conflito de consistência contratual não resolvido'));
  // Direct6+ unresolved presente no portfólio.
  assert.ok(html.includes('data-tier-status="unresolved"'));
  // Comportamento existente preservado (cabeçalho do módulo).
  assert.ok(html.includes('Portfólio Multi-Mesa, Sobrevivência e Otimização Contratual'));
});

// ---------------------------------------------------------------------------
// F5 · avisos econômicos na UI + integração PropFirms
// ---------------------------------------------------------------------------

test('UI F5a · ContractualUncertaintyNotice: string oficial, autorização e padrão técnico', () => {
  const notices = buildEconomicUncertaintyNotices();
  const html = renderToStaticMarkup(<ContractualUncertaintyNotice notices={notices} />);
  assert.ok(html.includes('Limitações contratuais nas estimativas econômicas (8)'));
  // String oficial em TODOS os avisos (não quantificados).
  assert.equal(countOccurrences(html, 'Economic impact not quantified — contractual rule unresolved.'), notices.length);
  // Identificação: regra + output + conhecido vs premissa.
  assert.ok(html.includes('luciddaily.phases.evaluation.consistencyPct'));
  assert.ok(html.includes('Output afetado:'));
  assert.ok(html.includes('Conhecido:') && html.includes('Premissa:'));
  // Autorização e padrão técnico sinalizados.
  assert.ok(html.includes('Requer Autorização'));
  assert.ok(html.includes('Padrão Técnico · não contratual'));
  // Nenhum substituto: o disclaimer não vira0/infinito.
  assert.ok(!html.includes('Impacto econômico:0') && !html.includes('∞'));
});

test('UI F5b · integração PropFirmsModule: seção de transparência, filtros e exports', () => {
  const html = renderToStaticMarkup(
    <PropFirmsModule
      firms={[...BASE_CATALOG]}
      selectedFirmId={BASE_CATALOG[0]!.id}
      onApplyFirm={stub}
      onSaveFirm={stub}
      onDeleteFirm={stub}
      onResetFirms={stub}
      simulations={[]}
      onLoadSimulation={stub}
      onDeleteSimulation={stub}
      onClearSimulations={stub}
      onConsultIntent={consultStub}
    />,
  );
  // Comportamento existente preservado.
  assert.ok(html.includes('Banco de Regras de Prop Firms (2026) e Histórico'));
  assert.ok(html.includes('Mesa &amp; Modelo'));
  assert.ok(html.includes('Verificado'), 'badge delegado à camada de apresentação');
  // F6 · filtro de status contratual.
  assert.ok(html.includes('data-testid="status-filter"'));
  assert.ok(html.includes('Filtrar por status contratual'));
  assert.ok(html.includes('Status contratual: Todos'));
  // Seção de transparência com os5 painéis + export.
  assert.ok(html.includes('data-testid="propfirms-transparency-section"'));
  assert.ok(html.includes('Transparência Contratual — Evidência, Incerteza e Cenários'));
  assert.ok(html.includes('data-testid="export-transparency"'));
  assert.ok(html.includes('Exportar transparência (.json)'));
  assert.ok(html.includes('Explorador de Evidência Contratual'));
  assert.ok(html.includes('Registro de Incerteza Contratual (26 entradas)')); // 13 Lucid + 13 FP
  assert.ok(html.includes('Classificação de Cenários — Hipotético vs Documentado'));
  // Daily declarado visível na seção (não removido silenciosamente).
  assert.ok(html.includes('LucidDaily permanece visível com conflito de consistência não resolvido (0 presets)'));
  // Painéis concretos renderizados dentro da seção.
  assert.ok(html.includes('data-testid="evidence-explorer"'));
  assert.ok(html.includes('data-testid="uncertainty-register-panel"'));
  assert.ok(html.includes('data-testid="scenario-classification-panel"'));
  assert.ok(html.includes('data-testid="lucid-program-status-cards"'));
});
