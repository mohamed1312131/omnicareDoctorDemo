import { HttpErrorResponse } from '@angular/common/http';

import { OcStatus } from '../../../shared/ui';
import { tunisFormatter } from '../calendar/calendar-time';
import {
  DoctorStaffItem,
  SecretaryErrorCode,
  SecretaryMembershipStatus,
  SecretaryPermission,
  permissionRequirements,
  secretaryPermissions,
} from './secretary-api.models';

/** Code of a failed secretary call (`errorCode`, or the legacy `code`), upper-cased, or null. */
export function secretaryErrorCode(error: unknown): string | null {
  if (!(error instanceof HttpErrorResponse)) return null;
  const body = error.error as { readonly errorCode?: unknown; readonly code?: unknown } | null;
  const code = body !== null && typeof body === 'object' ? (body.errorCode ?? body.code) : undefined;
  return typeof code === 'string' ? code.toUpperCase().replaceAll('-', '_') : null;
}

const MESSAGES: Readonly<Record<SecretaryErrorCode, string>> = {
  SECRETARY_REQUEST_INVALID: 'Les informations saisies ne sont pas valides. Vérifiez-les et réessayez.',
  SECRETARY_NOT_FOUND: 'Cette secrétaire est introuvable.',
  SECRETARY_EMAIL_ALREADY_REGISTERED: 'Cette adresse e-mail est déjà utilisée par un autre compte.',
  SECRETARY_VERSION_CONFLICT: 'Les informations ont changé, page mise à jour.',
  SECRETARY_STATE_CONFLICT: 'Cette action n’est pas possible dans l’état actuel de la secrétaire.',
  SECRETARY_RESEND_TOO_SOON: 'Une invitation vient d’être envoyée. Patientez 5 minutes avant d’en renvoyer une.',
  SECRETARY_ACCESS_REVOKED: 'Votre accès a été suspendu ou retiré par le médecin.',
  SECRETARY_PERMISSION_REQUIRED: 'Vous n’avez pas la permission d’effectuer cette action.',
  SECRETARY_CLINICAL_ACCESS_FORBIDDEN: 'Les informations médicales ne sont pas accessibles à une secrétaire.',
  CONFLICT: 'Ce créneau vient d’être pris. Choisissez-en un autre.',
  INVALID_INPUT: 'Les informations saisies ne sont pas valides. Vérifiez-les et réessayez.',
  NOT_FOUND: 'Élément introuvable ou hors de votre périmètre.',
  VALIDATION_ERROR: 'Les informations saisies ne sont pas valides. Vérifiez-les et réessayez.',
  PATIENT_CONTACT_VERSION_CONFLICT: 'Ce patient a été modifié ailleurs. Fiche mise à jour, vérifiez puis réessayez.',
};

/** Shown when a booking or a reschedule loses the race for a slot (generic 409 `CONFLICT`). */
export function slotTakenMessage(): string {
  return 'Ce créneau vient d’être pris. Choisissez-en un autre.';
}

/** True when a booking or reschedule failed because the slot is gone (generic `CONFLICT`, or a state conflict). */
export function isSlotTaken(error: unknown): boolean {
  if (!(error instanceof HttpErrorResponse) || error.status !== 409) return false;
  const code = secretaryErrorCode(error);
  return code === 'CONFLICT' || code === 'SECRETARY_STATE_CONFLICT' || code === null;
}

const GENERIC_SECRETARY_ERROR = 'La demande n’a pas pu être effectuée. Veuillez réessayer.';

export function isVersionConflict(error: unknown): boolean {
  return error instanceof HttpErrorResponse && error.status === 409 && secretaryErrorCode(error) === 'SECRETARY_VERSION_CONFLICT';
}

/** French message of a failed secretary call: every contract code has its own wording; no raw server text. */
export function secretaryErrorMessage(error: unknown): string {
  if (error instanceof HttpErrorResponse) {
    if (error.status === 403 && secretaryErrorCode(error) === null) return 'Vous n’avez pas la permission d’effectuer cette action.';
    if (error.status === 404 && secretaryErrorCode(error) === null) return 'Élément introuvable ou hors de votre périmètre.';
    const code = secretaryErrorCode(error);
    return (code !== null ? MESSAGES[code as SecretaryErrorCode] : undefined) ?? GENERIC_SECRETARY_ERROR;
  }
  return GENERIC_SECRETARY_ERROR;
}

export function membershipStatusTone(status: SecretaryMembershipStatus): OcStatus {
  switch (status) {
    case 'ACTIVE':
      return 'confirmed';
    case 'INVITED':
      return 'pending';
    case 'SUSPENDED':
      return 'blocked';
    default:
      return 'cancelled';
  }
}

/** Chips of the team list: Invitée, Invitation expirée, Active, Suspendue, Terminée. */
export function memberStatusLabel(member: Pick<DoctorStaffItem, 'status' | 'invitationExpired'>): string {
  if (member.status === 'INVITED') return member.invitationExpired ? 'Invitation expirée' : 'Invitée';
  return membershipStatusLabel(member.status);
}

const MEMBERSHIP_STATUS_LABELS: Readonly<Record<SecretaryMembershipStatus, string>> = {
  INVITED: 'Invitée',
  ACTIVE: 'Active',
  SUSPENDED: 'Suspendue',
  ENDED: 'Terminée',
};

export function membershipStatusLabel(status: SecretaryMembershipStatus): string {
  return MEMBERSHIP_STATUS_LABELS[status];
}

export function memberStatusTone(member: Pick<DoctorStaffItem, 'status' | 'invitationExpired'>): OcStatus {
  return member.status === 'INVITED' && member.invitationExpired ? 'cancelled' : membershipStatusTone(member.status);
}

const PERMISSION_LABELS: Readonly<Record<SecretaryPermission, string>> = {
  VIEW_AGENDA: 'Voir l’agenda',
  CREATE_APPOINTMENT: 'Créer des rendez-vous',
  RESCHEDULE_APPOINTMENT: 'Déplacer des rendez-vous',
  CANCEL_APPOINTMENT: 'Annuler des rendez-vous',
  VIEW_PATIENT_CONTACT: 'Voir les coordonnées des patients',
  MANAGE_CHECK_IN: 'Gérer la salle d’attente',
  CREATE_PATIENT: 'Gérer les patients (administratif)',
  MANAGE_BOOKING_REQUESTS: 'Gérer les demandes de rendez-vous',
  MANAGE_SCHEDULE: 'Gérer les horaires et fermetures',
  MANAGE_WAITING_ROOM_SETTINGS: 'Régler la salle d’attente',
  VIEW_PRICES: 'Voir les tarifs',
};

export function permissionLabel(permission: SecretaryPermission): string {
  return PERMISSION_LABELS[permission];
}

/** Result of ticking or unticking one permission with the dependencies applied, and a short French hint when others moved. */
export interface PermissionToggle {
  readonly next: readonly SecretaryPermission[];
  readonly hint: string | null;
}

export function togglePermission(selected: readonly SecretaryPermission[], permission: SecretaryPermission, checked: boolean): PermissionToggle {
  const set = new Set(selected);
  const moved: SecretaryPermission[] = [];
  if (checked) {
    set.add(permission);
    for (const required of permissionRequirements(permission)) {
      if (!set.has(required)) {
        set.add(required);
        moved.push(required);
      }
    }
  } else {
    set.delete(permission);
    // Whatever needs the one just removed goes too.
    for (const other of [...set]) {
      if (permissionRequirements(other).some((required) => !set.has(required))) {
        set.delete(other);
        moved.push(other);
      }
    }
  }
  const next = secretaryPermissions().filter((item) => set.has(item));
  if (moved.length === 0) return { next, hint: null };
  const names = moved.map((item) => `« ${permissionLabel(item)} »`).join(', ');
  return {
    next,
    hint: checked
      ? `« ${permissionLabel(permission)} » nécessite ${names} : ajouté automatiquement.`
      : `${names} ne peut pas rester sans « ${permissionLabel(permission)} » : retiré automatiquement.`,
  };
}

/** The backend's own 400 text when it still refuses a permission set (a French sentence it owns); else the usual message. */
export function permissionSaveErrorMessage(error: unknown): string {
  if (error instanceof HttpErrorResponse && error.status === 400) {
    const body = error.error as { readonly message?: unknown } | null;
    if (body !== null && typeof body === 'object' && typeof body.message === 'string' && body.message.trim() !== '') return body.message;
  }
  return secretaryErrorMessage(error);
}

export function permissionLabels(permissions: readonly SecretaryPermission[]): string {
  return permissions.length === 0 ? 'Aucune' : permissions.map(permissionLabel).join(', ');
}

export function permissionTone(permission: SecretaryPermission): 'emerald' | 'teal' | 'aqua' | 'neutral' {
  switch (permission) {
    case 'VIEW_AGENDA':
    case 'CREATE_APPOINTMENT':
      return 'emerald';
    case 'RESCHEDULE_APPOINTMENT':
    case 'MANAGE_CHECK_IN':
      return 'aqua';
    case 'VIEW_PATIENT_CONTACT':
    case 'CREATE_PATIENT':
    case 'VIEW_PRICES':
      return 'teal';
    default:
      return 'neutral';
  }
}

/** « Tous les cabinets », or the names of her cabinets. */
export function cabinetSummary(member: Pick<DoctorStaffItem, 'allPracticeLocations' | 'practiceLocations'>): string {
  if (member.allPracticeLocations) return 'Tous les cabinets';
  return member.practiceLocations.length === 0 ? 'Aucun cabinet' : member.practiceLocations.map((p) => p.name).join(', ');
}

export function memberName(member: Pick<DoctorStaffItem, 'firstName' | 'lastName' | 'email'>): string {
  const name = [member.firstName, member.lastName].filter((part): part is string => !!part && part.trim() !== '').join(' ');
  return name === '' ? member.email : name;
}

/** Only an open (not expired or expired) invitation can be resent. */
export function canResendInvitation(status: SecretaryMembershipStatus): boolean {
  return status === 'INVITED';
}

export function canSuspend(status: SecretaryMembershipStatus): boolean {
  return status === 'ACTIVE';
}

export function canReactivate(status: SecretaryMembershipStatus): boolean {
  return status === 'SUSPENDED';
}

/** Ending is offered for anything not already ended (final: re-invite instead). */
export function canEnd(status: SecretaryMembershipStatus): boolean {
  return status !== 'ENDED';
}

export function isMutable(status: SecretaryMembershipStatus): boolean {
  return status !== 'ENDED';
}

export function canEditPermissions(status: SecretaryMembershipStatus): boolean {
  return isMutable(status);
}

const DATE_TIME = tunisFormatter({ day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });

/** « 5 oct. 2026, 16:45 » in Africa/Tunis. */
export function formatDateTimeFr(value: string): string {
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? value : DATE_TIME.format(parsed);
}

export const formatDateTime = formatDateTimeFr;

/** Date line of a member: what matters for their status (invited / active / suspended / ended). */
export function memberDateLine(member: DoctorStaffItem): string {
  switch (member.status) {
    case 'INVITED':
      return member.invitationExpired
        ? `Invitation expirée${member.invitationExpiresAt ? ` le ${formatDateTimeFr(member.invitationExpiresAt)}` : ''}`
        : `Invitation envoyée le ${formatDateTimeFr(member.invitedAt)}`;
    case 'ACTIVE':
      return member.activatedAt ? `Active depuis le ${formatDateTimeFr(member.activatedAt)}` : '';
    case 'SUSPENDED':
      return member.suspendedAt ? `Suspendue le ${formatDateTimeFr(member.suspendedAt)}` : '';
    default:
      return member.endedAt ? `Accès retiré le ${formatDateTimeFr(member.endedAt)}` : '';
  }
}
