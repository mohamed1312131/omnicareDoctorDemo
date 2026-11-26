/**
 * G-7 Phase 1: SECRETARY CONTRACT v1 (agreed with the backend; do not change here).
 * Doctor side: `/api/v1/me/secretaries`. Secretary side: `/api/v1/secretary/*` and the shared appointment
 * endpoints. Every time is an ISO instant; « today » is the Africa/Tunis date.
 */
export type SecretaryPermission =
  | 'VIEW_AGENDA'
  | 'CREATE_APPOINTMENT'
  | 'RESCHEDULE_APPOINTMENT'
  | 'CANCEL_APPOINTMENT'
  | 'VIEW_PATIENT_CONTACT'
  | 'MANAGE_CHECK_IN'
  | 'CREATE_PATIENT'
  | 'MANAGE_BOOKING_REQUESTS'
  | 'MANAGE_SCHEDULE'
  | 'MANAGE_WAITING_ROOM_SETTINGS'
  | 'VIEW_PRICES';

/**
 * The 11 delegable permissions, in display order. A function, not an exported constant: exported array/string
 * constants shared between spec entry points came out `undefined` with the unit-test bundler (see the G-8 and
 * G-7 reports), so runtime values are read through functions.
 */
export function secretaryPermissions(): readonly SecretaryPermission[] {
  return [
    'VIEW_AGENDA',
    'CREATE_APPOINTMENT',
    'RESCHEDULE_APPOINTMENT',
    'CANCEL_APPOINTMENT',
    'VIEW_PATIENT_CONTACT',
    'MANAGE_CHECK_IN',
    'CREATE_PATIENT',
    'MANAGE_BOOKING_REQUESTS',
    'MANAGE_SCHEDULE',
    'MANAGE_WAITING_ROOM_SETTINGS',
    'VIEW_PRICES',
  ];
}

/**
 * Permission dependencies (backend G7-2): every permission needs VIEW_AGENDA, and MANAGE_WAITING_ROOM_SETTINGS also
 * needs MANAGE_CHECK_IN. The server refuses a set that breaks them; the editor keeps the set consistent first.
 */
export function permissionRequirements(permission: SecretaryPermission): readonly SecretaryPermission[] {
  if (permission === 'VIEW_AGENDA') return [];
  return permission === 'MANAGE_WAITING_ROOM_SETTINGS' ? ['VIEW_AGENDA', 'MANAGE_CHECK_IN'] : ['VIEW_AGENDA'];
}

/** Defaults of a new invitation (contract v1 phase 2): everything except the three new sensitive permissions. */
export function defaultSecretaryPermissions(): readonly SecretaryPermission[] {
  return [
    'VIEW_AGENDA',
    'CREATE_APPOINTMENT',
    'RESCHEDULE_APPOINTMENT',
    'CANCEL_APPOINTMENT',
    'VIEW_PATIENT_CONTACT',
    'MANAGE_CHECK_IN',
    'CREATE_PATIENT',
    'MANAGE_BOOKING_REQUESTS',
  ];
}

export const SECRETARY_MEMBERSHIP_STATUSES = ['INVITED', 'ACTIVE', 'SUSPENDED', 'ENDED'] as const;

export type SecretaryMembershipStatus = (typeof SECRETARY_MEMBERSHIP_STATUSES)[number];

export interface PracticeRef {
  readonly id: string;
  readonly name: string;
}

/** One secretary membership as the doctor sees it (list and detail share the shape). */
export interface DoctorStaffItem {
  readonly membershipId: string;
  readonly version: number;
  readonly email: string;
  readonly firstName: string | null;
  readonly lastName: string | null;
  readonly status: SecretaryMembershipStatus;
  readonly permissions: readonly SecretaryPermission[];
  readonly allPracticeLocations: boolean;
  readonly practiceLocations: readonly PracticeRef[];
  readonly invitedAt: string;
  readonly invitationExpiresAt: string | null;
  readonly invitationExpired: boolean;
  readonly activatedAt: string | null;
  readonly suspendedAt: string | null;
  readonly endedAt: string | null;
}

export type DoctorStaffSummary = DoctorStaffItem;
export type DoctorStaffDetail = DoctorStaffItem;

export interface SecretaryInvitationRequest {
  readonly email: string;
  /** Optional: sent as `null` when left empty (never `''`). */
  readonly firstName: string | null;
  readonly lastName: string | null;
  readonly permissions: readonly SecretaryPermission[];
  readonly allPracticeLocations: boolean;
  /** Empty when `allPracticeLocations` is true; at least one id otherwise. */
  readonly practiceLocationIds: readonly string[];
}

export interface SecretaryPermissionsRequest {
  readonly permissions: readonly SecretaryPermission[];
  readonly version: number;
}

export interface SecretaryLocationsRequest {
  readonly allPracticeLocations: boolean;
  readonly practiceLocationIds: readonly string[];
  readonly version: number;
}

/** `GET /api/v1/secretary/me`. */
export interface SecretaryMe {
  readonly membershipId: string;
  /** Her own identity (G-7 backend Appendix A.1); both names may be null. */
  readonly secretary: { readonly firstName: string | null; readonly lastName: string | null; readonly email: string };
  /** `consultationFee` (TND) is present only when she holds VIEW_PRICES. */
  readonly doctor: { readonly id: string; readonly displayName: string; readonly consultationFee?: number | null };
  readonly permissions: readonly SecretaryPermission[];
  readonly allPracticeLocations: boolean;
  readonly practiceLocations: readonly PracticeRef[];
}

/** `GET /api/v1/secretary/patients?query=` (min 2 characters, max 10 hits). */
export interface SecretaryPatientHit {
  readonly patientId: string;
  readonly displayName: string;
  readonly initials: string;
  /** Only with VIEW_PATIENT_CONTACT (null otherwise). */
  readonly phone: string | null;
  // With CREATE_PATIENT (backend G7-2 Appendix A.10); absent keys are omitted by the server.
  readonly firstName?: string;
  readonly lastName?: string;
  readonly dateOfBirth?: string | null;
  readonly approximateAgeYears?: number | null;
  readonly sex?: string | null;
  readonly practiceIdentifier?: string | null;
  /** Optimistic version of the contact details: send it back as `expectedVersion` when editing. */
  readonly contactVersion?: number;
  /** False: linked to an OmniCare account, only the doctor edits it. */
  readonly editable?: boolean;
  // With VIEW_PATIENT_CONTACT as well.
  readonly email?: string | null;
  readonly address?: string | null;
}

/** Backend error codes of the contract (doctor side and secretary side). */
export type SecretaryErrorCode =
  | 'SECRETARY_REQUEST_INVALID'
  | 'SECRETARY_NOT_FOUND'
  | 'SECRETARY_EMAIL_ALREADY_REGISTERED'
  | 'SECRETARY_VERSION_CONFLICT'
  | 'SECRETARY_STATE_CONFLICT'
  | 'SECRETARY_RESEND_TOO_SOON'
  | 'SECRETARY_ACCESS_REVOKED'
  | 'SECRETARY_PERMISSION_REQUIRED'
  | 'SECRETARY_CLINICAL_ACCESS_FORBIDDEN'
  /** Generic 409 of a concurrent double booking or a replayed key with another request. */
  | 'CONFLICT'
  | 'INVALID_INPUT'
  /** Generic 404 of an unknown, foreign or out-of-scope id (backend G7-2 Appendix A). */
  | 'NOT_FOUND'
  | 'VALIDATION_ERROR'
  | 'PATIENT_CONTACT_VERSION_CONFLICT';

/** Agenda item a secretary receives (Appendix A.2): no notes, price or motif. */
export interface SecretaryAppointment {
  readonly id: string;
  readonly practiceLocationId: string;
  readonly patientId: string;
  readonly patientName: string;
  /** Non-null only with VIEW_PATIENT_CONTACT. */
  readonly patientPhone: string | null;
  readonly startTime: string;
  readonly endTime: string;
  readonly status: string;
  readonly source: string;
  readonly version: number;
  /** TND; present only with VIEW_PRICES (backend G7-2 Appendix A.8). */
  readonly price?: number | null;
}

/** Slot of `GET /appointments/availability/slots` (Appendix A.3). */
export interface SecretarySlot {
  readonly start: string;
  readonly end: string;
  readonly durationMinutes: number;
}

/** Reasons a secretary may cancel with (Appendix A.6; patient-only reasons are refused). */
export type SecretaryCancelReason = 'PATIENT_REQUESTED' | 'CABINET_UNAVAILABLE' | 'DOCTOR_UNAVAILABLE' | 'SCHEDULE_CONFLICT';
