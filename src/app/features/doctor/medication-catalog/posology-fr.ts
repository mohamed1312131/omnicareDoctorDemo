/**
 * G-10 — French posology sentence, port of omnicare-mrs `internal/artifacts/posology_fr.go` (the text
 * printed on the signed ordonnance). Shared vectors: `omnicare-mrs/docs/posology-text-vectors.json`
 * (version 2). Display text only: no default, no clinical rule, no validation. An unknown enum value
 * prints as stored, never dropped.
 */

export interface PosologySource {
  readonly medicationCode?: string | null;
  readonly name?: string | null;
  readonly strength?: string | null;
  readonly dose?: { readonly amount: number; readonly unit: string } | null;
  readonly route?: string | null;
  readonly frequency?: { readonly timesPerDay?: number | null; readonly text?: string | null } | null;
  readonly duration?: { readonly value: number; readonly unit: string } | null;
  readonly meal?: string | null;
  readonly asNeeded?: boolean | null;
  readonly maxPerDay?: number | null;
  readonly longTerm?: boolean | null;
  readonly quantity?: number | null;
  readonly instructions?: string | null;
}

type Noun = readonly [singular: string, plural: string];

const DOSE_UNITS: Readonly<Record<string, Noun>> = {
  TABLET: ['comprimé', 'comprimés'],
  CAPSULE: ['gélule', 'gélules'],
  MG: ['mg', 'mg'],
  G: ['g', 'g'],
  ML: ['ml', 'ml'],
  DROP: ['goutte', 'gouttes'],
  SACHET: ['sachet', 'sachets'],
  IU: ['UI', 'UI'],
  PUFF: ['bouffée', 'bouffées'],
  APPLICATION: ['application', 'applications'],
  // G-10 C5b, PRESCRIPTION v4 only (same words as the MRS posology_fr.go; REQUIRE MEDICAL VALIDATION, D5 doctor).
  SUPPOSITORY: ['suppositoire', 'suppositoires'],
  PESSARY: ['ovule', 'ovules'],
  AMPOULE: ['ampoule', 'ampoules'],
  SPRAY: ['pulvérisation', 'pulvérisations'],
  PATCH: ['patch', 'patchs'],
  DOSE: ['dose', 'doses'],
};

const ROUTES: Readonly<Record<string, string>> = {
  ORAL: 'voie orale',
  SUBLINGUAL: 'voie sublinguale',
  CUTANEOUS: 'voie cutanée',
  IM: 'voie intramusculaire',
  IV: 'voie intraveineuse',
  SC: 'voie sous-cutanée',
  INHALED: 'voie inhalée',
  RECTAL: 'voie rectale',
  OPHTHALMIC: 'voie ophtalmique',
  AURICULAR: 'voie auriculaire',
  NASAL: 'voie nasale',
  VAGINAL: 'voie vaginale',
  // G-10 C5b, PRESCRIPTION v4 only (REQUIRE MEDICAL VALIDATION, D5 doctor).
  BUCCAL: 'voie buccale',
  TRANSDERMAL: 'voie transdermique',
};

const DURATION_UNITS: Readonly<Record<string, Noun>> = {
  DAY: ['jour', 'jours'],
  WEEK: ['semaine', 'semaines'],
  MONTH: ['mois', 'mois'],
};

const MEALS: Readonly<Record<string, string>> = {
  BEFORE: 'avant les repas',
  DURING: 'au milieu des repas',
  AFTER: 'après les repas',
};

export const POSOLOGY_SEPARATOR = ' · ';

/** « DOLIPRANE 1000 mg »; the code stands in when there is no name. */
export function medicationTitleFr(source: PosologySource): string {
  const name = (source.name ?? '').trim() || (source.medicationCode ?? '').trim();
  return joinNonEmpty(' ', [name, (source.strength ?? '').trim()]);
}

/** dose · route · frequency · meal · « si besoin » · « N fois par jour au maximum » · duration. */
export function posologyFr(source: PosologySource): string {
  return joinNonEmpty(POSOLOGY_SEPARATOR, posologyParts(source));
}

/** The posology, then « Traitement au long cours », « Quantité : N », « Consignes : … ». */
export function posologyLineFr(source: PosologySource): string {
  const parts = posologyParts(source);
  if (source.longTerm) parts.push('Traitement au long cours');
  if (source.quantity !== null && source.quantity !== undefined) parts.push(`Quantité : ${source.quantity}`);
  const instructions = (source.instructions ?? '').trim();
  if (instructions !== '') parts.push(`Consignes : ${instructions}`);
  return joinNonEmpty(POSOLOGY_SEPARATOR, parts);
}

function posologyParts(source: PosologySource): string[] {
  const parts: string[] = [];
  if (source.dose) parts.push(countFr(amountFr(source.dose.amount), source.dose.amount, DOSE_UNITS, source.dose.unit));
  const route = (source.route ?? '').trim();
  if (route !== '') parts.push(lookupOrRaw(ROUTES, route));
  if (source.frequency) {
    if (source.frequency.timesPerDay !== null && source.frequency.timesPerDay !== undefined) {
      parts.push(`${source.frequency.timesPerDay} fois par jour`);
    }
    if (source.frequency.text !== null && source.frequency.text !== undefined) parts.push(source.frequency.text.trim());
  }
  const meal = (source.meal ?? '').trim();
  if (meal !== '') parts.push(lookupOrRaw(MEALS, meal));
  if (source.asNeeded) parts.push('si besoin');
  if (source.maxPerDay !== null && source.maxPerDay !== undefined) parts.push(`${source.maxPerDay} fois par jour au maximum`);
  if (source.duration) {
    parts.push(`pendant ${countFr(String(source.duration.value), source.duration.value, DURATION_UNITS, source.duration.unit)}`);
  }
  return parts.filter((part) => part !== '');
}

/** 0.5 → « ½ », 1.5 → « 1,5 », 2 → « 2 ». */
export function amountFr(value: number): string {
  if (value === 0.5) return '½';
  return String(value).replace('.', ',');
}

/** The French plural starts at 2 (« 1,5 comprimé »). */
function countFr(count: string, value: number, words: Readonly<Record<string, Noun>>, unit: string): string {
  const trimmed = (unit ?? '').trim();
  const noun = words[trimmed.toUpperCase()];
  const word = noun ? (value >= 2 ? noun[1] : noun[0]) : trimmed;
  return joinNonEmpty(' ', [count, word]);
}

function lookupOrRaw(words: Readonly<Record<string, string>>, value: string): string {
  return words[value.toUpperCase()] ?? value;
}

function joinNonEmpty(separator: string, parts: readonly string[]): string {
  return parts.filter((part) => part !== '').join(separator);
}
