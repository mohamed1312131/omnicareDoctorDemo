import { addDays, DAY, HOUR, hm, isoWeekday, iso, MINUTE, nowMs, tunisDay, tunisInstant } from '../core/clock';
import type { DemoDb } from '../core/db';
import type { Rng } from '../core/rng';
import {
  ALLERGIES,
  CHRONIC_LABELS,
  CLINICAL_CASES,
  type ClinicalCase,
  LAB,
  type LabKey,
  OTHER_HISTORY,
  rxLine,
} from './clinical-cases';
import {
  COLLECTIONS,
  DOCTOR_ID,
  type ChronicCondition,
  type DemoAppointment,
  type DemoArtifact,
  type DemoBookingRequest,
  type DemoCertificate,
  type DemoConsultation,
  type DemoDoctor,
  type DemoFollowUp,
  type DemoLocation,
  type DemoOrder,
  type DemoPatient,
  type DemoPatientDocument,
  type DemoVitals,
} from './model';
import { EMAIL_DOMAINS, FEMALE_FIRST_NAMES, LAST_NAMES, MALE_FIRST_NAMES, NEIGHBOURHOODS, RELATIONSHIPS } from './names';

/* ------------------------------------------------------------------ constants shared by modules */

export const LOCATION_IDS = {
  menzah: '0b8f6c2e-4a1d-4e7b-9c3f-1a2b3c4d5e01',
  lac: '0b8f6c2e-4a1d-4e7b-9c3f-1a2b3c4d5e02',
} as const;

export const SLOT_MINUTES = 20;
export const DAYS_BACK = 91;
export const DAYS_AHEAD = 35;

/** Weekly opening hours (ISO weekday 1 = Monday). Also served as the availability rules. */
export const WEEKLY_SCHEDULE: readonly {
  readonly weekday: number;
  readonly start: string;
  readonly end: string;
  readonly locationId: string;
}[] = [
  ...[1, 2, 3, 4, 5].map((weekday) => ({ weekday, start: '08:30', end: '12:30', locationId: LOCATION_IDS.menzah })),
  ...[1, 3, 5].map((weekday) => ({ weekday, start: '14:30', end: '18:30', locationId: LOCATION_IDS.menzah })),
  ...[2, 4].map((weekday) => ({ weekday, start: '14:30', end: '18:30', locationId: LOCATION_IDS.lac })),
  { weekday: 6, start: '09:00', end: '13:00', locationId: LOCATION_IDS.lac },
];

export function doctorOf(db: DemoDb): DemoDoctor {
  return db.doc<DemoDoctor>('doctor');
}

export function fullName(patient: Pick<DemoPatient, 'firstName' | 'lastName'>): string {
  return `${patient.firstName} ${patient.lastName}`;
}

export function locationOf(db: DemoDb, id: string): DemoLocation {
  return db.require<DemoLocation>(COLLECTIONS.locations, id);
}

/** Opening blocks of a given Tunis day. Today is always a working day so the demo looks alive. */
export function blocksOf(day: string, today: string = tunisDay()): typeof WEEKLY_SCHEDULE {
  const weekday = isoWeekday(day);
  if (day === today && weekday === 7) return WEEKLY_SCHEDULE.filter((block) => block.weekday === 1);
  return WEEKLY_SCHEDULE.filter((block) => block.weekday === weekday);
}

/* ------------------------------------------------------------------------------ the world */

export function seedWorld(db: DemoDb, rng: Rng): void {
  const now = nowMs();
  const today = tunisDay(now);
  const created = iso(now - 400 * DAY);

  const doctor: DemoDoctor = {
    id: DOCTOR_ID,
    firstName: 'Démo',
    lastName: 'OmniCare',
    displayName: 'Dr Démo OmniCare',
    specialty: 'Médecine générale',
    licenseNumber: 'CNOM-TN-24817',
    phone: '+21671234567',
    email: 'dr.demo@omnicare.tn',
    governorate: 'Ariana',
    city: 'El Menzah 6',
    consultationPriceTnd: 50,
    createdAt: created,
  };
  db.setDoc('doctor', doctor);

  const locations: DemoLocation[] = [
    {
      id: LOCATION_IDS.menzah,
      type: 'CABINET',
      name: 'Cabinet El Menzah 6',
      governorate: 'Ariana',
      city: 'El Menzah 6',
      address: '12 rue Ibn Khaldoun, Immeuble Les Jasmins, 1er étage, El Menzah 6, 2091 Ariana',
      latitude: 36.8466,
      longitude: 10.1745,
      publicPhone: '+21671234567',
      wheelchairAccessible: true,
      patientInstructions: 'Parking gratuit devant l’immeuble. Merci de vous présenter 10 minutes avant l’heure du rendez-vous avec votre carte CNAM.',
      primary: true,
      active: true,
      revision: 3,
      createdAt: created,
      updatedAt: iso(now - 40 * DAY),
      gallery: [],
      consultationPriceTnd: 50,
    },
    {
      id: LOCATION_IDS.lac,
      type: 'CABINET',
      name: 'Cabinet Les Berges du Lac 2',
      governorate: 'Tunis',
      city: 'Les Berges du Lac 2',
      address: 'Résidence Le Prestige, bloc B, rue du Lac Turkana, Les Berges du Lac 2, 1053 Tunis',
      latitude: 36.8432,
      longitude: 10.2721,
      publicPhone: '+21670987654',
      wheelchairAccessible: false,
      patientInstructions: 'Accès par l’entrée B, ascenseur jusqu’au 3e étage.',
      primary: false,
      active: true,
      revision: 2,
      createdAt: iso(now - 200 * DAY),
      updatedAt: iso(now - 60 * DAY),
      gallery: [],
      consultationPriceTnd: 60,
    },
  ];
  locations.forEach((location) => db.put(COLLECTIONS.locations, location));

  const patients = generatePatients(rng, 340, now);
  patients.forEach((patient) => db.put(COLLECTIONS.patients, patient));

  const occupied = new Set<string>();
  const lastVisit = new Map<string, number>();
  const appointments: DemoAppointment[] = [];
  const consultations: DemoConsultation[] = [];
  const requests: DemoBookingRequest[] = [];

  for (let offset = -DAYS_BACK; offset <= DAYS_AHEAD; offset++) {
    const day = addDays(today, offset);
    for (const block of blocksOf(day, today)) {
      for (let minute = hm(block.start); minute + SLOT_MINUTES <= hm(block.end); minute += SLOT_MINUTES) {
        if (!rng.chance(fillRate(offset))) continue;
        const start = tunisInstant(day, minute);
        const patient = pickPatient(rng, patients, lastVisit, start);
        if (patient === null) continue;
        lastVisit.set(patient.id, start);
        const clinicalCase = pickCase(rng, patient, day);
        const appointment = buildAppointment(rng, patient, clinicalCase, block.locationId, start, now, offset, requests);
        occupied.add(slotKey(block.locationId, start));
        appointments.push(appointment);
        if (appointment.status === 'COMPLETED') {
          const consultation = buildConsultation(rng, patient, appointment, clinicalCase, now);
          consultations.push(consultation);
          appointments[appointments.length - 1] = { ...appointment, consultationId: consultation.id };
        }
      }
    }
  }

  // Today's live state: patients who already arrived for the next appointments.
  const upcomingToday = appointments
    .filter((a) => tunisDay(Date.parse(a.start)) === today && a.status === 'CONFIRMED' && Date.parse(a.end) > now)
    .sort((a, b) => a.start.localeCompare(b.start));
  upcomingToday.slice(0, 3).forEach((appointment, index) => {
    const start = Date.parse(appointment.start);
    if (start - now < 70 * MINUTE) {
      const arrived = Math.min(now - (4 + index * 6) * MINUTE, start - 5 * MINUTE);
      const position = appointments.indexOf(appointment);
      appointments[position] = { ...appointment, arrivedAt: iso(Math.min(arrived, now - MINUTE)) };
    }
  });

  appointments.forEach((appointment) => db.put(COLLECTIONS.appointments, appointment));
  consultations.forEach((consultation) => db.put(COLLECTIONS.consultations, consultation));

  addOpenRequests(rng, patients, occupied, requests, now, today);
  requests.forEach((request) => db.put(COLLECTIONS.bookingRequests, request));

  buildPatientDocuments(rng, patients, consultations, now).forEach((document) =>
    db.put(COLLECTIONS.patientDocuments, document),
  );
}

/* -------------------------------------------------------------------------- patients */

const CHRONIC_BY_AGE: readonly (readonly [ChronicCondition, number, number])[] = [
  // condition, min age, probability
  ['HTA', 40, 0.32],
  ['DT2', 40, 0.22],
  ['DYSLIPIDEMIA', 35, 0.2],
  ['ASTHMA', 5, 0.07],
  ['HYPOTHYROIDISM', 25, 0.07],
  ['GERD', 20, 0.1],
  ['ARTHROSIS', 55, 0.25],
  ['ANXIETY', 18, 0.08],
];

function generatePatients(rng: Rng, count: number, now: number): DemoPatient[] {
  const patients: DemoPatient[] = [];
  const usedPhones = new Set<string>();
  for (let index = 0; index < count; index++) {
    const sex = rng.chance(0.54) ? 'F' : 'M';
    const firstName = rng.pick(sex === 'F' ? FEMALE_FIRST_NAMES : MALE_FIRST_NAMES);
    const lastName = rng.pick(LAST_NAMES);
    const age = rng.weighted<number>([
      [rng.int(0, 2), 4],
      [rng.int(3, 12), 9],
      [rng.int(13, 17), 5],
      [rng.int(18, 39), 30],
      [rng.int(40, 64), 32],
      [rng.int(65, 92), 20],
    ]);
    const approximate = age >= 18 && rng.chance(0.06);
    const birthDay = addDays(tunisDay(now), -(age * 365 + rng.int(0, 364)));
    const isOmniCare = rng.chance(0.24);
    const chronic = CHRONIC_BY_AGE.filter(([, minAge, probability]) => age >= minAge && rng.chance(probability)).map(([c]) => c);
    let phone: string | null = null;
    if (age >= 16 || rng.chance(0.85)) {
      do phone = `+216${rng.pick(['2', '5', '9', '4'])}${String(rng.int(0, 9999999)).padStart(7, '0')}`;
      while (usedPhones.has(phone));
      usedPhones.add(phone);
    }
    const place = rng.pick(NEIGHBOURHOODS);
    const allergies = rng.chance(0.18) ? rng.sample(ALLERGIES, rng.int(1, 2)) : [];
    const conditions = [...chronic.map((c) => CHRONIC_LABELS[c]), ...(rng.chance(0.2) ? [rng.pick(OTHER_HISTORY)] : [])];
    const heightCm = age < 2 ? rng.int(55, 85) : age < 13 ? rng.int(90, 155) : age < 18 ? rng.int(150, 182) : sex === 'F' ? rng.int(152, 176) : rng.int(165, 190);
    const bmi = age < 13 ? 16 + rng.next() * 3 : 21 + rng.next() * 9 + (chronic.includes('DT2') ? 3 : 0);
    const createdAt = now - rng.int(20, 1100) * DAY;
    const omniCareGrant = isOmniCare && rng.chance(0.8);
    const emailUser = `${firstName}.${lastName}`.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z.]/g, '');
    patients.push({
      id: rng.uuid(),
      firstName,
      lastName,
      sex,
      dateOfBirth: approximate ? null : birthDay,
      approximateAgeYears: approximate ? age : null,
      phone,
      email: age >= 18 && rng.chance(0.55) ? `${emailUser}${rng.int(1, 99)}@${rng.pick(EMAIL_DOMAINS)}` : null,
      address: rng.chance(0.8) ? `${rng.int(1, 120)} ${place.street}, ${place.area}, ${place.code} ${place.city}` : null,
      practiceIdentifier: rng.chance(0.45) ? `D-${String(1200 + index).padStart(5, '0')}` : null,
      source: isOmniCare ? 'OMNICARE' : rng.chance(0.25) ? 'IMPORTED' : 'MANUAL',
      patientType: isOmniCare ? 'OMNICARE' : 'EXTERNAL',
      linkedOmniCareUserId: isOmniCare ? rng.uuid() : null,
      externalPatientStatus: isOmniCare ? 'CLAIMED' : rng.chance(0.04) ? 'CLAIM_PENDING' : 'UNCLAIMED',
      possibleOmniCareMatch: !isOmniCare && rng.chance(0.06),
      possibleDuplicate: rng.chance(0.015),
      mrsReadiness: rng.weighted([['READY', 96], ['PREPARING', 2], ['RETRYING', 1], ['ACTION_REQUIRED', 1]] as const),
      accessMode: isOmniCare ? (omniCareGrant ? 'OMNICARE_GRANTED' : 'OMNICARE_RESTRICTED') : 'EXTERNAL_OWNER',
      grantExpiresAt: omniCareGrant ? iso(now + rng.int(20, 300) * DAY) : null,
      bloodType: rng.chance(0.7) ? rng.weighted([['O+', 36], ['A+', 30], ['B+', 16], ['AB+', 5], ['O-', 5], ['A-', 5], ['B-', 2], ['AB-', 1]] as const) : null,
      allergies,
      allergiesStatus: allergies.length > 0 ? 'LIST' : rng.chance(0.7) ? 'NONE_KNOWN' : 'UNKNOWN',
      conditions,
      conditionsStatus: conditions.length > 0 ? 'LIST' : rng.chance(0.6) ? 'NONE_KNOWN' : 'UNKNOWN',
      chronic,
      heightCm,
      weightKg: Math.round(((bmi * heightCm * heightCm) / 10000) * 10) / 10,
      measuredAt: iso(now - rng.int(5, 120) * DAY),
      occupation: age < 6 ? 'CHILD' : age < 24 ? 'STUDENT' : age >= 62 ? 'RETIRED' : rng.chance(0.82) ? 'WORKER' : 'HOME',
      contactVersion: 1,
      createdAt: iso(createdAt),
      updatedAt: iso(createdAt + rng.int(0, 15) * DAY),
    });
  }
  return patients;
}

function ageOf(patient: DemoPatient): number {
  if (patient.approximateAgeYears !== null) return patient.approximateAgeYears;
  const today = tunisDay();
  const dob = patient.dateOfBirth ?? today;
  let age = Number(today.slice(0, 4)) - Number(dob.slice(0, 4));
  if (today.slice(5) < dob.slice(5)) age -= 1;
  return age;
}

function pickPatient(rng: Rng, patients: readonly DemoPatient[], lastVisit: Map<string, number>, start: number): DemoPatient | null {
  for (let attempt = 0; attempt < 12; attempt++) {
    const candidate = rng.pick(patients);
    const weight = 1 + candidate.chronic.length * 0.8;
    if (!rng.chance(Math.min(1, weight / 3))) continue;
    const previous = lastVisit.get(candidate.id);
    if (previous !== undefined && Math.abs(start - previous) < 12 * DAY) continue;
    return candidate;
  }
  return null;
}

function pickCase(rng: Rng, patient: DemoPatient, day: string): ClinicalCase {
  const age = ageOf(patient);
  const month = Number(day.slice(5, 7));
  const winter = month >= 11 || month <= 3;
  const candidates = CLINICAL_CASES.filter(
    (c) =>
      age >= c.ages[0] &&
      age <= c.ages[1] &&
      (c.sex === undefined || c.sex === patient.sex) &&
      (c.chronic === undefined || patient.chronic.includes(c.chronic)) &&
      (c.id !== 'renouvellement' || patient.chronic.length > 0),
  );
  const pool = candidates.length > 0 ? candidates : CLINICAL_CASES.filter((c) => c.id === 'rhinopharyngite');
  return rng.weighted(
    pool.map((c) => [c, c.weight * (c.winter && winter ? 2 : 1) * (c.chronic ? 3 : 1)] as const),
  );
}

/* ---------------------------------------------------------------------- appointments */

function fillRate(offset: number): number {
  if (offset < 0) return 0.68;
  if (offset === 0) return 0.82;
  if (offset <= 7) return 0.55;
  if (offset <= 14) return 0.36;
  if (offset <= 21) return 0.2;
  return 0.1;
}

function slotKey(locationId: string, start: number): string {
  return `${locationId}|${start}`;
}

function buildAppointment(
  rng: Rng,
  patient: DemoPatient,
  clinicalCase: ClinicalCase,
  locationId: string,
  start: number,
  now: number,
  offset: number,
  requests: DemoBookingRequest[],
): DemoAppointment {
  const end = start + SLOT_MINUTES * MINUTE;
  const createdAt = start - rng.int(1, 18) * DAY - rng.int(0, 10) * HOUR;
  const fromOmniCare = patient.patientType === 'OMNICARE' && rng.chance(0.85);
  const id = rng.uuid();
  let requestId: string | null = null;
  if (fromOmniCare) {
    requestId = rng.uuid();
    const respondedAt = createdAt + rng.int(1, 20) * HOUR;
    requests.push({
      id: requestId,
      version: 2,
      patientId: patient.id,
      locationId,
      status: 'FULFILLED',
      requestedStart: iso(start),
      requestedEnd: iso(end),
      durationMinutes: SLOT_MINUTES,
      proposal: null,
      reason: clinicalCase.reason,
      relationship: ageOf(patient) < 16 ? 'Enfant' : null,
      createdAt: iso(createdAt),
      responseDeadline: iso(createdAt + 48 * HOUR),
      confirmedAppointmentId: id,
      cancellation: null,
      expiredAt: null,
      updatedAt: iso(respondedAt),
    });
  }
  let status: DemoAppointment['status'] = 'CONFIRMED';
  let cancellation: DemoAppointment['cancellation'] = null;
  let arrivedAt: string | null = null;
  const roll = rng.next();
  if (end <= now) {
    if (roll < 0.05) status = 'NO_SHOW';
    else if (roll < 0.13) status = 'CANCELLED';
    else {
      status = 'COMPLETED';
      arrivedAt = iso(start - rng.int(2, 25) * MINUTE);
    }
  } else if (offset > 0 && roll < 0.04) status = 'CANCELLED';
  if (status === 'CANCELLED') {
    const patientSide = rng.chance(0.75);
    const cancelledAt = start - rng.int(2, 72) * HOUR;
    cancellation = {
      actor: patientSide ? 'PATIENT' : rng.chance(0.5) ? 'DOCTOR' : 'SECRETARY',
      reasonCode: patientSide ? 'PATIENT_REQUESTED' : rng.pick(['DOCTOR_UNAVAILABLE', 'SCHEDULE_CONFLICT', 'CABINET_UNAVAILABLE']),
      cancelledAt: iso(Math.min(cancelledAt, now - HOUR)),
      lateCancellation: start - cancelledAt < 24 * HOUR,
    };
  }
  const location = locationId === LOCATION_IDS.lac ? 60 : 50;
  return {
    id,
    version: status === 'CONFIRMED' ? 1 : 2,
    patientId: patient.id,
    locationId,
    start: iso(start),
    end: iso(end),
    durationMinutes: SLOT_MINUTES,
    status,
    reason: clinicalCase.reason,
    origin: fromOmniCare ? 'OMNICARE_BOOKING' : rng.chance(0.5) ? 'SECRETARY' : 'DOCTOR',
    sourceBookingRequestId: requestId,
    followUp: clinicalCase.chronic !== undefined && rng.chance(0.4),
    priceTnd: location,
    createdAt: iso(createdAt),
    confirmedAt: iso(createdAt + rng.int(1, 20) * HOUR),
    updatedAt: iso(Math.min(now, status === 'CONFIRMED' ? createdAt + HOUR : end + 30 * MINUTE)),
    cancellation,
    arrivedAt,
    consultationId: null,
    caseId: clinicalCase.id,
  };
}

/* --------------------------------------------------------------------- consultations */

function buildConsultation(
  rng: Rng,
  patient: DemoPatient,
  appointment: DemoAppointment,
  clinicalCase: ClinicalCase,
  now: number,
): DemoConsultation {
  const start = Date.parse(appointment.start);
  const startedAt = start + rng.int(-5, 12) * MINUTE;
  const completedAt = Math.min(startedAt + rng.int(11, 28) * MINUTE, now - MINUTE);
  const day = tunisDay(start);
  const age = ageOf(patient);
  const rxChoice = rng.pick(clinicalCase.prescriptions);
  const lines = rxChoice.map(rxLine);
  const consultationId = rng.uuid();
  const orders: DemoOrder[] = [];
  if (clinicalCase.lab && rng.chance(clinicalCase.lab.probability)) {
    orders.push({
      id: rng.uuid(),
      version: 1,
      category: 'LAB',
      items: clinicalCase.lab.acts.map((key) => ({ code: LAB[key].code, label: LAB[key].label })),
      target: clinicalCase.lab.acts.map((key) => LAB[key].label.split(' (')[0]).join(', '),
      urgent: false,
      clinicalInfo: clinicalCase.lab.clinicalInfo,
    });
  }
  if (clinicalCase.imaging && rng.chance(clinicalCase.imaging.probability)) {
    orders.push({
      id: rng.uuid(),
      version: 1,
      category: 'IMAGING',
      items: [],
      target: rng.pick(clinicalCase.imaging.targets),
      urgent: false,
      clinicalInfo: clinicalCase.imaging.clinicalInfo,
    });
  }
  if (clinicalCase.referral && rng.chance(clinicalCase.referral.probability)) {
    orders.push({ id: rng.uuid(), version: 1, category: 'REFERRAL', items: [], target: rng.pick(clinicalCase.referral.targets), urgent: false, clinicalInfo: null });
  }
  const certificates: DemoCertificate[] = [];
  const working = patient.occupation === 'WORKER' || patient.occupation === 'STUDENT';
  if (clinicalCase.sickLeaveDays && working && rng.chance(clinicalCase.sickLeaveProbability ?? 0)) {
    const days = rng.int(clinicalCase.sickLeaveDays[0], clinicalCase.sickLeaveDays[1]);
    certificates.push({
      id: rng.uuid(),
      version: 1,
      type: 'SICK_LEAVE_CERTIFICATE',
      startDate: day,
      endDate: addDays(day, days - 1),
      text: `Arrêt de travail de ${days} jour${days > 1 ? 's' : ''}, sorties autorisées.`,
    });
  }
  if (clinicalCase.medicalCertificate) {
    certificates.push({ id: rng.uuid(), version: 1, type: 'MEDICAL_CERTIFICATE', startDate: day, endDate: null, text: clinicalCase.medicalCertificate });
  }
  const decision = rng.weighted(clinicalCase.followUp);
  const followUp: DemoFollowUp = {
    decision,
    date: decision === 'FOLLOW_UP_IN_PERIOD' ? addDays(day, rng.int(clinicalCase.followUpDays?.[0] ?? 14, clinicalCase.followUpDays?.[1] ?? 30)) : null,
  };
  const prescriptionId = lines.length > 0 ? rng.uuid() : null;
  const artifactAt = iso(completedAt);
  const artifacts: DemoArtifact[] = [];
  if (prescriptionId !== null) artifacts.push({ id: rng.uuid(), type: 'PRESCRIPTION', version: 1, sourceId: prescriptionId, createdAt: artifactAt });
  for (const order of orders) {
    if (order.category === 'LAB') artifacts.push({ id: rng.uuid(), type: 'LAB_ORDER', version: 1, sourceId: order.id, createdAt: artifactAt });
    if (order.category === 'IMAGING') artifacts.push({ id: rng.uuid(), type: 'IMAGING_ORDER', version: 1, sourceId: order.id, createdAt: artifactAt });
  }
  for (const certificate of certificates) artifacts.push({ id: rng.uuid(), type: certificate.type, version: 1, sourceId: certificate.id, createdAt: artifactAt });

  return {
    id: consultationId,
    version: 6,
    appointmentId: appointment.id,
    patientId: patient.id,
    locationId: appointment.locationId,
    sourceType: 'SCHEDULED_APPOINTMENT',
    status: 'COMPLETED',
    startedAt: iso(startedAt),
    completedAt: iso(completedAt),
    caseId: clinicalCase.id,
    note: {
      version: 3,
      chiefComplaint: rng.pick(clinicalCase.chiefComplaint),
      presentIllness: rng.pick(clinicalCase.presentIllness),
      relevantHistory: patient.conditions.length > 0 ? `Antécédents : ${patient.conditions.join(', ')}.` : null,
      examination: rng.pick(clinicalCase.examination),
      vitals: vitalsFor(rng, patient, clinicalCase, age),
      assessment: rng.pick(clinicalCase.assessment),
      diagnoses: rng.pick(clinicalCase.diagnoses),
      treatmentPlan: clinicalCase.treatmentPlan,
      notes: rng.chance(0.2) ? rng.pick(['Patient informé des signes devant amener à reconsulter.', 'Conseils hygiéno-diététiques remis par écrit.', 'Accompagné(e) d’un parent.', 'Bonne compréhension du traitement.']) : null,
    },
    medicationDecision: lines.length > 0 ? 'MEDICATION_PRESCRIBED' : 'NO_MEDICATION',
    prescription: prescriptionId === null ? null : { id: prescriptionId, version: 2, signedAt: iso(completedAt - MINUTE), lines },
    orders,
    certificates,
    followUp,
    artifacts,
  };
}

function vitalsFor(rng: Rng, patient: DemoPatient, clinicalCase: ClinicalCase, age: number): DemoVitals {
  const hypertensive = patient.chronic.includes('HTA');
  const adult = age >= 16;
  const fever = clinicalCase.fever === true && rng.chance(0.7);
  return {
    systolic: adult ? (hypertensive ? rng.int(128, 158) : rng.int(108, 134)) : null,
    diastolic: adult ? (hypertensive ? rng.int(78, 96) : rng.int(64, 84)) : null,
    heartRate: age < 3 ? rng.int(100, 135) : age < 12 ? rng.int(80, 110) : rng.int(62, fever ? 104 : 88),
    temperatureC: Math.round((fever ? 38.1 + rng.next() * 1.5 : 36.5 + rng.next() * 0.7) * 10) / 10,
    spo2: rng.int(clinicalCase.id === 'asthme' ? 94 : 96, 99),
    weightKg: patient.weightKg === null ? null : Math.round((patient.weightKg + (rng.next() - 0.5) * 2) * 10) / 10,
    heightCm: patient.heightCm,
    respiratoryRate: rng.chance(0.4) ? rng.int(14, 20) : null,
    capillaryGlucoseGL: patient.chronic.includes('DT2') ? Math.round((1.1 + rng.next() * 0.8) * 100) / 100 : null,
  };
}

/* ----------------------------------------------------------------- open booking requests */

function addOpenRequests(
  rng: Rng,
  patients: readonly DemoPatient[],
  occupied: Set<string>,
  requests: DemoBookingRequest[],
  now: number,
  today: string,
): void {
  const omniCarePatients = patients.filter((patient) => patient.patientType === 'OMNICARE');
  const freeSlot = (minDays: number, maxDays: number): { start: number; locationId: string } | null => {
    for (let attempt = 0; attempt < 60; attempt++) {
      const day = addDays(today, rng.int(minDays, maxDays));
      const blocks = blocksOf(day, today);
      if (blocks.length === 0) continue;
      const block = rng.pick(blocks);
      const slots = (hm(block.end) - hm(block.start)) / SLOT_MINUTES;
      const start = tunisInstant(day, hm(block.start) + rng.int(0, slots - 1) * SLOT_MINUTES);
      if (start < now + 2 * HOUR || occupied.has(slotKey(block.locationId, start))) continue;
      occupied.add(slotKey(block.locationId, start));
      return { start, locationId: block.locationId };
    }
    return null;
  };
  const reasons = CLINICAL_CASES.filter((c) => !c.chronic).map((c) => c.reason);
  const make = (status: DemoBookingRequest['status'], createdAt: number, slot: { start: number; locationId: string }): DemoBookingRequest => {
    const patient = rng.pick(omniCarePatients);
    return {
      id: rng.uuid(),
      version: status === 'PENDING_DOCTOR' ? 1 : 2,
      patientId: patient.id,
      locationId: slot.locationId,
      status,
      requestedStart: iso(slot.start),
      requestedEnd: iso(slot.start + SLOT_MINUTES * MINUTE),
      durationMinutes: SLOT_MINUTES,
      proposal: null,
      reason: rng.pick(reasons),
      relationship: rng.chance(0.15) ? rng.pick(RELATIONSHIPS) : null,
      createdAt: iso(createdAt),
      responseDeadline: iso(createdAt + 48 * HOUR),
      confirmedAppointmentId: null,
      cancellation: null,
      expiredAt: null,
      updatedAt: iso(createdAt),
    };
  };

  for (let index = 0; index < 14; index++) {
    const slot = freeSlot(1, 14);
    if (slot === null) continue;
    requests.push(make('PENDING_DOCTOR', now - rng.int(20, 46 * 60) * MINUTE, slot));
  }
  for (let index = 0; index < 4; index++) {
    const original = freeSlot(2, 10);
    const proposed = freeSlot(2, 12);
    if (original === null || proposed === null) continue;
    const createdAt = now - rng.int(6, 40) * HOUR;
    const proposedAt = Math.min(createdAt + rng.int(1, 5) * HOUR, now - 30 * MINUTE);
    const request = make('PENDING_PATIENT_TIME_CONFIRMATION', createdAt, original);
    requests.push({
      ...request,
      locationId: proposed.locationId,
      proposal: {
        proposalId: rng.uuid(),
        start: iso(proposed.start),
        end: iso(proposed.start + SLOT_MINUTES * MINUTE),
        proposedAt: iso(proposedAt),
        patientResponseDeadline: iso(proposedAt + 24 * HOUR),
      },
      updatedAt: iso(proposedAt),
    });
  }
  const past = (status: DemoBookingRequest['status'], count: number) => {
    for (let index = 0; index < count; index++) {
      const createdAt = now - rng.int(3, DAYS_BACK - 2) * DAY;
      const start = createdAt + rng.int(2, 9) * DAY;
      const request = make(status, createdAt, { start: start - (start % (SLOT_MINUTES * MINUTE)), locationId: rng.pick([LOCATION_IDS.menzah, LOCATION_IDS.lac]) });
      const closedAt = createdAt + rng.int(2, 47) * HOUR;
      requests.push({
        ...request,
        cancellation:
          status === 'CANCELLED_BY_DOCTOR'
            ? { actor: 'DOCTOR', reasonCode: rng.pick(['DOCTOR_UNAVAILABLE', 'SCHEDULE_CONFLICT', 'CABINET_UNAVAILABLE']), cancelledAt: iso(closedAt), lateCancellation: false }
            : status === 'CANCELLED_BY_PATIENT'
              ? { actor: 'PATIENT', reasonCode: 'PATIENT_REQUESTED', cancelledAt: iso(closedAt), lateCancellation: false }
              : null,
        expiredAt: status === 'EXPIRED' ? iso(createdAt + 48 * HOUR) : null,
        updatedAt: iso(status === 'EXPIRED' ? createdAt + 48 * HOUR : closedAt),
      });
    }
  };
  past('CANCELLED_BY_DOCTOR', 8);
  past('CANCELLED_BY_PATIENT', 7);
  past('EXPIRED', 5);
}

/* -------------------------------------------------------------------- patient documents */

/** Plausible result line for a lab act (value + reference range). */
export function labResultLine(rng: Rng, key: LabKey): string {
  const value = (min: number, max: number, digits = 1) => (min + rng.next() * (max - min)).toFixed(digits).replace('.', ',');
  const results: Readonly<Record<LabKey, () => string>> = {
    nfs: () => `Hémoglobine : ${value(10.8, 15.6)} g/dl (12 – 16) · Leucocytes : ${value(4.5, 11.8)} G/l · Plaquettes : ${rng.int(160, 380)} G/l`,
    vs: () => `Vitesse de sédimentation (1re heure) : ${rng.int(4, 38)} mm (< 20)`,
    crp: () => `CRP : ${value(0.5, 48)} mg/l (< 6)`,
    glycemie: () => `Glycémie à jeun : ${value(0.82, 1.7, 2)} g/l (0,70 – 1,10)`,
    hba1c: () => `HbA1c : ${value(5.6, 8.9)} % (< 7 chez le diabétique)`,
    creat: () => `Créatinine : ${rng.int(55, 118)} µmol/l (45 – 110)`,
    uree: () => `Urée : ${value(0.18, 0.48, 2)} g/l (0,15 – 0,45)`,
    cholTotal: () => `Cholestérol total : ${value(1.55, 2.75, 2)} g/l (< 2,00)`,
    hdl: () => `HDL-cholestérol : ${value(0.38, 0.72, 2)} g/l (> 0,40)`,
    ldl: () => `LDL-cholestérol : ${value(0.95, 1.95, 2)} g/l (< 1,60)`,
    tg: () => `Triglycérides : ${value(0.6, 2.3, 2)} g/l (< 1,50)`,
    tsh: () => `TSH : ${value(0.6, 5.8, 2)} mUI/l (0,40 – 4,00)`,
    ft4: () => `T4 libre : ${value(9.5, 19.5)} pmol/l (9 – 19)`,
    asat: () => `ASAT : ${rng.int(14, 48)} UI/l (< 40)`,
    alat: () => `ALAT : ${rng.int(12, 55)} UI/l (< 41)`,
    ggt: () => `GGT : ${rng.int(12, 70)} UI/l (< 55)`,
    uric: () => `Acide urique : ${rng.int(210, 470)} µmol/l (< 420)`,
    ferritine: () => `Ferritine : ${rng.int(6, 180)} ng/ml (15 – 150)`,
    fer: () => `Fer sérique : ${rng.int(6, 28)} µmol/l (10 – 30)`,
    vitD: () => `25-OH vitamine D : ${rng.int(9, 42)} ng/ml (30 – 100)`,
    psa: () => `PSA total : ${value(0.4, 4.6, 2)} ng/ml (< 4)`,
    k: () => `Potassium : ${value(3.5, 5.1)} mmol/l (3,5 – 5,0)`,
    na: () => `Sodium : ${rng.int(135, 145)} mmol/l (135 – 145)`,
    microalb: () => `Microalbuminurie : ${rng.int(5, 45)} mg/24 h (< 30)`,
    ecbu: () => rng.chance(0.6) ? `ECBU : leucocyturie ${rng.int(10, 100)}/mm³, culture positive à E. coli 10⁵ UFC/ml, sensible à la fosfomycine` : 'ECBU : absence de leucocyturie significative, culture stérile',
  };
  return results[key]();
}

function buildPatientDocuments(rng: Rng, patients: readonly DemoPatient[], consultations: readonly DemoConsultation[], now: number): DemoPatientDocument[] {
  const documents: DemoPatientDocument[] = [];
  const byId = new Map(patients.map((patient) => [patient.id, patient]));
  const labKeyByCode = new Map<string, LabKey>(Object.entries(LAB).map(([key, act]) => [act.label, key as LabKey]));
  for (const consultation of consultations) {
    const completedAt = Date.parse(consultation.completedAt ?? consultation.startedAt);
    if (now - completedAt < 4 * DAY) continue;
    for (const order of consultation.orders) {
      if (order.category === 'LAB' && rng.chance(0.55)) {
        documents.push({
          id: rng.uuid(),
          patientId: consultation.patientId,
          type: 'LAB_RESULT',
          name: `Résultats d’analyses – ${rng.pick(['Laboratoire Pasteur', 'Laboratoire El Menzah', 'Laboratoire Ibn Sina', 'Biolab Tunis'])}`,
          contentType: 'application/pdf',
          pageCount: order.items.length > 6 ? 2 : 1,
          status: 'AVAILABLE',
          createdAt: iso(completedAt + rng.int(1, 4) * DAY),
          previewLines: order.items.map((item) => labResultLine(rng, labKeyByCode.get(item.label) ?? 'nfs')),
          fileKey: null,
        });
      }
      if (order.category === 'IMAGING' && rng.chance(0.5)) {
        documents.push({
          id: rng.uuid(),
          patientId: consultation.patientId,
          type: 'IMAGING',
          name: `Compte rendu – ${order.target}`,
          contentType: rng.chance(0.5) ? 'application/pdf' : 'image/jpeg',
          pageCount: 1,
          status: 'AVAILABLE',
          createdAt: iso(completedAt + rng.int(1, 6) * DAY),
          previewLines: [
            `Examen : ${order.target}`,
            `Indication : ${order.clinicalInfo ?? 'bilan'}`,
            'Résultat : pas d’anomalie osseuse ou parenchymateuse significative. Discrets remaniements dégénératifs en rapport avec l’âge.',
            'Conclusion : examen sans particularité notable.',
          ],
          fileKey: null,
        });
      }
    }
  }
  for (const patient of patients) {
    if (!rng.chance(0.18)) continue;
    const kind = rng.weighted([
      ['REFERRAL', 3],
      ['DISCHARGE_SUMMARY', 1],
      ['VACCINATION', 2],
      ['PRESCRIPTION_DOCUMENT', 2],
      ['OTHER_MEDICAL_DOCUMENT', 1],
    ] as const);
    const names: Readonly<Record<typeof kind, string>> = {
      REFERRAL: 'Courrier du cardiologue',
      DISCHARGE_SUMMARY: 'Compte rendu d’hospitalisation – Hôpital Charles Nicolle',
      VACCINATION: 'Carnet de vaccination',
      PRESCRIPTION_DOCUMENT: 'Ordonnance du spécialiste',
      OTHER_MEDICAL_DOCUMENT: 'Certificat médical antérieur',
    };
    documents.push({
      id: rng.uuid(),
      patientId: patient.id,
      type: kind,
      name: names[kind],
      contentType: rng.chance(0.6) ? 'application/pdf' : 'image/jpeg',
      pageCount: rng.int(1, 2),
      status: 'AVAILABLE',
      createdAt: iso(now - rng.int(10, 360) * DAY),
      previewLines: [
        `Patient : ${byId.get(patient.id) ? fullName(patient) : ''}`,
        kind === 'VACCINATION' ? 'Vaccins à jour selon le calendrier national (DTC, ROR, hépatite B).' : 'Document transmis par le patient pour le dossier médical.',
        'Lu et versé au dossier.',
      ],
      fileKey: null,
    });
  }
  return documents;
}
