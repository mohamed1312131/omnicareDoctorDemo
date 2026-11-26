import { normalizeSearchText } from '../lab-catalog/lab-catalog-search';
import type { MedicationCatalogPayload } from './medication-catalog.models';

/**
 * G-10 — on-device medication search (clinical-catalogues-v1.0 §22.2). Pure: no network, no
 * storage, no log. Flutter runs the same rules; both are checked against the shared vectors
 * `OmniCare-BackEnd/docs/contracts/medication-search-vectors.json` (version 1), whose expected
 * lists come from an independent Python reference.
 *
 * 1. Normalise (same as the lab search), then the dosage rule: a comma between two digits becomes a
 *    dot, every « number unit » (mg, ml, ui, g) is written « <number> <unit> », and g becomes mg ×1000
 *    (« 1g » ≡ « 1000 mg », « 0,5 g » ≡ « 500 mg »; « mg/ml », « µg », « % » are kept).
 * 2. Entries = every product, then every DCI line (its name is the DCI). Haystack = name, dosage,
 *    form, DCI, joined by a newline.
 * 3. Every query token must appear (AND).
 * 4. Score: name starts with the first token +40; DCI starts with it +25; the product's dosage is a
 *    whole part of the query +20; in « Mes médicaments fréquents » +15. Princeps / générique: none.
 * 5. Ties: earliest token position in the name, shorter name, then id (plain character order).
 * 6. Top 7. The free-text row is added by the UI, always last.
 */

export const MEDICATION_SEARCH_LIMIT = 7;
export const MEDICATION_FREE_TEXT_MIN = 2;
export const MEDICATION_FREE_TEXT_MAX = 200;

export const MEDICATION_SCORE = {
  namePrefix: 40,
  dciPrefix: 25,
  dosageExact: 20,
  frequent: 15,
} as const;

const DECIMAL_COMMA = /(\d),(?=\d)/g;
const DOSE = /(\d+(?:\.\d+)?) ?(mg|ml|ui|g)(?![a-z0-9])/g;
const SPACES = /\s+/g;

/** At most 3 decimals, no trailing zero: 1000 → « 1000 », 0.5 → « 0.5 ». */
function numberText(value: number): string {
  return String(Math.round(value * 1000) / 1000);
}

/** The dosage rule, on an already normalised text. */
export function normalizeDosage(normalized: string): string {
  return normalized
    .replace(DECIMAL_COMMA, '$1.')
    .replace(DOSE, (_match, amount: string, unit: string) => {
      const value = Number(amount);
      return unit === 'g' ? `${numberText(value * 1000)} mg` : `${numberText(value)} ${unit}`;
    });
}

/** Normalised text plus the dosage rule: what the search compares. */
export function medicationSearchText(value: string | null | undefined): string {
  return normalizeDosage(normalizeSearchText(value ?? ''));
}

/** One part of a DCI key (Spring `MedicationText.part`): normalised, `|` replaced by `/`. */
function keyPart(value: string | null | undefined): string {
  return normalizeSearchText(value ?? '').replace(/\|/g, '/');
}

/** The `DCI` medicationRef code: `dci|dosage|form`, normalised (Spring `MedicationText.dciKey`). */
export function dciKey(dci: string, dosage: string, form: string): string {
  return `${keyPart(dci)}|${keyPart(dosage)}|${keyPart(form)}`;
}

export type MedicationEntryKind = 'product' | 'dci';

/** A product or a DCI line, as the UI shows and prescribes it. */
export interface MedicationEntry {
  readonly kind: MedicationEntryKind;
  /** `P:<productId>` or `D:<dci key>`: unique in a release, used by the vectors and as a list key. */
  readonly id: string;
  /** medicationRef code: the product id, or the DCI key. */
  readonly code: string;
  /** Product name, or the DCI for a DCI line. */
  readonly name: string;
  readonly dosage: string;
  readonly form: string;
  readonly dci: string;
  readonly defaultUnit: string | null;
  readonly defaultRoute: string | null;
  /** Tableau (A, B, C, O); null on a DCI line. */
  readonly tableau: string | null;
  /** G / P / B; null when unknown or on a DCI line. */
  readonly gpb: string | null;
}

interface IndexedEntry {
  readonly entry: MedicationEntry;
  readonly productId: number | null;
  readonly name: string;
  readonly dosage: string;
  readonly dci: string;
  readonly haystack: string;
}

export interface MedicationSearchIndex {
  readonly releaseId: string;
  readonly entries: readonly IndexedEntry[];
  readonly byId: ReadonlyMap<string, MedicationEntry>;
}

/** Built once per release: every search reuses the normalised strings. */
export function buildMedicationIndex(payload: Pick<MedicationCatalogPayload, 'releaseId' | 'products' | 'dci'>): MedicationSearchIndex {
  const entries: IndexedEntry[] = [];
  const byId = new Map<string, MedicationEntry>();
  const add = (entry: MedicationEntry, productId: number | null): void => {
    if (byId.has(entry.id)) return;
    const name = medicationSearchText(entry.name);
    const dosage = medicationSearchText(entry.dosage);
    const form = medicationSearchText(entry.form);
    const dci = medicationSearchText(entry.dci);
    // A newline never appears in a normalised query, so a token cannot match across two fields.
    entries.push({ entry, productId, name, dosage, dci, haystack: `${name}\n${dosage}\n${form}\n${dci}` });
    byId.set(entry.id, entry);
  };
  for (const product of payload.products) {
    add({
      kind: 'product',
      id: `P:${product.i}`,
      code: String(product.i),
      name: product.n,
      dosage: product.d ?? '',
      form: product.f ?? '',
      dci: product.dci ?? '',
      defaultUnit: product.u ?? null,
      defaultRoute: product.r ?? null,
      tableau: product.t ?? null,
      gpb: product.g ?? null,
    }, product.i);
  }
  for (const line of payload.dci ?? []) {
    const code = dciKey(line.dci, line.d ?? '', line.f ?? '');
    add({
      kind: 'dci',
      id: `D:${code}`,
      code,
      name: line.dci,
      dosage: line.d ?? '',
      form: line.f ?? '',
      dci: line.dci,
      defaultUnit: line.u ?? null,
      defaultRoute: line.r ?? null,
      tableau: null,
      gpb: null,
    }, null);
  }
  return { releaseId: payload.releaseId, entries, byId };
}

export function searchMedications(
  index: MedicationSearchIndex,
  rawQuery: string,
  frequent: ReadonlySet<number> = new Set<number>(),
  limit: number = MEDICATION_SEARCH_LIMIT,
): MedicationEntry[] {
  const query = medicationSearchText(rawQuery);
  if (query === '') return [];
  const tokens = query.split(' ');
  const first = tokens[0];
  const padded = ` ${query} `;
  const scored: { entry: IndexedEntry; score: number; position: number }[] = [];
  for (const candidate of index.entries) {
    if (!tokens.every((token) => candidate.haystack.includes(token))) continue;
    let score = 0;
    if (candidate.name.startsWith(first)) score += MEDICATION_SCORE.namePrefix;
    if (candidate.dci !== '' && candidate.dci.startsWith(first)) score += MEDICATION_SCORE.dciPrefix;
    if (candidate.dosage !== '' && padded.includes(` ${candidate.dosage} `)) score += MEDICATION_SCORE.dosageExact;
    if (candidate.productId !== null && frequent.has(candidate.productId)) score += MEDICATION_SCORE.frequent;
    let position = Number.POSITIVE_INFINITY;
    for (const token of tokens) {
      const at = candidate.name.indexOf(token);
      if (at >= 0 && at < position) position = at;
    }
    scored.push({ entry: candidate, score, position });
  }
  scored.sort((left, right) =>
    right.score - left.score
    || comparePositions(left.position, right.position)
    || left.entry.name.length - right.entry.name.length
    || compareText(left.entry.entry.id, right.entry.entry.id));
  return scored.slice(0, limit).map(({ entry }) => entry.entry);
}

function comparePositions(left: number, right: number): number {
  if (left === right) return 0;
  return left < right ? -1 : 1;
}

function compareText(left: string, right: string): number {
  return left < right ? -1 : left > right ? 1 : 0;
}

/**
 * The text of « Ajouter « … » en texte libre »: what the doctor typed, trimmed, spaces collapsed,
 * accents and case kept. Null when shorter than 2 or longer than 200 characters.
 */
export function medicationFreeText(rawQuery: string): string | null {
  const text = rawQuery.replace(SPACES, ' ').trim();
  const length = Array.from(text).length;
  return length >= MEDICATION_FREE_TEXT_MIN && length <= MEDICATION_FREE_TEXT_MAX ? text : null;
}
