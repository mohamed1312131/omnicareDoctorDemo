import type { DemoDb } from '../../core/db';
import { nowIso } from '../../core/clock';
import { DemoReply, DemoRouter, badRequest, notFound } from '../../core/http';
import { freshId } from '../../core/rng';
import { LAB } from '../../seed/clinical-cases';
import {
  LAB_RELEASE_ID,
  MEDICATION_RELEASE_ID,
  ensureCatalogsLoaded,
  findLabAct,
  findMedicationProduct,
  medicationCatalog,
} from '../catalog-store';
import { requireConsultation, requireInProgress } from './dto';
import {
  bodyOf,
  emptyRecord,
  liveOf,
  saveLive,
  type ClinicalRecordPayload,
  type LiveState,
  type RxLine,
  type WireArtifact,
  type WireOrder,
} from './live';

const MED_RELEASE_LABEL = 'Registre des médicaments OmniCare (démonstration)';
const LAB_RELEASE_LABEL = 'Nomenclature des actes de biologie (démonstration)';

const LAB_LABEL_BY_CODE = new Map<string, string>(
  Object.values(LAB).flatMap((act) => (act.code === null ? [] : [[act.code, act.label] as [string, string]])),
);

export function registerClinicalRoutes(router: DemoRouter, db: DemoDb): void {
  const base = '/doctor/consultations/:id';

  /* ------------------------------------------------------------------ clinical record */
  const recordResponse = (live: LiveState) => ({
    clinicalRecordVersion: live.recordVersion,
    schemaVersion: 1,
    clinicalRecord: live.record,
  });

  router.get(`${base}/clinical-record`, (request) => {
    requireConsultation(db, request.params['id']!);
    return recordResponse(liveOf(db, request.params['id']!));
  });

  router.put(`${base}/clinical-record`, (request) => {
    const id = request.params['id']!;
    requireInProgress(db, id);
    const body = bodyOf<{ clinicalRecord?: Partial<ClinicalRecordPayload> }>(request);
    const incoming = body.clinicalRecord;
    if (incoming === undefined || incoming === null) throw badRequest('INVALID_BODY', 'Dossier clinique manquant.');
    const live = liveOf(db, id);
    const base0 = emptyRecord();
    const record: ClinicalRecordPayload = {
      ...base0,
      ...incoming,
      history: { ...base0.history, ...(incoming.history ?? {}) },
      followUp: { ...base0.followUp, ...(incoming.followUp ?? {}) },
      clinicalFindings: [...(incoming.clinicalFindings ?? [])],
      diagnoses: [...(incoming.diagnoses ?? [])],
      treatmentPlan: [...(incoming.treatmentPlan ?? [])],
    };
    return recordResponse(saveLive(db, { ...live, record, recordVersion: live.recordVersion + 1 }));
  });

  /* -------------------------------------------------------------------- prescription */
  const rxResponse = (live: LiveState) => {
    const rx = live.rx;
    const none = rx.status === 'NONE';
    return {
      prescriptionId: none ? null : rx.id,
      prescriptionVersion: rx.version,
      clinicalRecordVersion: live.recordVersion,
      schemaVersion: 4,
      status: rx.status,
      finalized: rx.status === 'ACTIVE',
      signedAt: rx.signedAt,
      signatureAlgorithm: rx.signedAt === null ? null : 'RSA-SHA256',
      medicationDecision: live.record.medicationDecision,
      prescription: none ? null : { schemaVersion: 4, medications: rx.lines, generalInstructions: rx.generalInstructions },
    };
  };

  router.get(`${base}/prescription`, (request) => {
    requireConsultation(db, request.params['id']!);
    return rxResponse(liveOf(db, request.params['id']!));
  });

  router.put(`${base}/prescription`, async (request) => {
    const id = request.params['id']!;
    requireInProgress(db, id);
    const body = bodyOf<{ prescription?: { medications?: unknown[]; generalInstructions?: string | null } }>(request);
    const content = body.prescription;
    if (content === undefined || content === null) throw badRequest('INVALID_BODY', 'Ordonnance manquante.');
    await ensureCatalogsLoaded();
    const catalog = await medicationCatalog().catch(() => null);
    const lines = (content.medications ?? []).map((line) => buildRxLine(line as Record<string, unknown>, catalog));
    const live = liveOf(db, id);
    return rxResponse(
      saveLive(db, {
        ...live,
        rx: {
          id: live.rx.id ?? freshId(),
          version: live.rx.version + 1,
          status: 'DRAFT',
          signedAt: null,
          lines,
          generalInstructions: content.generalInstructions ?? null,
        },
      }),
    );
  });

  router.delete(`${base}/prescription`, (request) => {
    const id = request.params['id']!;
    requireInProgress(db, id);
    const live = liveOf(db, id);
    return rxResponse(
      saveLive(db, {
        ...live,
        rx: { id: null, version: live.rx.version + 1, status: 'NONE', signedAt: null, lines: [], generalInstructions: null },
      }),
    );
  });

  router.post(`${base}/prescription/finalize`, (request) => {
    const id = request.params['id']!;
    requireInProgress(db, id);
    const live = liveOf(db, id);
    if (live.rx.status === 'NONE') throw badRequest('PRESCRIPTION_NOT_FOUND', "Aucune ordonnance à signer.");
    if (live.rx.status === 'ACTIVE') return rxResponse(live);
    return rxResponse(
      saveLive(db, { ...live, rx: { ...live.rx, status: 'ACTIVE', signedAt: nowIso(), version: live.rx.version + 1 } }),
    );
  });

  /* ----------------------------------------------------------------- clinical orders */
  router.get(`${base}/clinical-orders`, (request) => {
    requireConsultation(db, request.params['id']!);
    return { orders: liveOf(db, request.params['id']!).orders };
  });

  router.post(`${base}/clinical-orders`, async (request) => {
    const id = request.params['id']!;
    requireInProgress(db, id);
    const body = bodyOf<{ category?: string; definition?: Record<string, unknown> }>(request);
    const category = orderCategory(body.category);
    await ensureCatalogsLoaded();
    const definition = buildDefinition(category, body.definition ?? {});
    const live = liveOf(db, id);
    const order: WireOrder = {
      clinicalOrderId: freshId(),
      consultationId: id,
      category,
      status: 'DRAFT',
      clinicalOrderVersion: 1,
      schemaVersion: Array.isArray(definition.items) ? 2 : 1,
      definition,
    };
    saveLive(db, { ...live, orders: [...live.orders, order] });
    return new DemoReply(201, order);
  });

  router.put(`${base}/clinical-orders/:orderId`, async (request) => {
    const id = request.params['id']!;
    requireInProgress(db, id);
    const body = bodyOf<{ definition?: Record<string, unknown> }>(request);
    const live = liveOf(db, id);
    const current = findOrder(live, request.params['orderId']!);
    await ensureCatalogsLoaded();
    const next: WireOrder = {
      ...current,
      clinicalOrderVersion: current.clinicalOrderVersion + 1,
      definition: buildDefinition(current.category, body.definition ?? {}),
    };
    next.schemaVersion = Array.isArray(next.definition.items) ? 2 : 1;
    saveLive(db, { ...live, orders: live.orders.map((order) => (order === current ? next : order)) });
    return next;
  });

  router.post(`${base}/clinical-orders/:orderId/finalize`, async (request) => {
    const id = request.params['id']!;
    requireInProgress(db, id);
    const live = liveOf(db, id);
    const current = findOrder(live, request.params['orderId']!);
    if (current.status === 'FINALIZED') return current;
    const next: WireOrder = { ...current, status: 'FINALIZED', clinicalOrderVersion: current.clinicalOrderVersion + 1 };
    saveLive(db, { ...live, orders: live.orders.map((order) => (order === current ? next : order)) });
    return next;
  });

  router.delete(`${base}/clinical-orders/:orderId`, (request) => {
    const id = request.params['id']!;
    requireInProgress(db, id);
    const live = liveOf(db, id);
    const current = findOrder(live, request.params['orderId']!);
    saveLive(db, { ...live, orders: live.orders.filter((order) => order !== current) });
    return new DemoReply(204, null);
  });

  /* ------------------------------------------------------------------- certificates */
  router.get(`${base}/artifacts`, (request) => {
    requireConsultation(db, request.params['id']!);
    return { artifacts: liveOf(db, request.params['id']!).certificates };
  });

  router.post(`${base}/artifacts`, (request) => {
    const id = request.params['id']!;
    requireInProgress(db, id);
    const body = bodyOf<{ artifactType?: string; definition?: Record<string, unknown> }>(request);
    if (body.artifactType !== 'SICK_LEAVE_CERTIFICATE' && body.artifactType !== 'MEDICAL_CERTIFICATE') {
      throw badRequest('INVALID_ARTIFACT_TYPE', 'Type de document invalide.');
    }
    const live = liveOf(db, id);
    const stamp = nowIso();
    const artifact: WireArtifact = {
      artifactId: freshId(),
      consultationId: id,
      artifactType: body.artifactType,
      artifactVersion: 1,
      status: 'DRAFT',
      sourceResourceId: null,
      sourceResourceVersion: null,
      definition: { certificate: certificateOf(body.definition ?? {}) },
      renderStatus: 'WAITING_FOR_COMPLETION',
      renderVersion: 0,
      checksumSha256: null,
      sizeBytes: null,
      pageCount: null,
      verificationReference: null,
      signedAt: null,
      createdAt: stamp,
      updatedAt: stamp,
    };
    saveLive(db, { ...live, certificates: [...live.certificates, artifact] });
    return new DemoReply(201, artifact);
  });

  router.put(`${base}/artifacts/:artifactId`, (request) => {
    const id = request.params['id']!;
    requireInProgress(db, id);
    const body = bodyOf<{ definition?: Record<string, unknown> }>(request);
    const live = liveOf(db, id);
    const current = findArtifact(live, request.params['artifactId']!);
    const next: WireArtifact = {
      ...current,
      artifactVersion: current.artifactVersion + 1,
      definition: { certificate: certificateOf(body.definition ?? {}) },
      updatedAt: nowIso(),
    };
    saveLive(db, { ...live, certificates: live.certificates.map((a) => (a === current ? next : a)) });
    return next;
  });

  router.post(`${base}/artifacts/:artifactId/finalize`, (request) => {
    const id = request.params['id']!;
    requireInProgress(db, id);
    const live = liveOf(db, id);
    const current = findArtifact(live, request.params['artifactId']!);
    if (current.status === 'FINALIZED') return current;
    return saveFinalizedArtifact(db, live, current);
  });

  router.delete(`${base}/artifacts/:artifactId`, (request) => {
    const id = request.params['id']!;
    requireInProgress(db, id);
    const live = liveOf(db, id);
    const current = findArtifact(live, request.params['artifactId']!);
    saveLive(db, { ...live, certificates: live.certificates.filter((a) => a !== current) });
    return new DemoReply(204, null);
  });
}

export function saveFinalizedArtifact(db: DemoDb, live: LiveState, current: WireArtifact): WireArtifact {
  const stamp = nowIso();
  const next: WireArtifact = {
    ...current,
    artifactVersion: current.artifactVersion + 1,
    status: 'FINALIZED',
    renderStatus: 'READY',
    renderVersion: 1,
    checksumSha256: null,
    sizeBytes: 2048,
    pageCount: 1,
    verificationReference: `OMN-${current.artifactId.slice(0, 8).toUpperCase()}`,
    signedAt: stamp,
    updatedAt: stamp,
  };
  saveLive(db, { ...live, certificates: live.certificates.map((a) => (a === current ? next : a)) });
  return next;
}

/* ------------------------------------------------------------------------- helpers */

function orderCategory(value: unknown): 'LAB' | 'IMAGING' | 'REFERRAL' {
  if (value === 'LAB' || value === 'IMAGING' || value === 'REFERRAL') return value;
  throw badRequest('INVALID_CATEGORY', "Catégorie d'examen invalide.");
}

function findOrder(live: LiveState, orderId: string): WireOrder {
  const found = live.orders.find((order) => order.clinicalOrderId === orderId);
  if (found === undefined) throw notFound("Demande d'examen introuvable.");
  return found;
}

function findArtifact(live: LiveState, artifactId: string): WireArtifact {
  const found = live.certificates.find((artifact) => artifact.artifactId === artifactId);
  if (found === undefined) throw notFound('Document introuvable.');
  return found;
}

function text(value: unknown): string | null {
  return typeof value === 'string' && value.trim() !== '' ? value : null;
}

function certificateOf(definition: Record<string, unknown>): WireArtifact['definition']['certificate'] {
  const statement = text(definition['statement']);
  const startDate = text(definition['startDate']);
  const endDate = text(definition['endDate']);
  const out: WireArtifact['definition']['certificate'] = {};
  if (statement !== null) out.statement = statement;
  if (startDate !== null) out.startDate = startDate;
  if (endDate !== null) out.endDate = endDate;
  if (startDate !== null && endDate !== null) {
    const days = Math.round((Date.parse(`${endDate}T12:00:00Z`) - Date.parse(`${startDate}T12:00:00Z`)) / 86_400_000) + 1;
    if (Number.isFinite(days) && days >= 1) out.durationDays = days;
  }
  return out;
}

/** Server copy of an order definition (labels, family, chapter… filled from the catalog). */
function buildDefinition(category: 'LAB' | 'IMAGING' | 'REFERRAL', definition: Record<string, unknown>): WireOrder['definition'] {
  const empty = { requestedExamination: null, requestedStudy: null, targetSpecialty: null };
  if (Array.isArray(definition['items'])) {
    const items = (definition['items'] as Record<string, unknown>[]).map((item, index) => {
      const code = text(item['code']);
      if (code === null) return { position: index + 1, freeText: text(item['freeText']) ?? '' };
      const act = findLabAct(code);
      return {
        position: index + 1,
        releaseId: text(item['releaseId']) ?? LAB_RELEASE_ID,
        releaseLabel: LAB_RELEASE_LABEL,
        code,
        labelFr: act?.l ?? LAB_LABEL_BY_CODE.get(code) ?? code,
        family: act?.f ?? 'Biologie médicale',
        chapter: act?.h ?? null,
        keyLetter: act?.k ?? null,
        coefficient: act === undefined ? null : String(act.p),
      };
    });
    return {
      ...empty,
      schemaVersion: 2,
      items,
      urgent: definition['urgent'] === true,
      clinicalInfo: text(definition['clinicalInfo']),
    };
  }
  return {
    requestedExamination: category === 'LAB' ? text(definition['requestedExamination']) : null,
    requestedStudy: category === 'IMAGING' ? text(definition['requestedStudy']) : null,
    targetSpecialty: category === 'REFERRAL' ? text(definition['targetSpecialty']) : null,
  };
}

function normalize(value: string): string {
  return value.normalize('NFD').replace(/[̀-ͯ]/g, '').toLocaleLowerCase('fr').trim();
}

/** Server copy of one prescription line (v4 with `medicationRef`, or v3 with the name inline). */
function buildRxLine(line: Record<string, unknown>, catalog: unknown): RxLine {
  const ref = (line['medicationRef'] ?? null) as { system?: string; code?: string; releaseId?: string } | null;
  const system = ref?.system ?? 'NONE';
  let name = text(line['name']);
  let strength = text(line['strength']);
  let form = text(line['form']);
  let dci = text(line['dci']);
  let tableau: string | null = null;
  let gpb: string | null = null;
  let code: string | null = ref?.code ?? null;
  if (system === 'OMNICARE_PRODUCT' && code !== null) {
    const product = findMedicationProduct(Number(code));
    if (product !== undefined) {
      name = product.n;
      strength = product.d === '' ? null : product.d;
      form = product.f === '' ? null : product.f;
      dci = product.dci === '' ? null : product.dci;
      tableau = product.t ?? null;
      gpb = product.g ?? null;
    } else if (name === null) name = `Médicament ${code}`;
  } else if (system === 'DCI' && code !== null) {
    const [codeDci, codeDose, codeForm] = code.split('|');
    const entry = dciEntry(catalog, code);
    name = entry?.dci ?? name ?? capitalize(codeDci ?? code);
    dci = entry?.dci ?? name;
    strength = entry === undefined ? (codeDose ?? null) : entry.d || null;
    form = entry === undefined ? (codeForm ?? null) : entry.f || null;
  } else {
    code = null;
  }
  const dose = (line['dose'] ?? {}) as { amount?: number; unit?: string };
  const frequency = (line['frequency'] ?? {}) as { timesPerDay?: number | null; text?: string | null };
  const duration = (line['duration'] ?? null) as { value: number; unit: 'DAY' | 'WEEK' | 'MONTH' } | null;
  return {
    itemId: text(line['itemId']) ?? freshId(),
    replacesItemId: text(line['replacesItemId']),
    medicationCode: code,
    name,
    strength,
    dose: { amount: Number(dose.amount ?? 1), unit: dose.unit ?? 'TABLET' },
    route: text(line['route']) ?? 'ORAL',
    frequency: { timesPerDay: frequency.timesPerDay ?? null, text: frequency.text ?? null },
    duration: duration === null || line['longTerm'] === true ? null : duration,
    quantity: typeof line['quantity'] === 'number' ? line['quantity'] : null,
    instructions: text(line['instructions']),
    longTerm: line['longTerm'] === true,
    medicationRef: {
      system,
      code,
      releaseId: system === 'NONE' ? null : (ref?.releaseId ?? MEDICATION_RELEASE_ID),
      releaseLabel: system === 'NONE' ? null : MED_RELEASE_LABEL,
      ammList: null,
    },
    form,
    dci,
    tableau,
    gpb,
    meal: (text(line['meal']) as RxLine['meal']) ?? null,
    asNeeded: line['asNeeded'] === true,
    maxPerDay: typeof line['maxPerDay'] === 'number' ? line['maxPerDay'] : null,
  };
}

function capitalize(value: string): string {
  return value.charAt(0).toLocaleUpperCase('fr') + value.slice(1);
}

function dciEntry(catalog: unknown, code: string): { dci: string; d: string; f: string } | undefined {
  const rows = (catalog as { dci?: { dci: string; d: string; f: string }[] } | null)?.dci;
  if (!Array.isArray(rows)) return undefined;
  return rows.find((row) => [row.dci, row.d, row.f].map((part) => normalize(part).replaceAll('|', '/')).join('|') === code);
}

