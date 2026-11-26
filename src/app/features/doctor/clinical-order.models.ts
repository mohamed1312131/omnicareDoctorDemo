export type ClinicalOrderCategory = 'LAB' | 'IMAGING' | 'REFERRAL';
export type ClinicalOrderStatus = 'DRAFT' | 'FINALIZED';

/**
 * One item of a schema 2 LAB order as the server returns it (the MRS copy, §8.4): a catalogue
 * copy (`code` + `labelFr` …) or a `freeText` outside the official list.
 */
export interface LabOrderItemSnapshot {
  readonly position?: number | null;
  readonly releaseId?: string | null;
  readonly releaseLabel?: string | null;
  readonly code?: string | null;
  readonly labelFr?: string | null;
  readonly family?: string | null;
  readonly chapter?: string | null;
  readonly keyLetter?: string | null;
  readonly coefficient?: string | null;
  readonly freeText?: string | null;
}

/**
 * v1: exactly one text field of the category. v2 (G-6, LAB only): `schemaVersion: 2`, `items`,
 * `urgent`, `clinicalInfo`; the v1 fields are null.
 */
export interface ClinicalOrderDefinition {
  readonly requestedExamination: string | null;
  readonly requestedStudy: string | null;
  readonly targetSpecialty: string | null;
  readonly schemaVersion?: number | null;
  readonly items?: readonly LabOrderItemSnapshot[] | null;
  readonly urgent?: boolean | null;
  readonly clinicalInfo?: string | null;
}

/** What the client sends for a v2 LAB order (§8.2): never a label, a letter or a coefficient. */
export type LabOrderRequestItem = { readonly releaseId: string; readonly code: string } | { readonly freeText: string };

export interface LabOrderV2Request {
  readonly schemaVersion: 2;
  readonly items: readonly LabOrderRequestItem[];
  readonly urgent: boolean;
  readonly clinicalInfo?: string;
}

export type ClinicalOrderRequestDefinition = ClinicalOrderDefinition | LabOrderV2Request;

export interface ClinicalOrder {
  readonly clinicalOrderId: string;
  readonly consultationId: string;
  readonly category: ClinicalOrderCategory;
  readonly status: ClinicalOrderStatus;
  readonly clinicalOrderVersion: number;
  readonly schemaVersion: number;
  readonly definition: ClinicalOrderDefinition;
}

export interface ClinicalOrderListResponse { readonly orders: readonly ClinicalOrder[]; }

export const EMPTY_ORDER_DEFINITION: ClinicalOrderDefinition = {
  requestedExamination: null,
  requestedStudy: null,
  targetSpecialty: null,
};

/** A v2 LAB definition is told apart by its `items` (the chart detail carries no schema). */
export function isLabOrderV2(definition: Pick<ClinicalOrderDefinition, 'items'> | null | undefined): boolean {
  return Array.isArray(definition?.items);
}

/** The server copy's items in their saved order. */
export function sortedLabItems(items: readonly LabOrderItemSnapshot[] | null | undefined): LabOrderItemSnapshot[] {
  return [...(items ?? [])].sort((left, right) => (left.position ?? 0) - (right.position ?? 0));
}

/** Rebuilds the client request from a stored v2 copy (finalize sends the saved draft back). */
export function labRequestFromDefinition(definition: ClinicalOrderDefinition): LabOrderV2Request {
  const items = sortedLabItems(definition.items).map((item): LabOrderRequestItem =>
    item.code ? { releaseId: item.releaseId ?? '', code: item.code } : { freeText: item.freeText ?? '' });
  const info = definition.clinicalInfo?.trim();
  return {
    schemaVersion: 2,
    items,
    urgent: definition.urgent === true,
    ...(info ? { clinicalInfo: info } : {}),
  };
}

/** The body definition for a save or a finalize of this order. */
export function requestDefinition(order: Pick<ClinicalOrder, 'definition'>): ClinicalOrderRequestDefinition {
  if (!isLabOrderV2(order.definition)) return order.definition;
  return labRequestFromDefinition(order.definition);
}

export function orderLabel(order: Pick<ClinicalOrder, 'category' | 'definition'>): string {
  if (isLabOrderV2(order.definition)) {
    return sortedLabItems(order.definition.items).map((item) => item.labelFr ?? item.freeText ?? '').join(', ');
  }
  switch (order.category) {
    case 'LAB': return order.definition.requestedExamination ?? '';
    case 'IMAGING': return order.definition.requestedStudy ?? '';
    case 'REFERRAL': return order.definition.targetSpecialty ?? '';
  }
}
