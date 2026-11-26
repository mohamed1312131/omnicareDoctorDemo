/**
 * G-8 waiting room: API CONTRACT v1 (agreed with the backend; do not change here).
 * Base `/api/v1/waiting-room`. Every time is an ISO instant; « today » is the Africa/Tunis date.
 * The browser never computes order, waits, levels or KPIs: it shows what the backend sends.
 */
export type WaitingRoomQueueOrder = 'APPOINTMENT_TIME' | 'ARRIVAL';
export type WaitingRoomWaitLevel = 'NORMAL' | 'WARNING' | 'ALERT';
export type WaitingRoomOutcome = 'COMPLETED' | 'NO_SHOW' | 'LEFT' | 'CANCELLED';

export interface WaitingRoomPracticeRef {
  readonly id: string;
  readonly name: string;
}

export interface WaitingRoomSettings {
  readonly queueOrder: WaitingRoomQueueOrder;
  readonly waitWarningMinutes: number;
  readonly waitAlertMinutes: number;
}

export interface WaitingRoomPatient {
  readonly patientId: string | null;
  readonly displayName: string;
  readonly initials: string;
  /** null for a secretary without VIEW_PATIENT_CONTACT. */
  readonly phone: string | null;
  /** ALWAYS null for a secretary. */
  readonly motif: string | null;
}

export interface WaitingRoomCurrentConsultation {
  readonly appointmentId: string;
  readonly patient: WaitingRoomPatient;
  readonly appointmentStart: string;
  readonly startedAt: string;
}

export interface WaitingRoomQueueEntry {
  readonly checkInId: string;
  readonly appointmentId: string;
  readonly version: number;
  readonly position: number;
  readonly ticketNumber: number;
  readonly patient: WaitingRoomPatient;
  readonly appointmentStart: string;
  readonly walkIn: boolean;
  readonly followUp: boolean;
  readonly arrivedAt: string;
  readonly waitMinutes: number;
  readonly waitLevel: WaitingRoomWaitLevel;
  readonly arrivedLate: boolean;
  readonly arrivedEarly: boolean;
  readonly calledAt: string | null;
  readonly deferred: boolean;
}

export interface WaitingRoomExpectedEntry {
  readonly appointmentId: string;
  readonly version: number;
  readonly patient: WaitingRoomPatient;
  readonly appointmentStart: string;
  readonly followUp: boolean;
  readonly lateMinutes: number | null;
  readonly canMarkAbsent: boolean;
}

export interface WaitingRoomDoneEntry {
  readonly appointmentId: string;
  /** The appointment's version (contract v1.1), sent back by « Annuler » on an absence. */
  readonly version: number;
  readonly checkInId: string | null;
  readonly patient: WaitingRoomPatient;
  readonly appointmentStart: string;
  readonly outcome: WaitingRoomOutcome;
  readonly durationMinutes: number | null;
  readonly canMarkAbsent: boolean;
  readonly canUndoAbsent: boolean;
  /** Contract v1.2: a « Parti » entry of today can come back (« Revenu »). */
  readonly canReturn: boolean;
  /** Contract v1.3: reason code of a CANCELLED entry, else null. */
  readonly cancellationReason: string | null;
  readonly arrivedAt: string | null;
  readonly startedAt: string | null;
  readonly endedAt: string | null;
}

/** Contract v1.3: `GET /waiting-room/timeline`. The backend computes every figure; the browser only displays. */
export type WaitingRoomTimelineKind =
  | 'EXPECTED'
  | 'LATE_NOT_ARRIVED'
  | 'WAITING'
  | 'CALLED'
  | 'IN_CONSULTATION'
  | 'COMPLETED'
  | 'NO_SHOW'
  | 'LEFT'
  | 'CANCELLED';

export type WaitingRoomDelaySource = 'NONE' | 'ON_TIME' | 'CONSULTATIONS_LONGER' | 'PATIENTS_LATE' | 'MIXED';

export interface WaitingRoomTimelineRow {
  readonly appointmentId: string;
  /** Same object as `/today` (its `motif` is always null here). */
  readonly patient: WaitingRoomPatient;
  readonly plannedStart: string;
  readonly plannedEnd: string;
  readonly walkIn: boolean;
  readonly followUp: boolean;
  readonly kind: WaitingRoomTimelineKind;
  readonly cancellationReason: string | null;
  readonly arrivedAt: string | null;
  readonly calledAt: string | null;
  readonly startedAt: string | null;
  readonly endedAt: string | null;
  readonly leftAt: string | null;
  readonly waitMinutes: number | null;
  readonly consultationMinutes: number | null;
  /** `startedAt − plannedStart`; may be negative. */
  readonly entryDelayMinutes: number | null;
  /** Not arrived yet: `now − plannedStart`. */
  readonly lateMinutes: number | null;
}

export interface WaitingRoomTimelineStats {
  readonly averageWaitMinutes: number | null;
  readonly averageEntryDelayMinutes: number | null;
  readonly maxEntryDelay: { readonly minutes: number; readonly appointmentId: string } | null;
  readonly averageConsultationMinutes: number | null;
  readonly slotMinutes: number;
  readonly arrivedOnTimeCount: number;
  readonly arrivedCount: number;
  readonly noShowCount: number;
}

export interface WaitingRoomTimeline {
  readonly date: string;
  readonly serverTime: string;
  /** Today's working windows, extra ones included, break excluded. */
  readonly segments: readonly { readonly start: string; readonly end: string }[];
  /** Ordered by `plannedStart`. */
  readonly rows: readonly WaitingRoomTimelineRow[];
  readonly stats: WaitingRoomTimelineStats;
  readonly delaySource: WaitingRoomDelaySource;
  readonly delaySince: string | null;
}

export interface WaitingRoomKpis {
  readonly waitingCount: number;
  readonly longestWaitMinutes: number;
  readonly averageWaitMinutes: number | null;
  readonly averageWaitLevel: WaitingRoomWaitLevel;
  readonly delayMinutes: number | null;
  readonly seenCount: number;
  readonly totalCount: number;
}

export interface WaitingRoomToday {
  readonly date: string;
  readonly serverTime: string;
  readonly practiceLocation: WaitingRoomPracticeRef;
  readonly practiceLocations: readonly WaitingRoomPracticeRef[];
  readonly settings: WaitingRoomSettings;
  readonly currentConsultation: WaitingRoomCurrentConsultation | null;
  readonly queue: readonly WaitingRoomQueueEntry[];
  readonly expected: readonly WaitingRoomExpectedEntry[];
  readonly done: readonly WaitingRoomDoneEntry[];
  readonly kpis: WaitingRoomKpis;
}

export interface WaitingRoomPatientHit {
  readonly patientId: string;
  readonly displayName: string;
  readonly initials: string;
  readonly phone: string | null;
}

export interface WalkInRequest {
  readonly practiceLocationId: string;
  /** Contract v1.2: always an existing patient (a new one is created first with the doctor's patient form). */
  readonly patientId: string;
  readonly allowExtraSlot: boolean;
}

export interface WalkInCreated {
  readonly appointmentId: string;
  readonly checkInId: string;
  readonly slotStart: string;
}

/** Result of a walk-in: created, or the day is full and an extra slot is offered (409 WAITING_ROOM_DAY_FULL). */
export type WalkInOutcome =
  | { readonly kind: 'CREATED'; readonly created: WalkInCreated }
  | { readonly kind: 'DAY_FULL'; readonly extraSlotStart: string }
  /** 409 WAITING_ROOM_NO_SCHEDULE: the doctor has no weekly rule yet. */
  | { readonly kind: 'NO_SCHEDULE' }
  /** 409 WAITING_ROOM_DAY_FULL without `extraSlotStart`: nothing can be opened today. */
  | { readonly kind: 'DAY_CLOSED' };

/** Backend error codes of the contract. */
export type WaitingRoomErrorCode =
  | 'WAITING_ROOM_PRACTICE_REQUIRED'
  | 'WAITING_ROOM_NOT_FOUND'
  | 'WAITING_ROOM_STATE_CONFLICT'
  | 'WAITING_ROOM_ALREADY_CHECKED_IN'
  | 'WAITING_ROOM_DAY_FULL'
  | 'WAITING_ROOM_NO_SHOW_TOO_EARLY'
  | 'WAITING_ROOM_NOT_TODAY'
  | 'WAITING_ROOM_SETTINGS_INVALID'
  | 'WAITING_ROOM_NO_SCHEDULE';

/** Contract v1.1 limits of the settings (minutes). */
export const WAIT_WARNING_MIN = 5;
export const WAIT_WARNING_MAX = 120;
export const WAIT_ALERT_MAX = 240;

/** The realtime event name (scheduled-care channel). It carries no patient data. */
export const WAITING_ROOM_CHANGED_EVENT = 'WAITING_ROOM_CHANGED';
