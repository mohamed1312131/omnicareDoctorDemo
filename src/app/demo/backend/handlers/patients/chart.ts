import { nowMs, tunisDay } from '../../core/clock';
import type { DemoDb } from '../../core/db';
import { DemoHttpError, intParam, notFound } from '../../core/http';
import {
  COLLECTIONS,
  type DemoAppointment,
  type DemoConsultation,
  type DemoPatient,
  type DemoRxLine,
} from '../../seed/model';
import { locationOf } from '../../seed/world';
import {
  accessOf,
  appointmentRef,
  doctorRef,
  identityDto,
  isUpcoming,
  lineEndsAt,
  patientAppointments,
  patientConsultations,
  patientDocuments,
  recordStatus,
  requireClinical,
  startableOf,
} from './shared';

export function chartDto(db: DemoDb, patient: DemoPatient) {
  const consultations = patientConsultations(db, patient.id);
  const completed = consultations.filter((consultation) => consultation.status === 'COMPLETED');
  const upcoming = patientAppointments(db, patient.id)
    .filter((appointment) => isUpcoming(appointment))
    .sort((a, b) => a.start.localeCompare(b.start))[0];
  const startable = startableOf(db, patient.id);
  const access = accessOf(patient);
  const documents = patientDocuments(db, patient.id).length;
  const last = completed[0];
  const inProgress = consultations.find((consultation) => consultation.status === 'IN_PROGRESS' || consultation.status === 'FINALIZING');
  const accessRequest =
    patient.accessMode === 'OMNICARE_RESTRICTED' && (inProgress !== undefined || consultations.length > 0)
      ? {
          request: null,
          used: 0,
          max: 3,
          canRequest: inProgress !== undefined,
          consultationId: (inProgress ?? consultations[0]!).id,
        }
      : null;
  return {
    id: patient.id,
    patientType: patient.patientType,
    identity: identityDto(patient),
    access,
    medicalRecord: { status: recordStatus(patient) },
    schedulable: patient.patientType === 'EXTERNAL',
    nextAppointment: upcoming === undefined ? null : appointmentRef(db, upcoming),
    startableAppointment: startable === null ? null : appointmentRef(db, startable),
    lastConsultation: last === undefined ? null : { id: last.id, date: last.completedAt ?? last.startedAt, status: last.status },
    accessRequest,
    counts: {
      consultations: access.clinical ? completed.length : null,
      documents: access.clinical ? documents : null,
      history: null,
    },
  };
}

export function medicalSummaryDto(db: DemoDb, patient: DemoPatient) {
  requireClinical(patient);
  const hasBody = patient.heightCm !== null || patient.weightKg !== null;
  const current = medications(db, patient, 'current').items;
  return {
    editable: false,
    version: 1,
    essentialInformationShared: true,
    treatmentsShared: true,
    bloodType: patient.bloodType,
    allergies: patient.allergies,
    conditions: patient.conditions,
    allergiesStatus: patient.allergiesStatus,
    conditionsStatus: patient.conditionsStatus,
    treatments: current.map((item) => ({
      name: item.name,
      strength: item.strength,
      dosage: item.dose === null ? null : `${item.dose.amount} ${item.dose.unit}`,
      frequency: item.timesPerDay === null ? item.frequencyText : `${item.timesPerDay}× par jour`,
      startedAt: item.startedAt,
      expectedEndAt: item.endsAt,
    })),
    bodyMeasurements: hasBody
      ? { heightCm: patient.heightCm, weightKg: patient.weightKg, measuredAt: patient.measuredAt }
      : null,
  };
}

function lineDto(line: DemoRxLine) {
  return {
    name: line.name,
    strength: line.strength,
    dose: { amount: line.doseAmount, unit: line.doseUnit },
    route: line.route,
    timesPerDay: line.timesPerDay,
    frequencyText: line.frequencyText,
    duration: line.durationValue === null || line.durationUnit === null ? null : { value: line.durationValue, unit: line.durationUnit },
    longTerm: line.longTerm,
    quantity: line.quantity,
    instructions: line.instructions,
  };
}

interface MedicationItem {
  id: string;
  name: string;
  strength: string | null;
  dose: { amount: number; unit: string } | null;
  route: string | null;
  timesPerDay: number | null;
  frequencyText: string | null;
  duration: { value: number; unit: string } | null;
  longTerm: boolean;
  startedAt: string | null;
  endsAt: string | null;
  prescribedAt: string | null;
}

export function medications(db: DemoDb, patient: DemoPatient, state: 'current' | 'past') {
  requireClinical(patient);
  const today = tunisDay();
  const seen = new Set<string>();
  const current: MedicationItem[] = [];
  const past: MedicationItem[] = [];
  for (const consultation of patientConsultations(db, patient.id)) {
    if (consultation.status !== 'COMPLETED' || consultation.prescription === null) continue;
    const signedAt = consultation.prescription.signedAt ?? consultation.completedAt ?? consultation.startedAt;
    const startDay = tunisDay(Date.parse(signedAt));
    consultation.prescription.lines.forEach((line, position) => {
      const key = `${line.name}|${line.strength ?? ''}`.toLowerCase();
      if (seen.has(key)) return;
      seen.add(key);
      const endsAt = lineEndsAt(startDay, line.durationValue, line.durationUnit, line.longTerm);
      const item: MedicationItem = {
        id: `${consultation.id}:${position}`,
        name: line.name,
        strength: line.strength,
        dose: { amount: line.doseAmount, unit: line.doseUnit },
        route: line.route,
        timesPerDay: line.timesPerDay,
        frequencyText: line.frequencyText,
        duration: line.durationValue === null || line.durationUnit === null ? null : { value: line.durationValue, unit: line.durationUnit },
        longTerm: line.longTerm,
        startedAt: startDay,
        endsAt,
        prescribedAt: signedAt,
      };
      if (line.longTerm || (endsAt !== null && endsAt >= today)) current.push(item);
      else past.push(item);
    });
  }
  return {
    state,
    activeCount: current.length,
    items: state === 'current' ? current : past.slice(0, 40),
  };
}

export function consultationPage(db: DemoDb, patient: DemoPatient, query: URLSearchParams) {
  const access = accessOf(patient);
  const clinical = access.clinical && recordStatus(patient) === 'READY';
  const all = patientConsultations(db, patient.id);
  const size = Math.min(50, Math.max(1, intParam(query.get('size'), 20)));
  const offset = Math.max(0, intParam(query.get('cursor'), 0));
  const slice = all.slice(offset, offset + size);
  const doctor = doctorRef(db);
  const items = slice.map((consultation) => {
    const date = consultation.completedAt ?? consultation.startedAt;
    if (!clinical) {
      return { id: consultation.id, date, status: consultation.status, ownConsultation: true, doctor, clinicalAvailable: false };
    }
    const diagnoses = consultation.note.diagnoses.filter((diagnosis) => diagnosis.status !== 'RULED_OUT').map((diagnosis) => diagnosis.label);
    return {
      id: consultation.id,
      date,
      status: consultation.status,
      ownConsultation: true,
      doctor,
      clinicalAvailable: consultation.status === 'COMPLETED',
      reason: consultation.note.chiefComplaint || null,
      diagnosisSummary: diagnoses.length > 0 ? diagnoses.slice(0, 2).join(', ') : null,
    };
  });
  const next = offset + size < all.length ? String(offset + size) : null;
  return { view: clinical ? 'CLINICAL' : 'ADMINISTRATIVE', items, nextCursor: next, total: all.length };
}

export function consultationDetail(db: DemoDb, patient: DemoPatient, consultationId: string) {
  requireClinical(patient);
  const consultation = db.find<DemoConsultation>(COLLECTIONS.consultations, consultationId);
  if (consultation === undefined || consultation.patientId !== patient.id) throw notFound('Consultation introuvable.');
  const base = {
    id: consultation.id,
    date: consultation.completedAt ?? consultation.startedAt,
    status: consultation.status,
    doctor: doctorRef(db),
  };
  if (consultation.status !== 'COMPLETED') return { ...base, clinicalAvailable: false };
  const note = consultation.note;
  return {
    ...base,
    clinicalAvailable: true,
    chiefComplaint: note.chiefComplaint,
    presentIllness: note.presentIllness,
    examination: note.examination,
    assessment: note.assessment,
    notes: note.notes,
    diagnoses: note.diagnoses,
    medicationDecision: consultation.medicationDecision,
    prescription:
      consultation.prescription === null
        ? null
        : { signedAt: consultation.prescription.signedAt, medications: consultation.prescription.lines.map(lineDto) },
    orders: consultation.orders.map((order) => ({
      category: order.category,
      target: order.category === 'LAB' ? order.items.map((item) => item.label).join(', ') : order.target,
      definition: {
        items:
          order.category === 'LAB'
            ? order.items.map((item, position) => ({
                position: position + 1,
                code: item.code,
                labelFr: item.code === null ? null : item.label,
                freeText: item.code === null ? item.label : null,
              }))
            : [],
        urgent: order.urgent,
        clinicalInfo: order.clinicalInfo,
      },
    })),
    followUp: { decision: consultation.followUp.decision, date: consultation.followUp.date },
    documents: consultation.artifacts.map((artifact) => {
      const certificate = consultation.certificates.find((candidate) => candidate.id === artifact.sourceId);
      return {
        id: artifact.id,
        type: artifact.type,
        startDate: certificate?.startDate ?? null,
        endDate: certificate?.endDate ?? null,
        downloadable: true,
      };
    }),
  };
}

type HistoryKind =
  | 'PATIENT_CREATED' | 'APPOINTMENT_BOOKED' | 'APPOINTMENT_CONFIRMED' | 'APPOINTMENT_CANCELLED'
  | 'APPOINTMENT_COMPLETED' | 'APPOINTMENT_NO_SHOW' | 'CONSULTATION_COMPLETED' | 'DOCUMENT_ADDED' | 'PRESCRIPTION_ISSUED';

interface HistoryEvent {
  id: string;
  kind: HistoryKind;
  occurredAt: string;
  appointmentStart: string | null;
  label: string | null;
  targetType: 'APPOINTMENT' | 'CONSULTATION' | 'DOCUMENT' | null;
  targetId: string | null;
}

export function historyDto(db: DemoDb, patient: DemoPatient) {
  const access = accessOf(patient);
  const clinical = access.clinical && recordStatus(patient) === 'READY';
  const now = nowMs();
  const events: HistoryEvent[] = [];
  const add = (event: HistoryEvent) => {
    if (Date.parse(event.occurredAt) <= now) events.push(event);
  };
  add({
    id: `created:${patient.id}`,
    kind: 'PATIENT_CREATED',
    occurredAt: patient.createdAt,
    appointmentStart: null,
    label: null,
    targetType: null,
    targetId: null,
  });
  for (const appointment of patientAppointments(db, patient.id)) {
    const location = safeLocation(db, appointment);
    const label = location === null ? appointment.reason : `${appointment.reason} · ${location}`;
    const entry = (kind: HistoryKind, occurredAt: string, suffix: string): HistoryEvent => ({
      id: `${appointment.id}:${suffix}`,
      kind,
      occurredAt,
      appointmentStart: appointment.start,
      label,
      targetType: 'APPOINTMENT',
      targetId: appointment.id,
    });
    add(entry('APPOINTMENT_BOOKED', appointment.createdAt, 'booked'));
    if (appointment.status === 'CONFIRMED' || appointment.status === 'IN_PROGRESS') add(entry('APPOINTMENT_CONFIRMED', appointment.confirmedAt, 'confirmed'));
    if (appointment.status === 'CANCELLED' && appointment.cancellation !== null) add(entry('APPOINTMENT_CANCELLED', appointment.cancellation.cancelledAt, 'cancelled'));
    if (appointment.status === 'NO_SHOW') add(entry('APPOINTMENT_NO_SHOW', appointment.end, 'noshow'));
    if (appointment.status === 'COMPLETED' && (!clinical || appointment.consultationId === null)) add(entry('APPOINTMENT_COMPLETED', appointment.end, 'completed'));
  }
  if (clinical) {
    for (const consultation of patientConsultations(db, patient.id)) {
      if (consultation.status !== 'COMPLETED' || consultation.completedAt === null) continue;
      add({
        id: `${consultation.id}:done`,
        kind: 'CONSULTATION_COMPLETED',
        occurredAt: consultation.completedAt,
        appointmentStart: null,
        label: consultation.note.chiefComplaint || null,
        targetType: 'CONSULTATION',
        targetId: consultation.id,
      });
      if (consultation.prescription !== null && consultation.prescription.lines.length > 0) {
        const count = consultation.prescription.lines.length;
        add({
          id: `${consultation.id}:rx`,
          kind: 'PRESCRIPTION_ISSUED',
          occurredAt: consultation.prescription.signedAt ?? consultation.completedAt,
          appointmentStart: null,
          label: `${count} médicament${count > 1 ? 's' : ''}`,
          targetType: 'CONSULTATION',
          targetId: consultation.id,
        });
      }
    }
    for (const document of patientDocuments(db, patient.id)) {
      add({
        id: `${document.id}:added`,
        kind: 'DOCUMENT_ADDED',
        occurredAt: document.createdAt,
        appointmentStart: null,
        label: document.name,
        targetType: 'DOCUMENT',
        targetId: document.id,
      });
    }
  }
  events.sort((a, b) => b.occurredAt.localeCompare(a.occurredAt));
  return { clinicalIncluded: clinical, clinicalUnavailable: false, items: events.slice(0, 120) };
}

function safeLocation(db: DemoDb, appointment: DemoAppointment): string | null {
  try {
    return locationOf(db, appointment.locationId).name;
  } catch {
    return null;
  }
}

export function artifactOwner(db: DemoDb, patient: DemoPatient, consultationId: string, artifactId: string): void {
  requireClinical(patient);
  const consultation = db.find<DemoConsultation>(COLLECTIONS.consultations, consultationId);
  if (consultation === undefined || consultation.patientId !== patient.id) throw notFound('Consultation introuvable.');
  if (!consultation.artifacts.some((artifact) => artifact.id === artifactId)) {
    throw new DemoHttpError(404, 'NOT_FOUND', 'Document introuvable.');
  }
}
