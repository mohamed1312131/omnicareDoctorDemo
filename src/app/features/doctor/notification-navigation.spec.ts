import { describe, expect, it } from 'vitest';

import type { NotificationItemDto } from './appointment-api.models';
import {
  PROFESSIONAL_NOTIFICATION_ROUTES,
  compareCreatedAt,
  newestCreatedAt,
  notificationTarget,
} from './doctor-notification-routes';

const REQUEST_ID = '6f1c2a10-1b2c-4d3e-8f90-0a1b2c3d4e5f';
const APPOINTMENT_ID = '0d9e8f7a-6b5c-4d3e-9f21-a0b1c2d3e4f5';

/** The backend catalogue (G9-U1 §7.1): 72 enum types + 3 template-only types. */
const BACKEND_CATALOGUE = [
  'URGENT_REQUEST_OFFER',
  'URGENT_REQUEST_OFFER_EXPIRED',
  'URGENT_REQUEST_CANCELLED_ENROUTE',
  'URGENT_DOCTOR_SELECTED',
  'URGENT_DOCTOR_EN_ROUTE',
  'URGENT_DOCTOR_ARRIVED',
  'URGENT_REQUEST_NO_DOCTORS',
  'URGENT_NURSE_SELECTED',
  'URGENT_NURSE_EN_ROUTE',
  'URGENT_CABINET_REQUEST_TARGETED',
  'URGENT_CABINET_REQUEST_ACCEPTED',
  'URGENT_CABINET_REQUEST_DECLINED',
  'URGENT_CABINET_REQUEST_EXPIRED',
  'URGENT_CABINET_REQUEST_CANCELLED',
  'URGENT_CABINET_COMMITMENT_WITHDRAWN',
  'APPOINTMENT_CONFIRMED',
  'APPOINTMENT_REMINDER_24H',
  'APPOINTMENT_REMINDER_2H',
  'APPOINTMENT_CANCELLED_BY_PROFESSIONAL',
  'APPOINTMENT_RESCHEDULED',
  'APPOINTMENT_NEW_BOOKING',
  'DOCTOR_BOOKING_REQUEST_CREATED',
  'DOCTOR_BOOKING_TIME_PROPOSED',
  'DOCTOR_BOOKING_REQUEST_DECLINED',
  'DOCTOR_BOOKING_REQUEST_CANCELLED_BY_PATIENT',
  'DOCTOR_BOOKING_PROPOSAL_ACCEPTED',
  'DOCTOR_BOOKING_PROPOSAL_DECLINED',
  'APPOINTMENT_CANCELLED_BY_PATIENT',
  'APPOINTMENT_REMINDER_PROFESSIONAL_1H',
  'CLINIC_APPOINTMENT_REQUEST',
  'CLINIC_APPOINTMENT_CONFIRMED',
  'FOLLOW_UP_PROPOSED',
  'FOLLOW_UP_ACCEPTED',
  'FOLLOW_UP_DECLINED',
  'FOLLOW_UP_EXPIRED',
  'FOLLOW_UP_WITHDRAWN',
  'KINE_SESSION_REMINDER_24H',
  'KINE_SESSION_REMINDER_2H',
  'KINE_COUNTER_PROPOSAL_RECEIVED',
  'KINE_NEW_BOOKING',
  'KINE_PROGRAM_ENDING_SOON',
  'NURSE_VISIT_REMINDER_24H',
  'NURSE_VISIT_REMINDER_2H',
  'NURSE_VISIT_REQUEST_NEW',
  'MEDICATION_REMINDER',
  'MEDICATION_TREATMENT_ENDING',
  'MEDICATION_ADHERENCE_WEEKLY',
  'PASSPORT_ACCESS_REQUEST',
  'PASSPORT_ACCESS_GRANTED',
  'PASSPORT_ACCESS_EXPIRING',
  'PASSPORT_ACCESS_REVOKED',
  'ACCESS_REQUESTED',
  'NEW_MESSAGE',
  'INCOMING_CALL',
  'MISSED_CALL',
  'CLINIC_NEW_URGENCE',
  'CLINIC_URGENCE_ASSIGNED',
  'CLINIC_PATIENT_ARRIVED',
  'CLINIC_SCHEDULE_PROPOSED',
  'CLINIC_RESCHEDULE_PROPOSED',
  'CLINIC_APPOINTMENT_RESCHEDULED',
  'CLINIC_SIGNIFICANT_DELAY',
  'CLINIC_APPOINTMENT_CANCELLED',
  'CLINIC_PATIENT_NO_SHOW_OUTCOME',
  'CLINIC_CASE_COMPLETED',
  'ADMIN_NEW_PROFESSIONAL_PENDING',
  'ADMIN_FRAUD_SIGNAL',
  'ADMIN_AUDIT_CHAIN_VIOLATION',
  'ADMIN_DEAD_LETTER',
  'ADMIN_CONSULTATION_FINISH_FAILED',
  'ADMIN_BACKGROUND_TASK_FAILED',
  'ADMIN_PUSH_PROVIDER_ERROR',
  'DOCTOR_BOOKING_PROPOSAL_EXPIRED',
  'DOCTOR_BOOKING_REQUEST_EXPIRED',
  'URGENT_PATIENT_SELECTED_YOU',
] as const;

/** Types the backend sends to a professional and the page each opens (plan table). */
const OPENS_REQUEST = [
  'DOCTOR_BOOKING_REQUEST_CREATED',
  'DOCTOR_BOOKING_REQUEST_CANCELLED_BY_PATIENT',
  'DOCTOR_BOOKING_PROPOSAL_DECLINED',
  'DOCTOR_BOOKING_PROPOSAL_EXPIRED',
];
/** A1-fix (F-3): the doctor's 1 h reminder and the 3 follow-up results open the calendar too. */
const A1_FIX_CALENDAR = [
  'APPOINTMENT_REMINDER_PROFESSIONAL_1H',
  'FOLLOW_UP_ACCEPTED',
  'FOLLOW_UP_DECLINED',
  'FOLLOW_UP_EXPIRED',
];
const OPENS_APPOINTMENT = [
  'DOCTOR_BOOKING_PROPOSAL_ACCEPTED',
  'APPOINTMENT_CANCELLED_BY_PATIENT',
  ...A1_FIX_CALENDAR,
];
const RECEIVED_WITHOUT_PAGE = [
  'URGENT_CABINET_REQUEST_TARGETED',
  'URGENT_CABINET_COMMITMENT_WITHDRAWN',
  'URGENT_REQUEST_OFFER',
  'URGENT_REQUEST_OFFER_EXPIRED',
  'URGENT_REQUEST_CANCELLED_ENROUTE',
  'URGENT_PATIENT_SELECTED_YOU',
];

const ALL_IDS = {
  request_id: REQUEST_ID,
  appointment_id: APPOINTMENT_ID,
  destination: 'URGENT_CABINET_REQUEST',
};

function item(
  type: string,
  payload: Readonly<Record<string, unknown>> | null,
  createdAt = '2026-10-09T10:00:00Z',
): NotificationItemDto {
  return {
    id: 'notification-1',
    type,
    priority: 'HIGH',
    category: 'APPOINTMENT',
    titleFr: 'Titre',
    bodyFr: 'Corps',
    titleAr: '',
    bodyAr: '',
    deepLinkPayload: payload as NotificationItemDto['deepLinkPayload'],
    read: false,
    createdAt,
  };
}

describe('notificationTarget (doctor click table)', () => {
  it('lists exactly the professional types of the plan', () => {
    expect([...PROFESSIONAL_NOTIFICATION_ROUTES.keys()].sort()).toEqual(
      [...OPENS_REQUEST, ...OPENS_APPOINTMENT, ...RECEIVED_WITHOUT_PAGE].sort(),
    );
    for (const type of PROFESSIONAL_NOTIFICATION_ROUTES.keys()) {
      expect(BACKEND_CATALOGUE).toContain(type);
    }
  });

  for (const type of OPENS_REQUEST) {
    it(`${type} opens the request by request_id`, () => {
      expect(notificationTarget(item(type, { request_id: REQUEST_ID }))).toEqual({
        kind: 'request',
        id: REQUEST_ID,
      });
      expect(notificationTarget(item(type, { appointment_id: APPOINTMENT_ID }))).toBeNull();
      expect(notificationTarget(item(type, {}))).toBeNull();
      expect(notificationTarget(item(type, null))).toBeNull();
    });
  }

  for (const type of OPENS_APPOINTMENT) {
    it(`${type} opens the appointment by appointment_id`, () => {
      expect(notificationTarget(item(type, { appointment_id: APPOINTMENT_ID }))).toEqual({
        kind: 'appointment',
        id: APPOINTMENT_ID,
      });
      expect(notificationTarget(item(type, { request_id: REQUEST_ID }))).toBeNull();
      expect(notificationTarget(item(type, null))).toBeNull();
    });
  }

  for (const type of RECEIVED_WITHOUT_PAGE) {
    it(`${type} has no page, even with ids`, () => {
      expect(notificationTarget(item(type, ALL_IDS))).toBeNull();
    });
  }

  it('the 75-type catalogue: only the 10 routed types open a page', () => {
    expect(BACKEND_CATALOGUE).toHaveLength(75);
    const opening = BACKEND_CATALOGUE.filter((type) => notificationTarget(item(type, ALL_IDS)));
    expect(opening.sort()).toEqual([...OPENS_REQUEST, ...OPENS_APPOINTMENT].sort());
  });

  for (const type of A1_FIX_CALENDAR) {
    it(`A1-fix: ${type} opens « Calendrier » only with a UUID appointment_id`, () => {
      expect(notificationTarget(item(type, ALL_IDS))).toEqual({
        kind: 'appointment',
        id: APPOINTMENT_ID,
      });
      for (const bad of ['', 'rendez-vous-1', `${APPOINTMENT_ID}&x=1`, 7]) {
        expect(notificationTarget(item(type, { appointment_id: bad }))).toBeNull();
      }
      // Today the backend still strips the id for these types: the list shows the message.
      expect(notificationTarget(item(type, {}))).toBeNull();
    });
  }

  it('patient types never open a dashboard page', () => {
    for (const type of [
      'APPOINTMENT_CONFIRMED',
      'APPOINTMENT_CANCELLED_BY_PROFESSIONAL',
      'DOCTOR_BOOKING_TIME_PROPOSED',
      'DOCTOR_BOOKING_REQUEST_DECLINED',
      'DOCTOR_BOOKING_REQUEST_EXPIRED',
    ]) {
      expect(notificationTarget(item(type, ALL_IDS))).toBeNull();
    }
  });

  it('an unknown type does not open a page even when ids exist', () => {
    expect(notificationTarget(item('UNKNOWN', ALL_IDS))).toBeNull();
    expect(notificationTarget(item('constructor', ALL_IDS))).toBeNull();
    expect(notificationTarget(item('__proto__', ALL_IDS))).toBeNull();
  });

  it('an invalid id is treated as missing (never put in a URL)', () => {
    for (const bad of ['', '   ', 'request-1', '../admin', `${REQUEST_ID}?x=1`, 42, true, {}]) {
      expect(
        notificationTarget(item('DOCTOR_BOOKING_REQUEST_CREATED', { request_id: bad })),
      ).toBeNull();
    }
  });
});

describe('newestCreatedAt', () => {
  it('returns the newest createdAt exactly as received, microseconds included', () => {
    const items = [
      item('A', null, '2026-11-17T08:30:00.123455Z'),
      item('B', null, '2026-11-17T08:30:00.123456Z'),
      item('C', null, '2026-11-17T08:29:59Z'),
    ];
    expect(newestCreatedAt(items)).toBe('2026-11-17T08:30:00.123456Z');
  });

  it('is null with nothing loaded or no readable date', () => {
    expect(newestCreatedAt([])).toBeNull();
    expect(newestCreatedAt([item('A', null, 'hier')])).toBeNull();
  });

  it('compares instants across offsets', () => {
    expect(compareCreatedAt('2026-11-17T09:30:00+01:00', '2026-11-17T08:30:00Z')).toBe(0);
    expect(compareCreatedAt('2026-11-17T08:30:01Z', '2026-11-17T08:30:00.999999Z')).toBe(1);
  });
});
