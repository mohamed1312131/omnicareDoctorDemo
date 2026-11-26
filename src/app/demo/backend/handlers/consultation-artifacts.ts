import type { DemoDb } from '../core/db';
import { makePdf, type PdfDocumentSpec, type PdfSection } from '../core/files';
import { notFound } from '../core/http';
import { tunisDay } from '../core/clock';
import {
  COLLECTIONS,
  type DemoConsultation,
  type DemoLocation,
  type DemoOrder,
  type DemoPatient,
  type DemoRxLine,
} from '../seed/model';
import { doctorOf, fullName, locationOf } from '../seed/world';
import { ageYears } from '../core/clock';

/**
 * OWNER: consultation module. Renders the official PDF of a consultation artifact (ordonnance,
 * demande d'analyses, demande d'imagerie, arrêt de travail, certificat médical). Used by the
 * consultation routes and by the patient chart download fallback.
 * Throws `notFound()` when the consultation or artifact does not exist.
 */
export function renderArtifactPdf(db: DemoDb, consultationId: string, artifactId: string): Blob {
  const consultation = db.find<DemoConsultation>(COLLECTIONS.consultations, consultationId);
  if (consultation === undefined) throw notFound('Consultation introuvable.');
  const artifact = consultation.artifacts.find((candidate) => candidate.id === artifactId);
  if (artifact === undefined) throw notFound('Document introuvable.');
  const patient = db.require<DemoPatient>(COLLECTIONS.patients, consultation.patientId, 'Patient introuvable.');
  const location = locationOf(db, consultation.locationId);
  const base = frame(db, consultation, patient, location, artifact.id);

  switch (artifact.type) {
    case 'PRESCRIPTION':
      return makePdf({
        ...base,
        title: 'ORDONNANCE',
        subtitle: `Ordonnance n° ${reference(artifact.id)}`,
        sections: [patientSection(patient, consultation), ...prescriptionSections(consultation.prescription?.lines ?? [])],
        footer: signatureFooter(db, consultation, location),
      });
    case 'LAB_ORDER': {
      const order = consultation.orders.find((candidate) => candidate.id === artifact.sourceId);
      return makePdf({
        ...base,
        title: "DEMANDE D'ANALYSES BIOLOGIQUES",
        subtitle: order?.urgent ? 'URGENT' : 'Examens de biologie médicale',
        sections: [patientSection(patient, consultation), ...labSections(order)],
        footer: signatureFooter(db, consultation, location),
      });
    }
    case 'IMAGING_ORDER': {
      const order = consultation.orders.find((candidate) => candidate.id === artifact.sourceId);
      return makePdf({
        ...base,
        title: "DEMANDE D'EXAMEN D'IMAGERIE",
        subtitle: order?.urgent ? 'URGENT' : 'Imagerie médicale',
        sections: [
          patientSection(patient, consultation),
          { heading: 'Examen demandé', lines: [order?.target || 'Examen d’imagerie'] },
          ...(order?.clinicalInfo ? [{ heading: 'Renseignements cliniques', lines: [order.clinicalInfo] }] : []),
          { heading: 'Motif', lines: [diagnosisLine(consultation)] },
        ],
        footer: signatureFooter(db, consultation, location),
      });
    }
    case 'SICK_LEAVE_CERTIFICATE': {
      const certificate = consultation.certificates.find((candidate) => candidate.id === artifact.sourceId);
      const start = certificate?.startDate ?? tunisDay(Date.parse(consultation.startedAt));
      const end = certificate?.endDate ?? start;
      const days = Math.round((Date.parse(`${end}T12:00:00Z`) - Date.parse(`${start}T12:00:00Z`)) / 86_400_000) + 1;
      return makePdf({
        ...base,
        title: "CERTIFICAT D'ARRÊT DE TRAVAIL",
        subtitle: `Certificat n° ${reference(artifact.id)}`,
        sections: [
          {
            lines: [
              `Je soussigné, ${doctorOf(db).displayName}, ${doctorOf(db).specialty.toLocaleLowerCase('fr')}, certifie avoir examiné ${civility(patient)} ${fullName(patient)}${birthPart(patient)}, en date du ${frDate(tunisDay(Date.parse(consultation.startedAt)))}.`,
              `Son état de santé nécessite un arrêt de travail de ${days} jour${days > 1 ? 's' : ''}, du ${frDate(start)} au ${frDate(end)} inclus.`,
            ],
          },
          ...(certificate?.text ? [{ heading: 'Observations', lines: [certificate.text] }] : []),
          { lines: ['Certificat établi à la demande de l’intéressé(e) pour servir et valoir ce que de droit.'] },
        ],
        footer: signatureFooter(db, consultation, location),
      });
    }
    case 'MEDICAL_CERTIFICATE': {
      const certificate = consultation.certificates.find((candidate) => candidate.id === artifact.sourceId);
      return makePdf({
        ...base,
        title: 'CERTIFICAT MÉDICAL',
        subtitle: `Certificat n° ${reference(artifact.id)}`,
        sections: [
          {
            lines: [
              `Je soussigné, ${doctorOf(db).displayName}, ${doctorOf(db).specialty.toLocaleLowerCase('fr')}, certifie avoir examiné ${civility(patient)} ${fullName(patient)}${birthPart(patient)}, en date du ${frDate(tunisDay(Date.parse(consultation.startedAt)))}.`,
              certificate?.text || 'Cet examen n’a révélé aucune contre-indication.',
              'Certificat établi à la demande de l’intéressé(e) pour servir et valoir ce que de droit.',
            ],
          },
        ],
        footer: signatureFooter(db, consultation, location),
      });
    }
  }
}

/* ------------------------------------------------------------------------------ pieces */

function frame(
  db: DemoDb,
  consultation: DemoConsultation,
  patient: DemoPatient,
  location: DemoLocation,
  artifactId: string,
): Pick<PdfDocumentSpec, 'header'> & { title: string; sections: PdfSection[] } {
  void consultation;
  void patient;
  void artifactId;
  const doctor = doctorOf(db);
  return {
    title: '',
    sections: [],
    header: [
      `${doctor.displayName} — ${doctor.specialty}`,
      `N° d'inscription à l'Ordre : ${doctor.licenseNumber}`,
      location.name,
      ...addressLines(location),
      `Tél. : ${location.publicPhone ?? doctor.phone}`,
    ],
  };
}

function addressLines(location: DemoLocation): string[] {
  const parts = location.address.split(',').map((part) => part.trim()).filter(Boolean);
  const first = parts.slice(0, 2).join(', ');
  // The address usually already ends with the city; add it only when it is missing.
  const tail = parts.slice(2);
  const hasCity = parts.some((part) => part.toLocaleLowerCase('fr').includes(location.city.toLocaleLowerCase('fr')));
  const rest = (hasCity ? tail : [...tail, location.city]).filter(Boolean).join(', ');
  return [first, rest].filter((line) => line.length > 0).map((line) => (line.length > 85 ? `${line.slice(0, 82)}...` : line));
}

function patientSection(patient: DemoPatient, consultation: DemoConsultation): PdfSection {
  const age = patient.dateOfBirth !== null ? ageYears(patient.dateOfBirth) : patient.approximateAgeYears;
  return {
    heading: 'Patient',
    lines: [
      `${civility(patient)} ${fullName(patient)}${age === null ? '' : ` — ${age} an${age > 1 ? 's' : ''}`}`,
      `Date de la consultation : ${frDate(tunisDay(Date.parse(consultation.startedAt)))}`,
    ],
  };
}

function prescriptionSections(lines: readonly DemoRxLine[]): PdfSection[] {
  if (lines.length === 0) return [{ heading: 'Prescription', lines: ['Aucun médicament prescrit.'] }];
  return lines.map((line, index) => {
    const title = [line.name, line.strength, line.form].filter(Boolean).join(' ');
    const detail = [`${posology(line)}.`];
    if (line.quantity !== null && line.quantity > 0) detail.push(`Quantité : ${line.quantity} boîte${line.quantity > 1 ? 's' : ''}.`);
    if (line.instructions) detail.push(line.instructions);
    return { heading: `${index + 1}. ${title}`, lines: [detail.join(' ')] };
  });
}

function labSections(order: DemoOrder | undefined): PdfSection[] {
  const items = order?.items ?? [];
  const sections: PdfSection[] = [
    {
      heading: 'Analyses demandées',
      lines:
        items.length > 0
          ? items.map((item, index) => `${index + 1}. ${item.label}${item.code ? ` (${item.code})` : ''}`)
          : [order?.target || 'Bilan biologique'],
    },
  ];
  if (order?.clinicalInfo) sections.push({ heading: 'Renseignements cliniques', lines: [order.clinicalInfo] });
  return sections;
}

function diagnosisLine(consultation: DemoConsultation): string {
  const label = consultation.note.diagnoses[0]?.label;
  return label ?? (consultation.note.chiefComplaint || 'Voir examen clinique');
}

function signatureFooter(db: DemoDb, consultation: DemoConsultation, location: DemoLocation): string[] {
  const doctor = doctorOf(db);
  const day = tunisDay(Date.parse(consultation.completedAt ?? consultation.startedAt));
  return [
    `Fait à ${location.city}, le ${frDate(day)}.`,
    `Signé électroniquement par ${doctor.displayName} — cachet et signature.`,
    `Référence de vérification : ${reference(consultation.id)}`,
  ];
}

/* ----------------------------------------------------------------------------- wording */

const UNIT: Readonly<Record<string, readonly [string, string]>> = {
  TABLET: ['comprimé', 'comprimés'],
  CAPSULE: ['gélule', 'gélules'],
  MG: ['mg', 'mg'],
  G: ['g', 'g'],
  ML: ['ml', 'ml'],
  DROP: ['goutte', 'gouttes'],
  SACHET: ['sachet', 'sachets'],
  IU: ['UI', 'UI'],
  PUFF: ['bouffée', 'bouffées'],
  APPLICATION: ['application', 'applications'],
  SUPPOSITORY: ['suppositoire', 'suppositoires'],
  PESSARY: ['ovule', 'ovules'],
  AMPOULE: ['ampoule', 'ampoules'],
  SPRAY: ['pulvérisation', 'pulvérisations'],
  PATCH: ['patch', 'patchs'],
  DOSE: ['dose', 'doses'],
};

const ROUTE: Readonly<Record<string, string>> = {
  ORAL: 'par voie orale',
  SUBLINGUAL: 'par voie sublinguale',
  CUTANEOUS: 'par voie cutanée',
  IM: 'par voie intramusculaire',
  IV: 'par voie intraveineuse',
  SC: 'par voie sous-cutanée',
  INHALED: 'par inhalation',
  RECTAL: 'par voie rectale',
  OPHTHALMIC: 'en voie ophtalmique',
  AURICULAR: 'en voie auriculaire',
  NASAL: 'par voie nasale',
  VAGINAL: 'par voie vaginale',
  BUCCAL: 'par voie buccale',
  TRANSDERMAL: 'par voie transdermique',
};

function number(value: number): string {
  return String(value).replace('.', ',');
}

/** « 1 comprimé, 3 fois par jour, pendant 7 jours, par voie orale » */
export function posology(line: DemoRxLine): string {
  const unit = UNIT[line.doseUnit] ?? [line.doseUnit.toLocaleLowerCase('fr'), line.doseUnit.toLocaleLowerCase('fr')];
  const parts = [`${number(line.doseAmount)} ${line.doseAmount > 1 ? unit[1] : unit[0]}`];
  if (line.frequencyText) parts.push(line.frequencyText);
  else if (line.timesPerDay !== null) parts.push(line.timesPerDay === 1 ? '1 fois par jour' : `${line.timesPerDay} fois par jour`);
  if (line.longTerm) parts.push('traitement au long cours');
  else if (line.durationValue !== null && line.durationUnit !== null) {
    const word = line.durationUnit === 'DAY' ? 'jour' : line.durationUnit === 'WEEK' ? 'semaine' : 'mois';
    const plural = line.durationUnit === 'MONTH' ? word : `${word}${line.durationValue > 1 ? 's' : ''}`;
    parts.push(`pendant ${line.durationValue} ${plural}`);
  }
  const route = ROUTE[line.route];
  if (route && line.route !== 'ORAL') parts.push(route);
  return parts.join(', ');
}

function civility(patient: DemoPatient): string {
  const age = patient.dateOfBirth !== null ? ageYears(patient.dateOfBirth) : patient.approximateAgeYears;
  if (age !== null && age < 16) return patient.sex === 'F' ? 'L’enfant' : 'L’enfant';
  return patient.sex === 'F' ? 'Mme' : 'M.';
}

function birthPart(patient: DemoPatient): string {
  return patient.dateOfBirth === null ? '' : `, né(e) le ${frDate(patient.dateOfBirth)}`;
}

function frDate(day: string): string {
  const [year, month, date] = day.split('-');
  return `${date}/${month}/${year}`;
}

function reference(id: string): string {
  return id.replace(/-/g, '').slice(0, 10).toUpperCase();
}
