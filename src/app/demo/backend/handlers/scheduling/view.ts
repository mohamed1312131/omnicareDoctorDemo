import { iso, nowMs } from '../../core/clock';
import type { DemoDb } from '../../core/db';
import { CLINICAL_CASES } from '../../seed/clinical-cases';
import {
  COLLECTIONS,
  DOCTOR_ID,
  type DemoAppointment,
  type DemoBookingRequest,
  type DemoConsultation,
  type DemoLocation,
  type DemoPatient,
} from '../../seed/model';
import { doctorOf, fullName } from '../../seed/world';

export const TIMEZONE = 'Africa/Tunis';

export function patientOf(db: DemoDb, id: string): DemoPatient {
  return db.require<DemoPatient>(COLLECTIONS.patients, id);
}

export function locationById(db: DemoDb, id: string): DemoLocation {
  return db.require<DemoLocation>(COLLECTIONS.locations, id);
}

export function formatPhone(phone: string | null): string | null {
  if (phone === null) return null;
  const match = /^\+216(\d{2})(\d{3})(\d{3})$/.exec(phone);
  return match === null ? phone : `+216 ${match[1]} ${match[2]} ${match[3]}`;
}

export function initialsOf(patient: Pick<DemoPatient, 'firstName' | 'lastName'>): string {
  return `${patient.firstName[0] ?? ''}${patient.lastName[0] ?? ''}`.toLocaleUpperCase('fr-FR');
}

export function doctorSummary(db: DemoDb) {
  const doctor = doctorOf(db);
  return { doctorId: DOCTOR_ID, displayName: doctor.displayName, specialty: doctor.specialty };
}

export function cabinetSnapshot(db: DemoDb, locationId: string) {
  const location = locationById(db, locationId);
  return {
    practiceLocationId: location.id,
    name: location.name,
    address: location.address,
    city: location.city,
    governorate: location.governorate,
    timezone: TIMEZONE,
  };
}

function relationshipOf(db: DemoDb, appointment: DemoAppointment): string | null {
  if (appointment.sourceBookingRequestId === null) return null;
  return db.find<DemoBookingRequest>(COLLECTIONS.bookingRequests, appointment.sourceBookingRequestId)?.relationship ?? null;
}

function subjectFor(patient: DemoPatient, relationship: string | null) {
  const external = patient.patientType === 'EXTERNAL';
  return {
    subjectType: external ? 'PRACTICE_PATIENT' : relationship === null ? 'SELF' : 'FAMILY_MEMBER',
    displayName: fullName(patient),
    familyMemberId: null,
    relationship: external ? null : relationship,
  };
}

export function appointmentSubject(db: DemoDb, appointment: DemoAppointment) {
  return subjectFor(patientOf(db, appointment.patientId), relationshipOf(db, appointment));
}

export function requestSubject(db: DemoDb, request: DemoBookingRequest) {
  return subjectFor(patientOf(db, request.patientId), request.relationship);
}

export function appointmentActions(appointment: DemoAppointment): string[] {
  return appointment.status === 'CONFIRMED' && Date.parse(appointment.end) > nowMs() ? ['CANCEL_APPOINTMENT'] : [];
}

export function requestActions(request: DemoBookingRequest): string[] {
  return request.status === 'PENDING_DOCTOR' ? ['ACCEPT_REQUEST', 'PROPOSE_NEW_TIME', 'DECLINE_REQUEST'] : [];
}

export function activeSlotOf(request: DemoBookingRequest): { start: string; end: string } {
  return request.proposal !== null
    ? { start: request.proposal.start, end: request.proposal.end }
    : { start: request.requestedStart, end: request.requestedEnd };
}

/* --------------------------------------------------------------------- agenda projection */

export function appointmentItem(db: DemoDb, appointment: DemoAppointment) {
  return {
    resourceType: 'APPOINTMENT' as const,
    requestId: null,
    appointmentId: appointment.id,
    sourceBookingRequestId: appointment.sourceBookingRequestId,
    version: appointment.version,
    status: appointment.status,
    doctor: doctorSummary(db),
    subject: appointmentSubject(db, appointment),
    cabinet: cabinetSnapshot(db, appointment.locationId),
    start: appointment.start,
    end: appointment.end,
    timezone: TIMEZONE,
    responseDeadline: null,
    cancellation: appointment.cancellation,
    intakeStatus: null,
    availableActions: appointmentActions(appointment),
    sortAt: appointment.start,
    updatedAt: appointment.updatedAt,
    followUp: appointment.followUp,
    arrivedAt: appointment.arrivedAt,
  };
}

export function requestItem(db: DemoDb, request: DemoBookingRequest) {
  const slot = activeSlotOf(request);
  const subject = requestSubject(db, request);
  return {
    resourceType: 'BOOKING_REQUEST' as const,
    requestId: request.id,
    appointmentId: null,
    sourceBookingRequestId: null,
    version: request.version,
    status: request.status,
    doctor: doctorSummary(db),
    subject,
    cabinet: cabinetSnapshot(db, request.locationId),
    start: slot.start,
    end: slot.end,
    timezone: TIMEZONE,
    responseDeadline: request.proposal !== null ? request.proposal.patientResponseDeadline : request.responseDeadline,
    cancellation: request.cancellation,
    intakeStatus: null,
    availableActions: requestActions(request),
    sortAt: slot.start,
    updatedAt: request.updatedAt,
    followUp: false,
    arrivedAt: null,
  };
}

export function isOpenRequest(request: DemoBookingRequest): boolean {
  return request.status === 'PENDING_DOCTOR' || request.status === 'PENDING_PATIENT_TIME_CONFIRMATION';
}

/* ------------------------------------------------------------------------- detail shapes */

export function bookingRequestDetail(db: DemoDb, request: DemoBookingRequest) {
  const slot = activeSlotOf(request);
  const closed = ['CANCELLED_BY_PATIENT', 'CANCELLED_BY_DOCTOR', 'EXPIRED'].includes(request.status);
  return {
    requestId: request.id,
    version: request.version,
    status: request.status,
    subject: requestSubject(db, request),
    cabinet: cabinetSnapshot(db, request.locationId),
    originalRequestedSlot: { start: request.requestedStart, end: request.requestedEnd },
    proposedSlot: request.proposal,
    activeSlot: { ...slot, durationMinutes: request.durationMinutes },
    createdAt: request.createdAt,
    responseDeadline: request.responseDeadline,
    patientResponseDeadline: request.proposal?.patientResponseDeadline ?? null,
    confirmedAppointmentId: request.confirmedAppointmentId,
    cancellation: request.cancellation,
    expiredAt: request.expiredAt,
    expiryReason: request.expiredAt === null ? null : 'RESPONSE_DEADLINE_PASSED',
    slotReleased: closed,
    availableActions: requestActions(request),
    updatedAt: request.updatedAt,
    reason: request.reason,
  };
}

/**
 * Rich `Appointment` merged with the legacy `AppointmentDto` fields: the doctor screens read the
 * rich shape, the consultation session reads the legacy one, both from `GET /appointments/{id}`.
 */
export function appointmentDetail(db: DemoDb, appointment: DemoAppointment) {
  const patient = patientOf(db, appointment.patientId);
  const consultation = appointment.consultationId === null ? null : db.find<DemoConsultation>(COLLECTIONS.consultations, appointment.consultationId);
  return {
    appointmentId: appointment.id,
    sourceBookingRequestId: appointment.sourceBookingRequestId,
    version: appointment.version,
    status: appointment.status,
    doctor: doctorSummary(db),
    subject: appointmentSubject(db, appointment),
    cabinet: cabinetSnapshot(db, appointment.locationId),
    slot: { start: appointment.start, end: appointment.end, durationMinutes: appointment.durationMinutes, timezone: TIMEZONE },
    quotedPrice: { amount: appointment.priceTnd, currency: 'TND', quotedAt: appointment.createdAt },
    confirmedAt: appointment.confirmedAt,
    createdAt: appointment.createdAt,
    updatedAt: appointment.updatedAt,
    cancellation: appointment.cancellation,
    intakeStatus: null,
    availableActions: appointmentActions(appointment),
    practicePatient: {
      practicePatientId: patient.id,
      dateOfBirth: patient.dateOfBirth,
      sex: patient.sex,
      phone: formatPhone(patient.phone),
      email: patient.email,
      address: patient.address,
    },
    consultationReason: appointment.reason,
    // legacy AppointmentDto fields
    id: appointment.id,
    doctorId: DOCTOR_ID,
    patientId: appointment.patientId,
    patientName: fullName(patient),
    startTime: appointment.start,
    endTime: appointment.end,
    source: sourceOf(appointment),
    notes: appointment.reason,
    quotedPriceTnd: appointment.priceTnd,
    startedAt: consultation?.startedAt ?? null,
    completedAt: consultation?.completedAt ?? null,
    practiceLocationId: appointment.locationId,
  };
}

export function sourceOf(appointment: DemoAppointment): string {
  switch (appointment.origin) {
    case 'OMNICARE_BOOKING':
      return 'PATIENT_BOOKED';
    case 'SECRETARY':
      return 'SECRETARY_BOOKED';
    case 'FOLLOW_UP':
      return 'DOCTOR_FOLLOWUP';
    default:
      return 'PRACTICE_PATIENT';
  }
}

/** Legacy `AppointmentDto` (GET /appointments). */
export function appointmentDto(db: DemoDb, appointment: DemoAppointment) {
  const patient = patientOf(db, appointment.patientId);
  const consultation = appointment.consultationId === null ? null : db.find<DemoConsultation>(COLLECTIONS.consultations, appointment.consultationId);
  return {
    id: appointment.id,
    doctorId: DOCTOR_ID,
    patientId: appointment.patientId,
    patientName: fullName(patient),
    startTime: appointment.start,
    endTime: appointment.end,
    status: appointment.status,
    source: sourceOf(appointment),
    notes: appointment.reason,
    quotedPriceTnd: appointment.priceTnd,
    startedAt: consultation?.startedAt ?? null,
    completedAt: consultation?.completedAt ?? null,
    createdAt: appointment.createdAt,
    version: appointment.version,
    practiceLocationId: appointment.locationId,
  };
}

/** Case template used when the doctor books an appointment himself. */
export function caseFor(patient: DemoPatient, reason: string | null): { id: string; reason: string } {
  const byReason = reason === null ? undefined : CLINICAL_CASES.find((candidate) => candidate.reason === reason);
  if (byReason !== undefined) return { id: byReason.id, reason: byReason.reason };
  const chronic = CLINICAL_CASES.find((candidate) => candidate.chronic !== undefined && patient.chronic.includes(candidate.chronic));
  const chosen = chronic ?? CLINICAL_CASES.find((candidate) => candidate.id === 'rhinopharyngite')!;
  return { id: chosen.id, reason: chosen.reason };
}

export function nowIso(): string {
  return iso(nowMs());
}
