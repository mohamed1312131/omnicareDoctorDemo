// SEC-FIX-1 F3 (G-6 / G-10 security review): catalogue labels come from external files (DPM medicines, lab
// nomenclature). In the folders that render them, no HTML sink may be used: Angular interpolation escapes text,
// while [innerHTML], .innerHTML / .outerHTML writes, insertAdjacentHTML and bypassSecurityTrust* do not.
// Specs are checked too, except `.innerHTML = ''` (a DOM reset in a test fixture, no catalogue data).
// Exit code 1 with file:line on any hit. Runs in `npm run check`.
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';

const ROOTS = [
  'src/app/features/doctor/consultation',
  'src/app/features/doctor/medication-catalog',
  'src/app/features/doctor/lab-catalog',
  'src/app/features/platform-admin/nomenclatures',
];

const RULES = [
  { name: '[innerHTML] binding', pattern: /\[\s*innerHTML\s*\]/i },
  { name: '[outerHTML] binding', pattern: /\[\s*outerHTML\s*\]/i },
  { name: '.innerHTML / .outerHTML write', pattern: /\.(innerHTML|outerHTML)\s*(\+?=)(?!=)/ },
  { name: 'insertAdjacentHTML', pattern: /insertAdjacentHTML\s*\(/ },
  { name: 'bypassSecurityTrust*', pattern: /bypassSecurityTrust[A-Za-z]*/ },
];

/** `x.innerHTML = ''` (or "") in a spec only: a fixture reset, removed before the rules run. */
const SPEC_RESET = /\.innerHTML\s*=\s*(''|"")(?=\s*[;)\s]|$)/g;

function files(directory) {
  const found = [];
  for (const entry of readdirSync(directory)) {
    const path = join(directory, entry);
    if (statSync(path).isDirectory()) found.push(...files(path));
    else if (/\.(ts|html)$/.test(entry)) found.push(path);
  }
  return found;
}

export function findSinks(path, source) {
  const spec = path.endsWith('.spec.ts');
  const hits = [];
  source.split('\n').forEach((line, index) => {
    let code = line.replace(/\/\/.*$/, '');
    if (spec) code = code.replace(SPEC_RESET, '');
    for (const rule of RULES) {
      if (rule.pattern.test(code)) hits.push(`${path}:${index + 1}: ${rule.name}`);
    }
  });
  return hits;
}

const violations = [];
let scanned = 0;
for (const root of ROOTS) {
  let list;
  try {
    list = files(root);
  } catch {
    violations.push(`${root}: folder not found (update tools/check-xss-sinks.mjs if it moved)`);
    continue;
  }
  for (const file of list) {
    scanned++;
    violations.push(...findSinks(relative('.', file), readFileSync(file, 'utf8')));
  }
}

if (violations.length > 0) {
  console.error('HTML sinks are not allowed where catalogue labels are rendered (SEC-FIX-1 F3):');
  for (const violation of violations) console.error(`  ${violation}`);
  console.error('Render text with interpolation, or build <mark> from split strings.');
  process.exit(1);
}
console.log(`XSS sink check passed (${scanned} files in ${ROOTS.length} folders).`);
