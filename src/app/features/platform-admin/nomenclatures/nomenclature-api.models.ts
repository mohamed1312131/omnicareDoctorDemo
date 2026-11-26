/**
 * G-6 A5: wire shapes of `/api/v1/admin/nomenclatures/{kind}/releases` (Spring catalog module,
 * `NomenclatureReleaseResponse`, `NomenclatureDiffResponse`, French problem+json).
 * G-10 C6a: the DPM medicine list (`MEDICATION_REGISTRY`) uses the same lifecycle; its diff has the
 * medication shape (`MedicationDiffResponse`) and it adds `same-product` and `form-units`.
 */
export type NomenclatureKind = 'BIOLOGY' | 'MEDICATION_REGISTRY';

export type NomenclatureReleaseStatus = 'DRAFT' | 'PUBLISHED' | 'DISCARDED' | 'RETIRED';

export interface NomenclatureRelease {
  readonly id: string;
  readonly kind: NomenclatureKind;
  readonly label: string;
  readonly sourceRef: string;
  readonly status: NomenclatureReleaseStatus;
  /** Africa/Tunis calendar date `yyyy-MM-dd`; null while DRAFT or DISCARDED. */
  readonly effectiveFrom: string | null;
  readonly itemCount: number;
  readonly fileFormat: 'XLSX' | 'XLS' | 'CSV';
  readonly fileSizeBytes: number;
  readonly createdBy: string;
  readonly createdAt: string;
  readonly publishedBy: string | null;
  readonly publishedAt: string | null;
  readonly closedBy: string | null;
  readonly closedAt: string | null;
  readonly retireReason: string | null;
  /** Optimistic lock sent back as `expectedVersion`. */
  readonly version: number;
  /** Published and in force today (Africa/Tunis). */
  readonly current: boolean;
}

export interface NomenclatureDiffAct {
  readonly code: string;
  readonly labelFr: string;
  readonly keyLetter: string;
  readonly coefficient: number;
}

export type NomenclatureChangedField = 'LABEL' | 'KEY_LETTER' | 'COEFFICIENT';

export interface NomenclatureDiffChange {
  readonly code: string;
  readonly before: NomenclatureDiffAct;
  readonly after: NomenclatureDiffAct;
  readonly fields: readonly NomenclatureChangedField[];
}

export interface NomenclatureDiff {
  readonly releaseId: string;
  readonly base: { readonly id: string; readonly label: string; readonly effectiveFrom: string } | null;
  readonly counts: {
    readonly total: number;
    readonly added: number;
    readonly removed: number;
    readonly changed: number;
    readonly unchanged: number;
    readonly labelChanged: number;
    readonly keyLetterChanged: number;
    readonly coefficientChanged: number;
  };
  readonly added: readonly NomenclatureDiffAct[];
  readonly removed: readonly NomenclatureDiffAct[];
  readonly changed: readonly NomenclatureDiffChange[];
  readonly affectedAliases: readonly { readonly alias: string; readonly code: string }[];
  readonly affectedPanels: readonly { readonly panelId: string; readonly label: string; readonly removedCodes: readonly string[] }[];
  /** B4c: short names and abbreviations read from this file (« à vérifier »). Absent from older servers. */
  readonly helpers?: NomenclatureHelpers;
}

export interface NomenclatureHelperItem {
  readonly code: string;
  /** Official label of this file. */
  readonly labelFr: string;
  readonly labelShort: string | null;
  /** Normalised like the search (lower case, no accent). */
  readonly aliases: readonly string[];
}

export interface NomenclatureHelpers {
  readonly shortLabelCount: number;
  readonly aliasCount: number;
  readonly items: readonly NomenclatureHelperItem[];
}

export interface UploadNomenclatureInput {
  readonly file: File;
  readonly label: string;
  readonly sourceRef: string;
}

export interface PublishNomenclatureInput {
  readonly effectiveFrom: string;
  readonly expectedVersion: number;
  readonly confirmItemCount: number;
  /** « Remplacer la version en vigueur »: retired in the same step, same date. */
  readonly replacesReleaseId?: string;
  readonly replaceReason?: string;
  /** B4c « Noms courts et abréviations vérifiés par » (3–120 characters); absent = nothing validated. */
  readonly helpersValidatedBy?: string;
}

/** One line of the 422 import report (row 1 = header; the message never repeats the cell value). */
export interface ImportReportLine {
  readonly row: number;
  readonly column: string | null;
  readonly message: string;
}

export interface ImportReport {
  readonly errorCount: number;
  readonly truncated: boolean;
  readonly lines: readonly ImportReportLine[];
}

// ---------------------------------------------------------------- G-10 C6a medicines (DPM list)

/** A medicine of the diff, by product key; `productId` is null for a brand-new medicine. */
export interface MedicationDiffProduct {
  readonly productId: number | null;
  readonly normKey: string;
  readonly name: string;
  readonly dosage: string;
  readonly form: string;
  readonly dci: string;
  readonly amm: readonly string[];
}

/** « Renommés ? »: a withdrawn medicine and a new one with the same DCI, dosage, form and a shared AMM. */
export interface MedicationRenameSuspicion {
  readonly withdrawn: MedicationDiffProduct;
  readonly candidate: MedicationDiffProduct;
  readonly sharedAmm: readonly string[];
  /** « Même médicament » already chosen on this draft. */
  readonly confirmed: boolean;
}

export interface MedicationFormWithoutUnit {
  readonly formKey: string;
  readonly form: string;
  readonly productCount: number;
}

/** Non-blocking line of the import report; `code` is `DUPLICATE_AMM_MERGED` or `AMM_CANONICAL`. */
export interface MedicationImportWarning {
  readonly row: number;
  readonly column: string;
  readonly code: string;
  readonly message: string;
}

export interface MedicationDiff {
  readonly releaseId: string;
  readonly kind: 'MEDICATION_REGISTRY';
  readonly base: { readonly id: string; readonly label: string; readonly effectiveFrom: string } | null;
  readonly counts: {
    readonly presentations: number;
    readonly products: number;
    readonly newProducts: number;
    readonly withdrawnProducts: number;
    readonly unchangedProducts: number;
    readonly renameSuspicions: number;
    readonly confirmedSameProducts: number;
    readonly formsWithoutUnit: number;
    readonly warnings: number;
    readonly mergedDuplicates: number;
  };
  readonly newProducts: readonly MedicationDiffProduct[];
  readonly withdrawnProducts: readonly MedicationDiffProduct[];
  readonly renameSuspicions: readonly MedicationRenameSuspicion[];
  readonly formsWithoutUnit: readonly MedicationFormWithoutUnit[];
  readonly warnings: readonly MedicationImportWarning[];
}

export interface SameProductInput {
  readonly withdrawnProductId: number;
  readonly newNormKey: string;
}

export interface SameProductResult {
  readonly releaseId: string;
  readonly withdrawnProductId: number;
  readonly newNormKey: string;
  readonly confirmed: boolean;
}

/** `POST …/MEDICATION_REGISTRY/form-units`: counts of the saved file; `validated` = sent with « Vérifié par ». */
export interface FormUnitImportResult {
  readonly forms: number;
  readonly withUnit: number;
  readonly withRoute: number;
  readonly validated: boolean;
}
