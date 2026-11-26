import { Observable, of, throwError, delay } from 'rxjs';
import { HttpErrorResponse } from '@angular/common/http';

import { WaitingRoomApi } from './waiting-room-api';
import type {
  WaitingRoomDoneEntry,
  WaitingRoomExpectedEntry,
  WaitingRoomPatient,
  WaitingRoomPatientHit,
  WaitingRoomQueueEntry,
  WaitingRoomSettings,
  WaitingRoomTimeline,
  WaitingRoomTimelineRow,
  WaitingRoomToday,
  WaitingRoomWaitLevel,
  WalkInOutcome,
  WalkInRequest,
} from './waiting-room.models';
import { tunisToday } from '../calendar/calendar-time';

/**
 * Dev-only switch: `window.__OMNICARE_CONFIG__ = { …, waitingRoomMock: true }` (runtime config, off by
 * default and never set in a committed environment). It only exists so the screen can run before the
 * backend does; production builds never read it unless the page is also enabled by its feature flag.
 */
export function waitingRoomMockEnabled(source: typeof globalThis = globalThis): boolean {
  const candidate = Reflect.get(source, '__OMNICARE_CONFIG__') as { readonly waitingRoomMock?: unknown } | undefined;
  return candidate?.waitingRoomMock === true;
}

type MockStatus = 'CONFIRMED' | 'IN_PROGRESS' | 'COMPLETED' | 'NO_SHOW' | 'CANCELLED';

interface MockAppointment {
  id: string;
  version: number;
  patient: WaitingRoomPatient;
  start: number;
  followUp: boolean;
  walkIn: boolean;
  status: MockStatus;
  startedAt: number | null;
  noShowAt: number | null;
  cancellationReason?: string;
  checkIn: {
    id: string;
    arrivedAt: number;
    calledAt: number | null;
    deferredAt: number | null;
    left: boolean;
  } | null;
}

const MINUTE = 60_000;
const SLOT_MINUTES = 30;

function iso(value: number | null): string | null {
  return value === null ? null : new Date(value).toISOString();
}

function makePatient(name: string, overrides: Partial<WaitingRoomPatient> = {}): WaitingRoomPatient {
  const initials = name.split(' ').map((word) => word[0]?.toLocaleUpperCase('fr-FR') ?? '').join('').slice(0, 2);
  return { patientId: `patient-${name.toLowerCase().replace(/\s+/g, '-')}`, displayName: name, initials, phone: '+216 20 000 000', motif: 'Contrôle', ...overrides };
}

/**
 * In-memory stand-in for the backend: it plays the server's rules (order, waits, levels, KPIs) so the
 * screen can be exercised. The real screen never does this computation.
 */
export class WaitingRoomMockApi extends WaitingRoomApi {
  override readonly isMock = true;
  private settings: WaitingRoomSettings = { queueOrder: 'APPOINTMENT_TIME', waitWarningMinutes: 15, waitAlertMinutes: 30 };
  private readonly appointments: MockAppointment[];
  private counter = 100;

  constructor(private readonly clock: () => Date = () => new Date()) {
    super();
    const now = clock().getTime();
    const appt = (id: string, name: string, minutes: number, extra: Partial<MockAppointment> = {}): MockAppointment => ({
      id, version: 1, patient: makePatient(name), start: now + minutes * MINUTE, followUp: false, walkIn: false,
      status: 'CONFIRMED', startedAt: null, noShowAt: null, checkIn: null, ...extra,
    });
    this.appointments = [
      appt('m-1', 'Sami Demo', -50, { checkIn: { id: 'mc-1', arrivedAt: now - 30 * MINUTE, calledAt: null, deferredAt: null, left: false } }),
      appt('m-2', 'Leila Demo', -20, { followUp: true, checkIn: { id: 'mc-2', arrivedAt: now - 12 * MINUTE, calledAt: null, deferredAt: null, left: false } }),
      appt('m-3', 'Walid Demo', -75),
      appt('m-4', 'Hela Demo', 25),
      appt('m-5', 'Rim Demo', 55),
      appt('m-6', 'Nour Demo', -110, { status: 'COMPLETED', startedAt: now - 105 * MINUTE }),
      appt('m-7', 'Yasmine Demo', -95, { status: 'CANCELLED', cancellationReason: 'PATIENT_REQUESTED' }),
    ];
  }

  override today(): Observable<WaitingRoomToday> {
    return this.reply(this.snapshot());
  }
  override timeline(): Observable<WaitingRoomTimeline> {
    return this.reply(this.timelineSnapshot());
  }
  override checkIn(appointmentId: string, _practiceLocationId: string, version: number): Observable<void> {
    const a = this.find(appointmentId);
    if (a !== null && a.version !== version) return this.fail(409, 'WAITING_ROOM_STATE_CONFLICT');
    if (a === null || a.status !== 'CONFIRMED') return this.fail(409, 'WAITING_ROOM_STATE_CONFLICT');
    if (a.checkIn !== null) return this.fail(409, 'WAITING_ROOM_ALREADY_CHECKED_IN');
    a.checkIn = { id: `mc-${++this.counter}`, arrivedAt: this.now(), calledAt: null, deferredAt: null, left: false };
    return this.ok();
  }
  override undo(checkInId: string): Observable<void> {
    const a = this.byCheckIn(checkInId);
    if (a === null || a.checkIn?.calledAt !== null) return this.fail(409, 'WAITING_ROOM_STATE_CONFLICT');
    a.checkIn = null;
    return this.ok();
  }
  override call(checkInId: string): Observable<void> {
    const a = this.byCheckIn(checkInId);
    if (a?.checkIn === null || a === null) return this.fail(409, 'WAITING_ROOM_STATE_CONFLICT');
    for (const other of this.appointments) if (other.checkIn !== null) other.checkIn.calledAt = null;
    a.checkIn!.calledAt = this.now();
    return this.ok();
  }
  override uncall(checkInId: string): Observable<void> {
    const a = this.byCheckIn(checkInId);
    if (a?.checkIn === null || a === null) return this.fail(409, 'WAITING_ROOM_STATE_CONFLICT');
    a.checkIn!.calledAt = null;
    return this.ok();
  }
  override defer(checkInId: string): Observable<void> {
    const a = this.byCheckIn(checkInId);
    if (a?.checkIn === null || a === null) return this.fail(409, 'WAITING_ROOM_STATE_CONFLICT');
    a.checkIn!.deferredAt = this.now();
    a.checkIn!.calledAt = null;
    return this.ok();
  }
  override returnToQueue(checkInId: string): Observable<void> {
    const a = this.byCheckIn(checkInId);
    if (a === null || a.checkIn === null || !a.checkIn.left || a.status !== 'CONFIRMED') return this.fail(409, 'WAITING_ROOM_STATE_CONFLICT');
    a.checkIn.left = false; // deferred is untouched: the patient is back at their normal computed place
    return this.ok();
  }
  override leave(checkInId: string): Observable<void> {
    const a = this.byCheckIn(checkInId);
    if (a?.checkIn === null || a === null) return this.fail(409, 'WAITING_ROOM_STATE_CONFLICT');
    a.checkIn!.left = true;
    return this.ok();
  }
  override cancelByPatient(appointmentId: string, version: number): Observable<void> {
    const a = this.find(appointmentId);
    if (a === null || a.status !== 'CONFIRMED' || a.version !== version) return this.fail(409, 'WAITING_ROOM_STATE_CONFLICT');
    a.status = 'CANCELLED';
    a.cancellationReason = 'PATIENT_REQUESTED';
    a.version += 1;
    return this.ok();
  }
  override noShow(appointmentId: string): Observable<void> {
    const a = this.find(appointmentId);
    if (a === null || a.status !== 'CONFIRMED' || a.checkIn !== null) return this.fail(409, 'WAITING_ROOM_STATE_CONFLICT');
    if (a.start >= this.now()) return this.fail(422, 'WAITING_ROOM_NO_SHOW_TOO_EARLY');
    a.status = 'NO_SHOW';
    a.noShowAt = this.now();
    a.version += 1;
    return this.ok();
  }
  override undoNoShow(appointmentId: string, version: number): Observable<void> {
    const a = this.find(appointmentId);
    if (a === null || a.status !== 'NO_SHOW' || a.version !== version) return this.fail(409, 'WAITING_ROOM_STATE_CONFLICT');
    a.status = 'CONFIRMED';
    a.noShowAt = null;
    a.version += 1;
    return this.ok();
  }
  override searchPatients(query: string): Observable<readonly WaitingRoomPatientHit[]> {
    const needle = query.trim().toLocaleLowerCase('fr-FR');
    const hits = this.appointments
      .map((a) => a.patient)
      .filter((p) => p.displayName.toLocaleLowerCase('fr-FR').includes(needle))
      .slice(0, 10)
      .map((p): WaitingRoomPatientHit => ({ patientId: p.patientId ?? '', displayName: p.displayName, initials: p.initials, phone: p.phone }));
    return this.reply(hits);
  }
  override walkIn(request: WalkInRequest): Observable<WalkInOutcome> {
    const hasFreeSlot = this.appointments.length < 9;
    if (!hasFreeSlot && !request.allowExtraSlot) {
      return this.reply<WalkInOutcome>({ kind: 'DAY_FULL', extraSlotStart: new Date(this.now() + 15 * MINUTE).toISOString() });
    }
    const name = this.appointments.map((a) => a.patient).find((p) => p.patientId === request.patientId)?.displayName ?? 'Patient';
    const id = `m-${++this.counter}`;
    const now = this.now();
    this.appointments.push({
      id, version: 1, patient: makePatient(name, { patientId: request.patientId }),
      start: now, followUp: false, walkIn: true, status: 'CONFIRMED', startedAt: null, noShowAt: null,
      checkIn: { id: `mc-${++this.counter}`, arrivedAt: now, calledAt: null, deferredAt: null, left: false },
    });
    return this.reply<WalkInOutcome>({ kind: 'CREATED', created: { appointmentId: id, checkInId: `mc-${this.counter}`, slotStart: new Date(now).toISOString() } });
  }
  override getSettings(): Observable<WaitingRoomSettings> {
    return this.reply({ ...this.settings });
  }
  override saveSettings(settings: WaitingRoomSettings): Observable<void> {
    if (settings.waitWarningMinutes < 5 || settings.waitWarningMinutes > 120 || settings.waitAlertMinutes <= settings.waitWarningMinutes || settings.waitAlertMinutes > 240) {
      return this.fail(400, 'WAITING_ROOM_SETTINGS_INVALID');
    }
    this.settings = { ...settings };
    return this.ok();
  }

  /** Dev-only: what starting the consultation does server-side. */
  devStart(appointmentId: string): void {
    const a = this.find(appointmentId);
    if (a === null) return;
    for (const other of this.appointments) {
      if (other.status === 'IN_PROGRESS') { other.status = 'COMPLETED'; }
    }
    a.status = 'IN_PROGRESS';
    a.startedAt = this.now();
    a.version += 1;
  }

  private now(): number {
    return this.clock().getTime();
  }
  private find(id: string): MockAppointment | null {
    return this.appointments.find((a) => a.id === id) ?? null;
  }
  private byCheckIn(id: string): MockAppointment | null {
    return this.appointments.find((a) => a.checkIn?.id === id) ?? null;
  }
  private ok(): Observable<void> {
    return of(undefined).pipe(delay(120));
  }
  private reply<T>(value: T): Observable<T> {
    return of(value).pipe(delay(120));
  }
  private fail(status: number, code: string): Observable<never> {
    return throwError(() => new HttpErrorResponse({ status, error: { errorCode: code } }));
  }

  private level(minutes: number): WaitingRoomWaitLevel {
    if (minutes >= this.settings.waitAlertMinutes) return 'ALERT';
    return minutes >= this.settings.waitWarningMinutes ? 'WARNING' : 'NORMAL';
  }

  /** The server's timeline rules (v1.3), played in memory so the contract shapes can be exercised. */
  private timelineSnapshot(): WaitingRoomTimeline {
    const now = this.now();
    const diff = (a: number, b: number) => Math.round((a - b) / MINUTE);
    const rows = [...this.appointments]
      .sort((x, y) => x.start - y.start)
      .map((a): WaitingRoomTimelineRow => {
        const arrivedAt = a.checkIn?.arrivedAt ?? null;
        const startedAt = a.startedAt;
        const endedAt = a.status === 'COMPLETED' && startedAt !== null ? startedAt + 20 * MINUTE : null;
        const left = a.checkIn?.left === true;
        const kind: WaitingRoomTimelineRow['kind'] =
          a.status === 'CANCELLED' ? 'CANCELLED'
          : a.status === 'NO_SHOW' ? 'NO_SHOW'
          : a.status === 'COMPLETED' ? 'COMPLETED'
          : a.status === 'IN_PROGRESS' ? 'IN_CONSULTATION'
          : left ? 'LEFT'
          : arrivedAt !== null ? (a.checkIn?.calledAt != null ? 'CALLED' : 'WAITING')
          : a.start < now ? 'LATE_NOT_ARRIVED' : 'EXPECTED';
        const waiting = kind === 'WAITING' || kind === 'CALLED';
        return {
          appointmentId: a.id, patient: { ...a.patient, motif: null }, plannedStart: iso(a.start)!, plannedEnd: iso(a.start + SLOT_MINUTES * MINUTE)!,
          walkIn: a.walkIn, followUp: a.followUp, kind, cancellationReason: a.cancellationReason ?? null,
          arrivedAt: iso(arrivedAt), calledAt: iso(a.checkIn?.calledAt ?? null), startedAt: iso(startedAt), endedAt: iso(endedAt), leftAt: null,
          waitMinutes: arrivedAt === null ? null : diff(startedAt ?? (waiting ? now : arrivedAt), arrivedAt),
          consultationMinutes: startedAt === null ? null : diff(endedAt ?? now, startedAt),
          entryDelayMinutes: startedAt === null ? null : diff(startedAt, a.start),
          lateMinutes: kind === 'LATE_NOT_ARRIVED' ? diff(now, a.start) : null,
        };
      });
    const completed = rows.filter((r) => r.kind === 'COMPLETED');
    const avg = (values: readonly (number | null)[]) => {
      const numbers = values.filter((v): v is number => v !== null);
      return numbers.length === 0 ? null : Math.round(numbers.reduce((s, v) => s + v, 0) / numbers.length);
    };
    const delays = rows.filter((r) => r.entryDelayMinutes !== null);
    const maxDelay = delays.reduce<WaitingRoomTimelineRow | null>((best, r) => (best === null || r.entryDelayMinutes! > best.entryDelayMinutes! ? r : best), null);
    const averageEntryDelay = avg(completed.map((r) => r.entryDelayMinutes));
    const averageConsultation = avg(completed.map((r) => r.consultationMinutes));
    const arrivedLate = avg(completed.map((r) => (r.arrivedAt === null ? null : diff(Date.parse(r.arrivedAt), Date.parse(r.plannedStart)))));
    const longer = averageConsultation !== null && averageConsultation - SLOT_MINUTES >= 2;
    const late = arrivedLate !== null && arrivedLate >= 5;
    const delaySource: WaitingRoomTimeline['delaySource'] =
      completed.length === 0 ? 'NONE' : averageEntryDelay !== null && averageEntryDelay <= 2 ? 'ON_TIME'
      : longer && late ? 'MIXED' : longer ? 'CONSULTATIONS_LONGER' : late ? 'PATIENTS_LATE' : 'MIXED';
    return {
      date: tunisToday(new Date(now)), serverTime: new Date(now).toISOString(),
      segments: [{ start: iso(now - 4 * 60 * MINUTE)!, end: iso(now + 4 * 60 * MINUTE)! }],
      rows,
      stats: {
        averageWaitMinutes: avg(completed.map((r) => r.waitMinutes)), averageEntryDelayMinutes: averageEntryDelay,
        maxEntryDelay: maxDelay === null ? null : { minutes: maxDelay.entryDelayMinutes!, appointmentId: maxDelay.appointmentId },
        averageConsultationMinutes: averageConsultation, slotMinutes: SLOT_MINUTES,
        arrivedOnTimeCount: rows.filter((r) => r.arrivedAt !== null && Date.parse(r.arrivedAt) <= Date.parse(r.plannedStart)).length,
        arrivedCount: rows.filter((r) => r.arrivedAt !== null).length, noShowCount: rows.filter((r) => r.kind === 'NO_SHOW').length,
      },
      delaySource,
      delaySince: rows.find((r) => r.entryDelayMinutes !== null && r.entryDelayMinutes > 5)?.plannedStart ?? null,
    };
  }

  private snapshot(): WaitingRoomToday {
    const now = this.now();
    const active = this.appointments.filter((a) => a.status === 'CONFIRMED' && a.checkIn !== null && !a.checkIn.left);
    const byTime = (x: MockAppointment, y: MockAppointment): number => x.start - y.start || x.checkIn!.arrivedAt - y.checkIn!.arrivedAt;
    const byArrival = (x: MockAppointment, y: MockAppointment): number => x.checkIn!.arrivedAt - y.checkIn!.arrivedAt;
    const main = active.filter((a) => a.checkIn!.deferredAt === null).sort(this.settings.queueOrder === 'ARRIVAL' ? byArrival : byTime);
    const deferred = active.filter((a) => a.checkIn!.deferredAt !== null).sort((x, y) => x.checkIn!.deferredAt! - y.checkIn!.deferredAt!);
    const ordered = [...main, ...deferred];
    const calledIndex = ordered.findIndex((a) => a.checkIn!.calledAt !== null);
    if (calledIndex > 0) ordered.unshift(...ordered.splice(calledIndex, 1));
    const queue: WaitingRoomQueueEntry[] = ordered.map((a, index) => {
      const wait = Math.max(0, Math.floor((now - a.checkIn!.arrivedAt) / MINUTE));
      return {
        checkInId: a.checkIn!.id, appointmentId: a.id, version: a.version, position: index + 1, ticketNumber: index + 1,
        patient: a.patient, appointmentStart: new Date(a.start).toISOString(), walkIn: a.walkIn, followUp: a.followUp,
        arrivedAt: new Date(a.checkIn!.arrivedAt).toISOString(), waitMinutes: wait, waitLevel: this.level(wait),
        arrivedLate: a.checkIn!.arrivedAt > a.start + 5 * MINUTE, arrivedEarly: a.checkIn!.arrivedAt < a.start - 15 * MINUTE,
        calledAt: a.checkIn!.calledAt === null ? null : new Date(a.checkIn!.calledAt).toISOString(), deferred: a.checkIn!.deferredAt !== null,
      };
    });
    const expected: WaitingRoomExpectedEntry[] = this.appointments
      .filter((a) => a.status === 'CONFIRMED' && (a.checkIn === null))
      .sort((x, y) => x.start - y.start)
      .map((a) => ({
        appointmentId: a.id, version: a.version, patient: a.patient, appointmentStart: new Date(a.start).toISOString(), followUp: a.followUp,
        lateMinutes: a.start < now ? Math.floor((now - a.start) / MINUTE) : null, canMarkAbsent: a.start < now,
      }));
    const done: WaitingRoomDoneEntry[] = this.appointments
      .filter((a) => a.status === 'COMPLETED' || a.status === 'NO_SHOW' || a.status === 'CANCELLED' || (a.status === 'CONFIRMED' && a.checkIn?.left === true))
      .map((a): WaitingRoomDoneEntry => ({
        appointmentId: a.id, version: a.version, checkInId: a.checkIn?.id ?? null, patient: a.patient, appointmentStart: new Date(a.start).toISOString(),
        outcome: a.status === 'COMPLETED' ? 'COMPLETED' : a.status === 'NO_SHOW' ? 'NO_SHOW' : a.status === 'CANCELLED' ? 'CANCELLED' : 'LEFT',
        durationMinutes: a.status === 'COMPLETED' ? 20 : null, canMarkAbsent: false, canUndoAbsent: a.status === 'NO_SHOW', canReturn: a.status === 'CONFIRMED' && a.checkIn?.left === true,
        cancellationReason: a.cancellationReason ?? null,
        arrivedAt: iso(a.checkIn?.arrivedAt ?? null), startedAt: iso(a.startedAt), endedAt: a.status === 'COMPLETED' && a.startedAt !== null ? iso(a.startedAt + 20 * MINUTE) : null,
      }))
      .reverse();
    const current = this.appointments.find((a) => a.status === 'IN_PROGRESS') ?? null;
    const waits = queue.map((q) => q.waitMinutes);
    const average = waits.length === 0 ? null : Math.round(waits.reduce((s, w) => s + w, 0) / waits.length);
    const started = this.appointments.filter((a) => a.startedAt !== null).sort((x, y) => y.startedAt! - x.startedAt!)[0];
    return {
      date: tunisToday(new Date(now)),
      serverTime: new Date(now).toISOString(),
      practiceLocation: { id: 'loc-1', name: 'Cabinet principal' },
      practiceLocations: [{ id: 'loc-1', name: 'Cabinet principal' }, { id: 'loc-2', name: 'Cabinet annexe' }],
      settings: { ...this.settings },
      currentConsultation: current === null ? null : { appointmentId: current.id, patient: current.patient, appointmentStart: new Date(current.start).toISOString(), startedAt: new Date(current.startedAt!).toISOString() },
      queue, expected, done,
      kpis: {
        waitingCount: queue.length, longestWaitMinutes: Math.max(0, ...waits), averageWaitMinutes: average,
        averageWaitLevel: this.level(average ?? 0),
        delayMinutes: started === undefined ? null : Math.max(0, Math.floor((started.startedAt! - started.start) / MINUTE)),
        seenCount: this.appointments.filter((a) => a.status === 'COMPLETED').length, totalCount: this.appointments.length,
      },
    };
  }
}
