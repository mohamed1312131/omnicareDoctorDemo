import type { DemoDb } from '../../core/db';
import { DAY, HOUR, MINUTE, iso, nowMs, parseInstant, tunisInstant, tunisDay, tunisMinutes } from '../../core/clock';
import { badRequest, intParam, notFound, type DemoRouter } from '../../core/http';
import type { Rng } from '../../core/rng';
import {
  COLLECTIONS,
  type DemoAppointment,
  type DemoBookingRequest,
  type DemoPatient,
  type DemoPatientDocument,
} from '../../seed/model';

const COLLECTION = 'shell.notifications';

interface ShellNotification {
  readonly id: string;
  readonly type: string;
  readonly priority: string;
  readonly category: string;
  readonly titleFr: string;
  readonly bodyFr: string;
  readonly titleAr: string;
  readonly bodyAr: string;
  readonly deepLinkPayload: { request_id?: string; appointment_id?: string } | null;
  readonly read: boolean;
  readonly createdAt: string;
}

const dayLabel = (ms: number): string =>
  new Intl.DateTimeFormat('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'Africa/Tunis' }).format(ms);
const hourLabel = (ms: number): string => {
  const minutes = tunisMinutes(ms);
  return `${String(Math.floor(minutes / 60)).padStart(2, '0')} h ${String(minutes % 60).padStart(2, '0')}`;
};

/** ~25 notifications over the last two weeks, derived from the shared world. */
export function seedNotifications(db: DemoDb, rng: Rng): void {
  const now = nowMs();
  const since = now - 14 * DAY;
  const patients = new Map(db.all<DemoPatient>(COLLECTIONS.patients).map((patient) => [patient.id, patient]));
  const name = (id: string): string => {
    const patient = patients.get(id);
    return patient ? `${patient.firstName} ${patient.lastName}` : 'Un patient';
  };
  const found: Omit<ShellNotification, 'id' | 'read' | 'priority' | 'titleAr' | 'bodyAr'>[] = [];
  const add = (
    when: number,
    type: string,
    category: string,
    titleFr: string,
    bodyFr: string,
    deepLinkPayload: ShellNotification['deepLinkPayload'],
  ): void => {
    if (when > now - MINUTE * 3 || when < since) return;
    found.push({ type, category, titleFr, bodyFr, deepLinkPayload, createdAt: iso(when) });
  };

  const requests = db.all<DemoBookingRequest>(COLLECTIONS.bookingRequests);
  const appointments = db.all<DemoAppointment>(COLLECTIONS.appointments);
  const bySlot = (a: { createdAt: string }, b: { createdAt: string }) => (a.createdAt < b.createdAt ? 1 : -1);

  // New booking requests still waiting for the doctor.
  requests
    .filter((request) => request.status === 'PENDING_DOCTOR')
    .sort(bySlot)
    .slice(0, 9)
    .forEach((request) => {
      const slot = parseInstant(request.requestedStart, now);
      add(
        parseInstant(request.createdAt, now),
        'DOCTOR_BOOKING_REQUEST_CREATED',
        'BOOKING',
        'Nouvelle demande de rendez-vous',
        `${name(request.patientId)} souhaite un rendez-vous le ${dayLabel(slot)} à ${hourLabel(slot)}. Motif : ${request.reason}.`,
        { request_id: request.id },
      );
    });

  // Patient cancellations of booking requests and of confirmed appointments.
  requests
    .filter((request) => request.status === 'CANCELLED_BY_PATIENT' && request.cancellation)
    .sort(bySlot)
    .slice(0, 3)
    .forEach((request) =>
      add(
        parseInstant(request.cancellation?.cancelledAt, 0),
        'DOCTOR_BOOKING_REQUEST_CANCELLED_BY_PATIENT',
        'BOOKING',
        'Demande annulée par le patient',
        `${name(request.patientId)} a annulé sa demande de rendez-vous.`,
        { request_id: request.id },
      ),
    );
  appointments
    .filter((appointment) => appointment.status === 'CANCELLED' && appointment.cancellation?.actor === 'PATIENT')
    .sort((a, b) => ((a.cancellation?.cancelledAt ?? '') < (b.cancellation?.cancelledAt ?? '') ? 1 : -1))
    .slice(0, 4)
    .forEach((appointment, index) => {
      const slot = parseInstant(appointment.start, now);
      add(
        Math.min(parseInstant(appointment.cancellation?.cancelledAt, 0), now - (3 + index * 29) * HOUR),
        'APPOINTMENT_CANCELLED_BY_PATIENT',
        'APPOINTMENT',
        'Rendez-vous annulé par le patient',
        `${name(appointment.patientId)} a annulé son rendez-vous du ${dayLabel(slot)} à ${hourLabel(slot)}.`,
        { appointment_id: appointment.id },
      );
    });

  // Proposals accepted by patients.
  requests
    .filter((request) => request.status === 'FULFILLED' && request.proposal !== null && request.confirmedAppointmentId)
    .sort((a, b) => (a.updatedAt < b.updatedAt ? 1 : -1))
    .slice(0, 3)
    .forEach((request) => {
      const slot = parseInstant(request.proposal?.start, now);
      add(
        parseInstant(request.updatedAt, now),
        'DOCTOR_BOOKING_PROPOSAL_ACCEPTED',
        'BOOKING',
        'Horaire proposé accepté',
        `${name(request.patientId)} a accepté votre proposition du ${dayLabel(slot)} à ${hourLabel(slot)}.`,
        { appointment_id: request.confirmedAppointmentId ?? '' },
      );
    });

  // Reminders one hour before recent consultations.
  appointments
    .filter((appointment) => appointment.status === 'COMPLETED')
    .sort((a, b) => (a.start < b.start ? 1 : -1))
    .filter((_, index) => index % 5 === 0)
    .slice(0, 4)
    .forEach((appointment) => {
      const slot = parseInstant(appointment.start, now);
      add(
        slot - HOUR,
        'APPOINTMENT_REMINDER_PROFESSIONAL_1H',
        'REMINDER',
        'Rappel : consultation dans 1 h',
        `Consultation avec ${name(appointment.patientId)} à ${hourLabel(slot)}.`,
        { appointment_id: appointment.id },
      );
    });

  // Documents shared by patients and results received (no page opens them: message in panel).
  const documents = db.all<DemoPatientDocument>(COLLECTIONS.patientDocuments);
  documents
    .filter((document) => document.type !== 'LAB_RESULT')
    .sort(bySlot)
    .slice(0, 2)
    .forEach((document) =>
      add(
        parseInstant(document.createdAt, now),
        'PATIENT_DOCUMENT_SHARED',
        'DOCUMENT',
        'Document partagé par un patient',
        `${name(document.patientId)} a partagé « ${document.name} » avec vous.`,
        null,
      ),
    );
  documents
    .filter((document) => document.type === 'LAB_RESULT')
    .sort(bySlot)
    .slice(0, 3)
    .forEach((document) =>
      add(
        parseInstant(document.createdAt, now),
        'LAB_RESULT_RECEIVED',
        'RESULT',
        'Résultats d’analyses reçus',
        `Les résultats de ${name(document.patientId)} sont disponibles : ${document.name}.`,
        null,
      ),
    );

  // If the world was thin, top up with generic reminders so the panel is never empty.
  const anchor = tunisInstant(tunisDay(now), 8 * 60);
  const upcoming = appointments.filter((appointment) => parseInstant(appointment.start, 0) > now).slice(0, 3);
  upcoming.forEach((appointment, index) => {
    if (found.length >= 12) return;
    add(
      anchor - (index + 1) * 5 * HOUR,
      'APPOINTMENT_CONFIRMED',
      'APPOINTMENT',
      'Rendez-vous confirmé',
      `Rendez-vous confirmé avec ${name(appointment.patientId)}.`,
      { appointment_id: appointment.id },
    );
  });
  void rng;

  found.sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1));
  found.slice(0, 27).forEach((item, index) => {
    db.put<ShellNotification>(COLLECTION, {
      ...item,
      id: rng.uuid(),
      priority: item.category === 'REMINDER' ? 'NORMAL' : 'HIGH',
      titleAr: item.titleFr,
      bodyAr: item.bodyFr,
      read: index >= 6,
    });
  });
}

const newestFirst = (db: DemoDb): ShellNotification[] =>
  db.all<ShellNotification>(COLLECTION).sort((a, b) => (a.createdAt < b.createdAt ? 1 : a.createdAt > b.createdAt ? -1 : 0));
const unreadOf = (db: DemoDb): number => db.all<ShellNotification>(COLLECTION).filter((item) => !item.read).length;

export function registerNotificationRoutes(router: DemoRouter, db: DemoDb): void {
  router.get('/notifications/unread-count', () => ({ unreadCount: unreadOf(db) }));

  router.get('/notifications', (request) => {
    const page = Math.max(0, intParam(request.query.get('page'), 0));
    const pageSize = Math.min(100, Math.max(1, intParam(request.query.get('pageSize'), 20)));
    const unreadOnly = request.query.get('unreadOnly') === 'true';
    const category = request.query.get('category');
    let all = newestFirst(db);
    if (unreadOnly) all = all.filter((item) => !item.read);
    if (category) all = all.filter((item) => item.category === category);
    return {
      items: all.slice(page * pageSize, page * pageSize + pageSize),
      page,
      pageSize,
      totalElements: all.length,
      unreadCount: unreadOf(db),
    };
  });

  router.post('/notifications/read-all', (request) => {
    const body = (request.body ?? {}) as { upTo?: unknown };
    const limit = typeof body.upTo === 'string' ? Date.parse(body.upTo) : Number.NaN;
    if (typeof body.upTo === 'string' && Number.isNaN(limit)) throw badRequest('INVALID_REQUEST', 'Date invalide.');
    let updated = 0;
    for (const item of db.all<ShellNotification>(COLLECTION)) {
      if (item.read) continue;
      if (!Number.isNaN(limit) && Date.parse(item.createdAt) > limit) continue;
      db.put(COLLECTION, { ...item, read: true });
      updated += 1;
    }
    return { updated };
  });

  router.post('/notifications/:id/read', (request) => {
    const item = db.find<ShellNotification>(COLLECTION, request.params['id']);
    if (item === undefined) throw notFound('Notification introuvable.');
    if (!item.read) db.put(COLLECTION, { ...item, read: true });
    return undefined;
  });
}
