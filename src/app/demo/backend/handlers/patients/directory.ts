import { nowIso, tunisDay } from '../../core/clock';
import type { DemoDb } from '../../core/db';
import { DemoHttpError, DemoReply, fold, intParam, springPage } from '../../core/http';
import { freshId } from '../../core/rng';
import { COLLECTIONS, type DemoPatient } from '../../seed/model';
import { buildIndex, identityDto, patientDto, requirePatient, type PatientIndex } from './shared';

type Filter = 'ALL' | 'LINKED' | 'EXTERNAL';

const isLinked = (patient: DemoPatient): boolean =>
  patient.linkedOmniCareUserId !== null || patient.externalPatientStatus === 'CLAIMED';

export interface DirectoryQuery {
  readonly query: string;
  readonly filter: Filter;
  readonly page: number;
  readonly size: number;
  readonly limit: number | null;
}

function digits(value: string | null | undefined): string {
  return (value ?? '').replace(/\D/g, '');
}

function matches(patient: DemoPatient, term: string, termDigits: string): boolean {
  const first = fold(patient.firstName);
  const last = fold(patient.lastName);
  const haystacks = [`${first} ${last}`, `${last} ${first}`, fold(patient.practiceIdentifier)];
  if (term !== '' && haystacks.some((text) => text.includes(term))) return true;
  return termDigits.length >= 3 && digits(patient.phone).includes(termDigits);
}

export function listDirectory(db: DemoDb, request: DirectoryQuery) {
  const index = buildIndex(db);
  const term = fold(request.query.trim()).replace(/\s+/g, ' ');
  const termDigits = digits(request.query);
  const activity = (patient: DemoPatient): number =>
    Math.max(Date.parse(patient.updatedAt), Date.parse(index.lastConsultation.get(patient.id)?.completedAt ?? patient.createdAt));
  let rows = db
    .all<DemoPatient>(COLLECTIONS.patients)
    .filter((patient) => (request.filter === 'LINKED' ? isLinked(patient) : request.filter === 'EXTERNAL' ? !isLinked(patient) : true))
    .filter((patient) => term === '' || matches(patient, term, termDigits));
  rows = rows.sort((a, b) => activity(b) - activity(a) || a.lastName.localeCompare(b.lastName, 'fr'));
  if (request.limit !== null) rows = rows.slice(0, Math.min(20, Math.max(1, request.limit)));
  const size = request.limit !== null ? Math.min(20, Math.max(1, request.limit)) : Math.min(100, Math.max(1, request.size));
  const page = springPage(rows, request.page, size);
  return { ...page, content: page.content.map((patient) => patientDto(db, patient, index)) };
}

export function parseFilter(value: unknown): Filter {
  return value === 'LINKED' || value === 'EXTERNAL' ? value : 'ALL';
}

export function queryFromGet(query: URLSearchParams): DirectoryQuery {
  const limit = query.get('limit');
  return {
    query: '',
    filter: parseFilter(query.get('filter')),
    page: Math.max(0, intParam(query.get('page'), 0)),
    size: intParam(query.get('size'), 20),
    limit: limit === null ? null : intParam(limit, 5),
  };
}

export function queryFromSearch(body: unknown): DirectoryQuery {
  const input = (body ?? {}) as Record<string, unknown>;
  const num = (value: unknown): number | null => (typeof value === 'number' && Number.isFinite(value) ? value : null);
  return {
    query: typeof input['query'] === 'string' ? input['query'] : '',
    filter: parseFilter(input['filter']),
    page: Math.max(0, num(input['page']) ?? 0),
    size: num(input['size']) ?? 20,
    limit: num(input['limit']),
  };
}

/* ------------------------------------------------------------------------------------- create */

interface CreateBody {
  firstName?: unknown;
  lastName?: unknown;
  dateOfBirth?: unknown;
  approximateAgeYears?: unknown;
  sex?: unknown;
  phone?: unknown;
  practiceIdentifier?: unknown;
  email?: unknown;
  address?: unknown;
}

const text = (value: unknown): string | null => (typeof value === 'string' && value.trim() !== '' ? value.trim() : null);

/** Canonical Tunisian phone `+216XXXXXXXX`, or null when the number is not one. */
export function normalizeTunisianPhone(value: string): string | null {
  const stripped = value.replace(/[\s().-]/g, '');
  let local: string | null = null;
  if (/^[0-9]{8}$/.test(stripped)) local = stripped;
  else if (/^216[0-9]{8}$/.test(stripped)) local = stripped.slice(3);
  else if (/^00216[0-9]{8}$/.test(stripped)) local = stripped.slice(5);
  else if (/^\+216[0-9]{8}$/.test(stripped)) local = stripped.slice(4);
  return local === null ? null : `+216${local}`;
}

function storedPhone(value: string | null): string | null {
  if (value === null) return null;
  return normalizeTunisianPhone(value) ?? value;
}

const samePhone = (a: string | null, b: string | null): boolean => {
  const x = digits(a).slice(-8);
  return x.length >= 6 && x === digits(b).slice(-8);
};

function validateCreate(body: CreateBody) {
  const fieldErrors: Record<string, string> = {};
  const firstName = text(body.firstName);
  const lastName = text(body.lastName);
  if (firstName === null || firstName.length > 128) fieldErrors['firstName'] = 'Prénom requis.';
  if (lastName === null || lastName.length > 128) fieldErrors['lastName'] = 'Nom requis.';
  const sex = body.sex === 'M' || body.sex === 'F' || body.sex === 'autre' ? body.sex : null;
  if (sex === null) fieldErrors['sex'] = 'Sexe requis.';
  const dateOfBirth = text(body.dateOfBirth);
  const age = typeof body.approximateAgeYears === 'number' ? body.approximateAgeYears : null;
  if (dateOfBirth === null && age === null) fieldErrors['dateOfBirth'] = 'Date de naissance ou âge requis.';
  if (dateOfBirth !== null && (!/^\d{4}-\d{2}-\d{2}$/.test(dateOfBirth) || dateOfBirth > tunisDay())) fieldErrors['dateOfBirth'] = 'Date invalide.';
  if (Object.keys(fieldErrors).length > 0) {
    throw new DemoHttpError(400, 'VALIDATION_ERROR', 'Données invalides.', { fieldErrors, fieldErrorCodes: fieldErrors });
  }
  return {
    firstName: firstName as string,
    lastName: lastName as string,
    sex: sex as 'M' | 'F' | 'autre',
    dateOfBirth,
    approximateAgeYears: dateOfBirth === null ? age : null,
    phone: storedPhone(text(body.phone)),
    practiceIdentifier: text(body.practiceIdentifier),
    email: text(body.email),
    address: text(body.address),
  };
}

export function duplicateCandidates(db: DemoDb, body: unknown) {
  const input = validateCreate((body ?? {}) as CreateBody);
  const candidates: unknown[] = [];
  for (const patient of db.all<DemoPatient>(COLLECTIONS.patients)) {
    const reasons: string[] = [];
    if (samePhone(patient.phone, input.phone)) reasons.push('SAME_PHONE');
    if (input.practiceIdentifier !== null && fold(patient.practiceIdentifier) === fold(input.practiceIdentifier)) reasons.push('SAME_PRACTICE_IDENTIFIER');
    if (
      input.dateOfBirth !== null &&
      patient.dateOfBirth === input.dateOfBirth &&
      fold(patient.firstName) === fold(input.firstName) &&
      fold(patient.lastName) === fold(input.lastName)
    ) reasons.push('SAME_NAME_AND_BIRTH');
    if (reasons.length === 0) continue;
    candidates.push({
      id: patient.id,
      firstName: patient.firstName,
      lastName: patient.lastName,
      dateOfBirth: patient.dateOfBirth,
      approximateAgeYears: patient.approximateAgeYears,
      phone: patient.phone,
      practiceIdentifier: patient.practiceIdentifier,
      matchReasons: reasons,
    });
    if (candidates.length >= 5) break;
  }
  return candidates;
}

export function createPatient(db: DemoDb, body: unknown, idempotencyKey: string | null): DemoReply {
  const signature = JSON.stringify(body);
  if (idempotencyKey !== null) {
    const replay = db.find<{ id: string; signature: string; patientId: string }>('patients.idempotency', `create:${idempotencyKey}`);
    if (replay !== undefined && replay.signature === signature) {
      const existing = db.find<DemoPatient>(COLLECTIONS.patients, replay.patientId);
      if (existing !== undefined) return new DemoReply(201, patientDto(db, existing));
    }
  }
  const input = validateCreate((body ?? {}) as CreateBody);
  const clash = db.all<DemoPatient>(COLLECTIONS.patients).find((patient) => samePhone(patient.phone, input.phone));
  if (clash !== undefined) {
    throw new DemoHttpError(409, 'PRACTICE_PATIENT_PHONE_CONFLICT', 'Ce numéro de téléphone existe déjà.', { existingPatientId: clash.id });
  }
  const now = nowIso();
  const match = input.phone !== null && db.all<DemoPatient>(COLLECTIONS.patients).some((patient) => patient.patientType === 'OMNICARE' && samePhone(patient.phone, input.phone));
  const patient: DemoPatient = {
    id: freshId(),
    firstName: input.firstName,
    lastName: input.lastName,
    sex: input.sex as DemoPatient['sex'],
    dateOfBirth: input.dateOfBirth,
    approximateAgeYears: input.approximateAgeYears,
    phone: input.phone,
    email: input.email,
    address: input.address,
    practiceIdentifier: input.practiceIdentifier,
    source: 'MANUAL',
    patientType: 'EXTERNAL',
    linkedOmniCareUserId: null,
    externalPatientStatus: 'UNCLAIMED',
    possibleOmniCareMatch: match,
    possibleDuplicate: false,
    mrsReadiness: 'READY',
    accessMode: 'EXTERNAL_OWNER',
    grantExpiresAt: null,
    bloodType: null,
    allergies: [],
    allergiesStatus: 'UNKNOWN',
    conditions: [],
    conditionsStatus: 'UNKNOWN',
    chronic: [],
    heightCm: null,
    weightKg: null,
    measuredAt: null,
    occupation: 'WORKER',
    contactVersion: 0,
    createdAt: now,
    updatedAt: now,
  };
  db.put(COLLECTIONS.patients, patient);
  if (idempotencyKey !== null) {
    db.put('patients.idempotency', { id: `create:${idempotencyKey}`, signature, patientId: patient.id });
  }
  return new DemoReply(201, patientDto(db, patient));
}

/* ------------------------------------------------------------------------------------ contact */

export function updateContact(db: DemoDb, id: string, body: unknown) {
  const patient = requirePatient(db, id);
  if (patient.accessMode !== 'EXTERNAL_OWNER') {
    throw new DemoHttpError(403, 'PATIENT_CONTACT_FORBIDDEN', 'Vous ne pouvez pas modifier les coordonnées de ce patient.');
  }
  const input = (body ?? {}) as Record<string, unknown>;
  if (input['expectedVersion'] !== patient.contactVersion) {
    throw new DemoHttpError(409, 'PATIENT_CONTACT_VERSION_CONFLICT', 'Ces informations ont été modifiées ailleurs.');
  }
  const errors: Record<string, string> = {};
  const next: { -readonly [K in keyof DemoPatient]?: DemoPatient[K] } = {};
  const clearable = (key: 'email' | 'address' | 'practiceIdentifier', max: number, pattern?: RegExp) => {
    if (!(key in input)) return;
    const value = input[key];
    if (value === null || (typeof value === 'string' && value.trim() === '')) {
      next[key] = null;
      return;
    }
    if (typeof value !== 'string' || value.trim().length > max || (pattern !== undefined && !pattern.test(value.trim()))) {
      errors[`contact.${key}`] = 'INVALID';
      return;
    }
    next[key] = value.trim();
  };
  if ('phone' in input) {
    const value = input['phone'];
    if (value === null || (typeof value === 'string' && value.trim() === '')) next.phone = null;
    else {
      const phone = typeof value === 'string' ? normalizeTunisianPhone(value) : null;
      if (phone === null) errors['contact.phone'] = 'INVALID_PHONE';
      else next.phone = phone;
    }
  }
  clearable('email', 255, /^[^\s@]+@[^\s@]+\.[^\s@]+$/);
  clearable('address', 2000);
  clearable('practiceIdentifier', 128);
  if (typeof input['dateOfBirth'] === 'string') {
    const dob = input['dateOfBirth'];
    if (!/^\d{4}-\d{2}-\d{2}$/.test(dob) || dob > tunisDay()) errors['contact.dateOfBirth'] = 'INVALID_DATE';
    else {
      next.dateOfBirth = dob;
      next.approximateAgeYears = null;
    }
  } else if (typeof input['approximateAgeYears'] === 'number') {
    const age = input['approximateAgeYears'];
    if (!Number.isInteger(age) || age < 0 || age > 130) errors['contact.approximateAgeYears'] = 'INVALID';
    else {
      next.approximateAgeYears = age;
      next.dateOfBirth = null;
    }
  }
  if (Object.keys(errors).length > 0) {
    throw new DemoHttpError(422, 'VALIDATION_ERROR', 'Données invalides.', { fieldErrors: errors, fieldErrorCodes: errors });
  }
  const updated = db.update<DemoPatient>(COLLECTIONS.patients, id, {
    ...next,
    contactVersion: patient.contactVersion + 1,
    updatedAt: nowIso(),
  });
  const possibleDuplicate = db
    .all<DemoPatient>(COLLECTIONS.patients)
    .some((other) => other.id !== id && samePhone(other.phone, updated.phone));
  return { identity: identityDto(updated), contactVersion: updated.contactVersion, possibleDuplicate };
}

export function reconcile(db: DemoDb, id: string) {
  const patient = requirePatient(db, id);
  const replayed = patient.mrsReadiness === 'READY';
  if (!replayed) db.update<DemoPatient>(COLLECTIONS.patients, id, { mrsReadiness: 'READY', updatedAt: nowIso() });
  return { patientId: id, authorityVersion: 1, status: 'QUEUED', replayed };
}

export type { PatientIndex };
