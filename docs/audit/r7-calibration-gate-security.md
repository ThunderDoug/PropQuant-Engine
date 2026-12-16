# R7 · Segurança do Gate de Calibração (§4C)

> **Ciclo:** R7 · **Data:** 2026-12-10 · **Branch:** `arena/e669dd13-propquant-engine`
> **Testes:** `tests/r7IntegrationIntegrity.test.ts` (T3, T7, T8) · `tests/r6CalibrationGate.test.ts` (T10–T12) ·
> `tests/r7StatisticalIndependence.test.ts` (T6).
> **Invariantes:** (1) nada vira `calibrated` por caminho alternativo; (2) `ready ≠ calibrated`;
> (3) parâmetro ilustrativo permanece intocado (92% intacto); (4) **nenhuma calibração executada no R7**.

## 1 · Os 9 checks e sua cobertura

| # | Check | Como é atacado | Cobertura de teste (R6/R7) |
|---|---|---|---|
| 1 | Validação (0 erros, 0 revisões) | importar linhas ruins esperando silêncio | r6-T1 (issues explícitas), r7-T3 fixture `valid` |
| 2 | **Fonte + metodologia** | classe trocada pós-validação; synthetic; sem método | **r7-T3 (matriz de classes)**, r7-T7/T8 (D5), r6-T10 |
| 3 | População = estimand | misturar eval × funded | **r7-T3** (população ≠ estimand ⇒ bloqueado) |
| 4 | Contas falhas (sobrevivência) | omitir falhas | r6-T3/T10 (≥1 falha, sem suspeita) |
| 5 | Amostra (raw ≥114, efetivo ≥315) | dataset pequeno | r6-T11, r7-T6 (constantes) |
| 6 | Período ≥ 12 meses | janela curta | r6-T11/T12, r7-T7 |
| 7 | Incerteza (IC95 + cluster) | sem bootstrap | r6-T9, r7-T4/T5 (estrutura) |
| 8 | Reprodutível (fingerprint + versão) | dado não rastreável | r7-T2 (±1 obs muda, reordenação não) |
| 9 | Aprovação explícita | automação silenciosa | r6-T10 (sem aprovação ⇒ bloqueado) |

`readyForCalibration` exige os 9 simultaneamente (`blockedReasons.length === 0`).

## 2 · Vetores de bypass testados

| Vetor (§4C) | Resultado | Teste |
|---|---|---|
| API: meta trocada para `official` depois da validação (D5) | **FECHADO estruturalmente**: `parseAndAnalyze` compõe parse+análise num call só com o mesmo meta; o componente re-parseia com o meta vivo a cada análise; `DatasetRef` nasce do report do mesmo call | r7-T7 (invariante `report.sourceClass === meta`), r7-T8 (vetor legado reproduzido e documentado) |
| Estado frontend: classe alterada no formulário sem re-importar | idem — relatório e gate veem o mesmo meta (re-parse no "Analisar") | r7-T7 |
| `sourceClass: synthetic_test` (qualquer combinação) | bloqueado mesmo com método + aprovação + amostra ok | r3-T10, **r7-T3** |
| `user_provided` sem metodologia | bloqueado (classe sozinha não habilita) | r6-T10, **r7-T3** |
| `secondary_research` aprovado | bloqueado | **r7-T3** |
| População ≠ estimand (classe oficial) | bloqueado | **r7-T3** |
| Sem aprovação explícita | bloqueado (nunca automático) | r6-T10 |
| Amostra pequena / período curto | bloqueado | r6-T11 |
| JSON de snapshot editado forjando `calibrated` (D2/D3) | selo deriva do **registro vivo** (`buildCalibrationSnapshot`), status forjado é ignorado | **r7-T4** |
| Dataset sintético marcado como confiável | classe vem do parse (single-call), não de claim posterior | r7-T7 |
| Fingerprint alterado | ±1 observação ⇒ hash novo (r7-T2); reordenação ⇒ hash estável |

### Vetor documentado como limitação de API (não é bypass do produto)

`calibrationGate` é uma função pura: recebe `meta` e `report` como argumentos e **não pode detectar**
se vieram de chamadas diferentes (r7-T8 reproduz isso de propósito). A proteção é **estrutural no
chamador**: o único caminho de composição exportado é `parseAndAnalyze(fileName, text, meta)`, e o
`DatasetModule` usa exclusivamente esse caminho. Teste de regressão: `report.sourceClass` nasce sempre
do meta do call (r7-T7).

## 3 · `ready ≠ calibrated` — invariantes verificados

1. **Zero escritores de `'calibrated'` em código de produção** (grep exaustivo no R7): nenhum módulo
   seta `status: 'calibrated'` — a única menção é display. O gate devolve `readyForCalibration`
   (booleano de leitura), que **não altera** `SCENARIO_INPUTS`, `savedScenarioEvidence` nem produção.
2. **Selo de evidência deriva do registro vivo** (fix D2/D3): `deriveEvidenceBadge` ignora os `params`
   do snapshot salvo e relê `buildCalibrationSnapshot()`; snapshot legado/ausente ⇒ `missing` (slate);
   status forjado fora do domínio do registro ⇒ não produz `calibrated` (r7-T4).
3. **92% intacto**: `sim.fundedWinRatePct = 92`, `status: 'unverified'`, origin `illustrative_default`
   — verificado por r4-T1 e r7-T4 (`live.params.every(p => p.status !== 'calibrated')`).
4. **Nenhuma calibração executada no R7**: nenhum run de gate altera estado; fixture qualificada
   passa (r6-T10, r7-T3) mas `onDatasetReady` apenas expõe o `DatasetRef` — sem escrita em parâmetros.

## 4 · Matriz de classes (contrato documentado R6 §2.2 — fixado no R7)

| Classe | Metodologia | Aprovação | Gate |
|---|---|---|---|
| `official` | não exigida pelo check de classe (exigida separadamente) | exigida | **pode passar** |
| `independently_verified` | idem | exigida | **pode passar** |
| `user_provided` | **exigida** | exigida | **pode passar** (design R6 — r7-T3 fixa) |
| `secondary_research` | qualquer | **qualquer** | **sempre bloqueado** |
| `synthetic_test` | qualquer | qualquer | **sempre bloqueado** |

O helper da UI (`sourceClassAllowsCalibration`) responde o gate **"sozinho"** (sem demais critérios) —
o rótulo em `DatasetModule` diz literalmente "NÃO elegível **sozinho** a calibração", coerente com o
gate que exige metodologia+aprovação. Superfícies concordam sob o contrato documentado (r7-T3 fixa
ambos os lados).

## 5 · Conclusão

- **Nenhum bypass conhecido** transforma entrada não-calibrável em `readyForCalibration` nem em
  `calibrated`; o vetor D5 (meta trocada) foi fechado com composição single-call e regressão r7-T7/T8.
- Os 9 checks permanecem os do R6 (sem mudança de contrato); cobertura de ataque ampliada no R7.
- **Workstream C: Passed after correction.**
