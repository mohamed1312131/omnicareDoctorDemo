import { HttpErrorResponse, HttpInterceptorFn, HttpResponse } from '@angular/common/http';
import { inject } from '@angular/core';
import { Observable, of, throwError } from 'rxjs';
import { delay } from 'rxjs/operators';

import { RUNTIME_CONFIG } from '../../../core/config/runtime-config';
import type { DoctorStaffItem, SecretaryMe, SecretaryPermission } from './secretary-api.models';

/**
 * Dev-only switch: `window.__OMNICARE_CONFIG__ = { …, secretaryMock: true }` (runtime config, off by default and
 * never set in a committed environment). It answers the G-7 contract endpoints from memory so the screens can run
 * before the backend does.
 */
export function secretaryMockEnabled(source: typeof globalThis = globalThis): boolean {
  const candidate = Reflect.get(source, '__OMNICARE_CONFIG__') as { readonly secretaryMock?: unknown } | undefined;
  return candidate?.secretaryMock === true;
}

const MINUTE = 60_000;
const PRACTICES = [
  { id: 'loc-1', name: 'Cabinet principal' },
  { id: 'loc-2', name: 'Cabinet annexe' },
];

interface MockAppointment {
  id: string; version: number; patientId: string; patientName: string; start: number; end: number;
  status: 'CONFIRMED' | 'CANCELLED'; practiceLocationId: string;
}

class MockState {
  readonly staff: DoctorStaffItem[] = [
    item('m-1', 'Amel', 'Demo', 'amel.demo@example.test', 'ACTIVE', true, []),
    item('m-2', 'Sonia', 'Demo', 'sonia.demo@example.test', 'INVITED', false, [PRACTICES[0]]),
  ];
  me: SecretaryMe = {
    membershipId: 'm-1',
    secretary: { firstName: 'Amel', lastName: 'Demo', email: 'amel.demo@example.test' },
    doctor: { id: 'doc-1', displayName: 'Dr Demo', consultationFee: 60 },
    permissions: ['VIEW_AGENDA', 'CREATE_APPOINTMENT', 'RESCHEDULE_APPOINTMENT', 'CANCEL_APPOINTMENT', 'VIEW_PATIENT_CONTACT', 'MANAGE_CHECK_IN', 'CREATE_PATIENT', 'MANAGE_BOOKING_REQUESTS', 'MANAGE_SCHEDULE', 'MANAGE_WAITING_ROOM_SETTINGS', 'VIEW_PRICES'],
    allPracticeLocations: false,
    practiceLocations: PRACTICES,
  };
  readonly patients = ['Zied Demo', 'Rim Demo', 'Hela Demo'].map((name, i) => ({ patientId: `p-${i + 1}`, displayName: name, initials: name.split(' ').map((w) => w[0]).join(''), phone: `+216 2${i} 000 05${i}` }));
  readonly appointments: MockAppointment[] = [];
  readonly contactVersions: Record<string, number> = {};
  counter = 10;
  lastResend = 0;

  constructor() {
    const base = Date.now();
    const at = (min: number, i: number, loc: string, name: string) => ({
      id: `ap-${i}`, version: 1, patientId: `p-${(i % 3) + 1}`, patientName: name, start: base + min * MINUTE, end: base + (min + 30) * MINUTE, status: 'CONFIRMED' as const, practiceLocationId: loc,
    });
    this.appointments.push(at(60, 1, 'loc-1', 'Zied Demo'), at(120, 2, 'loc-2', 'Rim Demo'), at(180, 3, 'loc-1', 'Hela Demo'));
  }
}

function item(id: string, first: string, last: string, email: string, status: DoctorStaffItem['status'], all: boolean, locs: { id: string; name: string }[]): DoctorStaffItem {
  return {
    membershipId: id, version: 1, email, firstName: first, lastName: last, status,
    permissions: ['VIEW_AGENDA', 'CREATE_APPOINTMENT', 'RESCHEDULE_APPOINTMENT', 'CANCEL_APPOINTMENT', 'VIEW_PATIENT_CONTACT', 'MANAGE_CHECK_IN', 'CREATE_PATIENT', 'MANAGE_BOOKING_REQUESTS'],
    allPracticeLocations: all, practiceLocations: locs,
    invitedAt: new Date().toISOString(), invitationExpiresAt: status === 'INVITED' ? new Date(Date.now() + 48 * 60 * MINUTE).toISOString() : null,
    invitationExpired: false, activatedAt: status === 'ACTIVE' ? new Date().toISOString() : null, suspendedAt: null, endedAt: null,
  };
}

const state = new MockState();

function fail(status: number, errorCode: string): Observable<never> {
  return throwError(() => new HttpErrorResponse({ status, error: { code: errorCode, message: errorCode, timestamp: new Date().toISOString() } }));
}

function ok<T>(body: T, status = 200): Observable<HttpResponse<T>> {
  return of(new HttpResponse({ status, body })).pipe(delay(150));
}

/** HTTP interceptor answering the G-7 contract from memory (dev only). */
export const secretaryMockInterceptor: HttpInterceptorFn = (request, next) => {
  const base = inject(RUNTIME_CONFIG).apiBaseUrl;
  const url = new URL(request.urlWithParams, 'http://x');
  const path = url.pathname.startsWith(base) ? url.pathname.slice(base.length) : url.pathname;
  const method = request.method;
  const body = (request.body ?? {}) as Record<string, unknown>;

  // ---- doctor side ----
  if (path === '/me/secretaries' && method === 'GET') return ok(state.staff);
  if (path === '/me/practice-locations' && method === 'GET') {
    return ok(PRACTICES.map((p) => ({ ...p, type: 'CABINET', active: true, primary: p.id === 'loc-1', revision: 1 })));
  }
  if (path === '/me/secretaries/invitations' && method === 'POST') {
    const email = String(body['email'] ?? '').toLowerCase();
    if (state.staff.some((s) => s.email === email && s.status !== 'ENDED')) return fail(409, 'SECRETARY_EMAIL_ALREADY_REGISTERED');
    const all = body['allPracticeLocations'] === true;
    const ids = (body['practiceLocationIds'] as string[] | undefined) ?? [];
    const created: DoctorStaffItem = {
      ...item(`m-${++state.counter}`, String(body['firstName'] ?? ''), String(body['lastName'] ?? ''), email, 'INVITED', all, PRACTICES.filter((p) => ids.includes(p.id))),
      permissions: (body['permissions'] as SecretaryPermission[]) ?? [],
    };
    state.staff.unshift(created);
    return ok(created, 201);
  }
  const member = /^\/me\/secretaries\/([^/]+)(?:\/(.+))?$/.exec(path);
  if (member) {
    const found = state.staff.find((s) => s.membershipId === member[1]);
    if (!found) return fail(404, 'SECRETARY_NOT_FOUND');
    const index = state.staff.indexOf(found);
    const replace = (patch: Partial<DoctorStaffItem>) => {
      state.staff[index] = { ...found, ...patch, version: found.version + 1 };
    };
    const action = member[2];
    if (!action && method === 'GET') return ok(found);
    if (method === 'PATCH' && (action === 'permissions' || action === 'practice-locations')) {
      if (body['version'] !== found.version) return fail(409, 'SECRETARY_VERSION_CONFLICT');
      if (action === 'permissions') replace({ permissions: body['permissions'] as SecretaryPermission[] });
      else {
        const all = body['allPracticeLocations'] === true;
        const ids = (body['practiceLocationIds'] as string[]) ?? [];
        replace({ allPracticeLocations: all, practiceLocations: all ? [] : PRACTICES.filter((p) => ids.includes(p.id)) });
      }
      return ok(state.staff[index]);
    }
    if (method === 'POST') {
      if (action === 'invitation/resend') {
        if (found.status !== 'INVITED') return fail(409, 'SECRETARY_STATE_CONFLICT');
        if (Date.now() - state.lastResend < 5 * MINUTE) return fail(429, 'SECRETARY_RESEND_TOO_SOON');
        state.lastResend = Date.now();
        return ok(null, 204);
      }
      if (action === 'suspension' && found.status === 'ACTIVE') { replace({ status: 'SUSPENDED', suspendedAt: new Date().toISOString() }); return ok(null, 204); }
      if (action === 'reactivation' && found.status === 'SUSPENDED') { replace({ status: 'ACTIVE', suspendedAt: null }); return ok(null, 204); }
      if (action === 'end' && found.status !== 'ENDED') { replace({ status: 'ENDED', endedAt: new Date().toISOString() }); return ok(null, 204); }
      return fail(409, 'SECRETARY_STATE_CONFLICT');
    }
  }

  // ---- secretary side ----
  if (path === '/secretary/me' && method === 'GET') return ok(state.me);
  if (path === '/secretary/patients' && method === 'GET') {
    const query = (url.searchParams.get('query') ?? '').toLowerCase();
    if (query.length < 2) return fail(400, 'SECRETARY_REQUEST_INVALID');
    const canSeePhone = state.me.permissions.includes('VIEW_PATIENT_CONTACT');
    const canEdit = state.me.permissions.includes('CREATE_PATIENT');
    return ok(
      state.patients
        .filter((p) => p.displayName.toLowerCase().includes(query))
        .slice(0, 10)
        .map((p) => ({
          ...p,
          phone: canSeePhone ? p.phone : null,
          ...(canEdit
            ? { firstName: p.displayName.split(' ')[0], lastName: p.displayName.split(' ').slice(1).join(' '), dateOfBirth: '1990-01-01', practiceIdentifier: null, contactVersion: state.contactVersions[p.patientId] ?? 0, editable: true }
            : {}),
          ...(canEdit && canSeePhone ? { email: null, address: null } : {}),
        })),
    );
  }
  const contact = /^\/patients\/([^/]+)\/contact$/.exec(path);
  if (contact && method === 'PATCH') {
    const found = state.patients.find((p) => p.patientId === contact[1]);
    if (!found || !state.me.permissions.includes('CREATE_PATIENT')) return fail(found ? 403 : 404, found ? 'SECRETARY_PERMISSION_REQUIRED' : 'NOT_FOUND');
    if (body['expectedVersion'] !== (state.contactVersions[found.patientId] ?? 0)) return fail(409, 'PATIENT_CONTACT_VERSION_CONFLICT');
    const version = (state.contactVersions[found.patientId] = (state.contactVersions[found.patientId] ?? 0) + 1);
    const canSeePhone = state.me.permissions.includes('VIEW_PATIENT_CONTACT');
    return ok({
      identity: { firstName: found.displayName.split(' ')[0], lastName: found.displayName.split(' ').slice(1).join(' '), fullName: found.displayName, ageYears: null, ageApproximate: false, sex: null, dateOfBirth: '1990-01-01', phone: canSeePhone ? (body['phone'] ?? found.phone) : null, email: null, address: null, practiceIdentifier: null, contactVersion: version },
      contactVersion: version,
      possibleDuplicate: false,
    });
  }
  const isTaken = (start: number, end: number, loc: string, ignoreId = '') =>
    state.appointments.some((a) => a.id !== ignoreId && a.status === 'CONFIRMED' && a.practiceLocationId === loc && a.start < end && a.end > start);
  const agendaItem = (a: MockAppointment) => ({
    id: a.id, practiceLocationId: a.practiceLocationId, patientId: a.patientId, patientName: a.patientName,
    patientPhone: state.me.permissions.includes('VIEW_PATIENT_CONTACT') ? '+216 20 000 000' : null,
    startTime: new Date(a.start).toISOString(), endTime: new Date(a.end).toISOString(), status: a.status, source: 'SECRETARY_BOOKED', version: a.version,
  });
  const scope = (locationId: string) => state.me.allPracticeLocations || state.me.practiceLocations.some((p) => p.id === locationId);
  const detail = /^\/appointments\/([^/]+)\/secretary-detail$/.exec(path);
  if (detail && method === 'GET') {
    const found = state.appointments.find((a) => a.id === detail[1]);
    if (!found || !scope(found.practiceLocationId)) return fail(404, 'SECRETARY_NOT_FOUND');
    return ok({ ...agendaItem(found), ...(state.me.permissions.includes('VIEW_PRICES') ? { price: 60 } : {}) });
  }
  // The doctor's own read endpoints, opened to her (same paths, her cabinets only, no motif / price).
  if (path === '/doctor/scheduled-care' && method === 'GET') {
    if (!state.me.permissions.includes('VIEW_AGENDA')) return fail(403, 'SECRETARY_PERMISSION_REQUIRED');
    const from = Date.parse(url.searchParams.get('from') ?? '');
    const to = Date.parse(url.searchParams.get('to') ?? '');
    const items = state.appointments
      .filter((a) => scope(a.practiceLocationId) && a.start >= from && a.start <= to)
      .map((a) => ({
        resourceType: 'APPOINTMENT', requestId: null, appointmentId: a.id, sourceBookingRequestId: null, version: a.version, status: a.status,
        doctor: { doctorId: 'doc-1', displayName: 'Dr Demo', specialty: null },
        subject: { subjectType: 'PRACTICE_PATIENT', displayName: a.patientName, relationship: null },
        cabinet: { practiceLocationId: a.practiceLocationId, name: PRACTICES.find((p) => p.id === a.practiceLocationId)?.name ?? 'Cabinet', address: '', city: '', governorate: '', timezone: 'Africa/Tunis' },
        start: new Date(a.start).toISOString(), end: new Date(a.end).toISOString(), timezone: 'Africa/Tunis', responseDeadline: null, cancellation: null, intakeStatus: null,
        availableActions: a.status === 'CONFIRMED' ? ['CANCEL_APPOINTMENT'] : [], sortAt: new Date(a.start).toISOString(), updatedAt: new Date().toISOString(), arrivedAt: null,
      }));
    return ok({ generatedAt: new Date().toISOString(), from: url.searchParams.get('from'), to: url.searchParams.get('to'), items });
  }
  if ((path === '/appointments/availability/rules' || path === '/appointments/availability/exceptions') && method === 'GET') return ok([]);
  if (path === '/appointments' && method === 'GET') {
    const from = Date.parse(url.searchParams.get('from') ?? '');
    const to = Date.parse(url.searchParams.get('to') ?? '');
    return ok(
      state.appointments
        .filter((a) => scope(a.practiceLocationId) && a.start >= from && a.start <= to)
        .map(agendaItem),
    );
  }
  if (path === '/appointments/availability/slots' && method === 'GET') {
    const loc = url.searchParams.get('practiceLocationId') ?? '';
    if (!scope(loc) || url.searchParams.get('doctorId') !== state.me.doctor.id) return fail(404, 'SECRETARY_NOT_FOUND');
    const from = Date.parse(url.searchParams.get('from') ?? '');
    const slots = Array.from({ length: 6 }, (_, i) => ({ start: new Date(from + (9 + i) * 60 * MINUTE).toISOString(), end: new Date(from + (9 + i) * 60 * MINUTE + 30 * MINUTE).toISOString(), durationMinutes: 30 })).filter((slot) => !isTaken(Date.parse(slot.start), Date.parse(slot.end), loc));
    return ok({ doctorId: 'doc-1', practiceLocationId: loc, timezone: 'Africa/Tunis', generatedAt: new Date().toISOString(), slots });
  }
  const act = /^\/appointments\/([^/]+)\/secretary-(reschedule|cancel)$/.exec(path);
  if (act && method === 'PATCH') {
    const found = state.appointments.find((a) => a.id === act[1]);
    if (!found || !scope(found.practiceLocationId)) return fail(404, 'SECRETARY_NOT_FOUND');
    if (act[2] === 'cancel' && !['PATIENT_REQUESTED', 'CABINET_UNAVAILABLE', 'DOCTOR_UNAVAILABLE', 'SCHEDULE_CONFLICT'].includes(String(body['reason']))) return fail(400, 'SECRETARY_REQUEST_INVALID');
    if (act[2] === 'reschedule' && !(body['startTime'] && body['endTime'] && body['practiceLocationId'] && typeof body['version'] === 'number')) return fail(400, 'SECRETARY_REQUEST_INVALID');
    if (found.status !== 'CONFIRMED' || body['version'] !== found.version) return fail(409, 'SECRETARY_STATE_CONFLICT');
    if (act[2] === 'cancel') found.status = 'CANCELLED';
    else {
      const start = Date.parse(String(body['startTime']));
      const end = Date.parse(String(body['endTime']));
      const loc = String(body['practiceLocationId']);
      if (!scope(loc)) return fail(404, 'SECRETARY_NOT_FOUND');
      if (isTaken(start, end, loc, found.id)) return fail(409, 'SECRETARY_STATE_CONFLICT');
      found.start = start; found.end = end; found.practiceLocationId = loc;
    }
    found.version += 1;
    return ok(agendaItem(found));
  }
  if (path === '/appointments/secretary-bookings' && method === 'POST') {
    const loc = String(body['practiceLocationId'] ?? '');
    if (!body['patientId'] || !loc || !body['startTime'] || !body['endTime']) return fail(400, 'SECRETARY_REQUEST_INVALID');
    const patient = state.patients.find((p) => p.patientId === body['patientId']);
    if (!patient || !scope(loc) || (body['doctorId'] !== undefined && body['doctorId'] !== state.me.doctor.id)) return fail(404, 'SECRETARY_NOT_FOUND');
    const start = Date.parse(String(body['startTime']));
    const end = Date.parse(String(body['endTime']));
    if (isTaken(start, end, loc)) return fail(409, 'CONFLICT');
    const created: MockAppointment = { id: `ap-${++state.counter}`, version: 0, patientId: patient.patientId, patientName: patient.displayName, start, end, status: 'CONFIRMED', practiceLocationId: loc };
    state.appointments.push(created);
    return ok(agendaItem(created), 201);
  }
  return next(request);
};
