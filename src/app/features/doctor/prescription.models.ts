export type MedicationDecision = 'MEDICATION_PRESCRIBED' | 'NO_MEDICATION';

export interface PrescriptionMedication {
  readonly itemId: string;
  readonly replacesItemId: string | null;
  readonly medicationCode: string | null;
  readonly name: string | null;
  readonly strength: string | null;
  readonly dose: { readonly amount: number; readonly unit: string };
  readonly route: string;
  readonly frequency: { readonly timesPerDay: number | null; readonly text: string | null };
  readonly duration: { readonly value: number; readonly unit: 'DAY' | 'WEEK' | 'MONTH' } | null;
  readonly quantity: number | null;
  readonly instructions: string | null;
  /** v3: true replaces the duration (« traitement au long cours »). */
  readonly longTerm?: boolean | null;
  // --- G-10 v4 (read only: the server's copy; the client sends `medicationRef` + posology) ---
  readonly medicationRef?: MedicationRef | null;
  readonly form?: string | null;
  readonly dci?: string | null;
  /** Tableau A | B | C | O; B = stupéfiant. */
  readonly tableau?: string | null;
  readonly gpb?: string | null;
  readonly meal?: MealTiming | null;
  readonly asNeeded?: boolean | null;
  readonly maxPerDay?: number | null;
}

export type MedicationRefSystem = 'OMNICARE_PRODUCT' | 'DCI' | 'NONE';
export type MealTiming = 'BEFORE' | 'DURING' | 'AFTER';

/** G-10 §23.1: the official reference of a v4 line. `releaseLabel` and `ammList` are filled by the server. */
export interface MedicationRef {
  readonly system: MedicationRefSystem;
  readonly code?: string | null;
  readonly releaseId?: string | null;
  readonly releaseLabel?: string | null;
  readonly ammList?: readonly string[] | null;
}

export interface PrescriptionContent {
  /** 4 on a G-10 prescription; absent or 3 on an older one. */
  readonly schemaVersion?: number | null;
  readonly medications: readonly PrescriptionMedication[];
  readonly generalInstructions: string | null;
}

/**
 * G-10 v4 body line (§23.1, C5 §2). Product and DCI lines carry no name or strength: Spring fills
 * the official copy. A `NONE` line (« texte libre ») carries the doctor's `name`.
 */
export interface PrescriptionMedicationV4Request {
  readonly itemId: string;
  readonly replacesItemId: string | null;
  readonly medicationRef: { readonly system: MedicationRefSystem; readonly code?: string; readonly releaseId?: string };
  readonly name?: string;
  readonly dose: { readonly amount: number; readonly unit: string };
  readonly route: string;
  readonly frequency: { readonly timesPerDay: number | null; readonly text: string | null };
  readonly meal: MealTiming | null;
  readonly asNeeded: boolean;
  readonly maxPerDay: number | null;
  readonly duration: { readonly value: number; readonly unit: 'DAY' | 'WEEK' | 'MONTH' } | null;
  readonly longTerm: boolean;
  readonly quantity: number | null;
  readonly instructions: string | null;
}

export interface PrescriptionV4Request {
  readonly schemaVersion: 4;
  readonly medications: readonly PrescriptionMedicationV4Request[];
  readonly generalInstructions: string | null;
}

export interface PrescriptionResponse {
  readonly prescriptionId: string | null;
  readonly prescriptionVersion: number;
  readonly clinicalRecordVersion: number;
  readonly schemaVersion: number;
  readonly status: 'NONE' | 'DRAFT' | 'ACTIVE';
  readonly finalized: boolean;
  readonly signedAt: string | null;
  readonly signatureAlgorithm: string | null;
  readonly medicationDecision: MedicationDecision | null;
  readonly prescription: PrescriptionContent | null;
}

export const EMPTY_PRESCRIPTION: PrescriptionContent = { medications: [], generalInstructions: null };
