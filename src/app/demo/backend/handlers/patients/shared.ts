import { HOUR, MINUTE, addDays, ageYears, nowMs, tunisDay } from '../../core/clock';
import type { DemoDb } from '../../core/db';
import { DemoHttpError } from '../../core/http';
import {
  COLLECTIONS,
  DOCTOR_ID,
  type DemoAppointment,
  type DemoConsultation,
  type DemoPatient,
  type DemoPatientDocument,
} from '../../seed/model';
import { doctorOf, locationOf } from '../../seed/world';

/** Directory row (`PracticePatientDto`). */
export function patientDto(db: DemoDb, patient: DemoPatient, index: PatientIndex = buildIndex(db)) {
  const last = index.lastConsultation.get(patient.id) ?? null;
  const next = index.nextAppointment.get(patient.id) ?? null;
  const ready = patient.mrsReadiness === 'READY';
  return {
    id: patient.id,
    doctorId: DOCTOR_ID,
    firstName: patient.firstName,
    lastName: patient.lastName,
    dateOfBirth: patient.dateOfBirth,
    approximateAgeYears: patient.approximateAgeYears,
    sex: patient.sex,
    phone: patient.phone,
    practiceIdentifier: patient.practiceIdentifier,
    email: patient.email,
    address: patient.address,
    source: patient.source,
    linkedOmniCareUserId: patient.linkedOmniCareUserId,
    mrsPatientId: ready ? `mrs-${patient.id.slice(0, 8)}` : null,
    mrsProvisioned: ready,
    possibleOmniCareMatch: patient.possibleOmniCareMatch,
    possibleDuplicate: patient.possibleDuplicate,
    mrsReadiness: patient.mrsReadiness,
    externalPatientStatus: patient.externalPatientStatus,
    lastConsultationAt: last?.completedAt ?? last?.startedAt ?? null,
    nextAppointmentAt: next?.start ?? null,
    createdAt: patient.createdAt,
    updatedAt: patient.updatedAt,
  };
}

export interface PatientIndex {
  readonly lastConsultation: Map<string, DemoConsultation>;
  readonly nextAppointment: Map<string, DemoAppointment>;
}

const UPCOMING = new Set(['CONFIRMED', 'PROPOSED', 'IN_PROGRESS']);

export function isUpcoming(appointment: DemoAppointment, now: number = nowMs()): boolean {
  return UPCOMING.has(appointment.status) && Date.parse(appointment.end) > now;
}

/** One pass over appointments and consultations: last completed consultation and next appointment per patient. */
export function buildIndex(db: DemoDb): PatientIndex {
  const now = nowMs();
  const lastConsultation = new Map<string, DemoConsultation>();
  for (const consultation of db.all<DemoConsultation>(COLLECTIONS.consultations)) {
    if (consultation.status !== 'COMPLETED') continue;
    const previous = lastConsultation.get(consultation.patientId);
    if (previous === undefined || (consultation.completedAt ?? '') > (previous.completedAt ?? '')) {
      lastConsultation.set(consultation.patientId, consultation);
    }
  }
  const nextAppointment = new Map<string, DemoAppointment>();
  for (const appointment of db.all<DemoAppointment>(COLLECTIONS.appointments)) {
    if (!isUpcoming(appointment, now)) continue;
    const previous = nextAppointment.get(appointment.patientId);
    if (previous === undefined || appointment.start < previous.start) nextAppointment.set(appointment.patientId, appointment);
  }
  return { lastConsultation, nextAppointment };
}

export function requirePatient(db: DemoDb, id: string): DemoPatient {
  const patient = db.find<DemoPatient>(COLLECTIONS.patients, id);
  if (patient === undefined) throw new DemoHttpError(404, 'PATIENT_NOT_FOUND', 'Patient introuvable.');
  return patient;
}

export function patientConsultations(db: DemoDb, patientId: string): DemoConsultation[] {
  return db
    .all<DemoConsultation>(COLLECTIONS.consultations)
    .filter((consultation) => consultation.patientId === patientId && consultation.status !== 'ABORTED')
    .sort((a, b) => (b.completedAt ?? b.startedAt).localeCompare(a.completedAt ?? a.startedAt));
}

export function patientAppointments(db: DemoDb, patientId: string): DemoAppointment[] {
  return db.all<DemoAppointment>(COLLECTIONS.appointments).filter((appointment) => appointment.patientId === patientId);
}

export function patientDocuments(db: DemoDb, patientId: string): DemoPatientDocument[] {
  return db
    .all<DemoPatientDocument>(COLLECTIONS.patientDocuments)
    .filter((document) => document.patientId === patientId)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export interface ChartAccess {
  readonly mode: DemoPatient['accessMode'];
  readonly clinical: boolean;
  readonly editable: boolean;
  readonly grantExpiresAt: string | null;
  readonly verificationUnavailable: boolean;
}

export function accessOf(patient: DemoPatient): ChartAccess {
  return {
    mode: patient.accessMode,
    clinical: patient.accessMode !== 'OMNICARE_RESTRICTED',
    editable: patient.accessMode === 'EXTERNAL_OWNER',
    grantExpiresAt: patient.accessMode === 'OMNICARE_GRANTED' ? patient.grantExpiresAt : null,
    verificationUnavailable: false,
  };
}

export function recordStatus(patient: DemoPatient): 'READY' | 'PREPARING' | 'UNAVAILABLE' {
  if (patient.mrsReadiness === 'READY') return 'READY';
  return patient.mrsReadiness === 'ACTION_REQUIRED' ? 'UNAVAILABLE' : 'PREPARING';
}

/** Throws the « Accès requis » 403 unless the clinical record may be read. */
export function requireClinical(patient: DemoPatient): void {
  if (accessOf(patient).clinical && recordStatus(patient) === 'READY') return;
  throw new DemoHttpError(403, 'PATIENT_CHART_CLINICAL_ACCESS_REQUIRED', 'Accès clinique requis.');
}

export function identityDto(patient: DemoPatient) {
  const approximate = patient.dateOfBirth === null && patient.approximateAgeYears !== null;
  return {
    firstName: patient.firstName,
    lastName: patient.lastName,
    fullName: `${patient.firstName} ${patient.lastName}`,
    ageYears: approximate ? patient.approximateAgeYears : ageYears(patient.dateOfBirth),
    ageApproximate: approximate,
    sex: patient.sex === 'M' ? 'M' : patient.sex === 'F' ? 'F' : 'OTHER',
    dateOfBirth: patient.dateOfBirth,
    phone: patient.phone,
    email: patient.email,
    address: patient.address,
    practiceIdentifier: patient.practiceIdentifier,
    contactVersion: patient.contactVersion,
  };
}

export function doctorRef(db: DemoDb) {
  const doctor = doctorOf(db);
  return { name: doctor.displayName, specialty: doctor.specialty };
}

export function appointmentRef(db: DemoDb, appointment: DemoAppointment) {
  let locationName: string | null = null;
  try {
    locationName = locationOf(db, appointment.locationId).name;
  } catch {
    locationName = null;
  }
  return {
    id: appointment.id,
    startTime: appointment.start,
    endTime: appointment.end,
    status: appointment.status,
    version: appointment.version,
    locationName,
  };
}

/** Today's confirmed appointment that is starting soon or under way, with no consultation in progress. */
export function startableOf(db: DemoDb, patientId: string): DemoAppointment | null {
  const now = nowMs();
  const today = tunisDay(now);
  const busy = db
    .all<DemoConsultation>(COLLECTIONS.consultations)
    .some((consultation) => consultation.patientId === patientId && (consultation.status === 'IN_PROGRESS' || consultation.status === 'FINALIZING'));
  if (busy) return null;
  return (
    patientAppointments(db, patientId)
      .filter(
        (appointment) =>
          appointment.status === 'CONFIRMED' &&
          appointment.consultationId === null &&
          tunisDay(Date.parse(appointment.start)) === today &&
          now >= Date.parse(appointment.start) - 45 * MINUTE &&
          now <= Date.parse(appointment.end) + HOUR,
      )
      .sort((a, b) => a.start.localeCompare(b.start))[0] ?? null
  );
}

/** Whole-day end date of a prescription line (`yyyy-MM-dd`) or null for a long-term treatment. */
export function lineEndsAt(startDay: string, value: number | null, unit: 'DAY' | 'WEEK' | 'MONTH' | null, longTerm: boolean): string | null {
  if (longTerm || value === null || unit === null) return null;
  const days = unit === 'DAY' ? value : unit === 'WEEK' ? value * 7 : value * 30;
  return addDays(startDay, days);
}
