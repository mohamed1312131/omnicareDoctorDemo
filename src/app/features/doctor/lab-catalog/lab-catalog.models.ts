/**
 * G-6 — wire contract of the lab catalogue (clinical-catalogues-v1.0 §7.1).
 * `GET /api/v1/catalogs/nomenclatures/BIOLOGY/current` (ETag, 304) and `…/my-frequent`.
 * Public reference data: no patient, no personal field.
 */

export const LAB_CATALOG_KIND = 'BIOLOGY';

/** One act. Short keys keep the payload small (~35 KB gzip for 1,360 acts). */
export interface CatalogActJson {
  /** Code, e.g. `BEB000070`. Never parse meaning from it. */
  readonly c: string;
  /** French label (official). */
  readonly l: string;
  /** B4c: OmniCare short name, sent only once a named doctor validated it (D5). */
  readonly s?: string;
  /** B4c follow-up: chapter of the official list, e.g. « Hématologie »; null when the file had none. */
  readonly h?: string | null;
  /** Family, e.g. « Biologie médicale » (kept for older clients; shown only when there is no chapter). */
  readonly f: string;
  /** Key letter (B, HB, P, APB). */
  readonly k: string;
  /** Coefficient. */
  readonly p: number;
}

/** OmniCare alias (normalised), validated by a named doctor (D5); empty until then. */
export interface CatalogAliasJson {
  readonly a: string;
  readonly c: string;
}

export interface CatalogPanelJson {
  readonly id: string;
  readonly l: string;
  readonly c: readonly string[];
}

export interface LabCatalogPayload {
  readonly kind: string;
  readonly releaseId: string;
  readonly label: string;
  readonly effectiveFrom: string;
  readonly acts: readonly CatalogActJson[];
  readonly aliases: readonly CatalogAliasJson[];
  readonly panels: readonly CatalogPanelJson[];
}

/** What the device keeps (IndexedDB, key = kind). */
export interface StoredLabCatalog {
  readonly etag: string | null;
  readonly payload: LabCatalogPayload;
}

export interface MyFrequentResponse {
  readonly kind: string;
  readonly items: readonly { readonly code: string; readonly useCount: number }[];
}

/** Narrow check of a downloaded or stored payload; anything else is ignored. */
export function isLabCatalogPayload(value: unknown): value is LabCatalogPayload {
  if (typeof value !== 'object' || value === null) return false;
  const candidate = value as Record<string, unknown>;
  if (typeof candidate['releaseId'] !== 'string' || typeof candidate['label'] !== 'string') return false;
  const acts = candidate['acts'];
  if (!Array.isArray(acts)) return false;
  const actsOk = acts.every((act: unknown) => {
    if (typeof act !== 'object' || act === null) return false;
    const row = act as Record<string, unknown>;
    return typeof row['c'] === 'string' && typeof row['l'] === 'string' && typeof row['f'] === 'string';
  });
  if (!actsOk) return false;
  const aliases = candidate['aliases'];
  if (aliases !== undefined && aliases !== null && !Array.isArray(aliases)) return false;
  return true;
}

/** Fills the optional lists so the rest of the code never checks them. */
export function normalizePayload(payload: LabCatalogPayload): LabCatalogPayload {
  const aliases = Array.isArray(payload.aliases)
    ? payload.aliases.filter((alias) => typeof alias?.a === 'string' && typeof alias?.c === 'string')
    : [];
  const panels = Array.isArray(payload.panels) ? payload.panels : [];
  return { ...payload, kind: payload.kind ?? LAB_CATALOG_KIND, aliases, panels };
}
