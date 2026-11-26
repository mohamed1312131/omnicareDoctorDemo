import { DAY, HOUR, iso, nowMs } from '../../core/clock';
import type { DemoDb } from '../../core/db';
import { DemoHttpError } from '../../core/http';
import { COLLECTIONS, type DemoDoctor, type DemoLocation } from '../../seed/model';
import { LOCATION_IDS } from '../../seed/world';

/** Collections / documents owned by the settings module (all prefixed `settings.`). */
export const EDUCATION = 'settings.education';
export const CERTIFICATIONS = 'settings.certifications';
export const SECRETARIES = 'settings.secretaries';
export const KEY_PROFILE = 'settings.profile';
export const KEY_SERVICES = 'settings.services';
export const KEY_MOBILE_EQUIPMENT = 'settings.equipment.mobile';
export const KEY_PREFS = 'settings.notificationPreferences';
export const KEY_SECURITY = 'settings.security';

export const AVATAR_URL = 'demo/doctor-avatar.svg';

export type CareCapability = 'CABINET' | 'HOME_VISIT' | 'URGENT_HOME' | 'URGENT_CABINET';

export interface ProfileState {
  photoUrl: string | null;
  consultationPriceTnd: number;
  experienceYears: number;
  acceptingNewPatients: boolean;
  subSpecialties: string[];
  languages: string[];
  areasOfCare: string[];
  expertise: string[];
  visitReasons: string[];
  patientAgeGroups: string[];
  consultationTypes: string[];
  biography: string;
  updatedAt: string;
  revision: number;
}

export interface ServicesState {
  /** One revision stream shared by care capabilities and the urgent configuration. */
  revision: number;
  capabilities: CareCapability[];
  homeFeeTnd: number | null;
  maxHomeTravelKm: number | null;
  cabinetFeeTnd: number | null;
}

export interface CodesState {
  revision: number;
  codes: string[];
}

export interface CoverageState {
  revision: number;
  selfPay: Acceptance;
  cnam: Acceptance;
  privateInsurance: Acceptance;
}
export type Acceptance = 'NOT_DECLARED' | 'ACCEPTED' | 'NOT_ACCEPTED';

export interface PreferenceRow {
  category: string;
  pushEnabled: boolean;
  smsEnabled: boolean;
  dndEnabled: boolean;
  dndStart: string | null;
  dndEnd: string | null;
}

export interface DeviceRow {
  deviceId: string;
  label: string;
  platform: 'WEB' | 'ANDROID' | 'IOS';
  current: boolean;
  lastSeenAt: string;
  activeSessionCount: number;
  revokedAt: string | null;
}

export interface SecurityState {
  email: string;
  phone: string;
  passwordChangedAt: string;
  devices: DeviceRow[];
}

export type SecretaryStatus = 'INVITED' | 'ACTIVE' | 'SUSPENDED' | 'ENDED';
export interface SecretaryRow {
  readonly id: string;
  membershipId: string;
  version: number;
  email: string;
  firstName: string | null;
  lastName: string | null;
  status: SecretaryStatus;
  permissions: string[];
  allPracticeLocations: boolean;
  practiceLocationIds: string[];
  invitedAt: string;
  invitationExpiresAt: string | null;
  activatedAt: string | null;
  suspendedAt: string | null;
  endedAt: string | null;
}

export const EQUIPMENT_CATALOG = [
  { code: 'ECG', displayName: 'Électrocardiographe', portable: true, active: true },
  { code: 'TENSIO', displayName: 'Tensiomètre', portable: true, active: true },
  { code: 'OXIMETRE', displayName: 'Oxymètre de pouls', portable: true, active: true },
  { code: 'GLYCEMIE', displayName: 'Lecteur de glycémie', portable: true, active: true },
  { code: 'THERMO', displayName: 'Thermomètre frontal', portable: true, active: true },
  { code: 'OTOSCOPE', displayName: 'Otoscope', portable: true, active: true },
  { code: 'NEBULISEUR', displayName: 'Nébuliseur', portable: true, active: true },
  { code: 'DEFIBRILLATEUR', displayName: 'Défibrillateur automatique', portable: true, active: true },
  { code: 'ECHO', displayName: 'Échographe', portable: false, active: true },
  { code: 'SPIROMETRE', displayName: 'Spiromètre', portable: false, active: true },
  { code: 'TABLE_EXAMEN', displayName: 'Table d’examen électrique', portable: false, active: true },
  { code: 'AUTOCLAVE', displayName: 'Autoclave', portable: false, active: true },
] as const;

export const NOTIFICATION_CATEGORIES = [
  'CONSULTATION', 'APPOINTMENT', 'KINE', 'NURSE', 'MEDICATION', 'PASSPORT', 'MESSAGE', 'CLINIC_OPS', 'ADMIN',
] as const;
export const PUSH_REQUIRED = new Set(['CONSULTATION', 'MESSAGE']);

export const DEFAULT_SECRETARY_PERMISSIONS = [
  'VIEW_AGENDA', 'CREATE_APPOINTMENT', 'RESCHEDULE_APPOINTMENT', 'CANCEL_APPOINTMENT',
  'VIEW_PATIENT_CONTACT', 'MANAGE_CHECK_IN', 'CREATE_PATIENT', 'MANAGE_BOOKING_REQUESTS',
];

export function newId(): string {
  return globalThis.crypto?.randomUUID?.() ?? `${Date.now().toString(16)}-${Math.floor(Math.random() * 1e9).toString(16)}`;
}

export function localeCompare(a: string, b: string): number {
  return a.localeCompare(b, 'fr');
}

export function stateConflict(code = 'RESOURCE_STATE_CONFLICT', detail = 'Les données ont changé depuis votre dernière lecture. Rechargez la page.'): DemoHttpError {
  return new DemoHttpError(409, code, detail);
}

export function doctorOf(db: DemoDb): DemoDoctor {
  return db.doc<DemoDoctor>('doctor');
}

export function locationsOf(db: DemoDb): DemoLocation[] {
  return db.all<DemoLocation>(COLLECTIONS.locations);
}

export function activeCabinets(db: DemoDb): DemoLocation[] {
  return locationsOf(db).filter((location) => location.active);
}

/* ---------------------------------------------------------------------------------- seed */

const BIOGRAPHY =
  'Médecin généraliste installé à El Menzah 6 (Ariana) et aux Berges du Lac 2 (Tunis), je suis diplômé de la Faculté de Médecine de Tunis et exerce depuis plus de quinze ans.\n\n' +
  'Je reçois enfants, adultes et personnes âgées pour le suivi des maladies chroniques (hypertension, diabète de type 2, asthme, dyslipidémie), la prévention, la vaccination, les certificats médicaux et la petite traumatologie. Je consacre du temps à l’écoute et à l’explication des traitements.\n\n' +
  'Mon cabinet est équipé d’un électrocardiographe et d’un échographe de débrouillage. Je me déplace également à domicile pour les patients à mobilité réduite et pour les urgences de proximité.';

export function seedSettings(db: DemoDb): void {
  const now = nowMs();
  const doctor = doctorOf(db);

  db.doc<ProfileState>(KEY_PROFILE, () => ({
    photoUrl: AVATAR_URL,
    consultationPriceTnd: doctor.consultationPriceTnd,
    experienceYears: 16,
    acceptingNewPatients: true,
    subSpecialties: ['Médecine du sport', 'Gériatrie', 'Diabétologie de ville'],
    languages: ['Arabe', 'Français', 'Anglais'],
    areasOfCare: ['Hypertension artérielle', 'Diabète de type 2', 'Asthme', 'Dyslipidémie', 'Suivi de grossesse', 'Pédiatrie courante'],
    expertise: ['ECG de repos', 'Échographie de débrouillage', 'Petite chirurgie', 'Vaccination', 'Bilan de santé'],
    visitReasons: ['Fièvre', 'Renouvellement d’ordonnance', 'Certificat médical', 'Bilan de santé', 'Suivi de maladie chronique', 'Douleurs lombaires'],
    patientAgeGroups: ['Nourrissons', 'Enfants', 'Adolescents', 'Adultes', 'Seniors'],
    consultationTypes: ['Consultation au cabinet', 'Visite à domicile', 'Urgence au cabinet'],
    biography: BIOGRAPHY,
    updatedAt: iso(now - 12 * DAY),
    revision: 7,
  }));

  const stamp = (days: number) => iso(now - days * DAY);
  [
    { id: 'edu-1', institution: 'Faculté de Médecine de Tunis', qualification: 'Doctorat en médecine', fieldOfStudy: 'Médecine générale', completionYear: 2009, displayOrder: 0 },
    { id: 'edu-2', institution: 'Faculté de Médecine de Tunis', qualification: 'Diplôme universitaire de diabétologie', fieldOfStudy: 'Diabétologie', completionYear: 2014, displayOrder: 1 },
    { id: 'edu-3', institution: 'Faculté de Médecine de Sousse', qualification: 'Capacité de médecine du sport', fieldOfStudy: 'Médecine du sport', completionYear: 2017, displayOrder: 2 },
  ].forEach((row) => db.put(EDUCATION, { ...row, revision: 1, createdAt: stamp(300), updatedAt: stamp(300) }));
  [
    { id: 'cert-1', name: 'Échographie générale (DIU)', issuer: 'Université de Tunis El Manar', issuedYear: 2018, expiryDate: null, displayOrder: 0 },
    { id: 'cert-2', name: 'Prise en charge des urgences vitales (AFGSU)', issuer: 'SAMU Tunisie', issuedYear: 2023, expiryDate: '2027-06-30', displayOrder: 1 },
    { id: 'cert-3', name: 'Formation médicale continue en cardiologie', issuer: 'Société Tunisienne de Cardiologie', issuedYear: 2024, expiryDate: null, displayOrder: 2 },
  ].forEach((row) => db.put(CERTIFICATIONS, { ...row, revision: 1, createdAt: stamp(300), updatedAt: stamp(300) }));

  const photo = (stem: string, kind: string, order: number, days: number) => ({
    id: `media-${stem}-${kind}`,
    url: `demo/cabinets/${stem}-${kind}.svg`,
    displayOrder: order,
    createdAt: stamp(days),
  });
  const gallery = (stem: string, days: number) => [
    photo(stem, 'facade', 0, days),
    photo(stem, 'accueil', 1, days),
    photo(stem, 'attente', 2, days),
    photo(stem, 'consultation', 3, days),
  ];
  db.update<DemoLocation>(COLLECTIONS.locations, LOCATION_IDS.menzah, { gallery: gallery('menzah', 120) });
  db.update<DemoLocation>(COLLECTIONS.locations, LOCATION_IDS.lac, { gallery: gallery('lac', 90) });

  db.doc<ServicesState>(KEY_SERVICES, () => ({
    revision: 5,
    capabilities: ['CABINET', 'URGENT_HOME', 'URGENT_CABINET'],
    homeFeeTnd: 120,
    maxHomeTravelKm: 15,
    cabinetFeeTnd: 80,
  }));
  db.doc<CodesState>(KEY_MOBILE_EQUIPMENT, () => ({ revision: 2, codes: ['TENSIO', 'OXIMETRE', 'GLYCEMIE', 'THERMO', 'OTOSCOPE', 'ECG'] }));
  db.doc<CodesState>(equipmentKey(LOCATION_IDS.menzah), () => ({
    revision: 3,
    codes: ['ECG', 'TENSIO', 'OXIMETRE', 'GLYCEMIE', 'THERMO', 'OTOSCOPE', 'NEBULISEUR', 'DEFIBRILLATEUR', 'ECHO', 'SPIROMETRE', 'TABLE_EXAMEN', 'AUTOCLAVE'],
  }));
  db.doc<CodesState>(equipmentKey(LOCATION_IDS.lac), () => ({
    revision: 2,
    codes: ['ECG', 'TENSIO', 'OXIMETRE', 'GLYCEMIE', 'THERMO', 'OTOSCOPE', 'TABLE_EXAMEN'],
  }));
  db.doc<CoverageState>(coverageKey(LOCATION_IDS.menzah), () => ({ revision: 2, selfPay: 'ACCEPTED', cnam: 'ACCEPTED', privateInsurance: 'NOT_ACCEPTED' }));
  db.doc<CoverageState>(coverageKey(LOCATION_IDS.lac), () => ({ revision: 2, selfPay: 'ACCEPTED', cnam: 'ACCEPTED', privateInsurance: 'ACCEPTED' }));

  db.doc<PreferenceRow[]>(KEY_PREFS, () =>
    NOTIFICATION_CATEGORIES.map((category) => ({
      category,
      pushEnabled: true,
      smsEnabled: category === 'APPOINTMENT' || category === 'CONSULTATION',
      dndEnabled: category === 'KINE' || category === 'NURSE' || category === 'ADMIN',
      dndStart: category === 'KINE' || category === 'NURSE' || category === 'ADMIN' ? '22:00:00' : null,
      dndEnd: category === 'KINE' || category === 'NURSE' || category === 'ADMIN' ? '07:00:00' : null,
    })),
  );

  db.doc<SecurityState>(KEY_SECURITY, () => ({
    email: doctor.email,
    phone: doctor.phone.replace(/^\+216(\d{2})(\d{3})(\d{3})$/, '+216 $1 $2 $3'),
    passwordChangedAt: stamp(40),
    devices: [
      { deviceId: 'dev-web', label: 'Chrome sur ordinateur', platform: 'WEB', current: true, lastSeenAt: iso(now), activeSessionCount: 1, revokedAt: null },
      { deviceId: 'dev-ios', label: 'iPhone du Dr Démo', platform: 'IOS', current: false, lastSeenAt: iso(now - 5 * HOUR), activeSessionCount: 1, revokedAt: null },
      { deviceId: 'dev-android', label: 'Tablette du cabinet (Android)', platform: 'ANDROID', current: false, lastSeenAt: iso(now - 2 * DAY), activeSessionCount: 1, revokedAt: null },
      { deviceId: 'dev-web-2', label: 'Firefox sur ordinateur portable', platform: 'WEB', current: false, lastSeenAt: iso(now - 9 * DAY), activeSessionCount: 1, revokedAt: null },
    ],
  }));

  db.put<SecretaryRow>(SECRETARIES, {
    id: 'sec-1',
    membershipId: 'sec-1',
    version: 2,
    email: 'amel.trabelsi@cabinet-demo.tn',
    firstName: 'Amel',
    lastName: 'Trabelsi',
    status: 'ACTIVE',
    permissions: [...DEFAULT_SECRETARY_PERMISSIONS, 'MANAGE_SCHEDULE', 'VIEW_PRICES'],
    allPracticeLocations: true,
    practiceLocationIds: [],
    invitedAt: stamp(150),
    invitationExpiresAt: null,
    activatedAt: stamp(148),
    suspendedAt: null,
    endedAt: null,
  });
  db.put<SecretaryRow>(SECRETARIES, {
    id: 'sec-2',
    membershipId: 'sec-2',
    version: 1,
    email: 'ines.mejri@cabinet-demo.tn',
    firstName: 'Ines',
    lastName: 'Mejri',
    status: 'INVITED',
    permissions: [...DEFAULT_SECRETARY_PERMISSIONS],
    allPracticeLocations: false,
    practiceLocationIds: [LOCATION_IDS.lac],
    invitedAt: iso(now - 2 * DAY),
    invitationExpiresAt: iso(now + 5 * DAY),
    activatedAt: null,
    suspendedAt: null,
    endedAt: null,
  });
}

export function equipmentKey(locationId: string): string {
  return `settings.equipment.${locationId}`;
}
export function coverageKey(locationId: string): string {
  return `settings.coverage.${locationId}`;
}
