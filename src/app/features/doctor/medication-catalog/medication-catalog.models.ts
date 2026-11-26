/**
 * G-10 — wire contract of the medication catalogue (clinical-catalogues-v1.0 §22.1, C1–C3 report §3).
 * `GET /api/v1/catalogs/medications/current` (ETag, 304), `…/my-frequent`, `/api/v1/doctor/rx-templates`.
 * The list is public reference data; my-frequent and templates are the doctor's own practice data
 * (no patient). Only the list is kept in browser storage.
 */

export const MEDICATION_CATALOG_KIND = 'MEDICATION_REGISTRY';

/** One prescribable medicine (name + dosage + form). Short keys keep the payload small (~100 KB gzip). */
export interface MedicationProductJson {
  /** `med_product.id`: the `OMNICARE_PRODUCT` code. */
  readonly i: number;
  readonly n: string;
  /** Dosage as written in the list; may be empty. */
  readonly d: string;
  readonly f: string;
  readonly dci: string;
  /** Default dose unit (existing DoseUnit value), only when a named doctor validated the form (D5). */
  readonly u?: string | null;
  /** Default route (AdministrationRoute name), only when a named doctor validated the form (D5). */
  readonly r?: string | null;
  /** Tableau A | B | C | O (strictest of the boxes). B = stupéfiant. */
  readonly t?: string | null;
  /** G (générique) | P (princeps) | B (biosimilaire), only when every box agrees. */
  readonly g?: string | null;
}

/** One DCI + dosage + form: a line where the pharmacy chooses the brand (A3). */
export interface MedicationDciJson {
  readonly dci: string;
  readonly d: string;
  readonly f: string;
  readonly u?: string | null;
  readonly r?: string | null;
}

export interface MedicationCatalogPayload {
  readonly kind: string;
  readonly releaseId: string;
  readonly label: string;
  readonly effectiveFrom: string;
  readonly products: readonly MedicationProductJson[];
  readonly dci: readonly MedicationDciJson[];
}

/** What the device keeps (IndexedDB). */
export interface StoredMedicationCatalog {
  readonly etag: string | null;
  readonly payload: MedicationCatalogPayload;
}

/** A usual posology, as the server stores it (camelCase « ordonnance type » `sig`). */
export interface SigJson {
  readonly dose?: { readonly amount?: number | null; readonly unit?: string | null } | null;
  readonly route?: string | null;
  readonly frequency?: { readonly timesPerDay?: number | null; readonly text?: string | null } | null;
  readonly meal?: string | null;
  readonly asNeeded?: boolean | null;
  readonly maxPerDay?: number | null;
  readonly duration?: { readonly value?: number | null; readonly unit?: string | null } | null;
  readonly longTerm?: boolean | null;
  readonly quantity?: number | null;
  readonly instructions?: string | null;
}

export interface MedicationMyFrequentResponse {
  readonly kind: string;
  readonly items: readonly {
    readonly productId: number;
    readonly useCount: number;
    readonly sigs: readonly { readonly sig: SigJson; readonly useCount: number }[];
  }[];
}

/** One line of an « ordonnance type »: exactly one of productId, dci or name (hors liste). */
export interface RxTemplateLineJson {
  readonly productId?: number | null;
  readonly dci?: { readonly dci: string; readonly dosage: string; readonly form: string } | null;
  readonly name?: string | null;
  readonly sig?: SigJson | null;
}

export interface RxTemplateJson {
  readonly id: string;
  readonly label: string;
  readonly lines: readonly RxTemplateLineJson[];
  readonly version: number;
  /** Products of its lines that left the official list (skipped when applied). */
  readonly withdrawnProductIds?: readonly number[] | null;
}

export interface RxTemplateListResponse {
  readonly items: readonly RxTemplateJson[];
}

export interface RxTemplateRequest {
  readonly label: string;
  readonly lines: readonly RxTemplateLineJson[];
}

/** Narrow check of a downloaded or stored payload; anything else is ignored. */
export function isMedicationCatalogPayload(value: unknown): value is MedicationCatalogPayload {
  if (typeof value !== 'object' || value === null) return false;
  const candidate = value as Record<string, unknown>;
  if (typeof candidate['releaseId'] !== 'string' || typeof candidate['label'] !== 'string') return false;
  const products = candidate['products'];
  if (!Array.isArray(products)) return false;
  const productsOk = products.every((row: unknown) => {
    if (typeof row !== 'object' || row === null) return false;
    const product = row as Record<string, unknown>;
    return typeof product['i'] === 'number' && typeof product['n'] === 'string';
  });
  if (!productsOk) return false;
  const dci = candidate['dci'];
  return dci === undefined || dci === null || Array.isArray(dci);
}

/** Fills the optional parts so the rest of the code never checks them. */
export function normalizeMedicationPayload(payload: MedicationCatalogPayload): MedicationCatalogPayload {
  const dci = Array.isArray(payload.dci)
    ? payload.dci.filter((row) => typeof row?.dci === 'string' && row.dci.trim() !== '')
    : [];
  const products = payload.products.map((row) => ({
    ...row,
    d: typeof row.d === 'string' ? row.d : '',
    f: typeof row.f === 'string' ? row.f : '',
    dci: typeof row.dci === 'string' ? row.dci : '',
  }));
  return { ...payload, kind: payload.kind ?? MEDICATION_CATALOG_KIND, products, dci };
}
