/**
 * Shared domain of the doctor demo. These are NOT wire DTOs: each handler module maps them to the
 * exact contract its screens expect. Collections are named in `COLLECTIONS`.
 */

export const COLLECTIONS = {
  locations: 'locations',
  patients: 'patients',
  appointments: 'appointments',
  bookingRequests: 'bookingRequests',
  consultations: 'consultations',
  patientDocuments: 'patientDocuments',
} as const;

export const DOCTOR_ID = 'demo-doctor';

export interface DemoDoctor {
  readonly id: string;
  readonly firstName: string;
  readonly lastName: string;
  /** « Dr … » as printed in lists and documents. */
  readonly displayName: string;
  readonly specialty: string;
  readonly licenseNumber: string;
  readonly phone: string;
  readonly email: string;
  readonly governorate: string;
  readonly city: string;
  readonly consultationPriceTnd: number;
  readonly createdAt: string;
}

export interface DemoLocation {
  readonly id: string;
  readonly type: 'CABINET';
  readonly name: string;
  readonly governorate: string;
  readonly city: string;
  readonly address: string;
  readonly latitude: number;
  readonly longitude: number;
  readonly publicPhone: string | null;
  readonly wheelchairAccessible: boolean;
  readonly patientInstructions: string | null;
  readonly primary: boolean;
  readonly active: boolean;
  readonly revision: number;
  readonly createdAt: string;
  readonly updatedAt: string;
  readonly gallery: readonly DemoGalleryImage[];
  readonly consultationPriceTnd: number;
}

export interface DemoGalleryImage {
  readonly id: string;
  readonly url: string;
  readonly displayOrder: number;
  readonly createdAt: string;
}

export type DemoSex = 'M' | 'F';
export type SummaryStatus = 'UNKNOWN' | 'NONE_KNOWN' | 'LIST';
export type ChronicCondition = 'HTA' | 'DT2' | 'DYSLIPIDEMIA' | 'ASTHMA' | 'HYPOTHYROIDISM' | 'GERD' | 'ARTHROSIS' | 'ANXIETY';

export interface DemoPatient {
  readonly id: string;
  readonly firstName: string;
  readonly lastName: string;
  readonly sex: DemoSex;
  /** `yyyy-MM-dd`; null when only an approximate age is known. */
  readonly dateOfBirth: string | null;
  readonly approximateAgeYears: number | null;
  /** `+216XXXXXXXX`. */
  readonly phone: string | null;
  readonly email: string | null;
  readonly address: string | null;
  readonly practiceIdentifier: string | null;
  readonly source: 'MANUAL' | 'IMPORTED' | 'OMNICARE';
  readonly patientType: 'EXTERNAL' | 'OMNICARE';
  readonly linkedOmniCareUserId: string | null;
  readonly externalPatientStatus: 'UNCLAIMED' | 'CLAIM_PENDING' | 'CLAIMED';
  readonly possibleOmniCareMatch: boolean;
  readonly possibleDuplicate: boolean;
  readonly mrsReadiness: 'PREPARING' | 'RETRYING' | 'READY' | 'ACTION_REQUIRED';
  readonly accessMode: 'EXTERNAL_OWNER' | 'OMNICARE_GRANTED' | 'OMNICARE_RESTRICTED';
  readonly grantExpiresAt: string | null;
  readonly bloodType: string | null;
  readonly allergies: readonly string[];
  readonly allergiesStatus: SummaryStatus;
  readonly conditions: readonly string[];
  readonly conditionsStatus: SummaryStatus;
  readonly chronic: readonly ChronicCondition[];
  readonly heightCm: number | null;
  readonly weightKg: number | null;
  readonly measuredAt: string | null;
  readonly occupation: 'CHILD' | 'STUDENT' | 'WORKER' | 'RETIRED' | 'HOME';
  readonly contactVersion: number;
  readonly createdAt: string;
  readonly updatedAt: string;
}

export type DemoAppointmentStatus = 'PROPOSED' | 'CONFIRMED' | 'IN_PROGRESS' | 'COMPLETED' | 'CANCELLED' | 'NO_SHOW';

export interface DemoCancellation {
  readonly actor: 'DOCTOR' | 'PATIENT' | 'SECRETARY';
  readonly reasonCode: string;
  readonly cancelledAt: string;
  readonly lateCancellation: boolean;
}

export interface DemoAppointment {
  readonly id: string;
  readonly version: number;
  readonly patientId: string;
  readonly locationId: string;
  readonly start: string;
  readonly end: string;
  readonly durationMinutes: number;
  readonly status: DemoAppointmentStatus;
  /** « Motif » shown in the agenda and pre-filled in the consultation. */
  readonly reason: string;
  /** Who created it: an OmniCare booking request, the doctor (quick booking), the secretary, a follow-up. */
  readonly origin: 'OMNICARE_BOOKING' | 'DOCTOR' | 'SECRETARY' | 'FOLLOW_UP';
  readonly sourceBookingRequestId: string | null;
  readonly followUp: boolean;
  readonly priceTnd: number;
  readonly createdAt: string;
  readonly confirmedAt: string;
  readonly updatedAt: string;
  readonly cancellation: DemoCancellation | null;
  /** Arrival in the waiting room (instant) or null. */
  readonly arrivedAt: string | null;
  readonly consultationId: string | null;
  /** Case template the consultation follows (see clinical-cases.ts). */
  readonly caseId: string;
}

export type DemoBookingRequestStatus =
  | 'PENDING_DOCTOR'
  | 'PENDING_PATIENT_TIME_CONFIRMATION'
  | 'FULFILLED'
  | 'CANCELLED_BY_PATIENT'
  | 'CANCELLED_BY_DOCTOR'
  | 'EXPIRED';

export interface DemoBookingRequest {
  readonly id: string;
  readonly version: number;
  readonly patientId: string;
  readonly locationId: string;
  readonly status: DemoBookingRequestStatus;
  readonly requestedStart: string;
  readonly requestedEnd: string;
  readonly durationMinutes: number;
  readonly proposal: {
    readonly proposalId: string;
    readonly start: string;
    readonly end: string;
    readonly proposedAt: string;
    readonly patientResponseDeadline: string;
  } | null;
  readonly reason: string;
  /** Booked for a family member of the OmniCare account holder (null = the holder). */
  readonly relationship: string | null;
  readonly createdAt: string;
  readonly responseDeadline: string;
  readonly confirmedAppointmentId: string | null;
  readonly cancellation: DemoCancellation | null;
  readonly expiredAt: string | null;
  readonly updatedAt: string;
}

export type DemoConsultationStatus = 'IN_PROGRESS' | 'FINALIZING' | 'COMPLETED' | 'ABORTED';
export type DemoDiagnosisStatus = 'CONFIRMED' | 'PROVISIONAL' | 'RULED_OUT';

export interface DemoVitals {
  readonly systolic: number | null;
  readonly diastolic: number | null;
  readonly heartRate: number | null;
  readonly temperatureC: number | null;
  readonly spo2: number | null;
  readonly weightKg: number | null;
  readonly heightCm: number | null;
  readonly respiratoryRate: number | null;
  readonly capillaryGlucoseGL: number | null;
}

export interface DemoRxLine {
  readonly name: string;
  readonly strength: string | null;
  readonly form: string | null;
  readonly dci: string | null;
  readonly doseAmount: number;
  /** Coded unit: TABLET CAPSULE MG G ML DROP SACHET IU PUFF APPLICATION SUPPOSITORY AMPOULE SPRAY PATCH DOSE. */
  readonly doseUnit: string;
  /** Coded route: ORAL SUBLINGUAL CUTANEOUS IM IV SC INHALED RECTAL OPHTHALMIC AURICULAR NASAL VAGINAL. */
  readonly route: string;
  readonly timesPerDay: number | null;
  readonly frequencyText: string | null;
  readonly durationValue: number | null;
  readonly durationUnit: 'DAY' | 'WEEK' | 'MONTH' | null;
  readonly longTerm: boolean;
  readonly quantity: number | null;
  readonly instructions: string | null;
}

export interface DemoOrderItem {
  /** Official biology nomenclature code (e.g. BEB000070) or null for a free-text item. */
  readonly code: string | null;
  readonly label: string;
}

export interface DemoOrder {
  readonly id: string;
  readonly version: number;
  readonly category: 'LAB' | 'IMAGING' | 'REFERRAL';
  readonly items: readonly DemoOrderItem[];
  /** Free-text target for imaging / referral (e.g. « Radiographie du thorax de face »). */
  readonly target: string;
  readonly urgent: boolean;
  readonly clinicalInfo: string | null;
}

export interface DemoCertificate {
  readonly id: string;
  readonly version: number;
  readonly type: 'SICK_LEAVE_CERTIFICATE' | 'MEDICAL_CERTIFICATE';
  readonly startDate: string | null;
  readonly endDate: string | null;
  readonly text: string;
}

export type DemoArtifactType = 'PRESCRIPTION' | 'SICK_LEAVE_CERTIFICATE' | 'MEDICAL_CERTIFICATE' | 'LAB_ORDER' | 'IMAGING_ORDER';

export interface DemoArtifact {
  readonly id: string;
  readonly type: DemoArtifactType;
  readonly version: number;
  /** id of the order / certificate / prescription it prints. */
  readonly sourceId: string;
  readonly createdAt: string;
}

export interface DemoFollowUp {
  readonly decision: 'NO_FOLLOW_UP' | 'FOLLOW_UP_AS_NEEDED' | 'FOLLOW_UP_AFTER_RESULTS' | 'FOLLOW_UP_IN_PERIOD';
  /** `yyyy-MM-dd` when FOLLOW_UP_IN_PERIOD. */
  readonly date: string | null;
}

export interface DemoClinicalNote {
  readonly version: number;
  readonly chiefComplaint: string;
  readonly presentIllness: string;
  readonly relevantHistory: string | null;
  readonly examination: string;
  readonly vitals: DemoVitals;
  readonly assessment: string;
  readonly diagnoses: readonly { readonly label: string; readonly status: DemoDiagnosisStatus }[];
  readonly treatmentPlan: readonly string[];
  readonly notes: string | null;
}

export interface DemoConsultation {
  readonly id: string;
  readonly version: number;
  readonly appointmentId: string | null;
  readonly patientId: string;
  readonly locationId: string;
  readonly sourceType: 'SCHEDULED_APPOINTMENT' | 'URGENT_CABINET';
  readonly status: DemoConsultationStatus;
  readonly startedAt: string;
  readonly completedAt: string | null;
  readonly caseId: string;
  readonly note: DemoClinicalNote;
  readonly medicationDecision: 'MEDICATION_PRESCRIBED' | 'NO_MEDICATION' | null;
  readonly prescription: {
    readonly id: string;
    readonly version: number;
    readonly signedAt: string | null;
    readonly lines: readonly DemoRxLine[];
  } | null;
  readonly orders: readonly DemoOrder[];
  readonly certificates: readonly DemoCertificate[];
  readonly followUp: DemoFollowUp;
  readonly artifacts: readonly DemoArtifact[];
}

export type DemoPatientDocumentType =
  | 'LAB_RESULT'
  | 'IMAGING'
  | 'PRESCRIPTION_DOCUMENT'
  | 'REFERRAL'
  | 'DISCHARGE_SUMMARY'
  | 'VACCINATION'
  | 'OTHER_MEDICAL_DOCUMENT';

/** A document in the patient's file (uploaded by the doctor or shared by the patient). */
export interface DemoPatientDocument {
  readonly id: string;
  readonly patientId: string;
  readonly type: DemoPatientDocumentType;
  readonly name: string;
  readonly contentType: 'application/pdf' | 'image/jpeg' | 'image/png';
  readonly pageCount: number;
  readonly status: 'AVAILABLE' | 'SCAN_PENDING';
  readonly createdAt: string;
  /** Text drawn on the generated preview pages. */
  readonly previewLines: readonly string[];
  /** Key in `db.files` when the doctor uploaded a real file during the demo. */
  readonly fileKey: string | null;
}
