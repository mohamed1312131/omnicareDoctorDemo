import { nowIso } from '../../core/clock';
import type { DemoDb } from '../../core/db';
import { makePreviewPng } from '../../core/files';
import { DemoHttpError, DemoReply, notFound } from '../../core/http';
import { freshId } from '../../core/rng';
import { COLLECTIONS, type DemoPatient, type DemoPatientDocument, type DemoPatientDocumentType } from '../../seed/model';
import { fullName } from '../../seed/world';
import { accessOf, patientDocuments, requireClinical } from './shared';

const MAX_BYTES = 15 * 1024 * 1024;
const TYPES: readonly DemoPatientDocumentType[] = [
  'LAB_RESULT', 'IMAGING', 'PRESCRIPTION_DOCUMENT', 'REFERRAL', 'DISCHARGE_SUMMARY', 'VACCINATION', 'OTHER_MEDICAL_DOCUMENT',
];

export function documentDto(document: DemoPatientDocument) {
  return {
    id: document.id,
    type: document.type,
    name: document.name,
    status: document.status,
    contentType: document.contentType,
    pageCount: document.pageCount,
    createdAt: document.createdAt,
    previewable: true,
  };
}

export function documentsDto(db: DemoDb, patient: DemoPatient) {
  requireClinical(patient);
  const access = accessOf(patient);
  return {
    canUpload: access.mode === 'EXTERNAL_OWNER' && access.editable,
    items: patientDocuments(db, patient.id).map(documentDto),
    nextCursor: null,
  };
}

function contentTypeOf(file: File): DemoPatientDocument['contentType'] | null {
  const name = file.name.toLowerCase();
  if (file.type === 'application/pdf' || name.endsWith('.pdf')) return 'application/pdf';
  if (file.type === 'image/png' || name.endsWith('.png')) return 'image/png';
  if (file.type === 'image/jpeg' || name.endsWith('.jpg') || name.endsWith('.jpeg')) return 'image/jpeg';
  return null;
}

export function uploadDocument(db: DemoDb, patient: DemoPatient, rawBody: unknown): DemoReply {
  requireClinical(patient);
  const access = accessOf(patient);
  if (access.mode !== 'EXTERNAL_OWNER') throw new DemoHttpError(403, 'PATIENT_CHART_FORBIDDEN', 'Ajout de document non autorisé.');
  if (!(rawBody instanceof FormData)) throw new DemoHttpError(400, 'INVALID_UPLOAD', 'Requête invalide.');
  const file = rawBody.get('file');
  if (!(file instanceof Blob)) throw new DemoHttpError(400, 'INVALID_UPLOAD', 'Aucun fichier reçu.');
  const fileName = file instanceof File ? file.name : 'document';
  const metadataRaw = rawBody.get('metadata');
  let metadata: { documentType?: string; title?: string } = {};
  try {
    metadata = JSON.parse(typeof metadataRaw === "string" ? metadataRaw : "{}") as typeof metadata;
  } catch {
    metadata = {};
  }
  const contentType = contentTypeOf(new File([file], fileName, { type: file.type }));
  if (contentType === null) throw new DemoHttpError(415, 'UNSUPPORTED_MEDIA_TYPE', 'Fichier non accepté.');
  if (file.size === 0) throw new DemoHttpError(422, 'EMPTY_FILE', 'Fichier vide.');
  if (file.size > MAX_BYTES) throw new DemoHttpError(413, 'FILE_TOO_LARGE', 'Le fichier dépasse 15 Mo.');
  const title = (metadata.title ?? '').trim();
  if (title === '') throw new DemoHttpError(400, 'INVALID_UPLOAD', 'Titre requis.');
  const type = TYPES.includes(metadata.documentType as DemoPatientDocumentType)
    ? (metadata.documentType as DemoPatientDocumentType)
    : 'OTHER_MEDICAL_DOCUMENT';
  const id = freshId();
  const fileKey = `patients.doc.${id}`;
  db.files.set(fileKey, new Blob([file], { type: contentType }));
  const document: DemoPatientDocument = {
    id,
    patientId: patient.id,
    type,
    name: title,
    contentType,
    pageCount: 1,
    status: 'AVAILABLE',
    createdAt: nowIso(),
    previewLines: [
      `Patient : ${fullName(patient)}`,
      `Fichier ajouté par le médecin : ${fileName}`,
      `Taille : ${Math.max(1, Math.round(file.size / 1024))} Ko`,
      'Document versé au dossier médical.',
    ],
    fileKey,
  };
  db.put(COLLECTIONS.patientDocuments, document);
  return new DemoReply(201, documentDto(document));
}

export function startPreview(db: DemoDb, patient: DemoPatient, documentId: string) {
  requireClinical(patient);
  const document = requireDocument(db, patient, documentId);
  return {
    sessionId: `ps-${freshId()}`,
    pageCount: Math.max(1, document.pageCount),
    expiresAt: new Date(Date.now() + 10 * 60 * 1000).toISOString(),
    token: `pt-${freshId()}`,
  };
}

function requireDocument(db: DemoDb, patient: DemoPatient, documentId: string): DemoPatientDocument {
  const document = db.find<DemoPatientDocument>(COLLECTIONS.patientDocuments, documentId);
  if (document === undefined || document.patientId !== patient.id) throw notFound('Document introuvable.');
  return document;
}

export async function previewPage(db: DemoDb, patient: DemoPatient, documentId: string, page: number): Promise<Blob> {
  requireClinical(patient);
  const document = requireDocument(db, patient, documentId);
  const pageCount = Math.max(1, document.pageCount);
  if (!Number.isInteger(page) || page < 1 || page > pageCount) throw notFound('Page introuvable.');
  const uploaded = document.fileKey === null ? undefined : db.files.get(document.fileKey);
  if (uploaded !== undefined && document.contentType.startsWith('image/')) return uploaded;
  const lines = pageLines(document, page, pageCount);
  return makePreviewPng({
    title: document.name,
    subtitle: `${fullName(patient)} · ${new Date(document.createdAt).toLocaleDateString('fr-FR', { timeZone: 'Africa/Tunis' })}`,
    lines,
    page,
    pageCount,
    kind: document.type === 'LAB_RESULT' ? 'lab' : document.type === 'IMAGING' ? 'imaging' : 'document',
  });
}

function pageLines(document: DemoPatientDocument, page: number, pageCount: number): string[] {
  const source = document.previewLines;
  if (pageCount === 1) return [...source];
  const perPage = Math.max(1, Math.ceil(source.length / pageCount));
  const slice = source.slice((page - 1) * perPage, page * perPage);
  if (slice.length > 0) return slice;
  return document.type === 'LAB_RESULT'
    ? ['Commentaire du biologiste : résultats à interpréter en fonction du contexte clinique.', 'Valeurs de référence du laboratoire indiquées entre parenthèses.']
    : [`Suite du document (page ${page}).`, 'Aucune autre mention particulière.', 'Fin du document.'];
}
