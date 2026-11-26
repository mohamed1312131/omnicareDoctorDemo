import { APPOINTMENT_STATUS_TONES } from './status-tones';
import { OcTone, toneColors } from './tone';

/**
 * The single appointment-status presentation mapping for the doctor workspace.
 * Calendar, home, lists and drawers must use this; do not map statuses locally.
 * Labels and colour roles come from `status-tones.ts` (ADR-014).
 */
export type AppointmentStatusKey =
  | 'PENDING'
  | 'PROPOSED'
  | 'CONFIRMED'
  | 'IN_PROGRESS'
  | 'COMPLETED'
  | 'CANCELLED'
  | 'NO_SHOW';

/** ADR-014 colour role of an appointment status. */
export type AppointmentStatusTone = OcTone;

export interface AppointmentStatusPresentation {
  readonly key: AppointmentStatusKey;
  readonly label: string;
  readonly tone: AppointmentStatusTone;
  /** Accent (dot, fill) colour token: the tone's strong colour. */
  readonly color: string;
  /** Light tint for card/tag backgrounds. */
  readonly tint: string;
  /** AA text colour on the tint. */
  readonly text: string;
  /** Border: hairline for neutral (outlined), transparent otherwise. */
  readonly line: string;
  /** Rendered muted (e.g. calendar card) */
  readonly muted: boolean;
  /** Patient name struck through (calendar). */
  readonly struck: boolean;
}

const MUTED: ReadonlySet<AppointmentStatusKey> = new Set(['COMPLETED', 'CANCELLED']);

function presentation(key: AppointmentStatusKey): AppointmentStatusPresentation {
  const { label, tone, struck } = APPOINTMENT_STATUS_TONES[key];
  const colors = toneColors(tone);
  return {
    key,
    label,
    tone,
    color: colors.strong,
    tint: colors.tint,
    text: colors.text,
    line: colors.line,
    muted: MUTED.has(key),
    struck,
  };
}

export const APPOINTMENT_STATUS: Readonly<Record<AppointmentStatusKey, AppointmentStatusPresentation>> = {
  PENDING: presentation('PENDING'),
  PROPOSED: presentation('PROPOSED'),
  CONFIRMED: presentation('CONFIRMED'),
  IN_PROGRESS: presentation('IN_PROGRESS'),
  COMPLETED: presentation('COMPLETED'),
  CANCELLED: presentation('CANCELLED'),
  NO_SHOW: presentation('NO_SHOW'),
};

const BOOKING_REQUEST_PENDING = new Set([
  'PENDING',
  'PENDING_DOCTOR',
  'PENDING_PATIENT_TIME_CONFIRMATION',
]);

/** Normalises any appointment or pending booking-request status to the shared key. */
export function appointmentStatusKey(status: string | null | undefined): AppointmentStatusKey | null {
  if (!status) return null;
  if (BOOKING_REQUEST_PENDING.has(status)) return 'PENDING';
  return status in APPOINTMENT_STATUS ? (status as AppointmentStatusKey) : null;
}

export function appointmentStatusPresentation(
  status: string | null | undefined,
): AppointmentStatusPresentation | null {
  const key = appointmentStatusKey(status);
  return key === null ? null : APPOINTMENT_STATUS[key];
}

/** French label; falls back to « Statut inconnu » (never the raw backend code). */
export function appointmentStatusLabel(status: string | null | undefined): string {
  return appointmentStatusPresentation(status)?.label ?? 'Statut inconnu';
}
