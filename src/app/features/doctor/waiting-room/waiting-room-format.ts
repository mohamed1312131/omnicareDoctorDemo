import { formatTunisTime, tunisFormatter, tunisInstant } from '../calendar/calendar-time';
import type { WaitingRoomDelaySource, WaitingRoomDoneEntry, WaitingRoomTimelineRow, WaitingRoomWaitLevel } from './waiting-room.models';

/** Text shown instead of a hidden detail in « Mode discret ». A function, not a constant: see the report (bundler). */
export function discreetMask(): string {
  return 'Masqué (mode discret)';
}

/** « HH:mm » in Africa/Tunis for an ISO instant; « — » for a missing or invalid one. */
export function timeOf(iso: string | null | undefined): string {
  if (iso == null) return '—';
  const date = new Date(iso);
  return Number.isNaN(date.getTime()) ? '—' : formatTunisTime(date);
}

const DAY_LABEL = tunisFormatter({ weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });

/** « vendredi 14 novembre 2026 » for a Tunis day key `YYYY-MM-DD`. */
export function dayLabelOf(dayKey: string): string {
  const noon = tunisInstant(dayKey, '12:00');
  return noon === null ? dayKey : DAY_LABEL.format(noon);
}

/** « 12 min », or « 1 h 05 » from 60 minutes. The number comes from the backend. */
export function minutesLabel(minutes: number | null | undefined): string {
  if (minutes == null) return '—';
  if (minutes < 60) return `${minutes} min`;
  const rest = minutes % 60;
  return `${Math.floor(minutes / 60)} h${rest === 0 ? '' : ` ${String(rest).padStart(2, '0')}`}`;
}

export function levelLabel(level: WaitingRoomWaitLevel): string {
  switch (level) {
    case 'ALERT':
      return 'Attente trop longue';
    case 'WARNING':
      return 'Attente à surveiller';
    default:
      return 'Attente normale';
  }
}

/** Mode discret: every digit hidden except the last two (« +••• •• ••• •56 »). Separators are kept. */
export function maskPhone(phone: string): string {
  let digitsToKeep = 2;
  const out: string[] = [];
  for (const char of [...phone].reverse()) {
    if (/\d/.test(char)) {
      out.push(digitsToKeep > 0 ? char : '•');
      digitsToKeep -= 1;
    } else {
      out.push(char);
    }
  }
  return out.reverse().join('');
}

/** Digits only, for a `tel:` link. */
export function telHref(phone: string): string {
  return `tel:${phone.replace(/[^\d+]/g, '')}`;
}

/** French label of a cancellation reason code (contract v1.3 `cancellationReason`). */
export function cancellationReasonLabel(code: string): string {
  switch (code) {
    case 'PATIENT_REQUESTED':
      return 'demande du patient';
    case 'DOCTOR_UNAVAILABLE':
      return 'médecin indisponible';
    case 'CABINET_UNAVAILABLE':
      return 'cabinet indisponible';
    case 'SCHEDULE_CONFLICT':
      return 'conflit d’horaire';
    default:
      return 'annulé';
  }
}


function signed(minutes: number): string {
  return minutes > 0 ? `+${minutes}` : minutes < 0 ? `−${Math.abs(minutes)}` : '0';
}

/** The note at the right of a « Frise du jour » row (the figures come from the backend). */
export function timelineNote(row: WaitingRoomTimelineRow): string {
  switch (row.kind) {
    case 'COMPLETED': {
      const parts = [
        row.waitMinutes === null ? null : `attente ${row.waitMinutes} min`,
        row.consultationMinutes === null ? null : `${row.consultationMinutes} min`,
        row.entryDelayMinutes === null ? null : row.entryDelayMinutes === 0 ? 'entré à l’heure' : `entré ${signed(row.entryDelayMinutes)} min`,
      ];
      return parts.filter((part) => part !== null).join(' · ');
    }
    case 'NO_SHOW':
      return 'absent';
    case 'EXPECTED':
      return 'prévu';
    case 'CANCELLED':
      return row.cancellationReason === 'PATIENT_REQUESTED' || row.cancellationReason === null
        ? 'annulé par le patient'
        : `annulé · ${cancellationReasonLabel(row.cancellationReason)}`;
    case 'CALLED':
      return row.waitMinutes === null ? 'appelé' : `appelé · attend depuis ${row.waitMinutes} min`;
    case 'WAITING':
      return row.waitMinutes === null ? 'en salle' : `en salle · attend depuis ${row.waitMinutes} min`;
    case 'IN_CONSULTATION':
      return row.consultationMinutes === null ? 'en consultation' : `en consultation · ${row.consultationMinutes} min`;
    case 'LATE_NOT_ARRIVED':
      return row.lateMinutes === null ? 'pas encore arrivé' : `pas encore arrivé · +${row.lateMinutes} min`;
    case 'LEFT':
      return 'parti sans consultation';
    default:
      return '';
  }
}

/** State of a timeline row in French (popup of « Frise du jour »). */
export function timelineKindLabel(kind: WaitingRoomTimelineRow['kind']): string {
  switch (kind) {
    case 'EXPECTED':
      return 'Prévu';
    case 'LATE_NOT_ARRIVED':
      return 'Pas encore arrivé';
    case 'WAITING':
      return 'En salle d’attente';
    case 'CALLED':
      return 'Appelé';
    case 'IN_CONSULTATION':
      return 'En consultation';
    case 'COMPLETED':
      return 'Terminé';
    case 'NO_SHOW':
      return 'Absent';
    case 'LEFT':
      return 'Parti sans consultation';
    default:
      return 'Annulé';
  }
}

/** « D'où vient le retard ? » (null for NONE: the banner is hidden). */
export function delaySentence(source: WaitingRoomDelaySource): string | null {
  switch (source) {
    case 'ON_TIME':
      return 'Le cabinet est à l’heure.';
    case 'CONSULTATIONS_LONGER':
      return 'Les consultations durent plus longtemps que prévu.';
    case 'PATIENTS_LATE':
      return 'Des patients arrivent en retard.';
    case 'MIXED':
      return 'Les consultations durent plus longtemps que prévu et des patients arrivent en retard.';
    default:
      return null;
  }
}

/** Chip of a « done » entry: Terminé · Absent · Annulé (with its reason) · Parti. */
export function doneOutcomeLabel(entry: Pick<WaitingRoomDoneEntry, 'outcome' | 'cancellationReason'>): string {
  switch (entry.outcome) {
    case 'COMPLETED':
      return 'Terminé';
    case 'NO_SHOW':
      return 'Absent';
    case 'CANCELLED':
      return entry.cancellationReason === null ? 'Annulé' : `Annulé · ${cancellationReasonLabel(entry.cancellationReason)}`;
    default:
      return 'Parti';
  }
}
