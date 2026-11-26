import {
  sortedLabItems,
  type ClinicalOrderDefinition,
  type LabOrderRequestItem,
  type LabOrderV2Request,
} from '../../clinical-order.models';
import { normalizeSearchText, type LabSearchHit } from '../../lab-catalog/lab-catalog-search';
import { charCount } from './consultation-rules';

/**
 * G-6 — a v2 LAB order being written (§8.2): coded tests chosen from the catalogue and free-text
 * tests, « Urgent » and « Renseignements cliniques ». Held in memory only (never in browser
 * storage); saved by the order's autosave queue.
 */

export const LAB_LIMITS = {
  maxItems: 60,
  freeTextMin: 2,
  freeTextMax: 200,
  clinicalInfoMax: 1000,
} as const;

/** French texts of the lab order (no technical word). */
export const LAB_MESSAGES = {
  itemsRequired: 'Ajoutez au moins une analyse.',
  tooManyItems: `${LAB_LIMITS.maxItems} analyses au maximum par demande.`,
  removed: 'Cette analyse n\'existe plus dans la nomenclature. Remplacez-la.',
  duplicate: 'Cette analyse est déjà dans la demande.',
  duplicateItem: 'Analyse en double : retirez-la.',
  freeTextShort: `Texte trop court (${LAB_LIMITS.freeTextMin} caractères minimum).`,
  freeTextLong: `${LAB_LIMITS.freeTextMax} caractères maximum pour une analyse hors nomenclature.`,
  clinicalInfoLong: `Texte trop long (${LAB_LIMITS.clinicalInfoMax.toLocaleString('fr-FR')} caractères maximum).`,
  invalidItem: 'Analyse non valide : retirez-la puis choisissez-la de nouveau.',
  catalogChanged: 'La liste des analyses a été mise à jour. Vérifiez votre demande.',
  full: `${LAB_LIMITS.maxItems} analyses au maximum par demande.`,
} as const;

export type LabItemForm =
  | {
    readonly kind: 'coded';
    /** Stable key of the chip (the code, safe for a field key). */
    readonly id: string;
    readonly releaseId: string;
    readonly code: string;
    readonly label: string;
    readonly family: string | null;
  }
  | { readonly kind: 'free'; readonly id: string; readonly text: string };

export interface LabOrderForm {
  readonly items: readonly LabItemForm[];
  readonly urgent: boolean;
  readonly clinicalInfo: string;
}

export const EMPTY_LAB_ORDER: LabOrderForm = { items: [], urgent: false, clinicalInfo: '' };

export type AddLabItemOutcome = 'added' | 'duplicate' | 'full' | 'invalid';

export interface AddLabItemResult {
  readonly form: LabOrderForm;
  readonly outcome: AddLabItemOutcome;
}

/** Field-key suffix of one chip: `order:<row>.item.<id>`. */
export function labItemField(id: string): string {
  return `item.${id}`;
}

export function codedItemId(code: string): string {
  return code.replace(/[^A-Za-z0-9_-]/g, '_');
}

export function addCodedItem(form: LabOrderForm, releaseId: string, hit: LabSearchHit): AddLabItemResult {
  if (form.items.some((item) => item.kind === 'coded' && item.code === hit.code)) return { form, outcome: 'duplicate' };
  if (form.items.length >= LAB_LIMITS.maxItems) return { form, outcome: 'full' };
  const item: LabItemForm = {
    kind: 'coded', id: codedItemId(hit.code), releaseId, code: hit.code, label: hit.label, family: hit.family || null,
  };
  return { form: { ...form, items: [...form.items, item] }, outcome: 'added' };
}

export function addFreeItem(form: LabOrderForm, rawText: string): AddLabItemResult {
  const text = rawText.replace(/\s+/g, ' ').trim();
  const length = charCount(text);
  if (length < LAB_LIMITS.freeTextMin || length > LAB_LIMITS.freeTextMax) return { form, outcome: 'invalid' };
  const normalized = normalizeSearchText(text);
  if (form.items.some((item) => item.kind === 'free' && normalizeSearchText(item.text) === normalized)) {
    return { form, outcome: 'duplicate' };
  }
  if (form.items.length >= LAB_LIMITS.maxItems) return { form, outcome: 'full' };
  return { form: { ...form, items: [...form.items, { kind: 'free', id: nextFreeId(form.items), text }] }, outcome: 'added' };
}

export function removeLabItem(form: LabOrderForm, id: string): LabOrderForm {
  return { ...form, items: form.items.filter((item) => item.id !== id) };
}

export function hasLabData(form: LabOrderForm): boolean {
  return form.items.length > 0 || form.clinicalInfo.trim() !== '' || form.urgent;
}

/** The v2 body (§8.2): `{releaseId, code}` or `{freeText}` per item, in the chips' order. */
export function labOrderRequest(form: LabOrderForm): LabOrderV2Request {
  const items = form.items.map((item): LabOrderRequestItem =>
    item.kind === 'coded' ? { releaseId: item.releaseId, code: item.code } : { freeText: item.text });
  const info = form.clinicalInfo.trim();
  return { schemaVersion: 2, items, urgent: form.urgent, ...(info ? { clinicalInfo: info } : {}) };
}

/** The chip ids of a request, by index: maps a server error on `items.N` back to its chip. */
export function labItemIds(form: LabOrderForm): string[] {
  return form.items.map((item) => item.id);
}

/** A saved v2 copy (server response) → the form shown to the doctor. */
export function labFormFromDefinition(definition: ClinicalOrderDefinition): LabOrderForm {
  const items: LabItemForm[] = [];
  for (const item of sortedLabItems(definition.items)) {
    if (item.code) {
      items.push({
        kind: 'coded', id: codedItemId(item.code), releaseId: item.releaseId ?? '', code: item.code,
        label: item.labelFr ?? item.code, family: item.family ?? null,
      });
    } else if (item.freeText) {
      items.push({ kind: 'free', id: nextFreeId(items), text: item.freeText });
    }
  }
  return { items, urgent: definition.urgent === true, clinicalInfo: definition.clinicalInfo ?? '' };
}

/**
 * Chip id of each item of a saved copy, by index (the order `labRequestFromDefinition` sends at
 * finalize): a coded test by its code, a free text by its text. Lets a finalize error on
 * `items.N` land on the chip the doctor sees.
 */
export function matchServerItemIds(form: LabOrderForm, definition: ClinicalOrderDefinition): string[] {
  const used = new Set<string>();
  return sortedLabItems(definition.items).map((item) => {
    const match = form.items.find((candidate) => !used.has(candidate.id) && (item.code
      ? candidate.kind === 'coded' && candidate.code === item.code
      : candidate.kind === 'free' && normalizeSearchText(candidate.text) === normalizeSearchText(item.freeText ?? '')));
    if (match === undefined) return '';
    used.add(match.id);
    return match.id;
  });
}

/**
 * After a 409 `CATALOG_CHANGED`: every coded test still in the new release moves to it (fresh
 * label); a test missing from it keeps its old release and is flagged by `validateLabOrder`.
 * The selection is never dropped.
 */
export function rebaseLabForm(
  form: LabOrderForm,
  releaseId: string,
  lookup: (code: string) => { readonly label: string; readonly family: string } | undefined,
): LabOrderForm {
  let changed = false;
  const items = form.items.map((item): LabItemForm => {
    if (item.kind !== 'coded') return item;
    const act = lookup(item.code);
    if (act === undefined || item.releaseId === releaseId) return item;
    changed = true;
    return { ...item, releaseId, label: act.label, family: act.family || null };
  });
  return changed ? { ...form, items } : form;
}

/**
 * Save rules (same limits as Spring/MRS). `isKnown`, when the device has a catalogue, flags a
 * coded test that is no longer in it. Keys: `items`, `item.<id>`, `clinicalInfo`.
 */
export function validateLabOrder(form: LabOrderForm, isKnown?: (code: string) => boolean): Record<string, string> {
  const errors: Record<string, string> = {};
  if (form.items.length === 0) errors['items'] = LAB_MESSAGES.itemsRequired;
  if (form.items.length > LAB_LIMITS.maxItems) errors['items'] = LAB_MESSAGES.tooManyItems;
  for (const item of form.items) {
    if (item.kind === 'free') {
      const length = charCount(item.text.trim());
      if (length < LAB_LIMITS.freeTextMin) errors[labItemField(item.id)] = LAB_MESSAGES.freeTextShort;
      else if (length > LAB_LIMITS.freeTextMax) errors[labItemField(item.id)] = LAB_MESSAGES.freeTextLong;
    } else if (isKnown !== undefined && !isKnown(item.code)) {
      errors[labItemField(item.id)] = LAB_MESSAGES.removed;
    }
  }
  if (charCount(form.clinicalInfo.trim()) > LAB_LIMITS.clinicalInfoMax) errors['clinicalInfo'] = LAB_MESSAGES.clinicalInfoLong;
  return errors;
}

function nextFreeId(items: readonly LabItemForm[]): string {
  let next = 1;
  for (const item of items) {
    if (item.kind !== 'free') continue;
    const number = Number(item.id.slice('free-'.length));
    if (Number.isInteger(number) && number >= next) next = number + 1;
  }
  return `free-${next}`;
}
