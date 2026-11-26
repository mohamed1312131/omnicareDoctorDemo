import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

import {
  FREE_TEXT_MAX,
  buildLabSearchIndex,
  displayName,
  freeTextCandidate,
  groupLabel,
  normalizeSearchText,
  searchLabActs,
} from './lab-catalog-search';
import type { CatalogActJson } from './lab-catalog.models';

/** Specs run from the repository root. */
const COPY = 'src/app/features/doctor/lab-catalog/testing/catalog-search-vectors.json';
const SIDECAR = `${COPY}.source`;
/** The shared source, when the back-end repository sits next to this one. */
const SOURCE = '../OmniCare-BackEnd/docs/contracts/catalog-search-vectors.json';

interface VectorCase {
  readonly name: string;
  readonly query: string;
  readonly aliases: boolean;
  /** Version 2: the acts' `s` (validated short name) is used only when true. */
  readonly shortNames: boolean;
  readonly frequent: readonly string[];
  readonly expected: readonly string[];
  readonly freeText: string | null;
}

interface Vectors {
  readonly version: number;
  readonly algorithm: { readonly limit: number };
  readonly catalog: {
    readonly releaseId: string;
    readonly acts: readonly { c: string; l: string; s?: string; f: string }[];
    readonly aliases: readonly { a: string; c: string }[];
  };
  readonly cases: readonly VectorCase[];
}

const bytes = readFileSync(COPY);
const vectors = JSON.parse(new TextDecoder().decode(bytes)) as Vectors;
const sha256 = (value: Uint8Array): string => createHash('sha256').update(value).digest('hex');

function acts(rows: Vectors['catalog']['acts'], shortNames: boolean): CatalogActJson[] {
  return rows.map(({ s, ...row }) => ({ ...row, ...(shortNames && s ? { s } : {}), k: 'B', p: 10 }));
}

describe('lab search — shared vectors (G-6 §7.3)', () => {
  it('the vectors copy is byte-identical to its recorded source', () => {
    const recorded = /^# sha256: ([0-9a-f]{64})$/m.exec(new TextDecoder().decode(readFileSync(SIDECAR)))?.[1];
    expect(recorded).toBeDefined();
    expect(sha256(bytes)).toBe(recorded);
    if (existsSync(SOURCE)) expect(sha256(readFileSync(SOURCE))).toBe(recorded);
  });

  it('has at least 20 cases, including the required ones', () => {
    expect(vectors.version).toBe(2);
    expect(vectors.cases.length).toBeGreaterThanOrEqual(20);
    const queries = vectors.cases.map((vector) => vector.query);
    for (const query of ['nfs', 'glycemie', 'tsh', 'BEB', 'cholesterol hdl', 'dosage du zinc']) expect(queries).toContain(query);
    expect(vectors.cases.some((vector) => vector.expected.length === 0 && vector.freeText !== null)).toBe(true);
  });

  const index = (aliases: boolean, shortNames: boolean) => buildLabSearchIndex({
    releaseId: vectors.catalog.releaseId,
    acts: acts(vectors.catalog.acts, shortNames),
    aliases: aliases ? vectors.catalog.aliases : [],
  });
  const indexes = new Map([false, true].flatMap((aliases) => [false, true].map((shorts) => [`${aliases}/${shorts}`, index(aliases, shorts)] as const)));

  it('B4c Done when: « nfs » without aliases ranks « Hémogramme ou NFS… » before the frottis act', () => {
    const vector = vectors.cases.find((value) => value.query === 'nfs' && !value.aliases && !value.shortNames && value.name.includes('frottis'));
    expect(vector?.expected).toEqual(['BEB000070', 'BEB000071']);
    expect(vectors.catalog.acts.find((act) => act.c === 'BEB000070')?.l.startsWith('Hémogramme ou NFS')).toBe(true);
    expect(vectors.catalog.acts.find((act) => act.c === 'BEB000071')?.l.endsWith('Non cumulable avec la NFS')).toBe(true);
  });

  for (const vector of vectors.cases) {
    it(`« ${vector.query} » — ${vector.name}`, () => {
      const index = indexes.get(`${vector.aliases}/${vector.shortNames}`)!;
      const codes = searchLabActs(index, vector.query, new Set(vector.frequent), vectors.algorithm.limit).map((hit) => hit.code);
      expect(codes).toEqual(vector.expected);
      expect(freeTextCandidate(vector.query)).toBe(vector.freeText);
    });
  }
});

describe('lab search — short names and badge (B4c)', () => {
  const index = buildLabSearchIndex({
    releaseId: 'r',
    acts: [
      { c: 'BEB000070', l: 'Hémogramme ou NFS (Numération et Formule Sanguine) : numération des hématies…', s: 'Hémogramme (NFS)', h: 'Hématologie', f: 'Biologie médicale', k: 'B', p: 60 },
      { c: 'BEB000071', l: 'Examen d\'un frottis de sang. Non cumulable avec la NFS', f: 'Biologie médicale', k: 'B', p: 30 },
      { c: 'BHB000310', l: 'TSH : hormone thyréostimulante', s: '  ', h: null, f: 'Biologie médicale', k: 'B', p: 80 },
    ],
    aliases: [{ a: 'nfs', c: 'BEB000070' }, { a: 'tsh us', c: 'BHB000310' }],
  });

  it('a hit carries the official label, the short name and the matched abbreviation', () => {
    const [first, second] = searchLabActs(index, 'NFS');
    expect(first).toEqual({
      code: 'BEB000070', label: index.byCode.get('BEB000070')!.label, shortLabel: 'Hémogramme (NFS)',
      chapter: 'Hématologie', family: 'Biologie médicale', matchedAlias: 'nfs',
    });
    expect(groupLabel(first)).toBe('Hématologie');
    // No "h" in the payload (older server): the family is shown.
    expect(second.chapter).toBeNull();
    expect(groupLabel(second)).toBe('Biologie médicale');
    expect(displayName(first)).toBe('Hémogramme (NFS)');
    expect(second.matchedAlias).toBeNull();
    expect(displayName(second)).toBe(second.label);
  });

  it('an alias prefix is the badge; a blank short name counts as none', () => {
    const [tsh] = searchLabActs(index, 'tsh');
    expect(tsh.matchedAlias).toBe('tsh us');
    expect(tsh.shortLabel).toBeNull();
    expect(groupLabel(tsh)).toBe('Biologie médicale');
    expect(searchLabActs(index, 'hemogramme (n')[0].code).toBe('BEB000070');
  });
});

describe('normalizeSearchText', () => {
  it('strips accents, folds œ/æ, lowers case and collapses spaces', () => {
    expect(normalizeSearchText('  Glycémie   À  jeun ')).toBe('glycemie a jeun');
    expect(normalizeSearchText('Œstradiol')).toBe('oestradiol');
    expect(normalizeSearchText('Cæcum')).toBe('caecum');
    expect(normalizeSearchText('Créatinine\tsanguine')).toBe('creatinine sanguine');
    expect(normalizeSearchText('')).toBe('');
  });

  it('the free-text row keeps what was typed (accents, case), 2 to 200 characters', () => {
    expect(freeTextCandidate('  Dosage   du Zinc ')).toBe('Dosage du Zinc');
    expect(freeTextCandidate('é')).toBeNull();
    expect(freeTextCandidate('é'.repeat(FREE_TEXT_MAX))).toBe('é'.repeat(FREE_TEXT_MAX));
    expect(freeTextCandidate('é'.repeat(FREE_TEXT_MAX + 1))).toBeNull();
  });
});

describe('lab search — performance on 1,360 acts', () => {
  const FAMILIES = ['Hématologie', 'Biochimie', 'Hormonologie', 'Immunologie', 'Microbiologie', 'Génétique'];
  const WORDS = ['dosage', 'sérique', 'numération', 'recherche', 'anticorps', 'glycémie', 'cholestérol', 'hémoglobine',
    'urinaire', 'plasmatique', 'électrophorèse', 'culture', 'antigène', 'créatinine', 'thyroïde', 'protéine'];
  const rows: CatalogActJson[] = Array.from({ length: 1360 }, (_, index) => ({
    c: `B${'ABCDEFGH'[index % 8]}B${String(index * 7).padStart(6, '0')}`,
    l: `${WORDS[index % WORDS.length]} ${WORDS[(index * 5 + 3) % WORDS.length]} ${index % 3 === 0 ? 'après stimulation' : ''} n°${index}`,
    f: FAMILIES[index % FAMILIES.length],
    k: 'B',
    p: 10 + (index % 90),
  }));
  rows[700] = { c: 'BEB000070', l: 'Hémogramme (NFS)', f: 'Hématologie', k: 'B', p: 60 };

  it('builds the index once and answers every query in < 50 ms', () => {
    const started = performance.now();
    const index = buildLabSearchIndex({ releaseId: 'perf', acts: rows, aliases: [{ a: 'nfs', c: 'BEB000070' }] });
    const buildMs = performance.now() - started;
    expect(index.acts.length).toBe(1360);
    expect(buildMs).toBeLessThan(500);

    const frequent = new Set(['BEB000070', rows[10].c]);
    // Median of 5 runs per query: measures the search, not a pause of the test machine (the full suite runs
    // files in parallel; one single slow run made the old "worst of 45" check flaky at ~51 ms).
    let worstMedian = 0;
    for (const query of ['nfs', 'glyc', 'tsh', 'BEB', 'e', 'cholesterol hemoglobine', 'dosage serique apres', 'zzz', 'n°13']) {
      const runs: number[] = [];
      for (let run = 0; run < 5; run += 1) {
        const start = performance.now();
        const hits = searchLabActs(index, query, frequent);
        runs.push(performance.now() - start);
        expect(hits.length).toBeLessThanOrEqual(8);
      }
      worstMedian = Math.max(worstMedian, [...runs].sort((left, right) => left - right)[2]);
    }
    expect(searchLabActs(index, 'nfs', frequent)[0].code).toBe('BEB000070');
    expect(worstMedian).toBeLessThan(50);
  });
});
