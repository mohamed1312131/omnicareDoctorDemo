import type { LabCatalogPayload } from './lab-catalog.models';

/**
 * G-6 — on-device lab search (clinical-catalogues-v1.0 §7.3, decision D1; B4c ranking). Pure: no
 * network, no storage, no log. The same rules run in Flutter; both platforms are checked against the
 * shared vectors `OmniCare-BackEnd/docs/contracts/catalog-search-vectors.json` (version 2).
 *
 * 1. Normalise query and haystack: NFD → strip combining marks → lower case → fold œ/æ → collapse
 *    spaces.
 * 2. Haystack per act = label + short name (validated, `s`) + aliases + code, built once per release.
 * 3. Every query token must appear (AND, substring).
 * 4. Score (full normalised query): exact alias +100, otherwise alias prefix +40; short-name prefix
 *    +35; label prefix +30; code prefix +30; in « Mes analyses fréquentes » +15.
 * 5. Ties: earliest match position in the displayed name (short name if any, else the label; the
 *    smallest index of any query token; no token there = after every position), then shorter
 *    displayed name, then code (plain character order).
 * 6. Top 8. The free-text row is added by the UI, always last.
 */

export const LAB_SEARCH_LIMIT = 8;
export const FREE_TEXT_MIN = 2;
export const FREE_TEXT_MAX = 200;

export const SCORE = {
  exactAlias: 100,
  aliasPrefix: 40,
  shortPrefix: 35,
  labelPrefix: 30,
  codePrefix: 30,
  frequent: 15,
} as const;

const COMBINING_MARKS = /\p{Mn}/gu;
const SPACES = /\s+/g;

export function normalizeSearchText(value: string): string {
  return value
    .normalize('NFD')
    .replace(COMBINING_MARKS, '')
    .toLowerCase()
    .replace(/œ/g, 'oe')
    .replace(/æ/g, 'ae')
    .replace(SPACES, ' ')
    .trim();
}

export interface IndexedLabAct {
  readonly code: string;
  /** Official label (always what is saved in the MRS). */
  readonly label: string;
  /** Validated OmniCare short name, e.g. « Hémogramme (NFS) »; null when none. */
  readonly shortLabel: string | null;
  /** Chapter of the official list (« Hématologie »); null when none. */
  readonly chapter: string | null;
  readonly family: string;
  readonly normalizedLabel: string;
  readonly normalizedShort: string | null;
  /** Normalised name shown to the doctor (short name, else label): position and length ties. */
  readonly normalizedDisplay: string;
  readonly normalizedCode: string;
  readonly normalizedAliases: readonly string[];
  readonly haystack: string;
}

export interface LabSearchIndex {
  readonly releaseId: string;
  readonly acts: readonly IndexedLabAct[];
  readonly byCode: ReadonlyMap<string, IndexedLabAct>;
}

export interface LabSearchHit {
  readonly code: string;
  /** Official label. */
  readonly label: string;
  /** Validated short name, shown instead of the label when present. */
  readonly shortLabel?: string | null;
  /** Chapter of the official list, shown under the name; null when none. */
  readonly chapter?: string | null;
  readonly family: string;
  /** The abbreviation the query matched (exact, else prefix), normalised; null when none. */
  readonly matchedAlias?: string | null;
}

/** The name shown for a test: its short name when it has one, else the official label. */
export function displayName(hit: Pick<LabSearchHit, 'label' | 'shortLabel'>): string {
  return hit.shortLabel ? hit.shortLabel : hit.label;
}

/** The group shown with a test: its chapter (« Hématologie »), else its family. */
export function groupLabel(hit: Pick<LabSearchHit, 'chapter' | 'family'>): string {
  return hit.chapter ? hit.chapter : hit.family;
}

/** Built once per release: every search reuses the normalised strings. */
export function buildLabSearchIndex(payload: Pick<LabCatalogPayload, 'releaseId' | 'acts' | 'aliases'>): LabSearchIndex {
  const aliasesByCode = new Map<string, string[]>();
  for (const alias of payload.aliases ?? []) {
    const normalized = normalizeSearchText(alias.a);
    if (normalized === '') continue;
    const list = aliasesByCode.get(alias.c) ?? [];
    if (!list.includes(normalized)) list.push(normalized);
    aliasesByCode.set(alias.c, list);
  }
  const acts: IndexedLabAct[] = [];
  const byCode = new Map<string, IndexedLabAct>();
  for (const act of payload.acts) {
    if (byCode.has(act.c)) continue;
    const shortLabel = typeof act.s === 'string' && act.s.trim() !== '' ? act.s : null;
    const chapter = typeof act.h === 'string' && act.h.trim() !== '' ? act.h : null;
    const normalizedLabel = normalizeSearchText(act.l);
    const normalizedShort = shortLabel === null ? null : normalizeSearchText(shortLabel);
    const normalizedCode = normalizeSearchText(act.c);
    const normalizedAliases = aliasesByCode.get(act.c) ?? [];
    // A newline never appears in a normalised query, so a token cannot match across two parts.
    const haystack = [normalizedLabel, ...(normalizedShort === null ? [] : [normalizedShort]), ...normalizedAliases, normalizedCode].join('\n');
    const indexed: IndexedLabAct = {
      code: act.c,
      label: act.l,
      shortLabel,
      chapter,
      family: act.f,
      normalizedLabel,
      normalizedShort,
      normalizedDisplay: normalizedShort ?? normalizedLabel,
      normalizedCode,
      normalizedAliases,
      haystack,
    };
    acts.push(indexed);
    byCode.set(act.c, indexed);
  }
  return { releaseId: payload.releaseId, acts, byCode };
}

export function scoreLabAct(act: IndexedLabAct, query: string, frequent: ReadonlySet<string>): number {
  let score = 0;
  if (act.normalizedAliases.includes(query)) score += SCORE.exactAlias;
  else if (act.normalizedAliases.some((alias) => alias.startsWith(query))) score += SCORE.aliasPrefix;
  if (act.normalizedShort?.startsWith(query)) score += SCORE.shortPrefix;
  if (act.normalizedLabel.startsWith(query)) score += SCORE.labelPrefix;
  if (act.normalizedCode.startsWith(query)) score += SCORE.codePrefix;
  if (frequent.has(act.code)) score += SCORE.frequent;
  return score;
}

/** Smallest index of any token in the displayed name; `Infinity` when none is there (match elsewhere). */
export function matchPosition(act: IndexedLabAct, tokens: readonly string[]): number {
  let best = Number.POSITIVE_INFINITY;
  for (const token of tokens) {
    const index = act.normalizedDisplay.indexOf(token);
    if (index >= 0 && index < best) best = index;
  }
  return best;
}

/** The abbreviation to show as a badge: exactly the query, else the first one starting with it. */
export function matchedAlias(act: IndexedLabAct, query: string): string | null {
  if (act.normalizedAliases.includes(query)) return query;
  return act.normalizedAliases.find((alias) => alias.startsWith(query)) ?? null;
}

export function searchLabActs(
  index: LabSearchIndex,
  rawQuery: string,
  frequent: ReadonlySet<string> = new Set<string>(),
  limit: number = LAB_SEARCH_LIMIT,
): LabSearchHit[] {
  const query = normalizeSearchText(rawQuery);
  if (query === '') return [];
  const tokens = query.split(' ');
  const scored: { act: IndexedLabAct; score: number; position: number }[] = [];
  for (const act of index.acts) {
    if (!tokens.every((token) => act.haystack.includes(token))) continue;
    scored.push({ act, score: scoreLabAct(act, query, frequent), position: matchPosition(act, tokens) });
  }
  scored.sort((left, right) =>
    right.score - left.score
    || comparePositions(left.position, right.position)
    || left.act.normalizedDisplay.length - right.act.normalizedDisplay.length
    || (left.act.code < right.act.code ? -1 : left.act.code > right.act.code ? 1 : 0));
  return scored.slice(0, limit).map(({ act }) => ({
    code: act.code,
    label: act.label,
    shortLabel: act.shortLabel,
    chapter: act.chapter,
    family: act.family,
    matchedAlias: matchedAlias(act, query),
  }));
}

function comparePositions(left: number, right: number): number {
  if (left === right) return 0;
  return left < right ? -1 : 1;
}

/**
 * The text of the « Ajouter « … » (hors nomenclature) » row: what the doctor typed, trimmed, with
 * spaces collapsed, accents kept. Null when too short or too long for a free-text test.
 */
export function freeTextCandidate(rawQuery: string): string | null {
  const text = rawQuery.replace(SPACES, ' ').trim();
  const length = Array.from(text).length;
  return length >= FREE_TEXT_MIN && length <= FREE_TEXT_MAX ? text : null;
}
