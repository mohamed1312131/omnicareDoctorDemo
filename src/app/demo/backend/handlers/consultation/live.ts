import type { DemoDb } from '../../core/db';
import type { DemoRequest } from '../../core/http';
import { badRequest } from '../../core/http';
import { ageYears, nowIso } from '../../core/clock';
import { COLLECTIONS, type DemoConsultation, type DemoPatient } from '../../seed/model';
import { fullName } from '../../seed/world';

/** Live (wire-format) state of a consultation started during the demo. */
export const LIVE = 'consultation.live';
export const ACCESS_REQUEST_MAX = 3;

export type SummaryStatus = 'UNKNOWN' | 'NONE_KNOWN' | 'LIST';

export interface ClinicalRecordPayload {
  chiefComplaint: string | null;
  history: { presentIllness: string | null; relevantMedicalHistory: string | null; relevantDentalHistory: string | null };
  clinicalFindings: { type: string; description: string }[];
  diagnoses: { system: string; code: string; label: string; status: string }[];
  assessment: string | null;
  treatmentPlan: string[];
  followUp: { required: boolean; recommendedAt: string | null; decision: string | null };
  notes: string | null;
  medicationDecision: 'MEDICATION_PRESCRIBED' | 'NO_MEDICATION' | null;
  medicalSummaryUpdate?: {
    bloodType: string | null;
    allergies: { status: SummaryStatus; items: string[] } | null;
    conditions: { status: SummaryStatus; items: string[] } | null;
  } | null;
}

export function emptyRecord(): ClinicalRecordPayload {
  return {
    chiefComplaint: null,
    history: { presentIllness: null, relevantMedicalHistory: null, relevantDentalHistory: null },
    clinicalFindings: [],
    diagnoses: [],
    assessment: null,
    treatmentPlan: [],
    followUp: { required: false, recommendedAt: null, decision: null },
    notes: null,
    medicationDecision: null,
    medicalSummaryUpdate: null,
  };
}

export interface RxLine {
  itemId: string;
  replacesItemId: string | null;
  medicationCode: string | null;
  name: string | null;
  strength: string | null;
  dose: { amount: number; unit: string };
  route: string;
  frequency: { timesPerDay: number | null; text: string | null };
  duration: { value: number; unit: 'DAY' | 'WEEK' | 'MONTH' } | null;
  quantity: number | null;
  instructions: string | null;
  longTerm: boolean;
  medicationRef: { system: string; code: string | null; releaseId: string | null; releaseLabel: string | null; ammList: string[] | null };
  form: string | null;
  dci: string | null;
  tableau: string | null;
  gpb: string | null;
  meal: 'BEFORE' | 'DURING' | 'AFTER' | null;
  asNeeded: boolean;
  maxPerDay: number | null;
}

export interface RxState {
  id: string | null;
  version: number;
  status: 'NONE' | 'DRAFT' | 'ACTIVE';
  signedAt: string | null;
  lines: RxLine[];
  generalInstructions: string | null;
}

export interface WireOrder {
  clinicalOrderId: string;
  consultationId: string;
  category: 'LAB' | 'IMAGING' | 'REFERRAL';
  status: 'DRAFT' | 'FINALIZED';
  clinicalOrderVersion: number;
  schemaVersion: number;
  definition: Record<string, unknown> & {
    requestedExamination: string | null;
    requestedStudy: string | null;
    targetSpecialty: string | null;
    items?: Record<string, unknown>[] | null;
    urgent?: boolean | null;
    clinicalInfo?: string | null;
  };
}

export interface WireArtifact {
  artifactId: string;
  consultationId: string;
  artifactType: 'SICK_LEAVE_CERTIFICATE' | 'MEDICAL_CERTIFICATE';
  artifactVersion: number;
  status: 'DRAFT' | 'FINALIZED';
  sourceResourceId: string | null;
  sourceResourceVersion: number | null;
  definition: { certificate: { statement?: string; startDate?: string; endDate?: string; durationDays?: number } };
  renderStatus: 'WAITING_FOR_COMPLETION' | 'READY';
  renderVersion: number;
  checksumSha256: string | null;
  sizeBytes: number | null;
  pageCount: number | null;
  verificationReference: string | null;
  signedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface FollowUpSlot {
  start: string;
  end: string;
  practiceLocationId: string;
  locationName: string | null;
  version: number;
}

export interface FollowUpOutcome {
  status: string;
  appointmentId: string | null;
  start: string;
  end: string;
  locationName: string | null;
  proposalExpiresAt: string | null;
}

export interface LiveState {
  id: string;
  recordVersion: number;
  record: ClinicalRecordPayload;
  rx: RxState;
  orders: WireOrder[];
  certificates: WireArtifact[];
  followUpSlot: FollowUpSlot | null;
  followUpOutcome: FollowUpOutcome | null;
  access: {
    granted: boolean;
    used: number;
    request: { requestId: string; status: string; version: number; createdAt: string; respondedAt: string | null } | null;
  };
}

export function newLive(id: string, grantedAtStart: boolean): LiveState {
  return {
    id,
    recordVersion: 0,
    record: emptyRecord(),
    rx: { id: null, version: 0, status: 'NONE', signedAt: null, lines: [], generalInstructions: null },
    orders: [],
    certificates: [],
    followUpSlot: null,
    followUpOutcome: null,
    access: { granted: grantedAtStart, used: 0, request: null },
  };
}

/** The live state of a consultation, created on first use (a seeded or restored consultation has none). */
export function liveOf(db: DemoDb, consultationId: string): LiveState {
  const found = db.find<LiveState>(LIVE, consultationId);
  if (found !== undefined) return found;
  const consultation = db.find<DemoConsultation>(COLLECTIONS.consultations, consultationId);
  const patient = consultation ? db.find<DemoPatient>(COLLECTIONS.patients, consultation.patientId) : undefined;
  return newLive(consultationId, patient === undefined || patient.accessMode !== 'OMNICARE_RESTRICTED');
}

export function saveLive(db: DemoDb, state: LiveState): LiveState {
  return db.put(LIVE, state);
}

export function bodyOf<T>(request: DemoRequest): T {
  const body = request.body;
  if (typeof body !== 'object' || body === null) throw badRequest('INVALID_BODY', 'Corps de requête invalide.');
  return body as T;
}

export function patientOf(db: DemoDb, consultation: DemoConsultation): DemoPatient {
  return db.require<DemoPatient>(COLLECTIONS.patients, consultation.patientId, 'Patient introuvable.');
}

export function patientAge(patient: DemoPatient): number | null {
  return patient.dateOfBirth !== null ? ageYears(patient.dateOfBirth) : patient.approximateAgeYears;
}

export function patientName(patient: DemoPatient): string {
  return fullName(patient);
}

export { nowIso };
