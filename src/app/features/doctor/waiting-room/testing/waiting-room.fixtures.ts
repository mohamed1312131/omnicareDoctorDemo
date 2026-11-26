import type {
  WaitingRoomTimeline,
  WaitingRoomTimelineRow,
  WaitingRoomExpectedEntry,
  WaitingRoomPatient,
  WaitingRoomQueueEntry,
  WaitingRoomToday,
  WaitingRoomDoneEntry,
} from '../waiting-room.models';
import { tunisToday } from '../../calendar/calendar-time';

const MINUTE = 60_000;

/** An invented patient (no real identity). */
export function patient(name: string, overrides: Partial<WaitingRoomPatient> = {}): WaitingRoomPatient {
  const initials = name
    .split(' ')
    .map((word) => word[0]?.toLocaleUpperCase('fr-FR') ?? '')
    .join('')
    .slice(0, 2);
  return {
    patientId: `patient-${name.toLowerCase().replace(/\s+/g, '-')}`,
    displayName: name,
    initials,
    phone: '+216 20 000 000',
    motif: 'Contrôle',
    ...overrides,
  };
}

/** The instant `minutes` away from `now` (negative: in the past). */
export function minutesFrom(now: Date, minutes: number): string {
  return new Date(now.getTime() + minutes * MINUTE).toISOString();
}

export function queueEntry(now: Date, overrides: Partial<WaitingRoomQueueEntry> = {}): WaitingRoomQueueEntry {
  return {
    checkInId: 'ci-1',
    appointmentId: 'ap-1',
    version: 3,
    position: 1,
    ticketNumber: 1,
    patient: patient('Sami Demo'),
    appointmentStart: minutesFrom(now, -20),
    walkIn: false,
    followUp: false,
    arrivedAt: minutesFrom(now, -12),
    waitMinutes: 12,
    waitLevel: 'NORMAL',
    arrivedLate: false,
    arrivedEarly: false,
    calledAt: null,
    deferred: false,
    ...overrides,
  };
}

export function expectedEntry(now: Date, overrides: Partial<WaitingRoomExpectedEntry> = {}): WaitingRoomExpectedEntry {
  return {
    appointmentId: 'ap-9',
    version: 1,
    patient: patient('Rim Demo'),
    appointmentStart: minutesFrom(now, 30),
    followUp: false,
    lateMinutes: null,
    canMarkAbsent: false,
    ...overrides,
  };
}

export function doneEntry(now: Date, overrides: Partial<WaitingRoomDoneEntry> = {}): WaitingRoomDoneEntry {
  return {
    appointmentId: 'ap-20',
    version: 6,
    checkInId: 'ci-20',
    patient: patient('Nour Demo'),
    appointmentStart: minutesFrom(now, -120),
    outcome: 'COMPLETED',
    durationMinutes: 22,
    canMarkAbsent: false,
    canUndoAbsent: false,
    canReturn: false,
    cancellationReason: null,
    arrivedAt: minutesFrom(now, -140),
    startedAt: minutesFrom(now, -122),
    endedAt: minutesFrom(now, -100),
    ...overrides,
  };
}

/** A populated « today » answer in the contract shape; the times are relative to `now`. */
export function todayFixture(now: Date = new Date(), overrides: Partial<WaitingRoomToday> = {}): WaitingRoomToday {
  return {
    date: tunisToday(now),
    serverTime: now.toISOString(),
    practiceLocation: { id: 'loc-1', name: 'Cabinet principal' },
    practiceLocations: [{ id: 'loc-1', name: 'Cabinet principal' }],
    settings: { queueOrder: 'APPOINTMENT_TIME', waitWarningMinutes: 15, waitAlertMinutes: 30 },
    currentConsultation: null,
    queue: [
      queueEntry(now, { checkInId: 'ci-1', appointmentId: 'ap-1', position: 1, ticketNumber: 1 }),
      queueEntry(now, {
        checkInId: 'ci-2', appointmentId: 'ap-2', position: 2, ticketNumber: 2, patient: patient('Leila Demo'),
        appointmentStart: minutesFrom(now, -5), arrivedAt: minutesFrom(now, -18), waitMinutes: 18, waitLevel: 'WARNING',
        followUp: true, arrivedEarly: true,
      }),
      queueEntry(now, {
        checkInId: 'ci-3', appointmentId: 'ap-3', position: 3, ticketNumber: 3, patient: patient('Walid Demo'),
        appointmentStart: minutesFrom(now, -60), arrivedAt: minutesFrom(now, -34), waitMinutes: 34, waitLevel: 'ALERT',
        arrivedLate: true, walkIn: true,
      }),
    ],
    expected: [
      expectedEntry(now, { appointmentId: 'ap-9', appointmentStart: minutesFrom(now, -40), lateMinutes: 40, canMarkAbsent: true }),
      expectedEntry(now, { appointmentId: 'ap-10', patient: patient('Hela Demo'), appointmentStart: minutesFrom(now, 45) }),
    ],
    done: [
      doneEntry(now),
      doneEntry(now, { appointmentId: 'ap-21', checkInId: null, patient: patient('Omar Demo'), outcome: 'NO_SHOW', durationMinutes: null, canUndoAbsent: true }),
      doneEntry(now, { appointmentId: 'ap-22', checkInId: 'ci-22', patient: patient('Sana Demo'), outcome: 'LEFT', durationMinutes: null, canReturn: true }),
    ],
    kpis: {
      waitingCount: 3, longestWaitMinutes: 34, averageWaitMinutes: 21, averageWaitLevel: 'WARNING',
      delayMinutes: 12, seenCount: 4, totalCount: 9,
    },
    ...overrides,
  };
}

/** Start of the day: nobody arrived yet. */
export function emptyQueueFixture(now: Date = new Date()): WaitingRoomToday {
  return todayFixture(now, {
    queue: [],
    done: [],
    expected: [
      expectedEntry(now, { appointmentId: 'ap-9', appointmentStart: minutesFrom(now, 10) }),
      expectedEntry(now, { appointmentId: 'ap-10', patient: patient('Hela Demo'), appointmentStart: minutesFrom(now, 40) }),
    ],
    kpis: { waitingCount: 0, longestWaitMinutes: 0, averageWaitMinutes: null, averageWaitLevel: 'NORMAL', delayMinutes: null, seenCount: 0, totalCount: 2 },
  });
}

/** A `/timeline` row (contract v1.3). */
export function timelineRow(now: Date, overrides: Partial<WaitingRoomTimelineRow> = {}): WaitingRoomTimelineRow {
  return {
    appointmentId: 'ap-1',
    patient: patient('Sami Demo', { motif: null }),
    plannedStart: minutesFrom(now, -60),
    plannedEnd: minutesFrom(now, -30),
    walkIn: false,
    followUp: false,
    kind: 'COMPLETED',
    cancellationReason: null,
    arrivedAt: minutesFrom(now, -70),
    calledAt: minutesFrom(now, -62),
    startedAt: minutesFrom(now, -55),
    endedAt: minutesFrom(now, -37),
    leftAt: null,
    waitMinutes: 15,
    consultationMinutes: 18,
    entryDelayMinutes: 5,
    lateMinutes: null,
    ...overrides,
  };
}

/** `/timeline`: one morning segment around `now`. */
export function timelineFixture(now: Date, overrides: Partial<WaitingRoomTimeline> = {}): WaitingRoomTimeline {
  return {
    date: tunisToday(now),
    serverTime: now.toISOString(),
    segments: [{ start: minutesFrom(now, -120), end: minutesFrom(now, 150) }],
    rows: [timelineRow(now)],
    stats: {
      averageWaitMinutes: 10, averageEntryDelayMinutes: 6, maxEntryDelay: { minutes: 12, appointmentId: 'ap-1' },
      averageConsultationMinutes: 28, slotMinutes: 20, arrivedOnTimeCount: 2, arrivedCount: 4, noShowCount: 1,
    },
    delaySource: 'MIXED',
    delaySince: minutesFrom(now, -90),
    ...overrides,
  };
}
