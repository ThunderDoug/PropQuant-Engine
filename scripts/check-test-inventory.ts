/**
 * Ciclo F · Workstream C — evita que testes sejam pulados silenciosamente.
 *
 * O `npm test` usa os globs não-recursivos `tests/*.test.ts tests/*.test.tsx`:
 * um arquivo de teste em subpasta (ou com sufixo `.spec.ts`) existiria no
 * repositório mas nunca seria executado. Este script falha nesses casos.
 */
import { readdirSync } from 'node:fs';

const TESTS_DIR = 'tests';

const entries = readdirSync(TESTS_DIR, { recursive: true }) as string[];
const problems: string[] = [];
let covered = 0;

for (const raw of entries) {
  const entry = raw.replace(/\\/g, '/');
  if (!/\.(test|spec)\.(ts|tsx)$/.test(entry)) continue;
  const topLevelTestFile = !entry.includes('/') && /\.test\.(ts|tsx)$/.test(entry);
  if (topLevelTestFile) {
    covered += 1;
  } else {
    problems.push(entry);
  }
}

if (problems.length > 0) {
  console.error(
    'TEST INVENTORY: arquivos de teste fora do glob do npm test (seriam pulados):'
  );
  for (const p of problems) console.error(`  - tests/${p}`);
  console.error('Mova para tests/*.test.ts(x) ou ajuste o script "test" no package.json.');
  process.exit(1);
}

if (covered < 1) {
  console.error('TEST INVENTORY: nenhum arquivo de teste encontrado em tests/.');
  process.exit(1);
}

console.log(`TEST INVENTORY OK: ${covered} arquivos de teste cobertos pelo glob do npm test.`);
