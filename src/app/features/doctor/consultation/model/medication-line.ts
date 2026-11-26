import type { MealTiming } from '../../prescription.models';
import type { RxTemplateJson, RxTemplateLineJson, SigJson } from '../../medication-catalog/medication-catalog.models';
import { dciKey, type MedicationEntry } from '../../medication-catalog/medication-search';
import { posologyFr, posologyLineFr, type PosologySource } from '../../medication-catalog/posology-fr';
import {
  DOSE_MAX,
  TEXT_LIMITS,
  charCount,
  isDoseUnit,
  isDurationUnit,
  isRoute,
  type AdministrationRoute,
  type DoseUnit,
  type DurationUnit,
} from './consultation-rules';
import {
  MESSAGES,
  medicationRefKey,
  newMedicationLine,
  parseDecimal,
  parseInteger,
  type FieldErrors,
  type MedicationLineForm,
} from './consultation-form';

/**
 * G-10 — fast prescribing (v4 lines): the posology builder's draft, its French sentence, and the
 * conversions between a draft, an ordonnance line, a usual posology (`sig`) and an « ordonnance
 * type » line. Pure; held in memory only (never in browser storage).
 *
 * Clinical safety (A4, M5): nothing here proposes a frequency, a duration or a dose. The draft starts
 * with « 1 » unit per prise (the stepper's starting point, visible in the sentence), the unit and the
 * route only when the validated form mapping gives them; everything else is chosen by the doctor or
 * comes from the doctor's own history (« Vos posologies habituelles ») or templates.
 */

export const MEDICATION_TEXTS = {
  searchLabel: 'Médicament ou DCI',
  searchPlaceholder: 'Médicament ou DCI : doliprane 1g, amoxicilline…',
  searchHint: 'Tapez le nom ou la DCI. ↑ ↓ pour choisir, Entrée pour valider.',
  catalogUnavailable: 'La liste des médicaments n’est pas disponible pour le moment. Vous pouvez écrire le médicament en texte libre.',
  noCheck: 'Aucune vérification automatique d’allergie ou d’interaction.',
  narcotic: 'Stupéfiant (tableau B)',
  narcoticInfo: 'Stupéfiant (tableau B) : règles de prescription particulières.',
  added: (name: string) => `${name} ajouté. Tapez le médicament suivant.`,
  duplicate: 'Ce médicament figure déjà sur l’ordonnance.',
  full: (max: number) => `Une ordonnance peut contenir au plus ${max} médicaments.`,
  freeTextGroup: 'Texte libre',
  dciGroup: 'DCI · le pharmacien choisit la marque',
  templateApplied: (label: string, count: number) =>
    `« ${label} » : ${count} médicament${count > 1 ? 's' : ''} ajouté${count > 1 ? 's' : ''}.`,
  templateWithdrawn: (count: number) => count === 1
    ? '1 médicament n’est plus sur la liste officielle : il n’a pas été ajouté.'
    : `${count} médicaments ne sont plus sur la liste officielle : ils n’ont pas été ajoutés.`,
  templateDuplicates: (count: number) => count === 1
    ? '1 médicament figurait déjà sur l’ordonnance.'
    : `${count} médicaments figuraient déjà sur l’ordonnance.`,
  templateFull: (max: number) => `Ordonnance complète (${max} médicaments au plus) : la suite n’a pas été ajoutée.`,
  templateIncomplete: 'Complétez la posologie des médicaments marqués.',
  templateSaved: (label: string) => `Ordonnance type « ${label} » enregistrée.`,
  templateLabelRequired: 'Donnez un nom à l’ordonnance type.',
  templateLabelTooLong: 'Nom trop long (40 caractères maximum).',
  /** SEC-FIX-1 F4: the label lives outside the MRS. */
  templateLabelHint: 'N’indiquez pas de nom de patient.',
  templateTaken: 'Vous avez déjà une ordonnance type avec ce nom.',
  templateLimit: 'Vous avez atteint le nombre maximum d’ordonnances types.',
  templateFailed: 'L’ordonnance type n’a pas pu être enregistrée. Réessayez dans un instant.',
} as const;

export const TEMPLATE_LABEL_MAX = 40;

export const MEALS: readonly { readonly value: MealTiming | null; readonly label: string }[] = [
  { value: null, label: 'Peu importe' },
  { value: 'BEFORE', label: 'Avant' },
  { value: 'DURING', label: 'Pendant' },
  { value: 'AFTER', label: 'Après' },
];

export interface DurationChoice {
  readonly key: string;
  readonly label: string;
  readonly value: number;
  readonly unit: DurationUnit;
}

export const DURATIONS: readonly DurationChoice[] = [
  { key: '3d', label: '3 j', value: 3, unit: 'DAY' },
  { key: '5d', label: '5 j', value: 5, unit: 'DAY' },
  { key: '7d', label: '7 j', value: 7, unit: 'DAY' },
  { key: '10d', label: '10 j', value: 10, unit: 'DAY' },
  { key: '1m', label: '1 mois', value: 1, unit: 'MONTH' },
  { key: '3m', label: '3 mois', value: 3, unit: 'MONTH' },
];

export const TIMES_PER_DAY_CHOICES: readonly number[] = [1, 2, 3, 4];
export const QUANTITY_STEP = 0.5;

/** What is being prescribed: a catalogue entry, or texte libre. */
export type MedicationTarget =
  | { readonly kind: 'entry'; readonly entry: MedicationEntry; readonly releaseId: string }
  | { readonly kind: 'free'; readonly name: string };

export interface PosologyDraft {
  /** Units per prise, ½ steps with − / +, or typed. */
  readonly quantity: number;
  readonly unit: DoseUnit | null;
  readonly route: AdministrationRoute | null;
  readonly timesPerDay: number | null;
  /** Kept from a saved line or a usual posology (« matin et soir »); not edited by the builder. */
  readonly frequencyText: string | null;
  readonly asNeeded: boolean;
  readonly maxPerDay: number | null;
  readonly meal: MealTiming | null;
  readonly duration: { readonly value: number; readonly unit: DurationUnit } | null;
  readonly longTerm: boolean;
  readonly instructions: string;
  /** Number of boxes; kept from a saved line, not edited by the builder. */
  readonly quantityBoxes: number | null;
}

export type DraftField = 'quantity' | 'unit' | 'route' | 'frequency' | 'duration' | 'maxPerDay' | 'instructions';

/** The builder's starting point for a medicine never prescribed by this doctor. */
export function defaultDraft(target: MedicationTarget): PosologyDraft {
  const entry = target.kind === 'entry' ? target.entry : null;
  return {
    quantity: 1,
    unit: entry && isDoseUnit(entry.defaultUnit) ? entry.defaultUnit : null,
    route: entry && isRoute(entry.defaultRoute) ? entry.defaultRoute : null,
    timesPerDay: null,
    frequencyText: null,
    asNeeded: false,
    maxPerDay: null,
    meal: null,
    duration: null,
    longTerm: false,
    instructions: '',
    quantityBoxes: null,
  };
}

/** A usual posology (`sig`) as a draft; unknown values are dropped so the doctor picks them. */
export function draftFromSig(sig: SigJson, target: MedicationTarget): PosologyDraft {
  const base = defaultDraft(target);
  const amount = typeof sig.dose?.amount === 'number' && sig.dose.amount > 0 ? sig.dose.amount : base.quantity;
  const unit = isDoseUnit(sig.dose?.unit) ? sig.dose!.unit as DoseUnit : base.unit;
  const route = isRoute(sig.route) ? sig.route as AdministrationRoute : base.route;
  const times = sig.frequency?.timesPerDay;
  const text = sig.frequency?.text?.trim();
  const durationUnit = sig.duration?.unit;
  const durationValue = sig.duration?.value;
  return {
    ...base,
    quantity: amount,
    unit,
    route,
    timesPerDay: typeof times === 'number' && Number.isInteger(times) && times >= 1 && times <= 24 ? times : null,
    frequencyText: text ? text : null,
    asNeeded: sig.asNeeded === true,
    maxPerDay: typeof sig.maxPerDay === 'number' && sig.maxPerDay >= 1 && sig.maxPerDay <= 24 ? sig.maxPerDay : null,
    meal: sig.meal === 'BEFORE' || sig.meal === 'DURING' || sig.meal === 'AFTER' ? sig.meal : null,
    duration: isDurationUnit(durationUnit) && typeof durationValue === 'number' && durationValue >= 1
      ? { value: durationValue, unit: durationUnit }
      : null,
    longTerm: sig.longTerm === true,
  };
}

/** An ordonnance line → the builder (« click to edit posology »). */
export function draftFromLine(line: MedicationLineForm): PosologyDraft {
  const amount = parseDecimal(line.dose);
  const duration = parseInteger(line.durationValue);
  const max = parseInteger(line.maxPerDay ?? '');
  return {
    quantity: amount !== null && amount > 0 ? amount : 1,
    unit: line.unit,
    route: line.route,
    timesPerDay: parseInteger(line.timesPerDay),
    frequencyText: line.frequencyText,
    asNeeded: line.asNeeded === true,
    maxPerDay: max,
    meal: line.meal ?? null,
    duration: !line.longTerm && duration !== null ? { value: duration, unit: line.durationUnit } : null,
    longTerm: line.longTerm,
    instructions: line.instructions,
    quantityBoxes: parseInteger(line.quantity),
  };
}

/** Builder rules: the same Hard rules as the line (unit, route, frequency, duration unless long-term). */
export function validateDraft(draft: PosologyDraft): Partial<Record<DraftField, string>> {
  const errors: Partial<Record<DraftField, string>> = {};
  if (!(draft.quantity > 0)) errors.quantity = MESSAGES.dose;
  else if (draft.quantity > DOSE_MAX) errors.quantity = MESSAGES.doseTooHigh;
  if (draft.unit === null) errors.unit = MESSAGES.unit;
  if (draft.route === null) errors.route = MESSAGES.route;
  if (draft.timesPerDay === null && !draft.frequencyText) errors.frequency = MESSAGES.frequency;
  if (!draft.longTerm && draft.duration === null) errors.duration = MESSAGES.durationRequired;
  if (draft.maxPerDay !== null && (draft.maxPerDay < 1 || draft.maxPerDay > 24)) errors.maxPerDay = MESSAGES.maxPerDay;
  if (charCount(draft.instructions.trim()) > TEXT_LIMITS.instructions) errors.instructions = MESSAGES.tooLong(TEXT_LIMITS.instructions);
  return errors;
}

/** Order in which the builder moves focus to a missing field. */
export const DRAFT_FIELD_ORDER: readonly DraftField[] = ['quantity', 'unit', 'route', 'frequency', 'maxPerDay', 'duration', 'instructions'];

/** « − / + » on the quantity: ½ steps, never below ½. */
export function stepQuantity(value: number, direction: 1 | -1): number {
  const next = Math.round((value + direction * QUANTITY_STEP) * 2) / 2;
  return Math.max(QUANTITY_STEP, next);
}

/** The line fields a draft writes. */
export function linePatchFromDraft(draft: PosologyDraft): Partial<MedicationLineForm> {
  return {
    dose: decimalText(draft.quantity),
    unit: draft.unit,
    route: draft.route,
    timesPerDay: draft.timesPerDay === null ? '' : String(draft.timesPerDay),
    frequencyText: draft.frequencyText,
    asNeeded: draft.asNeeded,
    maxPerDay: draft.asNeeded && draft.maxPerDay !== null ? String(draft.maxPerDay) : '',
    meal: draft.meal,
    longTerm: draft.longTerm,
    durationValue: draft.longTerm || draft.duration === null ? '' : String(draft.duration.value),
    durationUnit: draft.duration?.unit ?? 'DAY',
    quantity: draft.quantityBoxes === null ? '' : String(draft.quantityBoxes),
    instructions: draft.instructions,
  };
}

/** A new ordonnance line for a catalogue entry or texte libre, with the draft's posology. */
export function newPrescribedLine(itemId: string, target: MedicationTarget, draft: PosologyDraft): MedicationLineForm {
  const base = newMedicationLine(itemId);
  const posology = linePatchFromDraft(draft);
  if (target.kind === 'free') {
    return { ...base, ...posology, name: target.name, ref: { system: 'NONE', code: null, releaseId: null } };
  }
  const entry = target.entry;
  return {
    ...base,
    ...posology,
    name: entry.name,
    strength: entry.dosage.trim() === '' ? null : entry.dosage,
    form: entry.form || null,
    dci: entry.dci || null,
    tableau: entry.tableau,
    gpb: entry.gpb,
    ref: { system: entry.kind === 'product' ? 'OMNICARE_PRODUCT' : 'DCI', code: entry.code, releaseId: target.releaseId },
  };
}

/** The reference key a target would have on the ordonnance (same-medicine check before adding). */
export function targetRefKey(target: MedicationTarget): string {
  if (target.kind === 'free') return medicationRefKey({ ref: { system: 'NONE', code: null, releaseId: null }, name: target.name });
  const system = target.entry.kind === 'product' ? 'OMNICARE_PRODUCT' : 'DCI';
  return medicationRefKey({ ref: { system, code: target.entry.code, releaseId: target.releaseId }, name: target.entry.name });
}

/** « DOLIPRANE 1000 mg » (name + dosage). */
export function targetTitle(target: MedicationTarget): string {
  if (target.kind === 'free') return target.name;
  return [target.entry.name, target.entry.dosage].filter((part) => part.trim() !== '').join(' ');
}

export function lineTitle(line: Pick<MedicationLineForm, 'name' | 'strength'>): string {
  return [line.name.trim(), (line.strength ?? '').trim()].filter((part) => part !== '').join(' ');
}

function draftSource(draft: PosologyDraft): PosologySource {
  return {
    dose: draft.unit === null ? null : { amount: draft.quantity, unit: draft.unit },
    route: draft.route,
    frequency: draft.timesPerDay === null && draft.frequencyText === null ? null : { timesPerDay: draft.timesPerDay, text: draft.frequencyText },
    meal: draft.meal,
    asNeeded: draft.asNeeded,
    maxPerDay: draft.asNeeded ? draft.maxPerDay : null,
    duration: draft.longTerm ? null : draft.duration,
    longTerm: draft.longTerm,
    quantity: draft.quantityBoxes,
    instructions: draft.instructions,
  };
}

/** The live sentence under the builder (same text as the signed ordonnance). */
export function draftSentence(draft: PosologyDraft): string {
  return posologyLineFr(draftSource(draft));
}

/** A usual posology chip: the posology only (no consignes, no quantity). */
export function sigSentence(sig: SigJson, target: MedicationTarget): string {
  return posologyFr(draftSource(draftFromSig(sig, target)));
}

export function lineSource(line: MedicationLineForm): PosologySource {
  const amount = parseDecimal(line.dose);
  const times = parseInteger(line.timesPerDay);
  const duration = parseInteger(line.durationValue);
  return {
    name: line.name,
    strength: line.strength,
    dose: amount !== null && line.unit !== null ? { amount, unit: line.unit } : null,
    route: line.route,
    frequency: times === null && !line.frequencyText ? null : { timesPerDay: times, text: line.frequencyText },
    meal: line.meal ?? null,
    asNeeded: line.asNeeded === true,
    maxPerDay: parseInteger(line.maxPerDay ?? ''),
    duration: !line.longTerm && duration !== null ? { value: duration, unit: line.durationUnit } : null,
    longTerm: line.longTerm,
    quantity: parseInteger(line.quantity),
    instructions: line.instructions,
  };
}

/** The sentence shown on an ordonnance line. */
export function lineSentence(line: MedicationLineForm): string {
  return posologyLineFr(lineSource(line));
}

/**
 * The posology of a line as an « ordonnance type » `sig`. Consignes and box quantity are never kept
 * (free text that may name a patient; same rule as the usage counters, C5 P8).
 */
export function sigFromLine(line: MedicationLineForm): SigJson {
  const amount = parseDecimal(line.dose);
  const times = parseInteger(line.timesPerDay);
  const duration = parseInteger(line.durationValue);
  const max = parseInteger(line.maxPerDay ?? '');
  return {
    dose: { amount: amount ?? undefined, unit: line.unit ?? undefined },
    ...(line.route ? { route: line.route } : {}),
    ...(times !== null || line.frequencyText ? { frequency: { ...(times !== null ? { timesPerDay: times } : {}), ...(line.frequencyText ? { text: line.frequencyText } : {}) } } : {}),
    ...(line.meal ? { meal: line.meal } : {}),
    ...(line.asNeeded ? { asNeeded: true } : {}),
    ...(line.asNeeded && max !== null ? { maxPerDay: max } : {}),
    ...(!line.longTerm && duration !== null ? { duration: { value: duration, unit: line.durationUnit } } : {}),
    ...(line.longTerm ? { longTerm: true } : {}),
  };
}

/** An ordonnance line → an « ordonnance type » line (reference + sig only). */
export function templateLineFromLine(line: MedicationLineForm): RxTemplateLineJson {
  const sig = sigFromLine(line);
  const ref = line.ref;
  if (ref?.system === 'OMNICARE_PRODUCT') return { productId: Number(ref.code), sig };
  if (ref?.system === 'DCI') {
    return { dci: { dci: line.dci ?? line.name, dosage: line.strength ?? '', form: line.form ?? '' }, sig };
  }
  return { name: line.name.trim(), sig };
}

export type TemplateLineResolution =
  | { readonly kind: 'target'; readonly target: MedicationTarget; readonly sig: SigJson }
  | { readonly kind: 'withdrawn' };

/**
 * Resolves one template line against the device list: a product or DCI line not in the current list
 * (or listed in `withdrawnProductIds`) is « N'est plus sur la liste officielle » and is skipped.
 */
export function resolveTemplateLine(
  line: RxTemplateLineJson,
  template: Pick<RxTemplateJson, 'withdrawnProductIds'>,
  lookup: (id: string) => MedicationEntry | undefined,
  releaseId: string | null,
): TemplateLineResolution {
  const sig = line.sig ?? {};
  if (typeof line.productId === 'number') {
    if ((template.withdrawnProductIds ?? []).includes(line.productId) || releaseId === null) return { kind: 'withdrawn' };
    const entry = lookup(`P:${line.productId}`);
    return entry ? { kind: 'target', target: { kind: 'entry', entry, releaseId }, sig } : { kind: 'withdrawn' };
  }
  if (line.dci && typeof line.dci.dci === 'string') {
    if (releaseId === null) return { kind: 'withdrawn' };
    const entry = lookup(`D:${dciKey(line.dci.dci, line.dci.dosage ?? '', line.dci.form ?? '')}`);
    return entry ? { kind: 'target', target: { kind: 'entry', entry, releaseId }, sig } : { kind: 'withdrawn' };
  }
  const name = (line.name ?? '').trim();
  return name === '' ? { kind: 'withdrawn' } : { kind: 'target', target: { kind: 'free', name }, sig };
}

/** True when the line needs the doctor (posology incomplete or medicine to replace). */
export function lineHasErrors(errors: FieldErrors, index: number): boolean {
  const prefix = `prescription.medications.${index}`;
  return Object.keys(errors).some((key) => key === prefix || key.startsWith(`${prefix}.`));
}

function decimalText(value: number): string {
  return String(Math.round(value * 1000) / 1000).replace('.', ',');
}
