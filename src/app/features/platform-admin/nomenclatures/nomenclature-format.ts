import { HttpErrorResponse } from '@angular/common/http';

import { NomenclatureReleaseStatusKey } from '../../../shared/ui';
import {
  FormUnitImportResult,
  ImportReport,
  ImportReportLine,
  MedicationDiff,
  NomenclatureDiff,
  NomenclatureKind,
  NomenclatureRelease,
} from './nomenclature-api.models';

/** Same limit as the server upload guard (`CatalogUploadGuard`): 5 Mo. */
export const MAX_NOMENCLATURE_FILE_BYTES = 5 * 1024 * 1024;
export const NOMENCLATURE_FILE_ACCEPT =
  '.xlsx,.xls,.csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/vnd.ms-excel,text/csv';
/** Mirrors the server: label ≤ 80, official reference ≤ 300, retire / replace reason 5–300. */
export const RELEASE_LABEL_MAX = 80;
export const SOURCE_REF_MAX = 300;
export const REASON_MIN = 5;
export const REASON_MAX = 300;

const CATALOG_PROBLEM_TYPE = 'https://api.omnicare.tn/problems/catalog/';
const TUNIS = 'Africa/Tunis';
const NARROW_SPACES = /[   ]/g;

// ---------------------------------------------------------------- dates (Africa/Tunis)

/** Today's calendar date in Africa/Tunis, `yyyy-MM-dd` (the server decides again). */
export function tunisToday(now: Date = new Date()): string {
  const parts = new Intl.DateTimeFormat('en-CA', { timeZone: TUNIS, year: 'numeric', month: '2-digit', day: '2-digit' })
    .formatToParts(now);
  const part = (type: string): string => parts.find((item) => item.type === type)?.value ?? '';
  return `${part('year')}-${part('month')}-${part('day')}`;
}

/** `yyyy-MM-dd` + n years (29 February → 28 February), as the server's `LocalDate.plusYears`. */
export function addYears(date: string, years: number): string {
  const [year, month, day] = date.split('-').map(Number);
  const target = year + years;
  const lastDay = new Date(Date.UTC(target, month, 0)).getUTCDate();
  return `${target}-${String(month).padStart(2, '0')}-${String(Math.min(day, lastDay)).padStart(2, '0')}`;
}

/** `2027-01-01` → « 01/01/2027 ». */
export function formatDay(date: string | null): string {
  if (!date || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return '—';
  const [year, month, day] = date.split('-');
  return `${day}/${month}/${year}`;
}

/** Instant → « 20/11/2026 à 10:05 » (Africa/Tunis). */
export function formatInstant(instant: string | null): string {
  if (!instant) return '—';
  const date = new Date(instant);
  if (Number.isNaN(date.getTime())) return '—';
  const day = formatDay(tunisToday(date));
  const time = new Intl.DateTimeFormat('fr-FR', { timeZone: TUNIS, hour: '2-digit', minute: '2-digit', hour12: false })
    .format(date);
  return `${day} à ${time}`;
}

// ---------------------------------------------------------------- numbers and counts

/** French grouping with a no-break space: 1360 → « 1 360 ». */
export function formatNumber(value: number): string {
  return new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 2 }).format(value).replace(NARROW_SPACES, ' ');
}

function counted(value: number, singular: string, plural: string): string {
  return `${formatNumber(value)} ${value > 1 ? plural : singular}`;
}

export function actCount(value: number): string {
  return counted(value, 'acte', 'actes');
}

/** G-10: what one row of the DPM list is (a box, « présentation »). */
export function presentationCount(value: number): string {
  return counted(value, 'présentation', 'présentations');
}

/** Rows of a release in the words of its list: « 1 360 actes » / « 6 047 présentations ». */
export function itemCount(kind: NomenclatureKind, value: number): string {
  return kind === 'MEDICATION_REGISTRY' ? presentationCount(value) : actCount(value);
}

/** The words that change between the two lists of the « Nomenclatures » page (French, sentence case). */
export interface NomenclatureKindWords {
  readonly choice: string;
  readonly description: string;
  readonly fileHint: string;
  readonly labelPlaceholder: string;
  readonly labelRequired: string;
  readonly sourcePlaceholder: string;
  readonly sourceRequired: string;
  readonly versionsTitle: string;
  readonly countColumn: string;
  /** « nombre d’actes » / « nombre de présentations » (publish confirmation). */
  readonly countNoun: string;
  readonly publishNote: string;
}

export const NOMENCLATURE_KIND_WORDS: Readonly<Record<NomenclatureKind, NomenclatureKindWords>> = {
  BIOLOGY: {
    choice: 'Analyses (biologie)',
    description: 'Liste officielle des analyses de biologie : les médecins choisissent les analyses dans la version en vigueur, avec leur code officiel.',
    fileHint: 'Excel (.xlsx, .xls) ou CSV · 5 Mo maximum',
    labelPlaceholder: 'Ex. JORT 94-2025',
    labelRequired: 'Indiquez le libellé de la version (ex. JORT 94-2025).',
    sourcePlaceholder: 'Ex. Arrêté du 18/07/2025, JORT n°94 du 22/07/2025',
    sourceRequired: 'Indiquez la référence officielle (arrêté, numéro et date du JORT).',
    versionsTitle: 'Versions de la liste de biologie',
    countColumn: 'Actes',
    countNoun: 'nombre d’actes',
    publishNote: 'À partir de cette date, les médecins choisiront les analyses dans cette liste. Les demandes déjà enregistrées gardent leur code.',
  },
  MEDICATION_REGISTRY: {
    choice: 'Médicaments (liste DPM)',
    description: 'Liste des médicaments autorisés (AMM) de la DPM : les médecins prescrivent dans la version en vigueur, avec la référence officielle du médicament.',
    fileHint: 'Fichier Excel .xlsx (si la DPM fournit un .xls ancien, ouvrez-le dans Excel et enregistrez-le en .xlsx).',
    labelPlaceholder: 'Ex. DPM AMM 2026-01',
    labelRequired: 'Indiquez le libellé de la version (ex. DPM AMM 2026-01).',
    sourcePlaceholder: 'Ex. DPM, liste des AMM (janvier 2026)',
    sourceRequired: 'Indiquez la source officielle (DPM, date de la liste).',
    versionsTitle: 'Versions de la liste des médicaments',
    countColumn: 'Présentations',
    countNoun: 'nombre de présentations',
    publishNote: 'À partir de cette date, les médecins prescriront dans cette liste. Les ordonnances déjà enregistrées gardent leur référence.',
  },
};

/** « 1 360 actes · 42 nouveaux · 15 modifiés · 3 supprimés » (§6.4). */
export function draftSummary(diff: NomenclatureDiff): string {
  return [
    actCount(diff.counts.total),
    counted(diff.counts.added, 'nouveau', 'nouveaux'),
    counted(diff.counts.changed, 'modifié', 'modifiés'),
    counted(diff.counts.removed, 'supprimé', 'supprimés'),
  ].join(' · ');
}

/**
 * B4c: « 52 noms courts · 87 abréviations (à vérifier) ». Null when the file has neither; a zero part
 * is left out.
 */
export function helpersSummary(diff: Pick<NomenclatureDiff, 'helpers'> | null): string | null {
  const helpers = diff?.helpers;
  if (!helpers || (helpers.shortLabelCount === 0 && helpers.aliasCount === 0)) return null;
  const parts = [
    helpers.shortLabelCount > 0 ? counted(helpers.shortLabelCount, 'nom court', 'noms courts') : null,
    helpers.aliasCount > 0 ? counted(helpers.aliasCount, 'abréviation', 'abréviations') : null,
  ].filter((part): part is string => part !== null);
  return `${parts.join(' · ')} (à vérifier)`;
}

/**
 * G-10: « 6 047 présentations · 4 804 médicaments · 12 doublons fusionnés · 7 AMM normalisés ». The two
 * warning parts are left out when zero.
 */
export function medicationDraftSummary(diff: MedicationDiff): string {
  const canonical = diff.warnings.filter((warning) => warning.code === 'AMM_CANONICAL').length;
  return [
    presentationCount(diff.counts.presentations),
    counted(diff.counts.products, 'médicament', 'médicaments'),
    diff.counts.mergedDuplicates > 0 ? counted(diff.counts.mergedDuplicates, 'doublon fusionné', 'doublons fusionnés') : null,
    canonical > 0 ? counted(canonical, 'AMM normalisé', 'AMM normalisés') : null,
  ].filter((part): part is string => part !== null).join(' · ');
}

/** C6a: « 149 formes · 140 avec unité · 135 avec voie ». */
export function formUnitSummary(result: FormUnitImportResult): string {
  return [
    counted(result.forms, 'forme', 'formes'),
    `${formatNumber(result.withUnit)} avec unité`,
    `${formatNumber(result.withRoute)} avec voie`,
  ].join(' · ');
}

export const VALIDATOR_MIN = 3;
export const VALIDATOR_MAX = 120;

/** B4c « vérifiés par »: empty is allowed (nothing validated); otherwise 3–120 characters. */
export function validatorError(name: string): string | null {
  const length = [...name.trim()].length;
  if (length === 0) return null;
  if (length < VALIDATOR_MIN || length > VALIDATOR_MAX) {
    return `Indiquez le nom du médecin (${VALIDATOR_MIN} à ${VALIDATOR_MAX} caractères), ou laissez le champ vide.`;
  }
  return null;
}

/** What the admin retyped: digits with optional spaces (« 1 360 », « 1360 »); anything else → null. */
export function parseTypedCount(text: string): number | null {
  const compact = text.replace(NARROW_SPACES, '').trim();
  return /^\d{1,6}$/.test(compact) ? Number(compact) : null;
}

/** Cotation as printed in the official list: « B 40 », « APB 1,5 ». */
export function cotation(keyLetter: string, coefficient: number): string {
  return `${keyLetter} ${formatNumber(coefficient)}`;
}

// ---------------------------------------------------------------- statuses

export function releaseStatusKey(release: NomenclatureRelease): NomenclatureReleaseStatusKey {
  if (release.status === 'PUBLISHED') return release.current ? 'IN_FORCE' : 'PUBLISHED';
  return release.status;
}

/**
 * « Retirer » is refused by the server for the only version in force today; the page says why
 * before the admin tries. Future-dated versions and versions with another one in force can go.
 */
export function isOnlyVersionInForce(release: NomenclatureRelease, all: readonly NomenclatureRelease[], today: string): boolean {
  if (release.status !== 'PUBLISHED' || !release.effectiveFrom || release.effectiveFrom > today) return false;
  return !all.some((other) => other.id !== release.id && other.status === 'PUBLISHED'
    && other.effectiveFrom !== null && other.effectiveFrom <= today);
}

/** Reason rules of the server (trimmed, 5–300 characters); returns a French message or null. */
export function reasonError(reason: string): string | null {
  const length = [...reason.trim()].length;
  if (length === 0) return 'Indiquez la raison.';
  if (length < REASON_MIN) return `La raison doit contenir au moins ${REASON_MIN} caractères.`;
  if (length > REASON_MAX) return `La raison ne peut pas dépasser ${REASON_MAX} caractères.`;
  return null;
}

// ---------------------------------------------------------------- file and errors

/** C6a: the « forme → unité / voie » file is .xlsx or UTF-8 .csv (the server checks again). */
export const FORM_UNIT_FILE_ACCEPT =
  '.xlsx,.csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,text/csv';

export function formUnitFileError(file: Pick<File, 'name' | 'size'> | null): string | null {
  if (!file) return 'Choisissez le fichier des unités et voies par forme.';
  const extension = file.name.toLowerCase().split('.').pop() ?? '';
  if (!['xlsx', 'csv'].includes(extension)) return 'Format non pris en charge. Envoyez un fichier .xlsx ou .csv.';
  if (file.size <= 0) return 'Le fichier est vide.';
  if (file.size > MAX_NOMENCLATURE_FILE_BYTES) return 'Le fichier dépasse la taille maximale autorisée (5 Mo).';
  return null;
}

/** C6a « Vérifié par » of the mapping: empty is allowed (saved but hidden); otherwise 3–120 characters. */
export function formUnitValidatorError(name: string): string | null {
  const length = [...name.trim()].length;
  if (length === 0) return null;
  if (length < VALIDATOR_MIN || length > VALIDATOR_MAX) {
    return `Indiquez le nom du médecin (${VALIDATOR_MIN} à ${VALIDATOR_MAX} caractères), ou laissez le champ vide.`;
  }
  return null;
}

/** Checks a picked file before sending it; the server checks again (type, content, size). */
export function nomenclatureFileError(file: Pick<File, 'name' | 'size'> | null): string | null {
  if (!file) return 'Choisissez le fichier de la liste.';
  const extension = file.name.toLowerCase().split('.').pop() ?? '';
  if (!['xlsx', 'xls', 'csv'].includes(extension)) {
    return 'Format non pris en charge. Envoyez un fichier .xlsx, .xls ou .csv.';
  }
  if (file.size <= 0) return 'Le fichier est vide.';
  if (file.size > MAX_NOMENCLATURE_FILE_BYTES) return 'Le fichier dépasse la taille maximale autorisée (5 Mo).';
  return null;
}

const COLUMN_LABELS: Readonly<Record<string, string>> = {
  code: 'Code',
  label_fr: 'Libellé',
  label_ar: 'Libellé arabe',
  family: 'Famille',
  chapter_no: 'N° de chapitre',
  chapter: 'Chapitre',
  sub_chapter_no: 'N° de sous-chapitre',
  sub_chapter: 'Sous-chapitre',
  key_letter: 'Lettre clé',
  coefficient: 'Coefficient',
  form_key: 'Forme',
  default_dose_unit: 'Unité par défaut',
  default_route: 'Voie par défaut',
};

/** French name of a column of the file; the header as written in the file is shown next to it. */
export function columnLabel(column: string | null): string {
  if (!column) return 'Fichier';
  return COLUMN_LABELS[column] ?? column;
}

/** The 422 « Fichier refusé » report, or null for any other answer. Bounded: never trusts sizes. */
export function parseImportReport(error: unknown): ImportReport | null {
  if (!(error instanceof HttpErrorResponse) || error.status !== 422) return null;
  const body = record(error.error);
  if (body['code'] !== 'FILE_VALIDATION_FAILED') return null;
  const lines: ImportReportLine[] = (Array.isArray(body['errors']) ? body['errors'] : [])
    .slice(0, 1000)
    .map(record)
    .filter((line) => Number.isInteger(line['row']) && typeof line['message'] === 'string')
    .map((line) => ({
      row: line['row'] as number,
      column: typeof line['column'] === 'string' && line['column'].length <= 100 ? line['column'] : null,
      message: (line['message'] as string).slice(0, 500),
    }));
  const errorCount = Number.isInteger(body['errorCount']) ? (body['errorCount'] as number) : lines.length;
  return { errorCount, truncated: body['truncated'] === true || errorCount > lines.length, lines };
}

/** « Le fichier contient 3 erreur(s). Rien n'a été enregistré. » */
export function importReportTitle(report: ImportReport): string {
  return `Le fichier contient ${formatNumber(report.errorCount)} erreur(s). Rien n'a été enregistré.`;
}

/**
 * French message for any failed call. The catalogue answers in French problem+json: its `detail`
 * is shown as returned (409 « Une autre publication vient d'avoir lieu. Rechargez. »). Answers
 * from elsewhere (network, gateway, session) get a fixed French text, never a code.
 */
export function nomenclatureErrorMessage(error: unknown): string {
  if (!(error instanceof HttpErrorResponse)) return 'La demande n’a pas abouti. Réessayez.';
  const body = record(error.error);
  const detail = typeof body['detail'] === 'string' ? body['detail'] : '';
  const fromCatalog = typeof body['type'] === 'string' && body['type'].startsWith(CATALOG_PROBLEM_TYPE);
  if (fromCatalog && detail && detail.length <= 500 && error.status !== 500) return detail;
  switch (error.status) {
    case 0: return 'Le service est injoignable. Vérifiez la connexion puis réessayez.';
    case 401: return 'Votre session a expiré. Reconnectez-vous.';
    case 403: return 'Vous n’avez pas accès à cette action.';
    case 404: return 'Cette version est introuvable. Rechargez la page.';
    case 409: return 'La liste a changé entre-temps. Rechargez la page.';
    case 413: return 'Le fichier dépasse la taille maximale autorisée (5 Mo).';
    case 415: return 'Format non pris en charge. Envoyez un fichier .xlsx, .xls ou .csv.';
    case 503: return 'Le service est momentanément indisponible. Réessayez plus tard.';
    default: return 'La demande n’a pas abouti. Réessayez.';
  }
}

function record(value: unknown): Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value) ? value as Record<string, unknown> : {};
}
