import type { DemoDb } from '../../core/db';
import {
  DAY,
  HOUR,
  MINUTE,
  addDays,
  hm,
  iso,
  nowIso,
  nowMs,
  parseInstant,
  tunisDay,
  tunisInstant,
} from '../../core/clock';
import { DemoReply, DemoRouter, badRequest, conflict, intParam, notFound } from '../../core/http';
import { freshId } from '../../core/rng';
import {
  COLLECTIONS,
  DOCTOR_ID,
  type DemoAppointment,
  type DemoArtifact,
  type DemoCertificate,
  type DemoClinicalNote,
  type DemoConsultation,
  type DemoDiagnosisStatus,
  type DemoFollowUp,
  type DemoOrder,
  type DemoPatient,
  type DemoRxLine,
} from '../../seed/model';
import { SLOT_MINUTES, blocksOf, locationOf } from '../../seed/world';
import { freeSlots } from '../availability';
import { renderArtifactPdf } from '../consultation-artifacts';
import {
  accessModeOf,
  accessRequestState,
  locationNameOf,
  medicalRecordWorkspace,
  requireConsultation,
  requireInProgress,
  toActive,
  toCompletedDetail,
  toListItem,
} from './dto';
import {
  bodyOf,
  liveOf,
  newLive,
  patientOf,
  saveLive,
  type FollowUpOutcome,
  type FollowUpSlot,
  type LiveState,
  type RxLine,
} from './live';
import { saveFinalizedArtifact } from './clinical';

const BUSY: ReadonlySet<string> = new Set(['PROPOSED', 'CONFIRMED', 'IN_PROGRESS', 'COMPLETED']);

export function registerLifecycleRoutes(router: DemoRouter, db: DemoDb): void {
  const base = '/doctor/consultations/:id';

  /* ----------------------------------------------------------------- static routes first */
  router.get('/doctor/consultations/active', () => {
    const active = db.all<DemoConsultation>(COLLECTIONS.consultations).find((c) => c.status === 'IN_PROGRESS');
    return active === undefined ? null : toActive(db, active);
  });

  router.get('/doctor/consultations/completed', (request) => {
    const page = Math.max(0, intParam(request.query.get('page'), 0));
    const size = Math.min(200, Math.max(1, intParam(request.query.get('size'), 50)));
    const all = db
      .all<DemoConsultation>(COLLECTIONS.consultations)
      .filter((c) => c.status === 'COMPLETED')
      .sort((a, b) => Date.parse(b.completedAt ?? b.startedAt) - Date.parse(a.completedAt ?? a.startedAt));
    const totalPages = Math.max(1, Math.ceil(all.length / size));
    const items = all.slice(page * size, page * size + size).map((c) => toListItem(db, c));
    return new DemoReply(200, items, {
      'X-Page': String(page),
      'X-Page-Size': String(size),
      'X-Total-Count': String(all.length),
      'X-Total-Pages': String(totalPages),
      'X-Has-Next': String((page + 1) * size < all.length),
    });
  });

  router.get('/doctor/consultations/completed/:id', (request) => {
    const consultation = requireConsultation(db, request.params['id']!);
    if (consultation.status !== 'COMPLETED') throw notFound('Consultation introuvable.');
    return toCompletedDetail(db, consultation);
  });

  router.post('/doctor/consultations/start', (request) => {
    const body = bodyOf<{ sourceType?: string; sourceId?: string; expectedSourceVersion?: number }>(request);
    if (body.sourceType !== 'SCHEDULED_APPOINTMENT' || typeof body.sourceId !== 'string') {
      throw badRequest('INVALID_SOURCE', 'Source de consultation invalide.');
    }
    const existing = db.all<DemoConsultation>(COLLECTIONS.consultations).find((c) => c.status === 'IN_PROGRESS');
    if (existing !== undefined) {
      if (existing.appointmentId === body.sourceId) return toActive(db, existing);
      throw conflict('ACTIVE_CONSULTATION_EXISTS', 'Une autre consultation est déjà en cours.');
    }
    const appointment = db.require<DemoAppointment>(COLLECTIONS.appointments, body.sourceId, 'Rendez-vous introuvable.');
    if (appointment.status !== 'CONFIRMED') {
      throw conflict('APPOINTMENT_NOT_STARTABLE', "Ce rendez-vous ne peut pas être démarré.");
    }
    const patient = db.require<DemoPatient>(COLLECTIONS.patients, appointment.patientId, 'Patient introuvable.');
    const consultationId = freshId();
    const consultation: DemoConsultation = {
      id: consultationId,
      version: 1,
      appointmentId: appointment.id,
      patientId: patient.id,
      locationId: appointment.locationId,
      sourceType: 'SCHEDULED_APPOINTMENT',
      status: 'IN_PROGRESS',
      startedAt: nowIso(),
      completedAt: null,
      caseId: appointment.caseId,
      note: emptyNote(),
      medicationDecision: null,
      prescription: null,
      orders: [],
      certificates: [],
      followUp: { decision: 'NO_FOLLOW_UP', date: null },
      artifacts: [],
    };
    db.put(COLLECTIONS.consultations, consultation);
    saveLive(db, newLive(consultationId, patient.accessMode !== 'OMNICARE_RESTRICTED'));
    db.put(COLLECTIONS.appointments, {
      ...appointment,
      status: 'IN_PROGRESS',
      version: appointment.version + 1,
      consultationId,
      updatedAt: nowIso(),
    });
    return toActive(db, consultation);
  });

  /* --------------------------------------------------------------------------- one item */
  router.get(base, (request) => toActive(db, requireConsultation(db, request.params['id']!)));

  router.get(`${base}/medical-record`, (request) => medicalRecordWorkspace(db, requireConsultation(db, request.params['id']!)));

  router.get(`${base}/finish-readiness`, (request) => {
    const consultation = requireConsultation(db, request.params['id']!);
    return readiness(liveOf(db, consultation.id));
  });

  router.post(`${base}/finish`, (request) => {
    const consultation = requireInProgress(db, request.params['id']!);
    return toActive(db, finish(db, consultation));
  });

  router.post(`${base}/abort`, (request) => {
    const consultation = requireInProgress(db, request.params['id']!);
    const body = bodyOf<{ reason?: string }>(request);
    const live = liveOf(db, consultation.id);
    const signed =
      live.rx.status === 'ACTIVE' ||
      live.orders.some((order) => order.status === 'FINALIZED') ||
      live.certificates.some((certificate) => certificate.status === 'FINALIZED');
    if (signed) throw conflict('CONSULTATION_HAS_SIGNED_ITEMS', 'Des documents signés empêchent l’annulation.');
    const aborted = db.put(COLLECTIONS.consultations, {
      ...consultation,
      status: 'ABORTED' as const,
      version: consultation.version + 1,
    });
    updateAppointment(db, consultation.appointmentId, (appointment) => ({
      ...appointment,
      status: body.reason === 'PATIENT_ABSENT' ? 'NO_SHOW' : 'CONFIRMED',
      version: appointment.version + 1,
      consultationId: null,
      updatedAt: nowIso(),
    }));
    return toActive(db, aborted);
  });

  /* ------------------------------------------------------------------------ access */
  router.post(`${base}/access-requests`, (request) => {
    const consultation = requireInProgress(db, request.params['id']!);
    const patient = patientOf(db, consultation);
    const live = liveOf(db, consultation.id);
    if (accessModeOf(patient, live) === 'EXTERNAL_OWNER' || live.access.granted) {
      throw conflict('ACCESS_REQUEST_NOT_ALLOWED', "Aucune demande d'accès n'est nécessaire.");
    }
    const stamp = nowIso();
    const next: LiveState = {
      ...live,
      access: {
        granted: true,
        used: live.access.used + 1,
        request: { requestId: freshId(), status: 'ACCEPTED', version: 2, createdAt: stamp, respondedAt: stamp },
      },
    };
    saveLive(db, next);
    const updated = db.put(COLLECTIONS.consultations, { ...consultation, version: consultation.version + 1 });
    return accessRequestState(updated, patient, next);
  });

  router.post(`${base}/access-requests/:requestId/cancel`, (request) => {
    const consultation = requireInProgress(db, request.params['id']!);
    const patient = patientOf(db, consultation);
    let live = liveOf(db, consultation.id);
    const current = live.access.request;
    if (current !== null && current.requestId === request.params['requestId'] && current.status === 'PENDING') {
      live = saveLive(db, {
        ...live,
        access: { ...live.access, request: { ...current, status: 'CANCELLED', version: current.version + 1, respondedAt: nowIso() } },
      });
    }
    return accessRequestState(consultation, patient, live);
  });

  /* ------------------------------------------------------------------------ follow-up */
  router.get(`${base}/follow-up/availability`, (request) => {
    const consultation = requireConsultation(db, request.params['id']!);
    const patient = patientOf(db, consultation);
    const locationId = request.query.get('practiceLocationId') ?? consultation.locationId;
    const now = nowMs();
    const fromMs = Math.max(parseInstant(request.query.get('from'), now), now);
    const toRaw = request.query.get('to');
    let toMs = parseInstant(toRaw, fromMs + 14 * DAY);
    if (toRaw !== null && /^\d{4}-\d{2}-\d{2}$/.test(toRaw)) toMs += DAY;
    const earliest = patient.patientType === 'OMNICARE' ? now + 2 * HOUR : now;
    let slots: { start: string; end: string; durationMinutes?: number }[] = safeFreeSlots(db, locationId, fromMs, toMs);
    if (slots.length === 0) slots = fallbackSlots(db, locationId, fromMs, toMs);
    return {
      doctorId: DOCTOR_ID,
      practiceLocationId: locationId,
      timezone: 'Africa/Tunis',
      generatedAt: nowIso(),
      slots: slots
        .filter((slot) => Date.parse(slot.start) >= earliest && !overlaps(db, Date.parse(slot.start), Date.parse(slot.end)))
        .map((slot) => ({
          start: slot.start,
          end: slot.end,
          durationMinutes: slot.durationMinutes ?? Math.round((Date.parse(slot.end) - Date.parse(slot.start)) / MINUTE),
        })),
    };
  });

  router.put(`${base}/follow-up-slot`, (request) => {
    const consultation = requireInProgress(db, request.params['id']!);
    const slot = slotBody(request.body);
    if (overlaps(db, Date.parse(slot.start), Date.parse(slot.end))) {
      throw conflict('FOLLOW_UP_SLOT_UNAVAILABLE', "Ce créneau n'est plus disponible.");
    }
    const live = liveOf(db, consultation.id);
    const stored: FollowUpSlot = {
      ...slot,
      locationName: locationNameOf(db, slot.practiceLocationId),
      version: (live.followUpSlot?.version ?? 0) + 1,
    };
    saveLive(db, { ...live, followUpSlot: stored });
    return stored;
  });

  router.delete(`${base}/follow-up-slot`, (request) => {
    const consultation = requireInProgress(db, request.params['id']!);
    saveLive(db, { ...liveOf(db, consultation.id), followUpSlot: null });
    return new DemoReply(204, null);
  });

  router.post(`${base}/follow-up`, (request) => {
    const consultation = requireConsultation(db, request.params['id']!);
    const slot = slotBody(request.body);
    const outcome = bookFollowUp(db, consultation, slot);
    if (outcome.status === 'SLOT_TAKEN') throw conflict('FOLLOW_UP_SLOT_UNAVAILABLE', "Ce créneau n'est plus disponible.");
    saveLive(db, { ...liveOf(db, consultation.id), followUpOutcome: outcome });
    return outcome;
  });

  /* ------------------------------------------------------------------------ download */
  router.get(`${base}/artifacts/:artifactId/download`, (request) => {
    const blob = renderArtifactPdf(db, request.params['id']!, request.params['artifactId']!);
    return new DemoReply(200, blob, { 'Content-Type': 'application/pdf' });
  });
}

/* ---------------------------------------------------------------------------- helpers */

function emptyNote(): DemoClinicalNote {
  return {
    version: 0,
    chiefComplaint: '',
    presentIllness: '',
    relevantHistory: null,
    examination: '',
    vitals: {
      systolic: null, diastolic: null, heartRate: null, temperatureC: null, spo2: null,
      weightKg: null, heightCm: null, respiratoryRate: null, capillaryGlucoseGL: null,
    },
    assessment: '',
    diagnoses: [],
    treatmentPlan: [],
    notes: null,
  };
}

function updateAppointment(db: DemoDb, id: string | null, change: (appointment: DemoAppointment) => DemoAppointment): void {
  if (id === null) return;
  const found = db.find<DemoAppointment>(COLLECTIONS.appointments, id);
  if (found !== undefined) db.put(COLLECTIONS.appointments, change(found));
}

function slotBody(body: unknown): { start: string; end: string; practiceLocationId: string } {
  const slot = body as { start?: string; end?: string; practiceLocationId?: string } | null;
  if (!slot || typeof slot.start !== 'string' || typeof slot.end !== 'string' || typeof slot.practiceLocationId !== 'string') {
    throw badRequest('INVALID_SLOT', 'Créneau invalide.');
  }
  return { start: slot.start, end: slot.end, practiceLocationId: slot.practiceLocationId };
}

function overlaps(db: DemoDb, startMs: number, endMs: number): boolean {
  return db
    .all<DemoAppointment>(COLLECTIONS.appointments)
    .some((a) => BUSY.has(a.status) && Date.parse(a.start) < endMs && Date.parse(a.end) > startMs);
}

function safeFreeSlots(db: DemoDb, locationId: string, fromMs: number, toMs: number) {
  try {
    return freeSlots(db, locationId, fromMs, toMs).map((slot) => ({ ...slot, durationMinutes: slot.durationMinutes as number | undefined }));
  } catch {
    return [];
  }
}

/** Opening-hours based slots, used only while the scheduling module returns nothing. */
function fallbackSlots(db: DemoDb, locationId: string, fromMs: number, toMs: number) {
  const out: { start: string; end: string; durationMinutes: number | undefined }[] = [];
  const first = tunisDay(fromMs);
  for (let offset = 0; offset < 60; offset++) {
    const day = addDays(first, offset);
    if (tunisInstant(day, 0) > toMs) break;
    for (const block of blocksOf(day).filter((b) => b.locationId === locationId)) {
      for (let minute = hm(block.start); minute + SLOT_MINUTES <= hm(block.end); minute += SLOT_MINUTES) {
        const start = tunisInstant(day, minute);
        if (start < fromMs || start >= toMs) continue;
        out.push({ start: iso(start), end: iso(start + SLOT_MINUTES * MINUTE), durationMinutes: SLOT_MINUTES });
      }
    }
  }
  void db;
  return out;
}

function readiness(live: LiveState) {
  const record = live.record;
  const missing: string[] = [];
  const clinicalRecordSaved = live.recordVersion > 0;
  if (!clinicalRecordSaved) missing.push('CLINICAL_RECORD_MISSING');
  if ((record.chiefComplaint ?? '').trim() === '') missing.push('CHIEF_COMPLAINT_MISSING');
  const diagnosisReady = record.diagnoses.some((d) => d.label.trim() !== '');
  if (!diagnosisReady) missing.push('DIAGNOSIS');
  const medicationDecisionReady = record.medicationDecision !== null;
  if (!medicationDecisionReady) missing.push('MEDICATION_DECISION');
  const followUpReady = record.followUp.decision !== null;
  if (!followUpReady) missing.push('FOLLOW_UP_DECISION');
  const prescribed = record.medicationDecision === 'MEDICATION_PRESCRIBED';
  let prescriptionReady = true;
  if (prescribed && live.rx.status !== 'ACTIVE') {
    prescriptionReady = false;
    missing.push('PRESCRIPTION_NOT_FINALIZED');
  }
  if (record.medicationDecision === 'NO_MEDICATION' && live.rx.status !== 'NONE') {
    prescriptionReady = false;
    missing.push('PRESCRIPTION_CONTRADICTS_DECISION');
  }
  const ordersReady = live.orders.every((order) => order.status === 'FINALIZED');
  if (!ordersReady) missing.push('ORDER_NOT_FINALIZED');
  const artifactsReady = live.certificates.every((certificate) => certificate.status === 'FINALIZED');
  if (!artifactsReady) missing.push('ARTIFACT_NOT_FINALIZED');
  return {
    ready: missing.length === 0,
    clinicalRecordSaved,
    diagnosisReady,
    medicationDecisionReady,
    followUpReady,
    prescriptionReady,
    ordersReady,
    artifactsReady,
    missing,
  };
}

/* ----------------------------------------------------------------------------- finish */

function posologyNotes(line: RxLine): string | null {
  const parts: string[] = [];
  if (line.meal !== null) parts.push({ BEFORE: 'Avant les repas', DURING: 'Pendant les repas', AFTER: 'Après les repas' }[line.meal]);
  if (line.asNeeded) parts.push(line.maxPerDay !== null ? `Si besoin, maximum ${line.maxPerDay} par jour` : 'Si besoin');
  if (line.instructions !== null) parts.push(line.instructions);
  return parts.length === 0 ? null : parts.join('. ');
}

function finish(db: DemoDb, consultation: DemoConsultation): DemoConsultation {
  let live = liveOf(db, consultation.id);
  const patient = patientOf(db, consultation);
  const stamp = nowIso();
  const record = live.record;

  // Whatever is still a draft is signed now (the UI signs first; this only covers odd paths).
  if (live.rx.status === 'DRAFT') live = saveLive(db, { ...live, rx: { ...live.rx, status: 'ACTIVE', signedAt: stamp, version: live.rx.version + 1 } });
  live = saveLive(db, {
    ...live,
    orders: live.orders.map((order) =>
      order.status === 'DRAFT' ? { ...order, status: 'FINALIZED' as const, clinicalOrderVersion: order.clinicalOrderVersion + 1 } : order,
    ),
  });
  for (const certificate of live.certificates) {
    if (certificate.status === 'DRAFT') saveFinalizedArtifact(db, liveOf(db, consultation.id), certificate);
  }
  live = liveOf(db, consultation.id);

  const rxLines: DemoRxLine[] = live.rx.status === 'ACTIVE'
    ? live.rx.lines
        .filter((line) => (line.name ?? '').trim() !== '')
        .map((line) => ({
          name: line.name ?? 'Médicament',
          strength: line.strength,
          form: line.form,
          dci: line.dci,
          doseAmount: line.dose.amount,
          doseUnit: line.dose.unit,
          route: line.route,
          timesPerDay: line.frequency.timesPerDay,
          frequencyText: line.frequency.text,
          durationValue: line.duration?.value ?? null,
          durationUnit: line.duration?.unit ?? null,
          longTerm: line.longTerm,
          quantity: line.quantity,
          instructions: posologyNotes(line),
        }))
    : [];

  const createdAt = stamp;
  const artifacts: DemoArtifact[] = [];
  const prescriptionId = live.rx.id ?? freshId();
  if (rxLines.length > 0) artifacts.push({ id: freshId(), type: 'PRESCRIPTION', version: 1, sourceId: prescriptionId, createdAt });

  const orders: DemoOrder[] = live.orders.map((order) => {
    const definition = order.definition;
    const items = (definition.items ?? []).map((item) => ({
      code: typeof item['code'] === 'string' ? item['code'] : null,
      label: String(item['labelFr'] ?? item['freeText'] ?? ''),
    }));
    const target =
      order.category === 'LAB'
        ? items.length > 0
          ? items.map((item) => item.label).join(', ')
          : (definition.requestedExamination ?? '')
        : order.category === 'IMAGING'
          ? (definition.requestedStudy ?? '')
          : (definition.targetSpecialty ?? '');
    if (order.category === 'LAB') artifacts.push({ id: freshId(), type: 'LAB_ORDER', version: 1, sourceId: order.clinicalOrderId, createdAt });
    if (order.category === 'IMAGING') artifacts.push({ id: freshId(), type: 'IMAGING_ORDER', version: 1, sourceId: order.clinicalOrderId, createdAt });
    return {
      id: order.clinicalOrderId,
      version: order.clinicalOrderVersion,
      category: order.category,
      items,
      target,
      urgent: definition.urgent === true,
      clinicalInfo: definition.clinicalInfo ?? null,
    };
  });

  const certificates: DemoCertificate[] = live.certificates.map((artifact) => {
    artifacts.push({ id: artifact.artifactId, type: artifact.artifactType, version: artifact.artifactVersion, sourceId: artifact.artifactId, createdAt });
    const definition = artifact.definition.certificate;
    return {
      id: artifact.artifactId,
      version: artifact.artifactVersion,
      type: artifact.artifactType,
      startDate: definition.startDate ?? null,
      endDate: definition.endDate ?? null,
      text: definition.statement ?? '',
    };
  });

  const decision = (record.followUp.decision ?? 'NO_FOLLOW_UP') as DemoFollowUp['decision'];
  const followUp: DemoFollowUp = { decision, date: decision === 'FOLLOW_UP_IN_PERIOD' ? record.followUp.recommendedAt : null };

  let followUpOutcome = live.followUpOutcome;
  if (live.followUpSlot !== null && decision === 'FOLLOW_UP_IN_PERIOD' && followUpOutcome === null) {
    followUpOutcome = bookFollowUp(db, consultation, live.followUpSlot);
  }

  const note: DemoClinicalNote = {
    version: live.recordVersion,
    chiefComplaint: record.chiefComplaint ?? '',
    presentIllness: record.history.presentIllness ?? '',
    relevantHistory: record.history.relevantMedicalHistory,
    examination: record.clinicalFindings.map((finding) => finding.description).filter(Boolean).join('\n'),
    vitals: emptyNote().vitals,
    assessment: record.assessment ?? '',
    diagnoses: record.diagnoses
      .filter((diagnosis) => diagnosis.label.trim() !== '')
      .map((diagnosis) => ({
        label: diagnosis.label,
        status: (['CONFIRMED', 'PROVISIONAL', 'RULED_OUT'].includes(diagnosis.status) ? diagnosis.status : 'PROVISIONAL') as DemoDiagnosisStatus,
      })),
    treatmentPlan: record.treatmentPlan,
    notes: record.notes,
  };

  const update = record.medicalSummaryUpdate;
  if (update && accessModeOf(patient, live) === 'EXTERNAL_OWNER') {
    db.put(COLLECTIONS.patients, {
      ...patient,
      bloodType: update.bloodType ?? patient.bloodType,
      allergies: update.allergies ? (update.allergies.status === 'LIST' ? update.allergies.items : []) : patient.allergies,
      allergiesStatus: update.allergies ? update.allergies.status : patient.allergiesStatus,
      conditions: update.conditions ? (update.conditions.status === 'LIST' ? update.conditions.items : []) : patient.conditions,
      conditionsStatus: update.conditions ? update.conditions.status : patient.conditionsStatus,
      updatedAt: stamp,
    });
  }

  saveLive(db, { ...liveOf(db, consultation.id), followUpOutcome });
  const completed = db.put<DemoConsultation>(COLLECTIONS.consultations, {
    ...consultation,
    status: 'COMPLETED',
    version: consultation.version + 1,
    completedAt: stamp,
    note,
    medicationDecision: record.medicationDecision,
    prescription: rxLines.length > 0 ? { id: prescriptionId, version: live.rx.version, signedAt: live.rx.signedAt ?? stamp, lines: rxLines } : null,
    orders,
    certificates,
    followUp,
    artifacts,
  });
  updateAppointment(db, consultation.appointmentId, (appointment) => ({
    ...appointment,
    status: 'COMPLETED',
    version: appointment.version + 1,
    consultationId: consultation.id,
    updatedAt: stamp,
  }));
  return completed;
}

/** Books the follow-up appointment (confirmed for an external patient, proposed for an OmniCare one). */
function bookFollowUp(
  db: DemoDb,
  consultation: DemoConsultation,
  slot: { start: string; end: string; practiceLocationId: string },
): FollowUpOutcome {
  const locationName = locationNameOf(db, slot.practiceLocationId);
  const startMs = Date.parse(slot.start);
  const endMs = Date.parse(slot.end);
  if (overlaps(db, startMs, endMs)) {
    return { status: 'SLOT_TAKEN', appointmentId: null, start: slot.start, end: slot.end, locationName, proposalExpiresAt: null };
  }
  const patient = patientOf(db, consultation);
  const omniCare = patient.patientType === 'OMNICARE';
  const location = locationOf(db, slot.practiceLocationId);
  const stamp = nowIso();
  const appointment: DemoAppointment = {
    id: freshId(),
    version: 1,
    patientId: patient.id,
    locationId: slot.practiceLocationId,
    start: slot.start,
    end: slot.end,
    durationMinutes: Math.max(5, Math.round((endMs - startMs) / MINUTE)),
    status: omniCare ? 'PROPOSED' : 'CONFIRMED',
    reason: 'Consultation de contrôle',
    origin: 'FOLLOW_UP',
    sourceBookingRequestId: null,
    followUp: true,
    priceTnd: location.consultationPriceTnd,
    createdAt: stamp,
    confirmedAt: stamp,
    updatedAt: stamp,
    cancellation: null,
    arrivedAt: null,
    consultationId: null,
    caseId: consultation.caseId,
  };
  db.put(COLLECTIONS.appointments, appointment);
  return {
    status: omniCare ? 'PROPOSED' : 'CONFIRMED',
    appointmentId: appointment.id,
    start: slot.start,
    end: slot.end,
    locationName,
    proposalExpiresAt: omniCare ? iso(Date.now() + 48 * HOUR) : null,
  };
}

