import type { AppointmentStatusKey } from './appointment-status';
import type { OcStatus } from './status-badge/oc-status-badge';
import type { OcTone } from './tone';

/**
 * ADR-014: the single place that maps a product status to its French label and colour role.
 * Pages never map a status to a colour; add new statuses here (label + tone).
 */
export interface StatusTone {
  readonly label: string;
  readonly tone: OcTone;
  /** Shown struck through (cancelled). */
  readonly struck: boolean;
  /**
   * The normal state: shown as plain muted text, never as a badge or dot (ADR-014 rule 3:
   * a badge only when it tells something).
   */
  readonly quiet: boolean;
}

function status(label: string, tone: OcTone, struck = false, quiet = false): StatusTone {
  return { label, tone, struck, quiet };
}

/** Appointments and pending booking requests (calendar, home, lists, drawers). */
export const APPOINTMENT_STATUS_TONES: Readonly<Record<AppointmentStatusKey, StatusTone>> = {
  PENDING: status('En attente', 'attention'),
  /** G-1 D4: follow-up proposed to an OmniCare patient, waiting for their answer. */
  PROPOSED: status('Proposé', 'attention'),
  CONFIRMED: status('Confirmé', 'positive'),
  IN_PROGRESS: status('En cours', 'live'),
  COMPLETED: status('Terminé', 'neutral'),
  CANCELLED: status('Annulé', 'neutral', true),
  NO_SHOW: status('Absent', 'danger'),
};

/**
 * Generic `oc-status-badge` statuses. Pages usually pass their own French label and pick the
 * status for its colour; the label here is the French default.
 * Note: `completed` means "done successfully" (e.g. « Profil complet ») and stays positive;
 * an appointment « Terminé » is neutral (see APPOINTMENT_STATUS_TONES).
 */
export const GENERIC_STATUS_TONES: Readonly<Record<OcStatus, StatusTone>> = {
  draft: status('Brouillon', 'neutral'),
  pending: status('En attente', 'attention'),
  'in-progress': status('En cours', 'live'),
  confirmed: status('Confirmé', 'positive'),
  completed: status('Terminé', 'positive'),
  cancelled: status('Annulé', 'neutral', true),
  blocked: status('Bloqué', 'danger'),
  'requires-attention': status('À vérifier', 'attention'),
  critical: status('Critique', 'danger'),
  expired: status('Expiré', 'neutral'),
};

/** Link between a cabinet patient and an OmniCare account (doctor patients directory). */
export type PatientLinkStatus = 'linked' | 'claim_pending' | 'possible' | 'unlinked';

export const PATIENT_LINK_STATUS_TONES: Readonly<Record<PatientLinkStatus, StatusTone>> = {
  linked: status('Lié à OmniCare', 'positive'),
  claim_pending: status('Réclamation en cours', 'attention'),
  possible: status('Correspondance possible', 'attention'),
  unlinked: status('Externe non lié', 'neutral', false, true),
};

/** Duplicate suspicion on a cabinet patient. */
export const PATIENT_DUPLICATE_TONE: StatusTone = status('Doublon possible', 'attention');

/** Preparation of the patient's medical record (MRS). */
export type MrsReadiness = 'preparing' | 'retrying' | 'ready' | 'action_required';

export const MRS_READINESS_TONES: Readonly<Record<MrsReadiness, StatusTone>> = {
  preparing: status('MRS en préparation', 'attention'),
  retrying: status('MRS en reprise', 'attention'),
  ready: status('MRS prêt', 'neutral', false, true),
  action_required: status('Action MRS requise', 'danger'),
};

/**
 * G-6 A5: one version of an official nomenclature (platform admin « Nomenclatures »).
 * `IN_FORCE` is a published version that applies today; `PUBLISHED` is any other published
 * version (scheduled for a later date, or followed by a newer one).
 */
export type NomenclatureReleaseStatusKey = 'DRAFT' | 'PUBLISHED' | 'IN_FORCE' | 'DISCARDED' | 'RETIRED';

export const NOMENCLATURE_RELEASE_STATUS_TONES: Readonly<Record<NomenclatureReleaseStatusKey, StatusTone>> = {
  DRAFT: status('Brouillon', 'attention'),
  PUBLISHED: status('Publiée', 'neutral'),
  IN_FORCE: status('En vigueur', 'positive'),
  DISCARDED: status('Annulée', 'neutral', true),
  RETIRED: status('Retirée', 'neutral'),
};
