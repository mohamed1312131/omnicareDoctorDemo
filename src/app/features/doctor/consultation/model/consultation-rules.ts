import { InjectionToken } from '@angular/core';

/**
 * Consultation limits shared with Spring and MRS (G-1 P2a contract + P2b decisions).
 *
 * `maxMedications`, `sickLeaveMaxDays` and the duration caps are configuration in the backend
 * (`omnicare.clinical.*` in Spring, `MRS_*` in MRS). Keep the defaults here equal to theirs.
 */
export interface ConsultationRules {
  readonly maxMedications: number;
  readonly sickLeaveMaxDays: number;
  readonly durationMax: Readonly<Record<DurationUnit, number>>;
}

export const DEFAULT_CONSULTATION_RULES: ConsultationRules = {
  maxMedications: 15,
  sickLeaveMaxDays: 365,
  durationMax: { DAY: 365, WEEK: 52, MONTH: 12 },
};

export const CONSULTATION_RULES = new InjectionToken<ConsultationRules>('CONSULTATION_RULES', {
  providedIn: 'root',
  factory: () => DEFAULT_CONSULTATION_RULES,
});

/** Character limits (counted in characters, like MRS). */
export const TEXT_LIMITS = {
  chiefComplaint: 1000,
  presentIllness: 4000,
  examination: 2000,
  diagnosis: 500,
  summaryItem: 160,
  summaryItems: 50,
  medicationName: 200,
  instructions: 1000,
  orderTargetMin: 2,
  orderTargetMax: 500,
  statement: 500,
} as const;

export const DOSE_MAX = 1_000_000;
export const QUANTITY_MAX = 1_000_000;
export const TIMES_PER_DAY_MIN = 1;
export const TIMES_PER_DAY_MAX = 24;

/**
 * Dose units and routes of PRESCRIPTION v4 (= Spring `PrescriptionContent.DOSE_UNITS` / `ROUTES`, checked by
 * medication-catalog-contract.spec.ts): the v3 values, then the G-10 C5b ones (SUPPOSITORY … DOSE, BUCCAL,
 * TRANSDERMAL), accepted in v4 only. A v3 ordonnance keeps `DOSE_UNITS_V3` / `ROUTES_V3`.
 */
export type DoseUnit =
  | 'TABLET' | 'CAPSULE' | 'MG' | 'G' | 'ML' | 'DROP' | 'SACHET' | 'IU' | 'PUFF' | 'APPLICATION'
  | 'SUPPOSITORY' | 'PESSARY' | 'AMPOULE' | 'SPRAY' | 'PATCH' | 'DOSE';
export type AdministrationRoute =
  | 'ORAL' | 'SUBLINGUAL' | 'CUTANEOUS' | 'IM' | 'IV' | 'SC' | 'INHALED' | 'RECTAL' | 'OPHTHALMIC'
  | 'AURICULAR' | 'NASAL' | 'VAGINAL'
  | 'BUCCAL' | 'TRANSDERMAL';
export type DurationUnit = 'DAY' | 'WEEK' | 'MONTH';

export const DOSE_UNIT_LABELS: Readonly<Record<DoseUnit, string>> = {
  TABLET: 'comprimé',
  CAPSULE: 'gélule',
  MG: 'mg',
  G: 'g',
  ML: 'mL',
  DROP: 'goutte',
  SACHET: 'sachet',
  IU: 'UI',
  PUFF: 'bouffée',
  APPLICATION: 'application',
  // G-10 C5b, v4 only. French labels REQUIRE MEDICAL VALIDATION by the D5 doctor.
  SUPPOSITORY: 'suppositoire',
  PESSARY: 'ovule',
  AMPOULE: 'ampoule',
  SPRAY: 'pulvérisation',
  PATCH: 'patch',
  DOSE: 'dose',
};

export const ROUTE_LABELS: Readonly<Record<AdministrationRoute, string>> = {
  ORAL: 'orale',
  SUBLINGUAL: 'sublinguale',
  CUTANEOUS: 'cutanée',
  IM: 'intramusculaire',
  IV: 'intraveineuse',
  SC: 'sous-cutanée',
  INHALED: 'inhalée',
  RECTAL: 'rectale',
  OPHTHALMIC: 'ophtalmique',
  AURICULAR: 'auriculaire',
  NASAL: 'nasale',
  VAGINAL: 'vaginale',
  // G-10 C5b, v4 only. French labels REQUIRE MEDICAL VALIDATION by the D5 doctor.
  BUCCAL: 'buccale',
  TRANSDERMAL: 'transdermique',
};

export const DURATION_UNIT_LABELS: Readonly<Record<DurationUnit, string>> = {
  DAY: 'jours',
  WEEK: 'semaines',
  MONTH: 'mois',
};

/** v4 lists (posology builder), in label order: the v3 values first. */
export const DOSE_UNITS = Object.keys(DOSE_UNIT_LABELS) as DoseUnit[];
export const ROUTES = Object.keys(ROUTE_LABELS) as AdministrationRoute[];
/** v3 lists (the v3 form and v3 lines), unchanged. */
export const DOSE_UNITS_V3: readonly DoseUnit[] = ['TABLET', 'CAPSULE', 'MG', 'G', 'ML', 'DROP', 'SACHET', 'IU', 'PUFF', 'APPLICATION'];
export const ROUTES_V3: readonly AdministrationRoute[] = [
  'ORAL', 'SUBLINGUAL', 'CUTANEOUS', 'IM', 'IV', 'SC', 'INHALED', 'RECTAL', 'OPHTHALMIC', 'AURICULAR', 'NASAL', 'VAGINAL',
];
export const DURATION_UNITS = Object.keys(DURATION_UNIT_LABELS) as DurationUnit[];

export const BLOOD_GROUPS = ['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-'] as const;

export type OrderCategory = 'LAB' | 'IMAGING' | 'REFERRAL';
export const ORDER_CATEGORY_LABELS: Readonly<Record<OrderCategory, string>> = {
  LAB: 'Analyse',
  IMAGING: 'Imagerie',
  REFERRAL: 'Orientation',
};
export const ORDER_TARGET_PLACEHOLDERS: Readonly<Record<OrderCategory, string>> = {
  LAB: 'Ex. : NFS, CRP',
  IMAGING: 'Ex. : radiographie du thorax',
  REFERRAL: 'Ex. : cardiologie',
};

export function isDoseUnit(value: unknown): value is DoseUnit {
  return typeof value === 'string' && (DOSE_UNITS as string[]).includes(value);
}

export function isRoute(value: unknown): value is AdministrationRoute {
  return typeof value === 'string' && (ROUTES as string[]).includes(value);
}

/** A value a v3 line may carry (the G-10 C5b values are v4 only). */
export function isDoseUnitV3(value: unknown): value is DoseUnit {
  return typeof value === 'string' && (DOSE_UNITS_V3 as readonly string[]).includes(value);
}

export function isRouteV3(value: unknown): value is AdministrationRoute {
  return typeof value === 'string' && (ROUTES_V3 as readonly string[]).includes(value);
}

export function isDurationUnit(value: unknown): value is DurationUnit {
  return typeof value === 'string' && (DURATION_UNITS as string[]).includes(value);
}

/**
 * A v2 draft may carry a lower-case or French unit (`mg`, `comprimé`). Converted on edit; an
 * unknown value becomes null so the doctor picks it from the list. `units`: the list of the line's
 * version (v3 by default; a v4 line passes `DOSE_UNITS`).
 */
export function normalizeDoseUnit(
  value: string | null | undefined,
  units: readonly DoseUnit[] = DOSE_UNITS_V3,
): DoseUnit | null {
  if (value === null || value === undefined) return null;
  const upper = value.trim().toUpperCase();
  if ((units as readonly string[]).includes(upper)) return upper as DoseUnit;
  const french = units
    .find((unit) => DOSE_UNIT_LABELS[unit].toLocaleLowerCase('fr-FR') === value.trim().toLocaleLowerCase('fr-FR'));
  return french ?? null;
}

export function normalizeRoute(
  value: string | null | undefined,
  routes: readonly AdministrationRoute[] = ROUTES_V3,
): AdministrationRoute | null {
  if (value === null || value === undefined) return null;
  const upper = value.trim().toUpperCase();
  return (routes as readonly string[]).includes(upper) ? upper as AdministrationRoute : null;
}

/** Number of characters as MRS counts them (code points, not UTF-16 units). */
export function charCount(value: string | null | undefined): number {
  return value ? Array.from(value).length : 0;
}
