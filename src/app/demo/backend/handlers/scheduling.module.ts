import { addDays, DAY, HOUR, hm, iso, MINUTE, nowMs, parseInstant, tunisDay, tunisInstant } from '../core/clock';
import type { DemoDb } from '../core/db';
import { badRequest, conflict, notFound, type DemoRequest, type DemoRouter } from '../core/http';
import type { DemoModule, DemoSeedContext } from '../core/module';
import { freshId } from '../core/rng';
import {
  COLLECTIONS,
  DOCTOR_ID,
  type DemoAppointment,
  type DemoBookingRequest,
  type DemoLocation,
  type DemoPatient,
} from '../seed/model';
import { fullName } from '../seed/world';
import {
  AvailabilityException,
  AvailabilityRule,
  DAY_NAMES,
  EXCEPTIONS,
  RULES_DOC,
  computeFreeSlots,
  exceptionsOf,
  heldIntervals,
  overlapsHeld,
  planDay,
  rulesOf,
  shortTime,
} from './scheduling/rules';
import { calendarSummary, daySlots } from './scheduling/summary';
import {
  TIMEZONE,
  activeSlotOf,
  appointmentDetail,
  appointmentDto,
  appointmentItem,
  bookingRequestDetail,
  caseFor,
  isOpenRequest,
  locationById,
  requestItem,
} from './scheduling/view';
import { registerWaitingRoom, seedCheckIns } from './scheduling/waiting';

/** Replays the first answer when the UI re-sends the same Idempotency-Key after a network error. */
const replays = new Map<string, unknown>();
function idempotent<T>(request: DemoRequest, scope: string, produce: () => T): T {
  const key = request.headers.get('Idempotency-Key');
  if (key === null) return produce();
  const id = `${scope}:${key}`;
  if (replays.has(id)) return replays.get(id) as T;
  const result = produce();
  replays.set(id, result);
  return result;
}

function body(request: DemoRequest): Record<string, unknown> {
  return (request.body ?? {}) as Record<string, unknown>;
}

const TIME = /^\d{2}:\d{2}(:\d{2})?$/;
const DATE = /^\d{4}-\d{2}-\d{2}$/;

const availabilityOf = (db: DemoDb, locationId: string, slots: readonly unknown[]) => ({
  doctorId: DOCTOR_ID,
  practiceLocationId: locationId,
  timezone: TIMEZONE,
  generatedAt: iso(nowMs()),
  slots,
});

export const schedulingModule: DemoModule = {
  name: 'scheduling',

  seed({ db, rng }: DemoSeedContext) {
    rulesOf(db);
    seedExceptions(db, rng);
    seedCheckIns(db);
  },

  routes(router: DemoRouter, db: DemoDb) {
    routeRules(router, db);
    routeAppointments(router, db);
    routeScheduledCare(router, db);
    routeBookingRequests(router, db);
    routePatientBooking(router, db);
    registerWaitingRoom(router, db);
    routeUrgent(router, db);
  },
};

/* ------------------------------------------------------------------- seed: exceptions */

function seedExceptions(db: DemoDb, rng: DemoSeedContext['rng']): void {
  const today = tunisDay();
  const make = (date: string, type: 'BLOCK' | 'EXTRA', start: string, end: string, reason: string): void => {
    db.put<AvailabilityException>(EXCEPTIONS, { id: rng.uuid(), doctorId: DOCTOR_ID, exceptionDate: date, type, startTime: start, endTime: end, reason });
  };
  const held = heldIntervals(db, tunisInstant(addDays(today, -5), 0), tunisInstant(addDays(today, 40), 0));

  // Two full days off: their appointments are cancelled by the doctor.
  const fullDays: string[] = [];
  for (let offset = 17; offset <= 30 && fullDays.length < 2; offset++) {
    const day = addDays(today, offset);
    const plan = planDay(db, day, today);
    if (plan.rule === null || fullDays.some((d) => Math.abs(Date.parse(d) - Date.parse(day)) < 6 * DAY)) continue;
    if (offset < 22 && fullDays.length === 0 && rng.chance(0.5)) continue;
    fullDays.push(day);
    make(day, 'BLOCK', plan.rule.startTime, plan.rule.endTime, fullDays.length === 1 ? 'Congé' : 'Formation continue');
    for (const appointment of db.all<DemoAppointment>(COLLECTIONS.appointments)) {
      if (tunisDay(Date.parse(appointment.start)) !== day || appointment.status !== 'CONFIRMED') continue;
      db.put<DemoAppointment>(COLLECTIONS.appointments, {
        ...appointment,
        status: 'CANCELLED',
        version: appointment.version + 1,
        updatedAt: iso(nowMs()),
        cancellation: { actor: 'DOCTOR', reasonCode: 'DOCTOR_UNAVAILABLE', cancelledAt: iso(nowMs() - 2 * DAY), lateCancellation: false },
      });
    }
  }

  // Two partial blocks on windows nobody booked.
  let partial = 0;
  for (let offset = 3; offset <= 28 && partial < 2; offset += 1) {
    const day = addDays(today, offset);
    const plan = planDay(db, day, today);
    if (plan.rule === null || plan.slots.length === 0 || fullDays.includes(day)) continue;
    const last = plan.slots[plan.slots.length - 1]!;
    const candidates = [last.endMin - 60, last.endMin - 100].filter((minute) => minute >= plan.slots[0]!.startMin);
    for (const startMin of candidates) {
      const start = tunisInstant(day, startMin);
      if (overlapsHeld(held, start, start + HOUR)) continue;
      make(day, 'BLOCK', `${String(Math.floor(startMin / 60)).padStart(2, '0')}:${String(startMin % 60).padStart(2, '0')}`, `${String(Math.floor((startMin + 60) / 60)).padStart(2, '0')}:${String((startMin + 60) % 60).padStart(2, '0')}`, partial === 0 ? 'Réunion' : 'Rendez-vous personnel');
      partial += 1;
      break;
    }
  }

  // Two extra openings: one passed, one coming.
  for (const offset of [-18, 9]) {
    for (let shift = 0; shift < 7; shift++) {
      const day = addDays(today, offset + shift);
      const plan = planDay(db, day, today);
      if (plan.rule === null || plan.blocked.length > 0 || day === today) continue;
      const end = hm(plan.rule.endTime);
      if (overlapsHeld(held, tunisInstant(day, end), tunisInstant(day, end + 60))) continue;
      const pad = (value: number): string => `${String(Math.floor(value / 60)).padStart(2, '0')}:${String(value % 60).padStart(2, '0')}`;
      make(day, 'EXTRA', pad(end), pad(end + 60), 'Ouverture exceptionnelle');
      break;
    }
  }
}

/* ------------------------------------------------------------------------- rules */

function routeRules(router: DemoRouter, db: DemoDb): void {
  router.get('/appointments/availability/rules', () => rulesOf(db));

  router.put('/appointments/availability/rules', (request) => {
    if (!Array.isArray(request.body)) throw badRequest('VALIDATION_FAILED', 'La liste des horaires est invalide.');
    const current = rulesOf(db);
    const next: AvailabilityRule[] = [];
    for (const raw of request.body as Record<string, unknown>[]) {
      const day = raw['dayOfWeek'];
      const dayIndex = DAY_NAMES.indexOf(day as (typeof DAY_NAMES)[number]);
      const start = String(raw['startTime'] ?? '');
      const end = String(raw['endTime'] ?? '');
      if (dayIndex < 0 || !TIME.test(start) || !TIME.test(end) || hm(shortTime(start)) >= hm(shortTime(end))) {
        throw badRequest('VALIDATION_FAILED', 'Les horaires sont invalides.');
      }
      if (next.some((rule) => rule.dayOfWeek === day)) throw badRequest('VALIDATION_FAILED', 'Un jour apparaît deux fois.');
      const pauseStart = typeof raw['pauseStart'] === 'string' && TIME.test(raw['pauseStart']) ? shortTime(raw['pauseStart']) : null;
      const pauseEnd = typeof raw['pauseEnd'] === 'string' && TIME.test(raw['pauseEnd']) ? shortTime(raw['pauseEnd']) : null;
      const slot = Number(raw['slotDurationMinutes']);
      next.push({
        id: current.find((rule) => rule.dayOfWeek === day)?.id ?? `rule-${freshId().slice(0, 8)}`,
        doctorId: DOCTOR_ID,
        dayOfWeek: day as AvailabilityRule['dayOfWeek'],
        active: raw['active'] !== false,
        startTime: shortTime(start),
        endTime: shortTime(end),
        pauseStart: pauseStart !== null && pauseEnd !== null ? pauseStart : null,
        pauseEnd: pauseStart !== null && pauseEnd !== null ? pauseEnd : null,
        slotDurationMinutes: Number.isFinite(slot) && slot >= 5 ? slot : 20,
      });
    }
    next.sort((a, b) => DAY_NAMES.indexOf(a.dayOfWeek) - DAY_NAMES.indexOf(b.dayOfWeek));
    db.setDoc<AvailabilityRule[]>(RULES_DOC, next);
    return next;
  });

  router.get('/appointments/availability/exceptions', (request) => {
    const from = request.query.get('from') ?? '0000-01-01';
    const to = request.query.get('to') ?? '9999-12-31';
    return exceptionsOf(db)
      .filter((exception) => exception.exceptionDate >= from && exception.exceptionDate <= to)
      .sort((a, b) => a.exceptionDate.localeCompare(b.exceptionDate) || a.startTime.localeCompare(b.startTime));
  });

  router.post('/appointments/availability/exceptions', (request) => {
    const input = body(request);
    const date = String(input['exceptionDate'] ?? '');
    const type = input['type'];
    const start = String(input['startTime'] ?? '');
    const end = String(input['endTime'] ?? '');
    if (!DATE.test(date) || (type !== 'BLOCK' && type !== 'EXTRA') || !TIME.test(start) || !TIME.test(end) || hm(shortTime(start)) >= hm(shortTime(end))) {
      throw badRequest('VALIDATION_FAILED', 'L’exception de disponibilité est invalide.');
    }
    const reason = typeof input['reason'] === 'string' && input['reason'].trim() !== '' ? input['reason'].trim() : null;
    const exception: AvailabilityException = {
      id: freshId(),
      doctorId: DOCTOR_ID,
      exceptionDate: date,
      type,
      startTime: shortTime(start),
      endTime: shortTime(end),
      reason,
    };
    return db.put(EXCEPTIONS, exception);
  });

  router.delete('/appointments/availability/exceptions/:id', (request) => {
    db.require(EXCEPTIONS, request.params['id']!, 'Exception introuvable.');
    db.remove(EXCEPTIONS, request.params['id']!);
    return undefined;
  });

  router.get('/appointments/availability/slots', (request) => {
    const location = request.query.get('practiceLocationId');
    if (location === null) throw badRequest('VALIDATION_FAILED', 'Le cabinet est requis.');
    locationById(db, location);
    const now = nowMs();
    const from = parseInstant(request.query.get('from'), now);
    const to = parseInstant(request.query.get('to'), from + 21 * DAY);
    return availabilityOf(db, location, computeFreeSlots(db, location, from, to).map((slot) => ({ start: slot.start, end: slot.end, durationMinutes: slot.durationMinutes })));
  });
}

/* ------------------------------------------------------------------- appointments */

function appointmentOf(db: DemoDb, id: string): DemoAppointment {
  return db.require<DemoAppointment>(COLLECTIONS.appointments, id, 'Rendez-vous introuvable.');
}

function routeAppointments(router: DemoRouter, db: DemoDb): void {
  router.get('/appointments/stats/today', () => {
    const today = tunisDay();
    const now = nowMs();
    const ofToday = db.all<DemoAppointment>(COLLECTIONS.appointments).filter((a) => tunisDay(Date.parse(a.start)) === today && a.status !== 'CANCELLED' && a.status !== 'PROPOSED');
    return {
      consultations: ofToday.length,
      upcoming: ofToday.filter((a) => (a.status === 'CONFIRMED' || a.status === 'IN_PROGRESS') && Date.parse(a.end) > now).length,
      finished: ofToday.filter((a) => a.status === 'COMPLETED').length,
      urgentRequests: 0,
    };
  });

  router.get('/appointments', (request) => {
    const from = parseInstant(request.query.get('from'), tunisInstant(tunisDay(), 0));
    const to = parseInstant(request.query.get('to'), from + DAY);
    return db
      .all<DemoAppointment>(COLLECTIONS.appointments)
      .filter((a) => Date.parse(a.start) >= from && Date.parse(a.start) < to)
      .sort((a, b) => a.start.localeCompare(b.start))
      .map((a) => appointmentDto(db, a));
  });

  router.get('/appointments/:id', (request) => appointmentDetail(db, appointmentOf(db, request.params['id']!)));

  router.post('/appointments/:id/cancel', (request) =>
    idempotent(request, `cancel:${request.params['id']}`, () => {
      const appointment = appointmentOf(db, request.params['id']!);
      const input = body(request);
      if (typeof input['expectedVersion'] === 'number' && input['expectedVersion'] !== appointment.version) {
        throw conflict('VERSION_CONFLICT', 'Le rendez-vous a été modifié.');
      }
      if (appointment.status !== 'CONFIRMED' && appointment.status !== 'PROPOSED') {
        throw conflict('ACTION_NOT_ALLOWED', 'Ce rendez-vous ne peut plus être annulé.');
      }
      const reason = String(input['reasonCode'] ?? 'DOCTOR_UNAVAILABLE');
      const now = nowMs();
      const updated = db.put<DemoAppointment>(COLLECTIONS.appointments, {
        ...appointment,
        status: 'CANCELLED',
        version: appointment.version + 1,
        updatedAt: iso(now),
        cancellation: {
          actor: reason === 'PATIENT_REQUESTED' ? 'PATIENT' : 'DOCTOR',
          reasonCode: reason,
          cancelledAt: iso(now),
          lateCancellation: Date.parse(appointment.start) - now < 24 * HOUR,
        },
      });
      return appointmentDetail(db, updated);
    }),
  );
}

/* --------------------------------------------------------------- scheduled care */

function routeScheduledCare(router: DemoRouter, db: DemoDb): void {
  router.get('/doctor/scheduled-care/home-summary', () => {
    const now = nowMs();
    const pending = db
      .all<DemoBookingRequest>(COLLECTIONS.bookingRequests)
      .filter((r) => r.status === 'PENDING_DOCTOR')
      .sort((a, b) => a.requestedStart.localeCompare(b.requestedStart));
    const next = db
      .all<DemoAppointment>(COLLECTIONS.appointments)
      .filter((a) => a.status === 'CONFIRMED' && Date.parse(a.end) > now)
      .sort((a, b) => a.start.localeCompare(b.start))[0];
    return {
      generatedAt: iso(now),
      pendingRequestCount: pending.length,
      nextPendingRequest: pending[0] === undefined ? null : requestItem(db, pending[0]),
      nextConfirmedAppointment: next === undefined ? null : appointmentItem(db, next),
    };
  });

  router.get('/doctor/scheduled-care/calendar-summary', (request) =>
    calendarSummary(db, request.query.get('from'), request.query.get('to')),
  );
  router.get('/doctor/scheduled-care/day-slots', (request) => daySlots(db, request.query.get('date')));

  router.get('/doctor/scheduled-care', (request) => {
    const now = nowMs();
    const from = parseInstant(request.query.get('from'), now - 7 * DAY);
    const to = parseInstant(request.query.get('to'), now + 30 * DAY);
    const overlaps = (start: string, end: string): boolean => Date.parse(start) < to && Date.parse(end) > from;
    const appointments = db.all<DemoAppointment>(COLLECTIONS.appointments).filter((a) => overlaps(a.start, a.end)).map((a) => appointmentItem(db, a));
    const requests = db
      .all<DemoBookingRequest>(COLLECTIONS.bookingRequests)
      .filter(isOpenRequest)
      .filter((r) => {
        const slot = activeSlotOf(r);
        return overlaps(slot.start, slot.end);
      })
      .map((r) => requestItem(db, r));
    const items = [...appointments, ...requests].sort((a, b) => a.start.localeCompare(b.start));
    return { generatedAt: iso(now), from: iso(from), to: iso(to), items };
  });
}

/* ------------------------------------------------------------- booking requests */

function requestOf(db: DemoDb, id: string): DemoBookingRequest {
  return db.require<DemoBookingRequest>(COLLECTIONS.bookingRequests, id, 'Demande introuvable.');
}

function checkPending(request: DemoBookingRequest, input: Record<string, unknown>): void {
  if (typeof input['expectedVersion'] === 'number' && input['expectedVersion'] !== request.version) {
    throw conflict('VERSION_CONFLICT', 'La demande a été modifiée.');
  }
  if (request.status !== 'PENDING_DOCTOR') {
    throw conflict('REQUEST_STATE_CONFLICT', 'Cette demande a déjà reçu une réponse.');
  }
}

function routeBookingRequests(router: DemoRouter, db: DemoDb): void {
  router.get('/doctor/booking-requests/:id', (request) => bookingRequestDetail(db, requestOf(db, request.params['id']!)));

  router.post('/doctor/booking-requests/:id/accept', (http) =>
    idempotent(http, `accept:${http.params['id']}`, () => {
      const request = requestOf(db, http.params['id']!);
      checkPending(request, body(http));
      const start = Date.parse(request.requestedStart);
      const end = Date.parse(request.requestedEnd);
      if (overlapsHeld(heldIntervals(db, start, end, request.id), start, end)) {
        throw conflict('SLOT_NO_LONGER_AVAILABLE', 'Ce créneau n’est plus disponible.');
      }
      const patient = db.require<DemoPatient>(COLLECTIONS.patients, request.patientId);
      const location = locationById(db, request.locationId);
      const now = nowMs();
      const clinicalCase = caseFor(patient, request.reason);
      const appointment = db.put<DemoAppointment>(COLLECTIONS.appointments, {
        id: freshId(),
        version: 1,
        patientId: patient.id,
        locationId: request.locationId,
        start: request.requestedStart,
        end: request.requestedEnd,
        durationMinutes: request.durationMinutes,
        status: 'CONFIRMED',
        reason: request.reason,
        origin: 'OMNICARE_BOOKING',
        sourceBookingRequestId: request.id,
        followUp: false,
        priceTnd: location.consultationPriceTnd,
        createdAt: request.createdAt,
        confirmedAt: iso(now),
        updatedAt: iso(now),
        cancellation: null,
        arrivedAt: null,
        consultationId: null,
        caseId: clinicalCase.id,
      });
      const updated = db.put<DemoBookingRequest>(COLLECTIONS.bookingRequests, {
        ...request,
        status: 'FULFILLED',
        version: request.version + 1,
        confirmedAppointmentId: appointment.id,
        updatedAt: iso(now),
      });
      return { request: bookingRequestDetail(db, updated), appointment: appointmentDetail(db, appointment) };
    }),
  );

  router.post('/doctor/booking-requests/:id/proposals', (http) =>
    idempotent(http, `propose:${http.params['id']}`, () => {
      const request = requestOf(db, http.params['id']!);
      const input = body(http);
      checkPending(request, input);
      const slot = (input['proposedSlot'] ?? {}) as Record<string, unknown>;
      const locationId = String(input['practiceLocationId'] ?? request.locationId);
      locationById(db, locationId);
      const start = Date.parse(String(slot['start'] ?? ''));
      const end = Date.parse(String(slot['end'] ?? ''));
      if (!Number.isFinite(start) || !Number.isFinite(end) || start >= end) throw badRequest('VALIDATION_FAILED', 'Le créneau proposé est invalide.');
      const free = computeFreeSlots(db, locationId, start, end, { excludeRequestId: request.id });
      if (!free.some((candidate) => Date.parse(candidate.start) === start && Date.parse(candidate.end) === end)) {
        throw conflict('SLOT_NO_LONGER_AVAILABLE', 'Ce créneau n’est plus disponible.');
      }
      const now = nowMs();
      const updated = db.put<DemoBookingRequest>(COLLECTIONS.bookingRequests, {
        ...request,
        status: 'PENDING_PATIENT_TIME_CONFIRMATION',
        version: request.version + 1,
        locationId,
        proposal: {
          proposalId: freshId(),
          start: iso(start),
          end: iso(end),
          proposedAt: iso(now),
          patientResponseDeadline: iso(now + 24 * HOUR),
        },
        updatedAt: iso(now),
      });
      return bookingRequestDetail(db, updated);
    }),
  );

  router.post('/doctor/booking-requests/:id/decline', (http) =>
    idempotent(http, `decline:${http.params['id']}`, () => {
      const request = requestOf(db, http.params['id']!);
      const input = body(http);
      checkPending(request, input);
      const reason = String(input['reasonCode'] ?? '');
      if (!['CABINET_UNAVAILABLE', 'DOCTOR_UNAVAILABLE', 'SCHEDULE_CONFLICT'].includes(reason)) {
        throw badRequest('VALIDATION_FAILED', 'Le motif du refus est requis.');
      }
      const now = nowMs();
      const updated = db.put<DemoBookingRequest>(COLLECTIONS.bookingRequests, {
        ...request,
        status: 'CANCELLED_BY_DOCTOR',
        version: request.version + 1,
        cancellation: { actor: 'DOCTOR', reasonCode: reason, cancelledAt: iso(now), lateCancellation: false },
        updatedAt: iso(now),
      });
      return bookingRequestDetail(db, updated);
    }),
  );
}

/* ----------------------------------------------------- quick booking from a patient */

function routePatientBooking(router: DemoRouter, db: DemoDb): void {
  router.get('/patients/:id/appointments/availability', (request) => {
    db.require<DemoPatient>(COLLECTIONS.patients, request.params['id']!, 'Patient introuvable.');
    const location = request.query.get('practiceLocationId');
    if (location === null) throw badRequest('VALIDATION_FAILED', 'Le cabinet est requis.');
    const known = db.find<DemoLocation>(COLLECTIONS.locations, location);
    if (known === undefined || !known.active) throw notFound('Cabinet introuvable.');
    const now = nowMs();
    const from = parseInstant(request.query.get('from'), now);
    const to = Math.min(parseInstant(request.query.get('to'), from + 21 * DAY), now + 90 * DAY);
    return availabilityOf(db, location, computeFreeSlots(db, location, from, to).map((slot) => ({ start: slot.start, end: slot.end, durationMinutes: slot.durationMinutes })));
  });

  router.post('/patients/:id/appointments', (http) =>
    idempotent(http, `book:${http.params['id']}`, () => {
      const patient = db.require<DemoPatient>(COLLECTIONS.patients, http.params['id']!, 'Patient introuvable.');
      const input = body(http);
      const location = locationById(db, String(input['practiceLocationId'] ?? ''));
      const start = Date.parse(String(input['startTime'] ?? ''));
      const end = Date.parse(String(input['endTime'] ?? ''));
      if (!location.active || !Number.isFinite(start) || !Number.isFinite(end) || start >= end) throw notFound('Cabinet introuvable.');
      const free = computeFreeSlots(db, location.id, start - MINUTE, end + MINUTE);
      if (!free.some((slot) => Date.parse(slot.start) === start && Date.parse(slot.end) === end)) {
        throw conflict('CONFLICT', 'The requested time is no longer available');
      }
      const now = nowMs();
      const clinicalCase = caseFor(patient, null);
      const appointment = db.put<DemoAppointment>(COLLECTIONS.appointments, {
        id: freshId(),
        version: 1,
        patientId: patient.id,
        locationId: location.id,
        start: iso(start),
        end: iso(end),
        durationMinutes: Math.round((end - start) / MINUTE),
        status: 'CONFIRMED',
        reason: clinicalCase.reason,
        origin: 'DOCTOR',
        sourceBookingRequestId: null,
        followUp: false,
        priceTnd: location.consultationPriceTnd,
        createdAt: iso(now),
        confirmedAt: iso(now),
        updatedAt: iso(now),
        cancellation: null,
        arrivedAt: null,
        consultationId: null,
        caseId: clinicalCase.id,
      });
      return {
        id: appointment.id,
        doctorId: DOCTOR_ID,
        patientId: patient.id,
        patientName: fullName(patient),
        startTime: appointment.start,
        endTime: appointment.end,
        status: 'CONFIRMED',
        source: 'PRACTICE_PATIENT',
        createdAt: appointment.createdAt,
        subjectType: 'PRACTICE_PATIENT',
        practicePatientId: patient.id,
      };
    }),
  );
}

/* ----------------------------------------------------------- urgent care (out of V1) */

function routeUrgent(router: DemoRouter, db: DemoDb): void {
  const idle = () => ({
    doctorId: DOCTOR_ID,
    acceptsHomeVisits: false,
    acceptsCabinetVisits: false,
    availableForUrgent: false,
    currentLatitude: null,
    currentLongitude: null,
    locationUpdatedAt: null,
  });
  void db;
  router.get('/urgent-requests/availability', idle);
  router.patch('/urgent-requests/availability', idle);
  router.get('/urgent-requests/incoming', () => []);
  router.patch('/urgent-requests/offers/:id/accept', () => {
    throw notFound('Cette demande n’est plus disponible.');
  });
  router.patch('/urgent-requests/offers/:id/decline', () => {
    throw notFound('Cette demande n’est plus disponible.');
  });
  router.get('/urgent-requests/:id', () => {
    throw notFound('Cette demande n’est plus disponible.');
  });
  router.patch('/urgent-requests/:id/arrive', () => {
    throw notFound('Cette demande n’est plus disponible.');
  });
  router.patch('/urgent-requests/:id/location', () => undefined);
  router.get('/me/urgent-cabinet/commitments', () => []);
  router.get('/me/urgent-cabinet/targeted-requests/:id', () => {
    throw notFound('Cette demande n’est plus disponible.');
  });
}

