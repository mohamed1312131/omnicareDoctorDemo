import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

import type { MedicationCatalogPayload, MedicationProductJson } from './medication-catalog.models';
import {
  buildMedicationIndex,
  dciKey,
  medicationFreeText,
  medicationSearchText,
  searchMedications,
} from './medication-search';

/** Specs run from the repository root. */
const COPY = 'src/app/features/doctor/medication-catalog/testing/medication-search-vectors.json';
const SIDECAR = `${COPY}.source`;
/** The shared source, when the back-end repository sits next to this one. */
const SOURCE = '../OmniCare-BackEnd/docs/contracts/medication-search-vectors.json';

interface VectorCase {
  readonly name: string;
  readonly query: string;
  readonly frequent: readonly number[];
  readonly expected: readonly string[];
  readonly freeText: string | null;
}

interface Vectors {
  readonly version: number;
  readonly algorithm: { readonly limit: number };
  readonly catalog: MedicationCatalogPayload;
  readonly cases: readonly VectorCase[];
}

const bytes = readFileSync(COPY);
const vectors = JSON.parse(new TextDecoder().decode(bytes)) as Vectors;
const sha256 = (value: Uint8Array): string => createHash('sha256').update(value).digest('hex');

describe('medication search — shared vectors (G-10 §22.2)', () => {
  it('the vectors copy is byte-identical to its recorded source', () => {
    const recorded = /^# sha256: ([0-9a-f]{64})$/m.exec(new TextDecoder().decode(readFileSync(SIDECAR)))?.[1];
    expect(recorded).toBeDefined();
    expect(sha256(bytes)).toBe(recorded);
    if (existsSync(SOURCE)) expect(sha256(readFileSync(SOURCE))).toBe(recorded);
  });

  it('has at least 25 cases, including the three required queries', () => {
    expect(vectors.version).toBe(1);
    expect(vectors.algorithm.limit).toBe(7);
    expect(vectors.cases.length).toBeGreaterThanOrEqual(25);
    const queries = vectors.cases.map((value) => value.query);
    expect(queries).toEqual(expect.arrayContaining(['doli', 'amox', 'metformine', 'doliprane 1g']));
  });

  const index = buildMedicationIndex(vectors.catalog);
  for (const vector of vectors.cases) {
    it(`case ${vector.name}`, () => {
      const ids = searchMedications(index, vector.query, new Set(vector.frequent)).map((entry) => entry.id);
      expect(ids).toEqual(vector.expected);
      expect(medicationFreeText(vector.query)).toBe(vector.freeText);
    });
  }
});

describe('medication search — rules', () => {
  it('normalises dosages: 1g ≡ 1000 mg, 0,5 ≡ 0.5, mg/ml kept', () => {
    expect(medicationSearchText('Doliprane 1g')).toBe('doliprane 1000 mg');
    expect(medicationSearchText('0,5 G')).toBe('500 mg');
    expect(medicationSearchText('250 mg/5 ml')).toBe('250 mg/5 ml');
    expect(medicationSearchText('1 g/125 mg')).toBe('1000 mg/125 mg');
    expect(medicationSearchText('2,4 %')).toBe('2.4 %');
    expect(medicationSearchText('1 gélule')).toBe('1 gelule');
  });

  it('builds the DCI code like Spring (normalised parts, no dosage rule)', () => {
    expect(dciKey('Amoxicilline', '1 g', 'Comprimé dispersible')).toBe('amoxicilline|1 g|comprime dispersible');
    expect(dciKey('A|B', ' 5  mg ', 'Gélule')).toBe('a/b|5 mg|gelule');
  });

  it('keeps the copy of each entry for display', () => {
    const index = buildMedicationIndex(vectors.catalog);
    const skenan = index.byId.get('P:1023');
    expect(skenan).toMatchObject({ kind: 'product', code: '1023', name: 'SKENAN', dosage: '30 mg', tableau: 'B', gpb: 'P', defaultUnit: 'CAPSULE' });
    const dci = index.byId.get('D:amoxicilline|1 g|comprime dispersible');
    expect(dci).toMatchObject({ kind: 'dci', code: 'amoxicilline|1 g|comprime dispersible', name: 'Amoxicilline', tableau: null });
  });

  it('searches 4,804 products + 3,036 DCI lines in under 50 ms (median)', () => {
    const payload = syntheticCatalog(4804, 3036);
    const index = buildMedicationIndex(payload);
    const queries = ['doli', 'amox', 'metformine', 'doliprane 1g', 'paracetamol 500 mg', 'a', 'comprime', 'zz', 'gel 1', 'amoxicilline 1g'];
    const timings: number[] = [];
    for (let round = 0; round < 5; round += 1) {
      for (const query of queries) {
        const start = performance.now();
        searchMedications(index, query, new Set([12, 400]));
        timings.push(performance.now() - start);
      }
    }
    timings.sort((a, b) => a - b);
    const median = timings[Math.floor(timings.length / 2)];
    expect(median).toBeLessThan(50);
  });
});

/** Deterministic list of the real size (names built from syllables; not catalogue data). */
function syntheticCatalog(productCount: number, dciCount: number): MedicationCatalogPayload {
  const syllables = ['do', 'li', 'pra', 'ne', 'amo', 'xi', 'cil', 'met', 'for', 'mi', 'gal', 'ter', 'zo', 'pen', 'tal', 'ro', 'vi', 'sta'];
  const forms = ['Comprimé', 'Gélule', 'Comprimé pelliculé', 'Sirop', 'Poudre pour suspension buvable en sachet', 'Solution injectable', 'Gel'];
  const dosages = ['500 mg', '1 g', '1000 mg', '850 mg', '20 mg', '250 mg/5 ml', '0,5 %', '75 µg', ''];
  let seed = 7;
  const next = (max: number): number => {
    seed = (seed * 1103515245 + 12345) % 2147483648;
    return seed % max;
  };
  const word = (): string => Array.from({ length: 2 + next(3) }, () => syllables[next(syllables.length)]).join('');
  const products: MedicationProductJson[] = [];
  for (let index = 0; index < productCount; index += 1) {
    products.push({
      i: index + 1, n: `${word().toUpperCase()}${next(4) === 0 ? ` ${word().toUpperCase()}` : ''}`,
      d: dosages[next(dosages.length)], f: forms[next(forms.length)], dci: word(), t: 'O',
    });
  }
  const dci = Array.from({ length: dciCount }, () => ({ dci: word(), d: dosages[next(dosages.length)], f: forms[next(forms.length)] }));
  return { kind: 'MEDICATION_REGISTRY', releaseId: 'synthetic', label: 'synthetic', effectiveFrom: '2026-12-01', products, dci };
}
