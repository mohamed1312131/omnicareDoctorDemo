import type { ChronicCondition, DemoRxLine } from './model';

/** Medicines commonly prescribed by a Tunisian GP (brand as sold in Tunisia + DCI). */
export interface MedicineRef {
  readonly name: string;
  readonly strength: string;
  readonly form: string;
  readonly dci: string;
  readonly unit: string;
  readonly route: string;
}

const m = (name: string, strength: string, form: string, dci: string, unit: string, route = 'ORAL'): MedicineRef => ({
  name, strength, form, dci, unit, route,
});

export const MEDICINES = {
  doliprane1g: m('Doliprane', '1000 mg', 'comprimé', 'Paracétamol', 'TABLET'),
  doliprane500: m('Doliprane', '500 mg', 'gélule', 'Paracétamol', 'CAPSULE'),
  dolipraneSirop: m('Doliprane', '2,4 %', 'suspension buvable', 'Paracétamol', 'DOSE'),
  efferalgan: m('Efferalgan', '1 g', 'comprimé effervescent', 'Paracétamol', 'TABLET'),
  ibuprofene: m('Brufen', '400 mg', 'comprimé', 'Ibuprofène', 'TABLET'),
  augmentin: m('Augmentin', '1 g/125 mg', 'comprimé', 'Amoxicilline + acide clavulanique', 'TABLET'),
  augmentinEnfant: m('Augmentin', '100 mg/12,5 mg/ml', 'poudre pour suspension buvable', 'Amoxicilline + acide clavulanique', 'DOSE'),
  amoxil: m('Amoxil', '1 g', 'comprimé dispersible', 'Amoxicilline', 'TABLET'),
  azithro: m('Zithromax', '500 mg', 'comprimé', 'Azithromycine', 'TABLET'),
  ciflox: m('Ciflox', '500 mg', 'comprimé', 'Ciprofloxacine', 'TABLET'),
  monuril: m('Monuril', '3 g', 'granulés pour solution buvable', 'Fosfomycine trométamol', 'SACHET'),
  rhinathiol: m('Rhinathiol', '5 %', 'sirop', 'Carbocistéine', 'ML'),
  toplexil: m('Toplexil', '0,33 mg/ml', 'sirop', 'Oxomémazine', 'ML'),
  aerius: m('Aerius', '5 mg', 'comprimé', 'Desloratadine', 'TABLET'),
  clarityne: m('Clarityne', '10 mg', 'comprimé', 'Loratadine', 'TABLET'),
  nasonex: m('Nasonex', '50 µg/dose', 'suspension pour pulvérisation nasale', 'Mométasone', 'SPRAY', 'NASAL'),
  serumPhy: m('Physiomer', '—', 'solution nasale', 'Eau de mer isotonique', 'SPRAY', 'NASAL'),
  smecta: m('Smecta', '3 g', 'poudre pour suspension buvable', 'Diosmectite', 'SACHET'),
  spasfon: m('Spasfon', '80 mg', 'comprimé', 'Phloroglucinol', 'TABLET'),
  motilium: m('Motilium', '10 mg', 'comprimé', 'Dompéridone', 'TABLET'),
  vogalene: m('Vogalène', '7,5 mg', 'gélule', 'Métopimazine', 'CAPSULE'),
  sro: m('Adiaril', '—', 'poudre pour solution buvable', 'Soluté de réhydratation orale', 'SACHET'),
  omeprazole: m('Mopral', '20 mg', 'gélule gastro-résistante', 'Oméprazole', 'CAPSULE'),
  esomeprazole: m('Inexium', '40 mg', 'comprimé gastro-résistant', 'Ésoméprazole', 'TABLET'),
  gaviscon: m('Gaviscon', '—', 'suspension buvable', 'Alginate de sodium + bicarbonate', 'SACHET'),
  amlor: m('Amlor', '5 mg', 'gélule', 'Amlodipine', 'CAPSULE'),
  coversyl: m('Coversyl', '5 mg', 'comprimé', 'Périndopril', 'TABLET'),
  coAprovel: m('CoAprovel', '150 mg/12,5 mg', 'comprimé', 'Irbésartan + hydrochlorothiazide', 'TABLET'),
  glucophage: m('Glucophage', '850 mg', 'comprimé', 'Metformine', 'TABLET'),
  glucophage1000: m('Glucophage', '1000 mg', 'comprimé', 'Metformine', 'TABLET'),
  diamicron: m('Diamicron', '60 mg', 'comprimé à libération modifiée', 'Gliclazide', 'TABLET'),
  tahor: m('Tahor', '20 mg', 'comprimé', 'Atorvastatine', 'TABLET'),
  crestor: m('Crestor', '10 mg', 'comprimé', 'Rosuvastatine', 'TABLET'),
  kardegic: m('Kardégic', '75 mg', 'poudre pour solution buvable', 'Acide acétylsalicylique', 'SACHET'),
  levothyrox50: m('Levothyrox', '50 µg', 'comprimé', 'Lévothyroxine', 'TABLET'),
  levothyrox75: m('Levothyrox', '75 µg', 'comprimé', 'Lévothyroxine', 'TABLET'),
  ventoline: m('Ventoline', '100 µg/dose', 'suspension pour inhalation', 'Salbutamol', 'PUFF', 'INHALED'),
  seretide: m('Seretide', '250 µg/25 µg', 'suspension pour inhalation', 'Fluticasone + salmétérol', 'PUFF', 'INHALED'),
  voltarene: m('Voltarène', '50 mg', 'comprimé gastro-résistant', 'Diclofénac', 'TABLET'),
  voltareneGel: m('Voltarène Emulgel', '1 %', 'gel', 'Diclofénac', 'APPLICATION', 'CUTANEOUS'),
  miorel: m('Miorel', '4 mg', 'gélule', 'Thiocolchicoside', 'CAPSULE'),
  tramadol: m('Topalgic', '50 mg', 'gélule', 'Tramadol', 'CAPSULE'),
  fucidine: m('Fucidine', '2 %', 'crème', 'Acide fusidique', 'APPLICATION', 'CUTANEOUS'),
  dermoval: m('Diprosone', '0,05 %', 'crème', 'Bétaméthasone', 'APPLICATION', 'CUTANEOUS'),
  dexeryl: m('Dexeryl', '—', 'crème', 'Glycérol + vaseline + paraffine', 'APPLICATION', 'CUTANEOUS'),
  daktarin: m('Daktarin', '2 %', 'gel buccal', 'Miconazole', 'APPLICATION', 'BUCCAL'),
  tobrex: m('Tobrex', '0,3 %', 'collyre', 'Tobramycine', 'DROP', 'OPHTHALMIC'),
  otipax: m('Otipax', '—', 'solution pour instillation auriculaire', 'Phénazone + lidocaïne', 'DROP', 'AURICULAR'),
  maxilase: m('Maxilase', '3000 U', 'comprimé', 'Alpha-amylase', 'TABLET'),
  vitD: m('Sterogyl', '200 000 UI', 'solution buvable', 'Ergocalciférol', 'AMPOULE'),
  tardyferon: m('Tardyferon', '80 mg', 'comprimé', 'Sulfate ferreux', 'TABLET'),
  speciafoldine: m('Speciafoldine', '5 mg', 'comprimé', 'Acide folique', 'TABLET'),
  lexomil: m('Lexomil', '6 mg', 'comprimé sécable', 'Bromazépam', 'TABLET'),
  deroxat: m('Deroxat', '20 mg', 'comprimé', 'Paroxétine', 'TABLET'),
  magneB6: m('Magné B6', '—', 'comprimé', 'Magnésium + vitamine B6', 'TABLET'),
  zyrtec: m('Zyrtec', '10 mg', 'comprimé', 'Cétirizine', 'TABLET'),
  primperan: m('Primpéran', '10 mg', 'comprimé', 'Métoclopramide', 'TABLET'),
  ulcar: m('Ulcar', '1 g', 'sachet', 'Sucralfate', 'SACHET'),
  vermox: m('Vermox', '100 mg', 'comprimé', 'Mébendazole', 'TABLET'),
} as const satisfies Record<string, MedicineRef>;

export type MedicineKey = keyof typeof MEDICINES;

export interface RxTemplate {
  readonly med: MedicineKey;
  readonly dose: number;
  readonly timesPerDay: number | null;
  readonly frequencyText?: string;
  readonly days?: number;
  readonly weeks?: number;
  readonly months?: number;
  readonly longTerm?: boolean;
  readonly quantity?: number;
  readonly instructions?: string;
}

const rx = (med: MedicineKey, dose: number, timesPerDay: number | null, rest: Partial<RxTemplate> = {}): RxTemplate => ({
  med, dose, timesPerDay, ...rest,
});

/** Common lab acts with their official biology nomenclature codes (JORT n°94 – 2025). */
export const LAB = {
  nfs: { code: 'BEB000070', label: 'Hémogramme ou NFS (Numération et Formule Sanguine)' },
  vs: { code: 'BEB000290', label: 'Vitesse de sédimentation' },
  crp: { code: 'BCB001840', label: 'Protéine C réactive (CRP)' },
  glycemie: { code: 'BCB001110', label: 'Glucose' },
  hba1c: { code: 'BCB001210', label: 'Hémoglobine glyquée (HbA1c)' },
  creat: { code: 'BCB000730', label: 'Créatinine' },
  uree: { code: 'BCB002190', label: 'Urée' },
  cholTotal: { code: 'BCB000630', label: 'Cholestérol total' },
  hdl: { code: 'BCB000590', label: 'Cholestérol HDL : méthode directe' },
  ldl: { code: 'BCB000601', label: 'Cholestérol LDL : dosage' },
  tg: { code: 'BCB002110', label: 'Triglycérides' },
  tsh: { code: 'BCB002180', label: 'TSH : hormone thyréostimulante' },
  ft4: { code: 'BCB002070', label: 'Thyroxine libre (FT4)' },
  asat: { code: 'BCB000450', label: 'Aspartate aminotransférase (ASAT)' },
  alat: { code: 'BCB000200', label: 'Alanine aminotransférase (ALAT)' },
  ggt: { code: 'BCB001050', label: 'Gamma glutamyl transférase (GGT)' },
  uric: { code: 'BCB000090', label: 'Acide urique' },
  ferritine: { code: 'BCB000960', label: 'Ferritine' },
  fer: { code: 'BCB000951', label: 'Fer' },
  vitD: { code: 'BCB002250', label: 'Vitamine D : dérivés hydroxylés 25 (25-OH D3)' },
  psa: { code: 'BCB000410', label: 'Antigène prostatique spécifique (PSA) total' },
  k: { code: 'BCB001750', label: 'Potassium' },
  na: { code: 'BCB001960', label: 'Sodium' },
  microalb: { code: 'BCC000530', label: 'Microalbuminurie' },
  ecbu: { code: null, label: 'ECBU (examen cytobactériologique des urines)' },
} as const;

export type LabKey = keyof typeof LAB;

export interface ClinicalCase {
  readonly id: string;
  /** « Motif » of the appointment. */
  readonly reason: string;
  readonly weight: number;
  readonly ages: readonly [number, number];
  readonly sex?: 'M' | 'F';
  /** Only for patients who have this chronic condition. */
  readonly chronic?: ChronicCondition;
  /** More frequent from November to March. */
  readonly winter?: boolean;
  readonly chiefComplaint: readonly string[];
  readonly presentIllness: readonly string[];
  readonly examination: readonly string[];
  readonly assessment: readonly string[];
  readonly diagnoses: readonly (readonly { readonly label: string; readonly status: 'CONFIRMED' | 'PROVISIONAL' }[])[];
  readonly treatmentPlan: readonly string[];
  /** Alternative prescriptions; [] = no medication. */
  readonly prescriptions: readonly (readonly RxTemplate[])[];
  readonly fever?: boolean;
  readonly lab?: { readonly probability: number; readonly acts: readonly LabKey[]; readonly clinicalInfo: string };
  readonly imaging?: { readonly probability: number; readonly targets: readonly string[]; readonly clinicalInfo: string };
  readonly referral?: { readonly probability: number; readonly targets: readonly string[] };
  readonly sickLeaveDays?: readonly [number, number];
  readonly sickLeaveProbability?: number;
  readonly medicalCertificate?: string;
  readonly followUp: readonly (readonly ['NO_FOLLOW_UP' | 'FOLLOW_UP_AS_NEEDED' | 'FOLLOW_UP_AFTER_RESULTS' | 'FOLLOW_UP_IN_PERIOD', number])[];
  /** Days until the control visit when FOLLOW_UP_IN_PERIOD. */
  readonly followUpDays?: readonly [number, number];
  readonly notes?: readonly string[];
}

export const CLINICAL_CASES: readonly ClinicalCase[] = [
  {
    id: 'rhinopharyngite', reason: 'Rhume, nez qui coule', weight: 9, ages: [1, 80], winter: true, fever: true,
    chiefComplaint: ['Rhinorrhée et toux depuis 3 jours', 'Nez bouché, mal de gorge et fébricule', 'Écoulement nasal clair avec éternuements'],
    presentIllness: [
      'Début il y a 3 jours par une rhinorrhée claire, puis toux sèche. Fébricule à 38 °C le premier soir. Pas de dyspnée.',
      'Contage familial. Obstruction nasale gênant le sommeil, céphalées frontales modérées. Appétit conservé.',
    ],
    examination: [
      'Bon état général. Oropharynx érythémateux sans dépôt. Tympans normaux. Auscultation pulmonaire libre. Pas d’adénopathie.',
      'Rhinorrhée claire, pharynx légèrement inflammatoire. Murmure vésiculaire symétrique, pas de râle.',
    ],
    assessment: ['Rhinopharyngite virale aiguë non compliquée.', 'Infection virale des voies aériennes supérieures, évolution attendue favorable en 7 à 10 jours.'],
    diagnoses: [[{ label: 'Rhinopharyngite aiguë', status: 'CONFIRMED' }]],
    treatmentPlan: ['Lavages de nez pluriquotidiens', 'Antipyrétique si fièvre', 'Hydratation', 'Reconsulter si fièvre au-delà de 3 jours'],
    prescriptions: [
      [rx('doliprane1g', 1, 3, { days: 5, instructions: 'Si fièvre ou douleur, respecter 6 h entre deux prises' }), rx('serumPhy', 2, 4, { days: 7 }), rx('rhinathiol', 15, 3, { days: 5 })],
      [rx('efferalgan', 1, 3, { days: 5 }), rx('serumPhy', 2, 3, { days: 7 })],
    ],
    sickLeaveDays: [1, 2], sickLeaveProbability: 0.25,
    followUp: [['FOLLOW_UP_AS_NEEDED', 8], ['NO_FOLLOW_UP', 2]],
  },
  {
    id: 'angine', reason: 'Mal de gorge et fièvre', weight: 6, ages: [3, 60], winter: true, fever: true,
    chiefComplaint: ['Odynophagie fébrile depuis 2 jours', 'Mal de gorge intense avec fièvre à 39 °C'],
    presentIllness: ['Odynophagie d’installation rapide, fièvre à 39 °C, absence de toux. Douleur à la déglutition, céphalées.'],
    examination: ['Amygdales hypertrophiées, érythémateuses avec enduit blanchâtre. Adénopathies sous-angulo-maxillaires sensibles. TDR streptocoque positif.'],
    assessment: ['Angine érythémato-pultacée à streptocoque (TDR positif), score de Mac Isaac à 4.'],
    diagnoses: [[{ label: 'Angine streptococcique', status: 'CONFIRMED' }]],
    treatmentPlan: ['Antibiothérapie 6 jours', 'Antalgique / antipyrétique', 'Éviction scolaire 48 h pour l’enfant'],
    prescriptions: [
      [rx('amoxil', 1, 2, { days: 6, instructions: 'Matin et soir pendant 6 jours, ne pas arrêter avant la fin' }), rx('doliprane1g', 1, 3, { days: 5 })],
      [rx('augmentin', 1, 2, { days: 6 }), rx('efferalgan', 1, 3, { days: 4 })],
    ],
    sickLeaveDays: [2, 3], sickLeaveProbability: 0.45,
    followUp: [['FOLLOW_UP_AS_NEEDED', 9], ['NO_FOLLOW_UP', 1]],
  },
  {
    id: 'otite-enfant', reason: 'Douleur d’oreille', weight: 4, ages: [1, 10], winter: true, fever: true,
    chiefComplaint: ['Otalgie droite et fièvre depuis la nuit dernière', 'Pleurs nocturnes, se touche l’oreille'],
    presentIllness: ['Rhinopharyngite depuis 4 jours, apparition d’une otalgie fébrile à 38,8 °C. Irritabilité, sommeil perturbé.'],
    examination: ['Tympan droit bombé, congestif, sans perforation. Tympan gauche normal. Pharynx inflammatoire. Auscultation normale.'],
    assessment: ['Otite moyenne aiguë purulente droite.'],
    diagnoses: [[{ label: 'Otite moyenne aiguë', status: 'CONFIRMED' }]],
    treatmentPlan: ['Antibiothérapie adaptée au poids', 'Antalgique', 'Contrôle si persistance de la fièvre à 48 h'],
    prescriptions: [[rx('augmentinEnfant', 1, 3, { days: 8, instructions: '1 dose-poids 3 fois par jour' }), rx('dolipraneSirop', 1, 4, { days: 5, instructions: '1 dose-poids toutes les 6 heures si fièvre' })]],
    followUp: [['FOLLOW_UP_AS_NEEDED', 6], ['FOLLOW_UP_IN_PERIOD', 4]], followUpDays: [7, 10],
  },
  {
    id: 'bronchite', reason: 'Toux persistante', weight: 5, ages: [16, 85], winter: true,
    chiefComplaint: ['Toux grasse depuis 10 jours', 'Toux productive avec gêne thoracique'],
    presentIllness: ['Toux initialement sèche, devenue productive avec expectorations blanchâtres. Pas de fièvre actuelle. Tabagisme à préciser.'],
    examination: ['Quelques râles bronchiques diffus aux deux champs. SpO2 97 %. Pas de signe de lutte.'],
    assessment: ['Bronchite aiguë probablement virale, sans signe de gravité.'],
    diagnoses: [[{ label: 'Bronchite aiguë', status: 'CONFIRMED' }]],
    treatmentPlan: ['Traitement symptomatique', 'Arrêt du tabac conseillé', 'Radiographie si persistance au-delà de 3 semaines'],
    prescriptions: [[rx('rhinathiol', 15, 3, { days: 7 }), rx('doliprane1g', 1, 3, { days: 5 })], [rx('azithro', 1, 1, { days: 3 }), rx('rhinathiol', 15, 3, { days: 7 })]],
    imaging: { probability: 0.2, targets: ['Radiographie du thorax de face'], clinicalInfo: 'Toux persistante depuis 10 jours, râles bronchiques.' },
    sickLeaveDays: [2, 3], sickLeaveProbability: 0.3,
    followUp: [['FOLLOW_UP_AS_NEEDED', 7], ['FOLLOW_UP_AFTER_RESULTS', 2]],
  },
  {
    id: 'grippe', reason: 'Fièvre et courbatures', weight: 5, ages: [10, 85], winter: true, fever: true,
    chiefComplaint: ['Fièvre à 39,5 °C, courbatures et céphalées', 'Syndrome grippal depuis 48 h'],
    presentIllness: ['Début brutal avec frissons, fièvre élevée, myalgies diffuses et asthénie intense. Toux sèche. Contexte épidémique.'],
    examination: ['Patient fébrile, asthénique. Pharynx congestif. Auscultation pulmonaire normale. Pas de raideur méningée.'],
    assessment: ['Syndrome grippal en période épidémique, sans signe de gravité.'],
    diagnoses: [[{ label: 'Grippe saisonnière', status: 'PROVISIONAL' }]],
    treatmentPlan: ['Repos', 'Antipyrétique', 'Hydratation abondante', 'Consulter en urgence si dyspnée'],
    prescriptions: [[rx('doliprane1g', 1, 4, { days: 5 }), rx('toplexil', 10, 3, { days: 5, instructions: 'Le soir si toux gênante' })]],
    sickLeaveDays: [3, 5], sickLeaveProbability: 0.7,
    followUp: [['FOLLOW_UP_AS_NEEDED', 1]],
  },
  {
    id: 'gastro', reason: 'Diarrhée et vomissements', weight: 5, ages: [1, 80], fever: true,
    chiefComplaint: ['Diarrhée aqueuse et vomissements depuis hier', 'Douleurs abdominales avec selles liquides'],
    presentIllness: ['Six selles liquides par jour, vomissements alimentaires, fébricule. Pas de sang dans les selles. Repas suspect au restaurant.'],
    examination: ['Abdomen souple, sensible en péri-ombilical, bruits hydro-aériques augmentés. Pas de signe de déshydratation sévère.'],
    assessment: ['Gastro-entérite aiguë probablement virale, déshydratation légère.'],
    diagnoses: [[{ label: 'Gastro-entérite aiguë', status: 'CONFIRMED' }]],
    treatmentPlan: ['Réhydratation orale', 'Régime antidiarrhéique', 'Consulter si sang dans les selles ou fièvre persistante'],
    prescriptions: [[rx('smecta', 1, 3, { days: 3 }), rx('vogalene', 1, 3, { days: 3 }), rx('sro', 1, 4, { days: 3, instructions: 'Un sachet dans 200 ml d’eau après chaque selle liquide' })], [rx('smecta', 1, 3, { days: 3 }), rx('spasfon', 2, 3, { days: 3 })]],
    sickLeaveDays: [1, 3], sickLeaveProbability: 0.5,
    followUp: [['FOLLOW_UP_AS_NEEDED', 1]],
  },
  {
    id: 'cystite', reason: 'Brûlures urinaires', weight: 4, ages: [16, 75], sex: 'F',
    chiefComplaint: ['Brûlures mictionnelles et pollakiurie depuis 2 jours'],
    presentIllness: ['Brûlures à la miction, envies fréquentes, urines troubles. Pas de fièvre ni de douleur lombaire. Bandelette urinaire positive (leucocytes et nitrites).'],
    examination: ['Abdomen souple, légère sensibilité sus-pubienne. Fosses lombaires libres. Apyrétique.'],
    assessment: ['Cystite aiguë simple.'],
    diagnoses: [[{ label: 'Cystite aiguë simple', status: 'CONFIRMED' }]],
    treatmentPlan: ['Antibiotique en prise unique', 'Boissons abondantes', 'ECBU si récidive'],
    prescriptions: [[rx('monuril', 1, 1, { days: 1, quantity: 1, instructions: 'Prise unique le soir au coucher, vessie vide' }), rx('spasfon', 2, 3, { days: 3 })]],
    lab: { probability: 0.35, acts: ['ecbu'], clinicalInfo: 'Signes fonctionnels urinaires, cystite récidivante ?' },
    followUp: [['FOLLOW_UP_AS_NEEDED', 6], ['FOLLOW_UP_AFTER_RESULTS', 3]],
  },
  {
    id: 'lombalgie', reason: 'Mal de dos', weight: 6, ages: [20, 75],
    chiefComplaint: ['Lombalgie aiguë après un effort de soulèvement', 'Douleurs lombaires basses depuis 5 jours'],
    presentIllness: ['Douleur lombaire mécanique apparue en portant une charge, sans irradiation dans les membres inférieurs. Pas de trouble sphinctérien.'],
    examination: ['Contracture des muscles paravertébraux, Lasègue négatif bilatéral, examen neurologique des membres inférieurs normal.'],
    assessment: ['Lombalgie commune aiguë, sans signe de gravité.'],
    diagnoses: [[{ label: 'Lombalgie commune', status: 'CONFIRMED' }]],
    treatmentPlan: ['Antalgiques et décontracturant', 'Maintien d’une activité adaptée', 'Kinésithérapie si persistance'],
    prescriptions: [[rx('voltarene', 1, 2, { days: 5, instructions: 'Au milieu des repas' }), rx('miorel', 1, 2, { days: 5 }), rx('doliprane1g', 1, 3, { days: 7 })], [rx('tramadol', 1, 2, { days: 5 }), rx('miorel', 1, 2, { days: 5 }), rx('voltareneGel', 1, 3, { days: 7 })]],
    imaging: { probability: 0.15, targets: ['Radiographie du rachis lombaire face et profil'], clinicalInfo: 'Lombalgie persistante, éliminer une cause organique.' },
    referral: { probability: 0.1, targets: ['Kinésithérapie : 10 séances de rééducation lombaire'] },
    sickLeaveDays: [2, 5], sickLeaveProbability: 0.55,
    followUp: [['FOLLOW_UP_AS_NEEDED', 6], ['FOLLOW_UP_IN_PERIOD', 3]], followUpDays: [10, 15],
  },
  {
    id: 'hta-suivi', reason: 'Suivi tension artérielle', weight: 10, ages: [35, 92], chronic: 'HTA',
    chiefComplaint: ['Consultation de suivi de l’hypertension artérielle', 'Renouvellement du traitement antihypertenseur'],
    presentIllness: ['Patient hypertendu connu, bonne observance. Auto-mesures à domicile entre 13 et 14 de systolique. Pas de céphalée ni de douleur thoracique.'],
    examination: ['TA contrôlée aux deux bras. Auscultation cardiaque : bruits réguliers, pas de souffle. Pas d’œdème des membres inférieurs.'],
    assessment: ['HTA équilibrée sous traitement.', 'HTA insuffisamment contrôlée, ajustement thérapeutique.'],
    diagnoses: [[{ label: 'Hypertension artérielle essentielle', status: 'CONFIRMED' }]],
    treatmentPlan: ['Poursuite du traitement', 'Réduction du sel', 'Activité physique régulière', 'Bilan biologique annuel'],
    prescriptions: [[rx('amlor', 1, 1, { months: 3, longTerm: true })], [rx('coversyl', 1, 1, { months: 3, longTerm: true }), rx('amlor', 1, 1, { months: 3, longTerm: true })], [rx('coAprovel', 1, 1, { months: 3, longTerm: true })]],
    lab: { probability: 0.4, acts: ['creat', 'k', 'na', 'glycemie', 'cholTotal', 'tg'], clinicalInfo: 'Bilan annuel de suivi d’HTA.' },
    followUp: [['FOLLOW_UP_IN_PERIOD', 9], ['FOLLOW_UP_AFTER_RESULTS', 1]], followUpDays: [60, 90],
  },
  {
    id: 'diabete-suivi', reason: 'Suivi diabète', weight: 9, ages: [35, 90], chronic: 'DT2',
    chiefComplaint: ['Suivi trimestriel du diabète de type 2', 'Contrôle de l’équilibre glycémique'],
    presentIllness: ['Diabétique de type 2 sous antidiabétiques oraux. Glycémies capillaires à jeun entre 1,30 et 1,60 g/l. Pas d’hypoglycémie.'],
    examination: ['Examen des pieds sans lésion, monofilament perçu. Pouls pédieux présents. TA correcte.'],
    assessment: ['Diabète de type 2 moyennement équilibré, renforcement des mesures hygiéno-diététiques.', 'Diabète de type 2 équilibré sous traitement.'],
    diagnoses: [[{ label: 'Diabète de type 2', status: 'CONFIRMED' }]],
    treatmentPlan: ['Poursuite de la metformine', 'Conseils diététiques', 'HbA1c tous les 3 mois', 'Fond d’œil annuel'],
    prescriptions: [[rx('glucophage', 1, 2, { months: 3, longTerm: true, instructions: 'Au milieu des repas' })], [rx('glucophage1000', 1, 2, { months: 3, longTerm: true }), rx('diamicron', 1, 1, { months: 3, longTerm: true, instructions: 'Le matin au petit-déjeuner' })]],
    lab: { probability: 0.75, acts: ['hba1c', 'glycemie', 'creat', 'microalb', 'cholTotal', 'ldl', 'tg'], clinicalInfo: 'Suivi trimestriel de diabète de type 2.' },
    referral: { probability: 0.12, targets: ['Ophtalmologie : fond d’œil annuel (diabète)'] },
    followUp: [['FOLLOW_UP_IN_PERIOD', 7], ['FOLLOW_UP_AFTER_RESULTS', 3]], followUpDays: [80, 95],
  },
  {
    id: 'dyslipidemie', reason: 'Résultats de bilan', weight: 4, ages: [30, 85], chronic: 'DYSLIPIDEMIA',
    chiefComplaint: ['Interprétation d’un bilan lipidique perturbé'],
    presentIllness: ['Bilan de routine : LDL-cholestérol à 1,85 g/l. Pas d’antécédent cardiovasculaire personnel. Père coronarien.'],
    examination: ['Examen cardiovasculaire normal. Pas de xanthome.'],
    assessment: ['Hypercholestérolémie, risque cardiovasculaire modéré : statine indiquée.'],
    diagnoses: [[{ label: 'Hypercholestérolémie', status: 'CONFIRMED' }]],
    treatmentPlan: ['Statine au long cours', 'Régime pauvre en graisses saturées', 'Contrôle du bilan et des transaminases à 3 mois'],
    prescriptions: [[rx('tahor', 1, 1, { months: 3, longTerm: true, instructions: 'Le soir' })], [rx('crestor', 1, 1, { months: 3, longTerm: true })]],
    lab: { probability: 0.6, acts: ['cholTotal', 'hdl', 'ldl', 'tg', 'asat', 'alat'], clinicalInfo: 'Contrôle sous statine.' },
    followUp: [['FOLLOW_UP_AFTER_RESULTS', 5], ['FOLLOW_UP_IN_PERIOD', 5]], followUpDays: [80, 95],
  },
  {
    id: 'asthme', reason: 'Gêne respiratoire', weight: 3, ages: [6, 70], chronic: 'ASTHMA', winter: true,
    chiefComplaint: ['Sifflements et gêne respiratoire nocturne', 'Crises d’asthme plus fréquentes depuis 2 semaines'],
    presentIllness: ['Asthmatique connu, utilisation de la Ventoline 3 à 4 fois par semaine depuis un épisode viral. Réveils nocturnes.'],
    examination: ['Sibilants expiratoires diffus. SpO2 96 %. Débit expiratoire de pointe à 75 % de la théorique.'],
    assessment: ['Asthme partiellement contrôlé, majoration du traitement de fond.'],
    diagnoses: [[{ label: 'Asthme partiellement contrôlé', status: 'CONFIRMED' }]],
    treatmentPlan: ['Traitement de fond par association fixe', 'Technique d’inhalation revue', 'Plan d’action écrit remis'],
    prescriptions: [[rx('seretide', 1, 2, { months: 3, longTerm: true, instructions: 'Rincer la bouche après chaque prise' }), rx('ventoline', 2, null, { frequencyText: 'En cas de gêne respiratoire, jusqu’à 4 fois par jour', months: 3 })]],
    followUp: [['FOLLOW_UP_IN_PERIOD', 1]], followUpDays: [28, 40],
  },
  {
    id: 'hypothyroidie', reason: 'Suivi thyroïde', weight: 3, ages: [25, 85], chronic: 'HYPOTHYROIDISM', sex: 'F',
    chiefComplaint: ['Suivi d’hypothyroïdie, renouvellement du Levothyrox'],
    presentIllness: ['Hypothyroïdie connue sous lévothyroxine. Discrète asthénie. Dernière TSH à 4,8 mUI/l.'],
    examination: ['Thyroïde non palpable. Pouls régulier à 68/min. Pas d’œdème.'],
    assessment: ['Hypothyroïdie substituée, TSH à la limite haute : ajustement de la dose.'],
    diagnoses: [[{ label: 'Hypothyroïdie', status: 'CONFIRMED' }]],
    treatmentPlan: ['Ajustement de la lévothyroxine', 'TSH de contrôle dans 6 semaines'],
    prescriptions: [[rx('levothyrox75', 1, 1, { months: 3, longTerm: true, instructions: 'Le matin à jeun, 30 minutes avant le petit-déjeuner' })], [rx('levothyrox50', 1, 1, { months: 3, longTerm: true, instructions: 'Le matin à jeun' })]],
    lab: { probability: 0.8, acts: ['tsh', 'ft4'], clinicalInfo: 'Contrôle après ajustement posologique.' },
    followUp: [['FOLLOW_UP_AFTER_RESULTS', 6], ['FOLLOW_UP_IN_PERIOD', 4]], followUpDays: [42, 60],
  },
  {
    id: 'rgo', reason: 'Brûlures d’estomac', weight: 4, ages: [18, 80], chronic: 'GERD',
    chiefComplaint: ['Pyrosis et régurgitations après les repas'],
    presentIllness: ['Brûlures rétrosternales post-prandiales et en décubitus depuis 1 mois. Pas d’amaigrissement, pas de dysphagie.'],
    examination: ['Abdomen souple, légère sensibilité épigastrique. Pas de masse.'],
    assessment: ['Reflux gastro-œsophagien typique sans signe d’alarme.'],
    diagnoses: [[{ label: 'Reflux gastro-œsophagien', status: 'CONFIRMED' }]],
    treatmentPlan: ['IPP 4 semaines', 'Surélévation de la tête du lit', 'Éviter les repas tardifs'],
    prescriptions: [[rx('esomeprazole', 1, 1, { weeks: 4, instructions: 'Le matin à jeun' }), rx('gaviscon', 1, 3, { days: 15, instructions: 'Après les repas' })], [rx('omeprazole', 1, 1, { weeks: 4 })]],
    referral: { probability: 0.08, targets: ['Gastro-entérologie : fibroscopie œso-gastro-duodénale'] },
    followUp: [['FOLLOW_UP_IN_PERIOD', 5], ['FOLLOW_UP_AS_NEEDED', 5]], followUpDays: [28, 35],
  },
  {
    id: 'gonarthrose', reason: 'Douleur du genou', weight: 3, ages: [50, 92], chronic: 'ARTHROSIS',
    chiefComplaint: ['Douleurs mécaniques du genou droit'],
    presentIllness: ['Gonalgies droites mécaniques, dérouillage matinal de 10 minutes, gêne à la montée des escaliers.'],
    examination: ['Craquements à la mobilisation, pas d’épanchement, mobilité conservée.'],
    assessment: ['Gonarthrose fémoro-tibiale probable.'],
    diagnoses: [[{ label: 'Gonarthrose', status: 'PROVISIONAL' }]],
    treatmentPlan: ['Antalgiques', 'Perte de poids', 'Renforcement du quadriceps'],
    prescriptions: [[rx('doliprane1g', 1, 3, { days: 15 }), rx('voltareneGel', 1, 3, { days: 15 })]],
    imaging: { probability: 0.6, targets: ['Radiographie des deux genoux en charge (face, profil, schuss)'], clinicalInfo: 'Gonalgies mécaniques, suspicion de gonarthrose.' },
    referral: { probability: 0.25, targets: ['Kinésithérapie : 15 séances de renforcement musculaire'] },
    followUp: [['FOLLOW_UP_AFTER_RESULTS', 7], ['FOLLOW_UP_AS_NEEDED', 3]],
  },
  {
    id: 'anxiete', reason: 'Stress, troubles du sommeil', weight: 3, ages: [18, 75], chronic: 'ANXIETY',
    chiefComplaint: ['Troubles du sommeil et anxiété depuis quelques semaines'],
    presentIllness: ['Difficultés d’endormissement, ruminations, irritabilité dans un contexte de surcharge professionnelle. Pas d’idée suicidaire.'],
    examination: ['Examen somatique normal. Patient anxieux, discours cohérent.'],
    assessment: ['Trouble anxieux réactionnel avec insomnie d’endormissement.'],
    diagnoses: [[{ label: 'Trouble anxieux', status: 'PROVISIONAL' }], [{ label: 'Insomnie d’endormissement', status: 'CONFIRMED' }]],
    treatmentPlan: ['Règles d’hygiène du sommeil', 'Soutien psychologique proposé', 'Réévaluation dans 4 semaines'],
    prescriptions: [[rx('magneB6', 2, 2, { months: 1 })], [rx('lexomil', 0.5, 1, { days: 15, instructions: 'Un quart à un demi-comprimé le soir, traitement court' }), rx('magneB6', 2, 2, { months: 1 })]],
    referral: { probability: 0.2, targets: ['Psychologue : prise en charge de l’anxiété'] },
    sickLeaveDays: [3, 7], sickLeaveProbability: 0.12,
    followUp: [['FOLLOW_UP_IN_PERIOD', 1]], followUpDays: [25, 35],
  },
  {
    id: 'migraine', reason: 'Maux de tête', weight: 3, ages: [14, 60],
    chiefComplaint: ['Céphalées pulsatiles récidivantes'],
    presentIllness: ['Céphalées hémicrâniennes pulsatiles avec nausées et photophobie, 2 crises par mois, durée 12 h. Examen neurologique normal entre les crises.'],
    examination: ['Examen neurologique normal, pas de raideur méningée, fond d’œil non réalisé. TA normale.'],
    assessment: ['Migraine sans aura.'],
    diagnoses: [[{ label: 'Migraine sans aura', status: 'CONFIRMED' }]],
    treatmentPlan: ['Traitement de crise précoce', 'Agenda des crises', 'Éviter les facteurs déclenchants'],
    prescriptions: [[rx('ibuprofene', 1, null, { frequencyText: 'Dès le début de la crise, à renouveler après 6 h si besoin', days: 30 }), rx('primperan', 1, null, { frequencyText: 'En cas de nausées', days: 30 })]],
    followUp: [['FOLLOW_UP_AS_NEEDED', 6], ['FOLLOW_UP_IN_PERIOD', 4]], followUpDays: [45, 60],
  },
  {
    id: 'conjonctivite', reason: 'Œil rouge', weight: 2, ages: [1, 70],
    chiefComplaint: ['Œil rouge et collé au réveil'],
    presentIllness: ['Rougeur oculaire bilatérale, sécrétions purulentes, sensation de sable. Pas de baisse de vision ni de douleur.'],
    examination: ['Hyperhémie conjonctivale, sécrétions muco-purulentes, cornée claire, acuité visuelle conservée.'],
    assessment: ['Conjonctivite bactérienne.'],
    diagnoses: [[{ label: 'Conjonctivite bactérienne', status: 'CONFIRMED' }]],
    treatmentPlan: ['Lavage oculaire', 'Collyre antibiotique 7 jours', 'Hygiène des mains'],
    prescriptions: [[rx('tobrex', 1, 4, { days: 7, instructions: 'Une goutte dans chaque œil 4 fois par jour' }), rx('serumPhy', 1, 4, { days: 7, instructions: 'Lavage oculaire avant le collyre' })]],
    followUp: [['FOLLOW_UP_AS_NEEDED', 1]],
  },
  {
    id: 'eczema', reason: 'Plaques qui grattent', weight: 2, ages: [1, 70],
    chiefComplaint: ['Plaques rouges prurigineuses aux plis des coudes'],
    presentIllness: ['Lésions eczématiformes prurigineuses évoluant par poussées, terrain atopique, aggravation en hiver.'],
    examination: ['Plaques érythémato-squameuses des plis du coude et des poignets, lésions de grattage, pas de surinfection.'],
    assessment: ['Dermatite atopique en poussée.'],
    diagnoses: [[{ label: 'Dermatite atopique', status: 'CONFIRMED' }]],
    treatmentPlan: ['Dermocorticoïde sur les lésions', 'Émollient quotidien', 'Éviter les savons irritants'],
    prescriptions: [[rx('dermoval', 1, 1, { days: 7, instructions: 'Application le soir sur les plaques, puis espacer' }), rx('dexeryl', 1, 2, { months: 1 }), rx('aerius', 1, 1, { days: 10 })]],
    followUp: [['FOLLOW_UP_AS_NEEDED', 7], ['FOLLOW_UP_IN_PERIOD', 3]], followUpDays: [21, 30],
  },
  {
    id: 'impetigo', reason: 'Bouton infecté', weight: 1, ages: [2, 14],
    chiefComplaint: ['Croûtes jaunâtres autour de la bouche'],
    presentIllness: ['Lésions croûteuses mélicériques péri-buccales apparues il y a 4 jours, extension progressive.'],
    examination: ['Lésions croûteuses jaunâtres péri-orificielles, pas de fièvre, pas d’adénopathie.'],
    assessment: ['Impétigo localisé.'],
    diagnoses: [[{ label: 'Impétigo', status: 'CONFIRMED' }]],
    treatmentPlan: ['Antibiotique local', 'Lavage à l’eau et au savon', 'Ongles courts'],
    prescriptions: [[rx('fucidine', 1, 2, { days: 7 })]],
    followUp: [['FOLLOW_UP_AS_NEEDED', 1]],
  },
  {
    id: 'rhinite-allergique', reason: 'Allergie saisonnière', weight: 3, ages: [6, 65],
    chiefComplaint: ['Éternuements en salves et yeux qui piquent'],
    presentIllness: ['Rhinorrhée claire, éternuements, prurit nasal et oculaire, recrudescence saisonnière depuis plusieurs années.'],
    examination: ['Muqueuse nasale pâle et œdématiée, conjonctives légèrement hyperhémiées, auscultation normale.'],
    assessment: ['Rhinite allergique intermittente.'],
    diagnoses: [[{ label: 'Rhinite allergique', status: 'CONFIRMED' }]],
    treatmentPlan: ['Antihistaminique', 'Corticoïde nasal', 'Éviction des allergènes si possible'],
    prescriptions: [[rx('aerius', 1, 1, { days: 30 }), rx('nasonex', 2, 1, { days: 30, instructions: 'Deux pulvérisations dans chaque narine le matin' })], [rx('zyrtec', 1, 1, { days: 30 }), rx('serumPhy', 2, 2, { days: 30 })]],
    followUp: [['FOLLOW_UP_AS_NEEDED', 1]],
  },
  {
    id: 'certificat-sport', reason: 'Certificat médical pour le sport', weight: 4, ages: [6, 55],
    chiefComplaint: ['Demande de certificat de non contre-indication au sport'],
    presentIllness: ['Inscription en club (football / natation). Aucun antécédent cardiovasculaire, pas de malaise à l’effort, pas de mort subite familiale.'],
    examination: ['Examen cardiovasculaire normal, TA normale, auscultation sans souffle, examen locomoteur normal.'],
    assessment: ['Absence de contre-indication clinique à la pratique sportive.'],
    diagnoses: [[{ label: 'Examen d’aptitude sportive', status: 'CONFIRMED' }]],
    treatmentPlan: ['Certificat remis', 'Hydratation à l’effort'],
    prescriptions: [[]],
    medicalCertificate: 'Je soussigné certifie avoir examiné ce jour le patient et n’avoir constaté aucune contre-indication clinique apparente à la pratique du sport en compétition.',
    followUp: [['NO_FOLLOW_UP', 1]],
  },
  {
    id: 'bilan-annuel', reason: 'Bilan de santé annuel', weight: 4, ages: [30, 80],
    chiefComplaint: ['Bilan de santé de routine'],
    presentIllness: ['Patient asymptomatique souhaitant un bilan annuel. Sédentarité, alimentation riche. Pas de plainte particulière.'],
    examination: ['Examen clinique complet normal. IMC calculé, TA normale.'],
    assessment: ['Bilan de prévention, facteurs de risque cardiovasculaire à évaluer.'],
    diagnoses: [[{ label: 'Bilan de santé systématique', status: 'CONFIRMED' }]],
    treatmentPlan: ['Bilan biologique de dépistage', 'Activité physique 150 min par semaine', 'Revoir avec les résultats'],
    prescriptions: [[]],
    lab: { probability: 0.95, acts: ['nfs', 'glycemie', 'creat', 'cholTotal', 'hdl', 'ldl', 'tg', 'asat', 'alat', 'tsh', 'vitD'], clinicalInfo: 'Bilan de santé annuel.' },
    followUp: [['FOLLOW_UP_AFTER_RESULTS', 1]],
  },
  {
    id: 'carence-fer', reason: 'Fatigue', weight: 3, ages: [16, 55], sex: 'F',
    chiefComplaint: ['Asthénie et essoufflement à l’effort'],
    presentIllness: ['Fatigue progressive depuis 2 mois, règles abondantes, chute de cheveux. Pas de perte de poids.'],
    examination: ['Pâleur cutanéo-muqueuse, tachycardie à 92/min, souffle systolique fonctionnel discret.'],
    assessment: ['Asthénie avec suspicion d’anémie ferriprive.'],
    diagnoses: [[{ label: 'Anémie ferriprive', status: 'PROVISIONAL' }]],
    treatmentPlan: ['Bilan martial', 'Supplémentation en fer après résultats', 'Avis gynécologique si ménorragies persistantes'],
    prescriptions: [[rx('tardyferon', 1, 1, { months: 3, instructions: 'À distance des repas, peut colorer les selles' }), rx('speciafoldine', 1, 1, { months: 1 })], [rx('vitD', 1, null, { frequencyText: 'Une ampoule tous les 3 mois', days: 1, quantity: 1 })]],
    lab: { probability: 0.9, acts: ['nfs', 'ferritine', 'fer', 'crp', 'tsh'], clinicalInfo: 'Asthénie, suspicion d’anémie ferriprive.' },
    followUp: [['FOLLOW_UP_AFTER_RESULTS', 1]],
  },
  {
    id: 'vaccination', reason: 'Vaccination', weight: 2, ages: [0, 15],
    chiefComplaint: ['Vaccination selon le calendrier national'],
    presentIllness: ['Enfant en bonne santé, vaccinations à jour jusqu’à présent. Pas d’épisode fébrile récent.'],
    examination: ['Examen clinique normal, courbes de croissance harmonieuses.'],
    assessment: ['Enfant en bonne santé, vaccination réalisée.'],
    diagnoses: [[{ label: 'Vaccination', status: 'CONFIRMED' }]],
    treatmentPlan: ['Vaccin administré', 'Paracétamol si fièvre post-vaccinale', 'Prochain rappel noté dans le carnet'],
    prescriptions: [[rx('dolipraneSirop', 1, null, { frequencyText: 'Si fièvre après le vaccin, toutes les 6 heures', days: 2 })], []],
    followUp: [['FOLLOW_UP_IN_PERIOD', 1]], followUpDays: [55, 70],
  },
  {
    id: 'renouvellement', reason: 'Renouvellement d’ordonnance', weight: 6, ages: [40, 92],
    chiefComplaint: ['Renouvellement du traitement habituel'],
    presentIllness: ['Patient stable, traitement bien toléré, pas de nouvel événement depuis la dernière consultation.'],
    examination: ['TA correcte, poids stable, examen cardio-pulmonaire normal.'],
    assessment: ['Pathologies chroniques stables, renouvellement à l’identique.'],
    diagnoses: [[{ label: 'Renouvellement de traitement chronique', status: 'CONFIRMED' }]],
    treatmentPlan: ['Renouvellement 3 mois', 'Bilan annuel à prévoir'],
    prescriptions: [[rx('amlor', 1, 1, { months: 3, longTerm: true }), rx('kardegic', 1, 1, { months: 3, longTerm: true }), rx('tahor', 1, 1, { months: 3, longTerm: true })], [rx('glucophage', 1, 2, { months: 3, longTerm: true }), rx('coversyl', 1, 1, { months: 3, longTerm: true })]],
    followUp: [['FOLLOW_UP_IN_PERIOD', 1]], followUpDays: [85, 95],
  },
  {
    id: 'colique-nephretique', reason: 'Douleur au flanc', weight: 1, ages: [20, 65],
    chiefComplaint: ['Douleur lombaire gauche intense irradiant vers l’aine'],
    presentIllness: ['Douleur brutale, paroxystique, sans position antalgique, nausées. Pas de fièvre. Antécédent de lithiase.'],
    examination: ['Fosse lombaire gauche sensible, abdomen souple, apyrétique. Bandelette : hématurie.'],
    assessment: ['Colique néphrétique gauche non compliquée.'],
    diagnoses: [[{ label: 'Colique néphrétique', status: 'PROVISIONAL' }]],
    treatmentPlan: ['AINS', 'Filtrer les urines', 'Échographie rénale', 'Urgences si fièvre'],
    prescriptions: [[rx('voltarene', 1, 2, { days: 5 }), rx('spasfon', 2, 3, { days: 5 })]],
    imaging: { probability: 0.9, targets: ['Échographie rénale et des voies urinaires'], clinicalInfo: 'Colique néphrétique gauche, recherche de dilatation.' },
    lab: { probability: 0.5, acts: ['creat', 'uric', 'ecbu'], clinicalInfo: 'Colique néphrétique.' },
    sickLeaveDays: [2, 3], sickLeaveProbability: 0.5,
    followUp: [['FOLLOW_UP_AFTER_RESULTS', 1]],
  },
  {
    id: 'parasitose', reason: 'Démangeaisons anales chez l’enfant', weight: 1, ages: [3, 12],
    chiefComplaint: ['Prurit anal nocturne'],
    presentIllness: ['Prurit anal le soir, sommeil agité, frère également symptomatique.'],
    examination: ['Examen normal, lésions de grattage péri-anales.'],
    assessment: ['Oxyurose probable.'],
    diagnoses: [[{ label: 'Oxyurose', status: 'PROVISIONAL' }]],
    treatmentPlan: ['Traitement de toute la famille', 'Renouveler à 15 jours', 'Lavage du linge à 60 °C'],
    prescriptions: [[rx('vermox', 1, 1, { days: 1, quantity: 2, instructions: 'Un comprimé, à renouveler dans 15 jours' })]],
    followUp: [['NO_FOLLOW_UP', 1]],
  },
];

/** Builds a prescription line from a template. */
export function rxLine(template: RxTemplate): DemoRxLine {
  const med = MEDICINES[template.med];
  const duration = template.months
    ? { value: template.months, unit: 'MONTH' as const }
    : template.weeks
      ? { value: template.weeks, unit: 'WEEK' as const }
      : template.days
        ? { value: template.days, unit: 'DAY' as const }
        : null;
  const days = duration === null ? null : duration.value * (duration.unit === 'MONTH' ? 30 : duration.unit === 'WEEK' ? 7 : 1);
  const quantity =
    template.quantity ??
    (days !== null && template.timesPerDay !== null && ['TABLET', 'CAPSULE', 'SACHET'].includes(med.unit)
      ? Math.max(1, Math.ceil((days * template.timesPerDay * template.dose) / 20))
      : 1);
  return {
    name: med.name,
    strength: med.strength === '—' ? null : med.strength,
    form: med.form,
    dci: med.dci,
    doseAmount: template.dose,
    doseUnit: med.unit,
    route: med.route,
    timesPerDay: template.timesPerDay,
    frequencyText: template.frequencyText ?? null,
    durationValue: duration?.value ?? null,
    durationUnit: duration?.unit ?? null,
    longTerm: template.longTerm ?? false,
    quantity,
    instructions: template.instructions ?? null,
  };
}

export const CHRONIC_LABELS: Readonly<Record<ChronicCondition, string>> = {
  HTA: 'Hypertension artérielle',
  DT2: 'Diabète de type 2',
  DYSLIPIDEMIA: 'Hypercholestérolémie',
  ASTHMA: 'Asthme',
  HYPOTHYROIDISM: 'Hypothyroïdie',
  GERD: 'Reflux gastro-œsophagien',
  ARTHROSIS: 'Arthrose',
  ANXIETY: 'Trouble anxieux',
};

export const ALLERGIES = ['Pénicilline', 'Aspirine', 'AINS', 'Sulfamides', 'Pollens', 'Acariens', 'Arachide', 'Produits de contraste iodés', 'Latex', 'Fruits de mer'] as const;
export const OTHER_HISTORY = ['Appendicectomie (2009)', 'Cholécystectomie', 'Fracture du poignet droit', 'Césarienne (2018)', 'Tabagisme sevré', 'Amygdalectomie dans l’enfance', 'Hernie inguinale opérée'] as const;
