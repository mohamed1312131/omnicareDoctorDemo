import type { DemoDb } from '../../core/db';
import { DemoHttpError } from '../../core/http';
import { nowMs } from '../../core/clock';
import {
  COLLECTIONS,
  type DemoConsultation,
  type DemoPatient,
  type DemoRxLine,
} from '../../seed/model';
import { locationOf } from '../../seed/world';
import {
  ACCESS_REQUEST_MAX,
  liveOf,
  patientAge,
  patientName,
  patientOf,
  type LiveState,
} from './live';

/** Effective access mode of the consultation's patient. */
export function accessModeOf(patient: DemoPatient, live: LiveState): 'EXTERNAL_OWNER' | 'OMNICARE_GRANTED' | 'OMNICARE_RESTRICTED' {
  if (patient.patientType === 'EXTERNAL' || patient.accessMode === 'EXTERNAL_OWNER') return 'EXTERNAL_OWNER';
  return live.access.granted ? 'OMNICARE_GRANTED' : 'OMNICARE_RESTRICTED';
}

function accessRequestState(consultation: DemoConsultation, patient: DemoPatient, live: LiveState) {
  if (accessModeOf(patient, live) === 'EXTERNAL_OWNER') return null;
  const pending = live.access.request?.status === 'PENDING';
  return {
    request: live.access.request,
    used: live.access.used,
    max: ACCESS_REQUEST_MAX,
    canRequest: consultation.status === 'IN_PROGRESS' && !live.access.granted && !pending && live.access.used < ACCESS_REQUEST_MAX,
  };
}

export { accessRequestState };

/** `ActiveConsultation` wire object (GET /doctor/consultations/{id}, start, finish, abort). */
export function toActive(db: DemoDb, consultation: DemoConsultation) {
  const patient = patientOf(db, consultation);
  const live = liveOf(db, consultation.id);
  const mode = accessModeOf(patient, live);
  const readable = mode !== 'OMNICARE_RESTRICTED';
  const age = patientAge(patient);
  return {
    consultationId: consultation.id,
    sourceType: consultation.sourceType,
    sourceId: consultation.appointmentId ?? consultation.id,
    status: consultation.status,
    medicalAccessStatus: readable ? 'ACTIVE' : 'NONE',
    version: consultation.version,
    startedAt: consultation.startedAt,
    completedAt: consultation.completedAt,
    access: { mode },
    patient: {
      chartId: patient.id,
      patientType: patient.patientType,
      firstName: patient.firstName,
      lastName: patient.lastName,
      fullName: patientName(patient),
      ageYears: age,
      ageApproximate: patient.dateOfBirth === null,
      sex: patient.sex,
      dateOfBirth: patient.dateOfBirth,
      addressKnown: patient.address !== null && patient.address.trim() !== '',
    },
    finishState: null,
    sourcePracticeLocationId: consultation.locationId,
    followUpSlot: live.followUpSlot,
    followUp: live.followUpOutcome,
    accessRequest: accessRequestState(consultation, patient, live),
  };
}

export function requireConsultation(db: DemoDb, id: string): DemoConsultation {
  return db.require<DemoConsultation>(COLLECTIONS.consultations, id, 'Consultation introuvable.');
}

export function requireInProgress(db: DemoDb, id: string): DemoConsultation {
  const consultation = requireConsultation(db, id);
  if (consultation.status === 'COMPLETED') {
    throw new DemoHttpError(409, 'CONSULTATION_ALREADY_COMPLETED', 'Cette consultation est déjà terminée.');
  }
  if (consultation.status === 'ABORTED') {
    throw new DemoHttpError(409, 'CONSULTATION_ABORTED', 'Cette consultation a été annulée.');
  }
  return consultation;
}

/* ------------------------------------------------------------------ completed list / detail */

export function toListItem(db: DemoDb, consultation: DemoConsultation) {
  const patient = patientOf(db, consultation);
  return {
    consultationId: consultation.id,
    patient: { displayName: patientName(patient), relationship: null },
    sourceType: consultation.sourceType,
    sourceId: consultation.appointmentId ?? consultation.id,
    status: consultation.status,
    medicalAccessStatus: 'ACTIVE',
    startedAt: consultation.startedAt,
    completedAt: consultation.completedAt ?? consultation.startedAt,
    chartId: patient.id,
  };
}

export function toCompletedDetail(db: DemoDb, consultation: DemoConsultation) {
  const completedAt = consultation.completedAt ?? consultation.startedAt;
  return {
    consultation: toListItem(db, consultation),
    historicalMedicalAccessStatus: 'NOT_AUTHORIZED',
    artifactStatusAvailable: true,
    artifacts: consultation.artifacts.map((artifact) => ({
      artifactId: artifact.id,
      artifactType: artifact.type,
      artifactVersion: artifact.version + 1,
      status: 'FINALIZED',
      renderStatus: 'READY',
      renderVersion: 1,
      createdAt: artifact.createdAt,
      updatedAt: completedAt,
      templateFallback: false,
    })),
  };
}

/* --------------------------------------------------------------------- medical record */

function summaryOf(consultation: DemoConsultation) {
  const note = consultation.note;
  return {
    consultationId: consultation.id,
    recordVersion: note.version,
    schemaVersion: 1,
    occurredAt: consultation.completedAt ?? consultation.startedAt,
    clinicalCodes: [],
    chiefComplaint: note.chiefComplaint,
    history: { presentIllness: note.presentIllness || null, relevantMedicalHistory: note.relevantHistory, relevantDentalHistory: null },
    clinicalFindings: note.examination ? [{ type: 'EXAMINATION', description: note.examination }] : [],
    diagnoses: note.diagnoses.map((diagnosis) => ({ system: 'LOCAL', code: '', label: diagnosis.label, status: diagnosis.status })),
    assessment: note.assessment || null,
    treatmentPlan: [...note.treatmentPlan],
    followUp: {
      required: consultation.followUp.decision !== 'NO_FOLLOW_UP',
      recommendedAt: consultation.followUp.date,
    },
    notes: note.notes,
  };
}

function durationDays(line: DemoRxLine): number | null {
  if (line.durationValue === null || line.durationUnit === null) return null;
  return line.durationValue * (line.durationUnit === 'MONTH' ? 30 : line.durationUnit === 'WEEK' ? 7 : 1);
}

function currentMedications(db: DemoDb, patientId: string, exclude: string) {
  const now = nowMs();
  const seen = new Set<string>();
  const out: unknown[] = [];
  const consultations = completedOf(db, patientId).filter((c) => c.id !== exclude);
  for (const consultation of consultations) {
    const prescribedAt = Date.parse(consultation.completedAt ?? consultation.startedAt);
    for (const line of consultation.prescription?.lines ?? []) {
      const key = `${line.name}|${line.strength ?? ''}`;
      if (seen.has(key)) continue;
      const days = durationDays(line);
      const endsAt = line.longTerm || days === null ? null : prescribedAt + days * 86_400_000;
      if (!line.longTerm && (endsAt === null || endsAt < now)) continue;
      seen.add(key);
      out.push({
        recordVersion: 1,
        status: 'ACTIVE',
        name: line.name,
        code: null,
        strength: line.strength,
        doseAmount: line.doseAmount,
        doseUnit: line.doseUnit,
        dosageText: null,
        route: line.route,
        timesPerDay: line.timesPerDay,
        frequencyText: line.frequencyText,
        startedAt: new Date(prescribedAt).toISOString(),
        expectedEndAt: endsAt === null ? null : new Date(endsAt).toISOString(),
      });
    }
  }
  return out;
}

export function completedOf(db: DemoDb, patientId: string): DemoConsultation[] {
  return db
    .all<DemoConsultation>(COLLECTIONS.consultations)
    .filter((c) => c.patientId === patientId && c.status === 'COMPLETED')
    .sort((a, b) => Date.parse(b.completedAt ?? b.startedAt) - Date.parse(a.completedAt ?? a.startedAt));
}

export function medicalRecordWorkspace(db: DemoDb, consultation: DemoConsultation) {
  const patient = patientOf(db, consultation);
  const live = liveOf(db, consultation.id);
  const mode = accessModeOf(patient, live);
  if (mode === 'OMNICARE_RESTRICTED') {
    throw new DemoHttpError(403, 'CLINICAL_ACCESS_REQUIRED', "L'accès au dossier médical n'est pas autorisé.");
  }
  return {
    consultation: {
      consultationId: consultation.id,
      status: consultation.status,
      medicalAccessStatus: 'ACTIVE',
      version: consultation.version,
    },
    access: {
      state: 'ACTIVE',
      mode,
      expiresAt: mode === 'EXTERNAL_OWNER' ? null : patient.grantExpiresAt,
      sections: {
        ESSENTIAL_INFORMATION: 'AUTHORIZED',
        CURRENT_MEDICATIONS: 'AUTHORIZED',
        CONSULTATION_SUMMARIES: 'AUTHORIZED',
        DOCUMENTS: 'DEFERRED',
      },
    },
    essentialInformation: {
      bloodType: patient.bloodType,
      allergies: [...patient.allergies],
      criticalConditions: [...patient.conditions],
      allergiesStatus: patient.allergiesStatus,
      conditionsStatus: patient.conditionsStatus,
    },
    currentMedications: currentMedications(db, patient.id, consultation.id),
    consultationSummaries: {
      items: completedOf(db, patient.id)
        .filter((c) => c.id !== consultation.id)
        .slice(0, 12)
        .map(summaryOf),
      nextCursor: null,
    },
    documents: { state: 'DEFERRED' },
  };
}

export function locationNameOf(db: DemoDb, locationId: string): string | null {
  return db.find<{ name: string }>(COLLECTIONS.locations, locationId)?.name ?? null;
}

export { locationOf };
