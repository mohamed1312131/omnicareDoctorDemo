import type { DemoDb } from '../../core/db';
import { iso, nowMs, DAY } from '../../core/clock';
import { DemoHttpError, DemoReply, badRequest, conflict, intParam, notFound, type DemoRouter } from '../../core/http';
import { hashString, type Rng } from '../../core/rng';
import { makePdf } from '../../core/files';
import { drawTemplatePage, type PageField } from './template-page';

const COLLECTION = 'shell.documentTemplates';
const MAX_BYTES = 10 * 1024 * 1024;

type Status = 'DRAFT' | 'ACTIVE' | 'INACTIVE';

interface Version {
  readonly id: string;
  readonly versionNumber: number;
  readonly originalFilename: string;
  readonly sizeBytes: number;
  readonly pageCount: number;
  readonly sha256: string;
  readonly createdAt: string;
}

interface Field {
  readonly id: string;
  readonly fieldKey: string;
  readonly label: string;
  readonly valueSource: string;
  readonly fieldType: string;
  readonly required: boolean;
  readonly pageNumber: number;
  readonly xPercent: number;
  readonly yPercent: number;
  readonly widthPercent: number;
  readonly heightPercent: number;
  readonly fontFamily: string;
  readonly fontSize: number;
  readonly alignment: string;
  readonly formatPattern: string | null;
  readonly sampleValue: string | null;
  readonly displayOrder: number;
  readonly detectionSource: string | null;
  readonly confidence: number | null;
}

interface Template {
  readonly id: string;
  readonly name: string;
  readonly type: 'SICK_LEAVE';
  readonly status: Status;
  readonly isDefault: boolean;
  readonly currentVersionNumber: number;
  readonly revision: number;
  readonly createdAt: string;
  readonly updatedAt: string;
  readonly currentVersion: Version;
  readonly fields: readonly Field[];
  readonly warnings: readonly string[];
  readonly unresolvedKeys: readonly string[];
}

interface CatalogEntry {
  readonly key: string;
  readonly label: string;
  readonly valueSource: 'MANUAL' | 'CALCULATED' | 'AUTOMATIC';
  readonly fieldType: 'TEXT' | 'DATE' | 'NUMBER' | 'QR_CODE' | 'SIGNATURE_AREA';
  readonly required: boolean;
  readonly formatPattern: string | null;
  readonly sampleValue: string;
  readonly defaultXPercent: number;
  readonly defaultYPercent: number;
  readonly defaultWidthPercent: number;
  readonly defaultHeightPercent: number;
  readonly defaultFontSize: number;
}

const entry = (
  key: string,
  label: string,
  valueSource: CatalogEntry['valueSource'],
  fieldType: CatalogEntry['fieldType'],
  required: boolean,
  sampleValue: string,
  x: number,
  y: number,
  w: number,
  h: number,
  formatPattern: string | null = null,
): CatalogEntry => ({
  key, label, valueSource, fieldType, required, formatPattern, sampleValue,
  defaultXPercent: x, defaultYPercent: y, defaultWidthPercent: w, defaultHeightPercent: h, defaultFontSize: 11,
});

export const FIELD_CATALOG: readonly CatalogEntry[] = [
  entry('patientLastName', 'Nom du patient', 'AUTOMATIC', 'TEXT', true, 'BEN AMMAR', 14, 26, 34, 2.6),
  entry('patientFirstName', 'Prénom du patient', 'AUTOMATIC', 'TEXT', true, 'Salma', 52, 26, 34, 2.6),
  entry('patientBirthDate', 'Date de naissance', 'AUTOMATIC', 'DATE', false, '14/03/1987', 14, 32, 34, 2.6, 'dd/MM/yyyy'),
  entry('patientIdNumber', 'N° de carte d’identité', 'MANUAL', 'TEXT', false, '09876543', 52, 32, 34, 2.6),
  entry('leaveStartDate', 'Début de l’arrêt', 'MANUAL', 'DATE', false, '26/11/2026', 14, 42, 34, 2.6, 'dd/MM/yyyy'),
  entry('leaveEndDate', 'Fin de l’arrêt', 'MANUAL', 'DATE', false, '30/11/2026', 52, 42, 34, 2.6, 'dd/MM/yyyy'),
  entry('leaveDurationDays', 'Durée de l’arrêt (jours)', 'CALCULATED', 'NUMBER', false, '5', 14, 48, 34, 2.6),
  entry('leaveRestrictions', 'Sorties autorisées', 'MANUAL', 'TEXT', false, 'Sorties non autorisées', 52, 48, 34, 2.6),
  entry('doctorName', 'Nom du médecin', 'AUTOMATIC', 'TEXT', true, 'Dr Démo OmniCare', 14, 62, 34, 2.6),
  entry('doctorLicenseNumber', 'N° d’ordre du médecin', 'AUTOMATIC', 'TEXT', true, '12345/T', 52, 62, 34, 2.6),
  entry('issueDate', 'Date d’établissement', 'AUTOMATIC', 'DATE', false, '26/11/2026', 14, 68, 34, 2.6, 'dd/MM/yyyy'),
  entry('verificationQr', 'QR code de vérification', 'AUTOMATIC', 'QR_CODE', true, '', 14, 76, 14, 9),
  entry('signatureArea', 'Signature et cachet', 'MANUAL', 'SIGNATURE_AREA', false, '', 56, 74, 30, 12),
];

const sha = (seed: string): string =>
  Array.from({ length: 8 }, (_, index) => hashString(`${seed}:${index}`).toString(16).padStart(8, '0')).join('');

function fieldFrom(entryDef: CatalogEntry, order: number, id: string, confidence: number | null, source: string | null): Field {
  const graphic = entryDef.fieldType === 'QR_CODE' || entryDef.fieldType === 'SIGNATURE_AREA';
  return {
    id,
    fieldKey: entryDef.key,
    label: entryDef.label,
    valueSource: entryDef.valueSource,
    fieldType: entryDef.fieldType,
    required: entryDef.required,
    pageNumber: 1,
    xPercent: entryDef.defaultXPercent,
    yPercent: entryDef.defaultYPercent,
    widthPercent: entryDef.defaultWidthPercent,
    heightPercent: entryDef.defaultHeightPercent,
    fontFamily: graphic ? 'Helvetica' : 'Helvetica',
    fontSize: entryDef.defaultFontSize,
    alignment: 'LEFT',
    formatPattern: entryDef.formatPattern,
    sampleValue: entryDef.sampleValue === '' ? null : entryDef.sampleValue,
    displayOrder: order,
    detectionSource: source,
    confidence,
  };
}

function seedTemplate(rng: Rng, name: string, filename: string, daysAgo: number, isDefault: boolean, status: Status, revision: number, size: number): Template {
  const created = iso(nowMs() - daysAgo * DAY);
  const versionId = rng.uuid();
  const keys = FIELD_CATALOG.filter((item) => item.key !== 'patientIdNumber' && item.key !== 'leaveRestrictions');
  return {
    id: rng.uuid(),
    name,
    type: 'SICK_LEAVE',
    status,
    isDefault,
    currentVersionNumber: 1,
    revision,
    createdAt: created,
    updatedAt: iso(nowMs() - (daysAgo - 2) * DAY),
    currentVersion: { id: versionId, versionNumber: 1, originalFilename: filename, sizeBytes: size, pageCount: 1, sha256: sha(name), createdAt: created },
    fields: keys.map((item, index) => fieldFrom(item, index, rng.uuid(), 0.92, index % 3 === 0 ? 'ACROFORM' : 'TEXT')),
    warnings: [],
    unresolvedKeys: [],
  };
}

export function seedTemplates(db: DemoDb, rng: Rng): void {
  db.put(COLLECTION, seedTemplate(rng, 'Arrêt maladie — Cabinet El Menzah 6', 'arret-maladie-el-menzah.pdf', 38, true, 'ACTIVE', 4, 184320));
  db.put(COLLECTION, seedTemplate(rng, 'Arrêt maladie — Cabinet Berges du Lac 2', 'arret-maladie-lac2.pdf', 21, false, 'ACTIVE', 2, 201728));
}

function pageFields(template: Template): PageField[] {
  return template.fields.map((field) => ({
    key: field.fieldKey,
    label: field.label,
    type: field.fieldType,
    x: field.xPercent,
    y: field.yPercent,
    w: field.widthPercent,
    h: field.heightPercent,
  }));
}

/** Looks like the doctor's own PDF: a plain sick-leave form on A4. */
function sourcePdf(template: Template): Blob {
  return makePdf({
    title: 'Certificat d’arrêt de travail',
    subtitle: template.name,
    header: ['Cabinet médical', 'Modèle importé par le médecin'],
    sections: [
      { heading: 'Patient', lines: ['Nom : ………………………………   Prénom : ………………………………', 'Date de naissance : ………………………………'] },
      { heading: 'Arrêt', lines: ['Début : ………………………………   Fin : ………………………………   Durée : ……… jours'] },
      { heading: 'Médecin', lines: ['Nom : ………………………………   N° d’ordre : ………………………………', 'Date : ………………………………'] },
      { heading: 'Signature et cachet', lines: ['(zone réservée)'] },
    ],
  });
}

function sortedList(db: DemoDb): Template[] {
  return db.all<Template>(COLLECTION).sort((a, b) => {
    if (a.isDefault !== b.isDefault) return a.isDefault ? -1 : 1;
    return a.updatedAt < b.updatedAt ? 1 : -1;
  });
}

function load(db: DemoDb, id: string | undefined): Template {
  return db.require<Template>(COLLECTION, id, 'Modèle introuvable.');
}

function write(db: DemoDb, template: Template): Template {
  return db.put(COLLECTION, { ...template, revision: template.revision + 1, updatedAt: iso(nowMs()) });
}

function checkRevision(template: Template, raw: string | null): void {
  const expected = raw === null ? null : intParam(raw, -1);
  if (expected !== null && expected !== template.revision) {
    throw conflict('RESOURCE_STATE_CONFLICT', 'Ce modèle a été modifié entre-temps.');
  }
}

function unsetDefault(db: DemoDb, exceptId: string): void {
  for (const other of db.all<Template>(COLLECTION)) {
    if (other.id !== exceptId && other.isDefault) db.put(COLLECTION, { ...other, isDefault: false });
  }
}

async function countPages(file: File): Promise<number> {
  const bytes = new Uint8Array(await file.arrayBuffer());
  const head = String.fromCharCode(...bytes.slice(0, 5));
  if (!head.startsWith('%PDF')) throw badRequest('INVALID_PDF', 'Ce fichier n’est pas un PDF valide.');
  let text = '';
  for (let index = 0; index < bytes.length; index += 8192) {
    text += String.fromCharCode(...bytes.subarray(index, index + 8192));
  }
  const pages = (text.match(/\/Type\s*\/Page(?![a-zA-Z])/g) ?? []).length;
  return Math.max(1, pages);
}

async function digest(file: File, fallback: string): Promise<string> {
  try {
    const hash = await crypto.subtle.digest('SHA-256', await file.arrayBuffer());
    return Array.from(new Uint8Array(hash), (byte) => byte.toString(16).padStart(2, '0')).join('');
  } catch {
    return sha(fallback);
  }
}

async function readFile(body: unknown): Promise<File> {
  const file = body instanceof FormData ? body.get('file') : null;
  if (!(file instanceof File)) throw badRequest('INVALID_PDF', 'Aucun fichier PDF reçu.');
  if (file.size > MAX_BYTES) throw new DemoHttpError(413, 'FILE_TOO_LARGE', 'Le fichier dépasse 10 Mo.');
  if (!/\.pdf$/i.test(file.name) && file.type !== 'application/pdf') {
    throw badRequest('INVALID_PDF', 'Ce fichier n’est pas un PDF valide.');
  }
  return file;
}

function fileKey(versionId: string): string {
  return `shell.template.${versionId}`;
}

export function registerTemplateRoutes(router: DemoRouter, db: DemoDb): void {
  const base = '/me/document-templates';

  router.get(base, () => sortedList(db));
  router.get(`${base}/field-catalog`, () => FIELD_CATALOG);
  router.get(`${base}/:id`, (request) => load(db, request.params['id']));

  router.post(base, async (request) => {
    const name = (request.query.get('name') ?? '').trim();
    if (name === '') throw badRequest('INVALID_REQUEST', 'Le nom du modèle est obligatoire.');
    const file = await readFile(request.body);
    const pageCount = await countPages(file);
    if (pageCount > 10) throw badRequest('TOO_MANY_PAGES', 'Le PDF dépasse 10 pages.');
    const versionId = crypto.randomUUID();
    db.files.set(fileKey(versionId), file);
    const now = iso(nowMs());
    // Fake detection: the standard catalog placed with varying confidence; one hint to check.
    const fields = FIELD_CATALOG.filter((item) => item.key !== 'patientIdNumber' && item.key !== 'leaveRestrictions').map(
      (item, index): Field =>
        fieldFrom(item, index, crypto.randomUUID(), 0.7 + ((hashString(item.key) % 28) / 100), index % 2 === 0 ? 'TEXT' : 'ACROFORM'),
    );
    const template: Template = {
      id: crypto.randomUUID(),
      name,
      type: 'SICK_LEAVE',
      status: 'DRAFT',
      isDefault: false,
      currentVersionNumber: 1,
      revision: 1,
      createdAt: now,
      updatedAt: now,
      currentVersion: {
        id: versionId,
        versionNumber: 1,
        originalFilename: file.name,
        sizeBytes: file.size,
        pageCount,
        sha256: await digest(file, versionId),
        createdAt: now,
      },
      fields,
      warnings: ['detection.lowConfidence:leaveEndDate'],
      unresolvedKeys: [],
    };
    return new DemoReply(201, db.put(COLLECTION, template));
  });

  router.put(`${base}/:id/draft`, (request) => {
    const template = load(db, request.params['id']);
    checkRevision(template, request.query.get('expectedRevision'));
    const body = (request.body ?? {}) as { name?: string; makeDefault?: boolean; fields?: Partial<Field>[] };
    const name = (body.name ?? template.name).trim();
    if (name === '') throw badRequest('INVALID_REQUEST', 'Le nom du modèle est obligatoire.');
    const fields = (body.fields ?? template.fields).map(
      (input, index): Field => {
        const known = FIELD_CATALOG.find((item) => item.key === input.fieldKey);
        if (!known) throw badRequest('INVALID_FIELD', 'Champ inconnu.');
        const previous = template.fields.find((field) => field.fieldKey === input.fieldKey);
        return {
          ...fieldFrom(known, index, previous?.id ?? crypto.randomUUID(), input.confidence ?? previous?.confidence ?? null, input.detectionSource ?? previous?.detectionSource ?? 'MANUAL'),
          ...(input as Field),
          id: previous?.id ?? crypto.randomUUID(),
          displayOrder: index,
        };
      },
    );
    return write(db, { ...template, name, fields, warnings: [], unresolvedKeys: [], isDefault: template.isDefault || (body.makeDefault === true && template.status === 'ACTIVE') });
  });

  router.post(`${base}/:id/versions`, async (request) => {
    const template = load(db, request.params['id']);
    checkRevision(template, request.query.get('expectedRevision'));
    const file = await readFile(request.body);
    const pageCount = await countPages(file);
    if (pageCount > 10) throw badRequest('TOO_MANY_PAGES', 'Le PDF dépasse 10 pages.');
    const versionId = crypto.randomUUID();
    db.files.set(fileKey(versionId), file);
    return write(db, {
      ...template,
      currentVersionNumber: template.currentVersionNumber + 1,
      currentVersion: {
        id: versionId,
        versionNumber: template.currentVersionNumber + 1,
        originalFilename: file.name,
        sizeBytes: file.size,
        pageCount,
        sha256: await digest(file, versionId),
        createdAt: iso(nowMs()),
      },
      warnings: [],
      unresolvedKeys: [],
    });
  });

  router.post(`${base}/:id/activate`, (request) => {
    const template = load(db, request.params['id']);
    checkRevision(template, request.query.get('expectedRevision'));
    const present = new Set(template.fields.map((field) => field.fieldKey));
    const missing = FIELD_CATALOG.filter((item) => item.required && !present.has(item.key));
    const hasLeave = (present.has('leaveStartDate') && present.has('leaveEndDate')) || present.has('leaveDurationDays');
    if (missing.length > 0 || !hasLeave) {
      throw badRequest('INVALID_TEMPLATE_STATE', 'Les champs obligatoires ne sont pas tous placés.');
    }
    const anyDefault = db.all<Template>(COLLECTION).some((other) => other.id !== template.id && other.isDefault && other.status === 'ACTIVE');
    const makeDefault = request.query.get('makeDefault') === 'true' || template.isDefault || !anyDefault;
    if (makeDefault) unsetDefault(db, template.id);
    return write(db, { ...template, status: 'ACTIVE', isDefault: makeDefault });
  });

  router.post(`${base}/:id/default`, (request) => {
    const template = load(db, request.params['id']);
    checkRevision(template, request.query.get('expectedRevision'));
    if (template.status !== 'ACTIVE') throw badRequest('INVALID_TEMPLATE_STATE', 'Seul un modèle actif peut être défini par défaut.');
    unsetDefault(db, template.id);
    return write(db, { ...template, isDefault: true });
  });

  router.post(`${base}/:id/deactivate`, (request) => {
    const template = load(db, request.params['id']);
    checkRevision(template, request.query.get('expectedRevision'));
    const result = write(db, { ...template, status: 'INACTIVE', isDefault: false });
    if (template.isDefault) {
      const next = sortedList(db).find((other) => other.id !== template.id && other.status === 'ACTIVE');
      if (next) db.put(COLLECTION, { ...next, isDefault: true });
    }
    return result;
  });

  router.delete(`${base}/:id`, (request) => {
    const template = load(db, request.params['id']);
    checkRevision(template, request.query.get('expectedRevision'));
    db.remove(COLLECTION, template.id);
    if (template.isDefault) {
      const next = sortedList(db).find((other) => other.status === 'ACTIVE');
      if (next) db.put(COLLECTION, { ...next, isDefault: true });
    }
    return new DemoReply(204, null);
  });

  router.get(`${base}/:id/versions/:versionId/pages/:page`, async (request) => {
    const template = load(db, request.params['id']);
    const page = Math.max(1, intParam(request.params['page'] ?? null, 1));
    const blob = await drawTemplatePage(template.name, pageFields(template), page, template.currentVersion.pageCount);
    return new DemoReply(200, blob, { 'Content-Type': 'image/png' });
  });

  router.get(`${base}/:id/versions/:versionId/source`, (request) => {
    const template = load(db, request.params['id']);
    const stored = db.files.get(fileKey(request.params['versionId'] ?? ''));
    const blob = stored ?? sourcePdf(template);
    return new DemoReply(200, blob.type === 'application/pdf' ? blob : new Blob([blob], { type: 'application/pdf' }), {
      'Content-Type': 'application/pdf',
    });
  });

  router.post(`${base}/:id/preview`, (request) => {
    const template = load(db, request.params['id']);
    const body = (request.body ?? {}) as {
      fields?: { fieldKey: string; label: string; fieldType: string; sampleValue?: string | null }[];
      values?: Record<string, string>;
    };
    const fields = body.fields ?? template.fields;
    const values = body.values ?? {};
    const lines = fields
      .filter((field) => field.fieldType !== 'QR_CODE' && field.fieldType !== 'SIGNATURE_AREA')
      .map((field) => `${field.label} : ${values[field.fieldKey] ?? field.sampleValue ?? '—'}`);
    const pdf = makePdf({
      title: 'Certificat d’arrêt de travail',
      subtitle: `Aperçu du modèle « ${template.name} »`,
      header: ['Dr Démo OmniCare', 'Médecine générale'],
      sections: [
        { heading: 'Contenu rempli avec des données d’exemple', lines },
        {
          heading: 'Zones graphiques',
          lines: [
            fields.some((field) => field.fieldType === 'QR_CODE') ? 'QR code de vérification : ajouté à la signature.' : 'Pas de QR code.',
            fields.some((field) => field.fieldType === 'SIGNATURE_AREA') ? 'Zone de signature et de cachet réservée.' : 'Pas de zone de signature.',
          ],
        },
      ],
    });
    return new DemoReply(200, pdf, { 'Content-Type': 'application/pdf' });
  });
}
