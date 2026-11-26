import { iso, MINUTE, nowMs, tunisDay, tunisInstant } from '../../core/clock';
import type { DemoDb } from '../../core/db';
import { DemoHttpError, fold, type DemoRequest, type DemoRouter } from '../../core/http';
import { freshId } from '../../core/rng';
import {
  COLLECTIONS,
  type DemoAppointment,
  type DemoConsultation,
  type DemoLocation,
  type DemoPatient,
} from '../../seed/model';
import { fullName, SLOT_MINUTES } from '../../seed/world';
import { computeFreeSlots, planDay, rulesOf } from './rules';
import { caseFor, formatPhone, initialsOf, patientOf } from './view';

const CHECK_INS = 'scheduling.checkIns';
const SETTINGS_DOC = 'scheduling.waitingRoomSettings';

interface CheckIn {
  /** Appointment id (one check-in per appointment). */
  readonly id: string;
  readonly arrivedAt: number;
  readonly calledAt: number | null;
  readonly deferredAt: number | null;
  readonly leftAt: number | null;
  readonly walkIn: boolean;
}

interface Settings {
  readonly queueOrder: 'APPOINTMENT_TIME' | 'ARRIVAL';
  readonly waitWarningMinutes: number;
  readonly waitAlertMinutes: number;
}

const checkInId = (appointmentId: string): string => `ci-${appointmentId}`;
const appointmentIdOf = (id: string): string => id.replace(/^ci-/, '');

function error(status: number, code: string): DemoHttpError {
  return new DemoHttpError(status, code, 'La salle d’attente a changé.');
}

const stateConflict = (): DemoHttpError => error(409, 'WAITING_ROOM_STATE_CONFLICT');

export function settingsOf(db: DemoDb): Settings {
  return db.doc<Settings>(SETTINGS_DOC, () => ({ queueOrder: 'APPOINTMENT_TIME', waitWarningMinutes: 15, waitAlertMinutes: 30 }));
}

/** Seeds the patients who already arrived for today's next appointments. */
export function seedCheckIns(db: DemoDb): void {
  const today = tunisDay();
  for (const appointment of db.all<DemoAppointment>(COLLECTIONS.appointments)) {
    if (appointment.arrivedAt === null || tunisDay(Date.parse(appointment.start)) !== today) continue;
    if (appointment.status !== 'CONFIRMED' && appointment.status !== 'IN_PROGRESS') continue;
    db.put(CHECK_INS, {
      id: appointment.id,
      arrivedAt: Date.parse(appointment.arrivedAt),
      calledAt: null,
      deferredAt: null,
      leftAt: null,
      walkIn: false,
    } satisfies CheckIn);
  }
}

/* --------------------------------------------------------------------------- views */

function patientView(db: DemoDb, appointment: DemoAppointment, withMotif = true) {
  const patient = patientOf(db, appointment.patientId);
  return {
    patientId: patient.id,
    displayName: fullName(patient),
    initials: initialsOf(patient),
    phone: formatPhone(patient.phone),
    motif: withMotif ? appointment.reason : null,
  };
}

function todaysAppointments(db: DemoDb, locationId: string): DemoAppointment[] {
  const today = tunisDay();
  return db
    .all<DemoAppointment>(COLLECTIONS.appointments)
    .filter((a) => a.locationId === locationId && a.status !== 'PROPOSED' && tunisDay(Date.parse(a.start)) === today)
    .sort((a, b) => a.start.localeCompare(b.start));
}

function level(settings: Settings, minutes: number): 'NORMAL' | 'WARNING' | 'ALERT' {
  if (minutes >= settings.waitAlertMinutes) return 'ALERT';
  return minutes >= settings.waitWarningMinutes ? 'WARNING' : 'NORMAL';
}

function consultationOf(db: DemoDb, appointment: DemoAppointment): DemoConsultation | null {
  return appointment.consultationId === null ? null : (db.find<DemoConsultation>(COLLECTIONS.consultations, appointment.consultationId) ?? null);
}

function practiceOf(db: DemoDb, requested: string | null): DemoLocation {
  const locations = db.all<DemoLocation>(COLLECTIONS.locations).filter((l) => l.active);
  const found = locations.find((l) => l.id === requested) ?? locations.find((l) => l.primary) ?? locations[0];
  if (found === undefined) throw error(400, 'WAITING_ROOM_PRACTICE_REQUIRED');
  return found;
}

export function waitingToday(db: DemoDb, requestedLocation: string | null) {
  const now = nowMs();
  const practice = practiceOf(db, requestedLocation);
  const settings = settingsOf(db);
  const appointments = todaysAppointments(db, practice.id);
  const checkIns = new Map(db.all<CheckIn>(CHECK_INS).map((c) => [c.id, c]));

  const active = appointments.filter((a) => a.status === 'CONFIRMED' && checkIns.has(a.id) && checkIns.get(a.id)!.leftAt === null);
  const startOf = (a: DemoAppointment): number => Date.parse(a.start);
  const byTime = (x: DemoAppointment, y: DemoAppointment): number => startOf(x) - startOf(y) || checkIns.get(x.id)!.arrivedAt - checkIns.get(y.id)!.arrivedAt;
  const byArrival = (x: DemoAppointment, y: DemoAppointment): number => checkIns.get(x.id)!.arrivedAt - checkIns.get(y.id)!.arrivedAt;
  const main = active.filter((a) => checkIns.get(a.id)!.deferredAt === null).sort(settings.queueOrder === 'ARRIVAL' ? byArrival : byTime);
  const deferred = active.filter((a) => checkIns.get(a.id)!.deferredAt !== null).sort((x, y) => checkIns.get(x.id)!.deferredAt! - checkIns.get(y.id)!.deferredAt!);
  const ordered = [...main, ...deferred];
  const calledIndex = ordered.findIndex((a) => checkIns.get(a.id)!.calledAt !== null);
  if (calledIndex > 0) ordered.unshift(...ordered.splice(calledIndex, 1));

  const queue = ordered.map((a, index) => {
    const c = checkIns.get(a.id)!;
    const wait = Math.max(0, Math.floor((now - c.arrivedAt) / MINUTE));
    return {
      checkInId: checkInId(a.id),
      appointmentId: a.id,
      version: a.version,
      position: index + 1,
      ticketNumber: index + 1,
      patient: patientView(db, a),
      appointmentStart: a.start,
      walkIn: c.walkIn,
      followUp: a.followUp,
      arrivedAt: iso(c.arrivedAt),
      waitMinutes: wait,
      waitLevel: level(settings, wait),
      arrivedLate: c.arrivedAt > startOf(a) + 5 * MINUTE,
      arrivedEarly: c.arrivedAt < startOf(a) - 15 * MINUTE,
      calledAt: c.calledAt === null ? null : iso(c.calledAt),
      deferred: c.deferredAt !== null,
    };
  });

  const expected = appointments
    .filter((a) => a.status === 'CONFIRMED' && !checkIns.has(a.id))
    .map((a) => ({
      appointmentId: a.id,
      version: a.version,
      patient: patientView(db, a),
      appointmentStart: a.start,
      followUp: a.followUp,
      lateMinutes: startOf(a) < now ? Math.floor((now - startOf(a)) / MINUTE) : null,
      canMarkAbsent: startOf(a) < now,
    }));

  const done = appointments
    .filter((a) => ['COMPLETED', 'NO_SHOW', 'CANCELLED'].includes(a.status) || (a.status === 'CONFIRMED' && checkIns.get(a.id)?.leftAt != null))
    .map((a) => {
      const consultation = consultationOf(db, a);
      const c = checkIns.get(a.id) ?? null;
      const completed = a.status === 'COMPLETED';
      const left = a.status === 'CONFIRMED';
      const startedAt = consultation?.startedAt ?? null;
      const endedAt = consultation?.completedAt ?? null;
      return {
        appointmentId: a.id,
        version: a.version,
        checkInId: c === null ? null : checkInId(a.id),
        patient: patientView(db, a),
        appointmentStart: a.start,
        outcome: completed ? 'COMPLETED' : a.status === 'NO_SHOW' ? 'NO_SHOW' : a.status === 'CANCELLED' ? 'CANCELLED' : 'LEFT',
        durationMinutes: completed ? (startedAt !== null && endedAt !== null ? Math.max(1, Math.round((Date.parse(endedAt) - Date.parse(startedAt)) / MINUTE)) : SLOT_MINUTES) : null,
        canMarkAbsent: false,
        canUndoAbsent: a.status === 'NO_SHOW',
        canReturn: left,
        cancellationReason: a.status === 'CANCELLED' ? (a.cancellation?.reasonCode ?? null) : null,
        arrivedAt: a.arrivedAt ?? (c === null ? null : iso(c.arrivedAt)),
        startedAt,
        endedAt: completed ? endedAt : null,
      };
    })
    .reverse();

  const current = appointments.find((a) => a.status === 'IN_PROGRESS') ?? null;
  const currentConsultation =
    current === null
      ? null
      : {
          appointmentId: current.id,
          patient: patientView(db, current),
          appointmentStart: current.start,
          startedAt: consultationOf(db, current)?.startedAt ?? current.updatedAt,
        };

  const waits = queue.map((q) => q.waitMinutes);
  const average = waits.length === 0 ? null : Math.round(waits.reduce((s, w) => s + w, 0) / waits.length);
  const started = appointments
    .map((a) => ({ a, c: consultationOf(db, a) }))
    .filter((x) => x.c !== null)
    .sort((x, y) => Date.parse(y.c!.startedAt) - Date.parse(x.c!.startedAt))[0];
  const delay = started === undefined ? null : Math.max(0, Math.floor((Date.parse(started.c!.startedAt) - Date.parse(started.a.start)) / MINUTE));

  return {
    date: tunisDay(now),
    serverTime: iso(now),
    practiceLocation: { id: practice.id, name: practice.name },
    practiceLocations: db
      .all<DemoLocation>(COLLECTIONS.locations)
      .filter((l) => l.active)
      .map((l) => ({ id: l.id, name: l.name })),
    settings: { ...settings },
    currentConsultation,
    queue,
    expected,
    done,
    kpis: {
      waitingCount: queue.length,
      longestWaitMinutes: Math.max(0, ...waits),
      averageWaitMinutes: average,
      averageWaitLevel: level(settings, average ?? 0),
      delayMinutes: delay,
      seenCount: appointments.filter((a) => a.status === 'COMPLETED').length,
      totalCount: appointments.filter((a) => a.status !== 'CANCELLED').length,
    },
  };
}

export function waitingTimeline(db: DemoDb, requestedLocation: string | null) {
  const now = nowMs();
  const practice = practiceOf(db, requestedLocation);
  const appointments = todaysAppointments(db, practice.id);
  const checkIns = new Map(db.all<CheckIn>(CHECK_INS).map((c) => [c.id, c]));
  const diff = (a: number, b: number): number => Math.round((a - b) / MINUTE);
  const today = tunisDay(now);

  const rows = appointments.map((a) => {
    const c = checkIns.get(a.id) ?? null;
    const consultation = consultationOf(db, a);
    const start = Date.parse(a.start);
    const arrivedAt = c === null ? (a.arrivedAt === null ? null : Date.parse(a.arrivedAt)) : c.arrivedAt;
    const startedAt = consultation === null ? (a.status === 'IN_PROGRESS' ? Date.parse(a.updatedAt) : null) : Date.parse(consultation.startedAt);
    const endedAt = consultation?.completedAt == null ? null : Date.parse(consultation.completedAt);
    const left = c?.leftAt != null;
    const kind =
      a.status === 'CANCELLED' ? 'CANCELLED'
      : a.status === 'NO_SHOW' ? 'NO_SHOW'
      : a.status === 'COMPLETED' ? 'COMPLETED'
      : a.status === 'IN_PROGRESS' ? 'IN_CONSULTATION'
      : left ? 'LEFT'
      : c !== null ? (c.calledAt !== null ? 'CALLED' : 'WAITING')
      : start < now ? 'LATE_NOT_ARRIVED'
      : 'EXPECTED';
    const waiting = kind === 'WAITING' || kind === 'CALLED';
    return {
      appointmentId: a.id,
      patient: patientView(db, a, false),
      plannedStart: a.start,
      plannedEnd: a.end,
      walkIn: c?.walkIn === true,
      followUp: a.followUp,
      kind,
      cancellationReason: a.status === 'CANCELLED' ? (a.cancellation?.reasonCode ?? null) : null,
      arrivedAt: arrivedAt === null ? null : iso(arrivedAt),
      calledAt: c?.calledAt == null ? null : iso(c.calledAt),
      startedAt: startedAt === null ? null : iso(startedAt),
      endedAt: endedAt === null ? null : iso(endedAt),
      leftAt: c?.leftAt == null ? null : iso(c.leftAt),
      waitMinutes: arrivedAt === null ? null : Math.max(0, diff(startedAt ?? (waiting ? now : arrivedAt), arrivedAt)),
      consultationMinutes: startedAt === null ? null : Math.max(0, diff(endedAt ?? now, startedAt)),
      entryDelayMinutes: startedAt === null ? null : diff(startedAt, start),
      lateMinutes: kind === 'LATE_NOT_ARRIVED' ? diff(now, start) : null,
    };
  });

  const completed = rows.filter((r) => r.kind === 'COMPLETED');
  const avg = (values: readonly (number | null)[]): number | null => {
    const numbers = values.filter((v): v is number => v !== null);
    return numbers.length === 0 ? null : Math.round(numbers.reduce((s, v) => s + v, 0) / numbers.length);
  };
  const delays = rows.filter((r) => r.entryDelayMinutes !== null);
  const maxDelay = delays.reduce<(typeof rows)[number] | null>((best, r) => (best === null || r.entryDelayMinutes! > best.entryDelayMinutes! ? r : best), null);
  const averageEntryDelay = avg(completed.map((r) => r.entryDelayMinutes));
  const averageConsultation = avg(completed.map((r) => r.consultationMinutes));
  const arrivedLate = avg(completed.map((r) => (r.arrivedAt === null ? null : diff(Date.parse(r.arrivedAt), Date.parse(r.plannedStart)))));
  const longer = averageConsultation !== null && averageConsultation - SLOT_MINUTES >= 2;
  const late = arrivedLate !== null && arrivedLate >= 5;
  const delaySource =
    completed.length === 0 ? 'NONE'
    : averageEntryDelay !== null && averageEntryDelay <= 2 ? 'ON_TIME'
    : longer && late ? 'MIXED'
    : longer ? 'CONSULTATIONS_LONGER'
    : late ? 'PATIENTS_LATE'
    : 'MIXED';

  const plan = planDay(db, today, today);
  const windows = [...plan.segments, ...plan.extra].filter((w) => plan.slots.some((s) => s.locationId === practice.id && s.startMin >= w.start && s.startMin < w.end));
  return {
    date: today,
    serverTime: iso(now),
    segments: windows.map((w) => ({ start: iso(tunisInstant(today, w.start)), end: iso(tunisInstant(today, w.end)) })),
    rows,
    stats: {
      averageWaitMinutes: avg(completed.map((r) => r.waitMinutes)),
      averageEntryDelayMinutes: averageEntryDelay,
      maxEntryDelay: maxDelay === null ? null : { minutes: maxDelay.entryDelayMinutes!, appointmentId: maxDelay.appointmentId },
      averageConsultationMinutes: averageConsultation,
      slotMinutes: SLOT_MINUTES,
      arrivedOnTimeCount: rows.filter((r) => r.arrivedAt !== null && Date.parse(r.arrivedAt) <= Date.parse(r.plannedStart)).length,
      arrivedCount: rows.filter((r) => r.arrivedAt !== null).length,
      noShowCount: rows.filter((r) => r.kind === 'NO_SHOW').length,
    },
    delaySource,
    delaySince: rows.find((r) => r.entryDelayMinutes !== null && r.entryDelayMinutes > 5)?.plannedStart ?? null,
  };
}

/* ------------------------------------------------------------------------ commands */

function bodyOf(request: DemoRequest): Record<string, unknown> {
  return (request.body ?? {}) as Record<string, unknown>;
}

function appointmentFor(db: DemoDb, id: string): DemoAppointment {
  const found = db.find<DemoAppointment>(COLLECTIONS.appointments, id);
  if (found === undefined) throw error(404, 'WAITING_ROOM_NOT_FOUND');
  return found;
}

function checkInFor(db: DemoDb, id: string): { checkIn: CheckIn; appointment: DemoAppointment } {
  const appointmentId = appointmentIdOf(id);
  const checkIn = db.find<CheckIn>(CHECK_INS, appointmentId);
  const appointment = db.find<DemoAppointment>(COLLECTIONS.appointments, appointmentId);
  if (checkIn === undefined || appointment === undefined) throw stateConflict();
  return { checkIn, appointment };
}

function patchCheckIn(db: DemoDb, checkIn: CheckIn, change: Partial<CheckIn>): void {
  db.put(CHECK_INS, { ...checkIn, ...change });
}

export function registerWaitingRoom(router: DemoRouter, db: DemoDb): void {
  router.get('/waiting-room/today', (r) => waitingToday(db, r.query.get('practiceLocationId')));
  router.get('/waiting-room/timeline', (r) => waitingTimeline(db, r.query.get('practiceLocationId')));

  router.post('/waiting-room/appointments/:id/check-in', (r) => {
    const appointment = appointmentFor(db, r.params['id']!);
    const version = bodyOf(r)['version'];
    if (appointment.status !== 'CONFIRMED' || (typeof version === 'number' && version !== appointment.version)) throw stateConflict();
    if (db.find<CheckIn>(CHECK_INS, appointment.id) !== undefined) throw error(409, 'WAITING_ROOM_ALREADY_CHECKED_IN');
    const now = nowMs();
    db.put(CHECK_INS, { id: appointment.id, arrivedAt: now, calledAt: null, deferredAt: null, leftAt: null, walkIn: false } satisfies CheckIn);
    db.put(COLLECTIONS.appointments, { ...appointment, arrivedAt: iso(now) });
    return undefined;
  });

  router.post('/waiting-room/check-ins/:id/undo', (r) => {
    const { checkIn, appointment } = checkInFor(db, r.params['id']!);
    if (checkIn.calledAt !== null || appointment.status !== 'CONFIRMED') throw stateConflict();
    db.remove(CHECK_INS, checkIn.id);
    db.put(COLLECTIONS.appointments, { ...appointment, arrivedAt: null });
    return undefined;
  });

  router.post('/waiting-room/check-ins/:id/call', (r) => {
    const { checkIn } = checkInFor(db, r.params['id']!);
    for (const other of db.all<CheckIn>(CHECK_INS)) if (other.calledAt !== null) patchCheckIn(db, other, { calledAt: null });
    patchCheckIn(db, db.require<CheckIn>(CHECK_INS, checkIn.id), { calledAt: nowMs() });
    return undefined;
  });

  router.post('/waiting-room/check-ins/:id/uncall', (r) => {
    const { checkIn } = checkInFor(db, r.params['id']!);
    patchCheckIn(db, checkIn, { calledAt: null });
    return undefined;
  });

  router.post('/waiting-room/check-ins/:id/defer', (r) => {
    const { checkIn } = checkInFor(db, r.params['id']!);
    patchCheckIn(db, checkIn, { deferredAt: nowMs(), calledAt: null });
    return undefined;
  });

  router.post('/waiting-room/check-ins/:id/leave', (r) => {
    const { checkIn } = checkInFor(db, r.params['id']!);
    patchCheckIn(db, checkIn, { leftAt: nowMs(), calledAt: null });
    return undefined;
  });

  router.post('/waiting-room/check-ins/:id/return', (r) => {
    const { checkIn, appointment } = checkInFor(db, r.params['id']!);
    if (checkIn.leftAt === null || appointment.status !== 'CONFIRMED') throw stateConflict();
    patchCheckIn(db, checkIn, { leftAt: null });
    return undefined;
  });

  router.post('/waiting-room/appointments/:id/no-show', (r) => {
    const appointment = appointmentFor(db, r.params['id']!);
    const version = bodyOf(r)['version'];
    if (appointment.status !== 'CONFIRMED' || db.find(CHECK_INS, appointment.id) !== undefined) throw stateConflict();
    if (typeof version === 'number' && version !== appointment.version) throw stateConflict();
    if (Date.parse(appointment.start) >= nowMs()) throw error(422, 'WAITING_ROOM_NO_SHOW_TOO_EARLY');
    db.put(COLLECTIONS.appointments, { ...appointment, status: 'NO_SHOW', version: appointment.version + 1, updatedAt: iso(nowMs()) });
    return undefined;
  });

  router.post('/waiting-room/appointments/:id/no-show/undo', (r) => {
    const appointment = appointmentFor(db, r.params['id']!);
    const version = bodyOf(r)['version'];
    if (appointment.status !== 'NO_SHOW' || (typeof version === 'number' && version !== appointment.version)) throw stateConflict();
    db.put(COLLECTIONS.appointments, { ...appointment, status: 'CONFIRMED', version: appointment.version + 1, updatedAt: iso(nowMs()) });
    return undefined;
  });

  router.get('/waiting-room/patients', (r) => {
    const needle = fold(r.query.get('query')?.trim());
    if (needle.length < 2) return [];
    return db
      .all<DemoPatient>(COLLECTIONS.patients)
      .filter((p) => fold(fullName(p)).includes(needle) || fold(`${p.lastName} ${p.firstName}`).includes(needle))
      .slice(0, 10)
      .map((p) => ({ patientId: p.id, displayName: fullName(p), initials: initialsOf(p), phone: formatPhone(p.phone) }));
  });

  router.post('/waiting-room/walk-ins', (r) => {
    const body = bodyOf(r);
    const patient = db.require<DemoPatient>(COLLECTIONS.patients, String(body['patientId'] ?? ''), 'Patient introuvable.');
    const practice = practiceOf(db, typeof body['practiceLocationId'] === 'string' ? body['practiceLocationId'] : null);
    const now = nowMs();
    const today = tunisDay(now);
    const endOfDay = tunisInstant(today, 24 * 60 - 1);
    const free = computeFreeSlots(db, practice.id, now - 60 * MINUTE, endOfDay, { includeStarted: true });
    const slot = free[0];
    let start: number;
    let end: number;
    if (slot !== undefined) {
      start = Date.parse(slot.start);
      end = Date.parse(slot.end);
    } else {
      const plan = planDay(db, today, today);
      if (plan.rule === null && plan.extra.length === 0 && rulesOf(db).every((rule) => !rule.active)) throw error(409, 'WAITING_ROOM_NO_SCHEDULE');
      const extraStart = Math.ceil((now + 5 * MINUTE) / (5 * MINUTE)) * 5 * MINUTE;
      if (body['allowExtraSlot'] !== true) {
        throw new DemoHttpError(409, 'WAITING_ROOM_DAY_FULL', 'La journée est complète.', { extraSlotStart: iso(extraStart) });
      }
      start = extraStart;
      end = extraStart + SLOT_MINUTES * MINUTE;
    }
    if (db.all<DemoAppointment>(COLLECTIONS.appointments).some((a) => a.patientId === patient.id && a.status === 'CONFIRMED' && tunisDay(Date.parse(a.start)) === today && db.find(CHECK_INS, a.id) !== undefined)) {
      throw error(409, 'WAITING_ROOM_ALREADY_CHECKED_IN');
    }
    const clinicalCase = caseFor(patient, null);
    const id = freshId();
    const appointment: DemoAppointment = {
      id,
      version: 1,
      patientId: patient.id,
      locationId: practice.id,
      start: iso(start),
      end: iso(end),
      durationMinutes: Math.round((end - start) / MINUTE),
      status: 'CONFIRMED',
      reason: 'Consultation sans rendez-vous',
      origin: 'DOCTOR',
      sourceBookingRequestId: null,
      followUp: false,
      priceTnd: practice.consultationPriceTnd,
      createdAt: iso(now),
      confirmedAt: iso(now),
      updatedAt: iso(now),
      cancellation: null,
      arrivedAt: iso(now),
      consultationId: null,
      caseId: clinicalCase.id,
    };
    db.put(COLLECTIONS.appointments, appointment);
    db.put(CHECK_INS, { id, arrivedAt: now, calledAt: null, deferredAt: null, leftAt: null, walkIn: true } satisfies CheckIn);
    return { appointmentId: id, checkInId: checkInId(id), slotStart: iso(start) };
  });

  router.get('/waiting-room/settings', () => ({ ...settingsOf(db) }));
  router.put('/waiting-room/settings', (r) => {
    const body = bodyOf(r);
    const warning = Number(body['waitWarningMinutes']);
    const alert = Number(body['waitAlertMinutes']);
    const order = body['queueOrder'];
    if (!Number.isInteger(warning) || !Number.isInteger(alert) || warning < 5 || warning > 120 || alert <= warning || alert > 240 || (order !== 'APPOINTMENT_TIME' && order !== 'ARRIVAL')) {
      throw new DemoHttpError(400, 'WAITING_ROOM_SETTINGS_INVALID', 'Paramètres de salle d’attente invalides.');
    }
    db.setDoc<Settings>(SETTINGS_DOC, { queueOrder: order, waitWarningMinutes: warning, waitAlertMinutes: alert });
    return undefined;
  });
}

