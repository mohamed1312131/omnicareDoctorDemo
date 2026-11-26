import { MedicationDiff, MedicationDiffProduct, NomenclatureDiff, NomenclatureHelpers, NomenclatureRelease } from './nomenclature-api.models';

/** Spec fixtures (G-6 A5). Not imported by production code. */
export function release(overrides: Partial<NomenclatureRelease> = {}): NomenclatureRelease {
  return {
    id: 'rel-current',
    kind: 'BIOLOGY',
    label: 'JORT 94-2025',
    sourceRef: 'Arrêté du 18/07/2025, JORT n°94 du 22/07/2025',
    status: 'PUBLISHED',
    effectiveFrom: '2026-11-20',
    itemCount: 1360,
    fileFormat: 'XLSX',
    fileSizeBytes: 129385,
    createdBy: 'admin-1',
    createdAt: '2026-11-20T00:58:00Z',
    publishedBy: 'admin-1',
    publishedAt: '2026-11-20T01:04:00Z',
    closedBy: null,
    closedAt: null,
    retireReason: null,
    version: 1,
    current: true,
    ...overrides,
  };
}

export function draftRelease(overrides: Partial<NomenclatureRelease> = {}): NomenclatureRelease {
  return release({
    id: 'rel-draft',
    label: 'JORT 12-2026',
    status: 'DRAFT',
    effectiveFrom: null,
    itemCount: 1360,
    publishedBy: null,
    publishedAt: null,
    version: 0,
    current: false,
    createdAt: '2026-11-20T09:15:00Z',
    ...overrides,
  });
}

/** B4c: a file with 2 short names and 3 abbreviations. */
export function helpersOf(overrides: Partial<NomenclatureHelpers> = {}): NomenclatureHelpers {
  return {
    shortLabelCount: 2,
    aliasCount: 3,
    items: [
      { code: 'BEB000070', labelFr: 'Hémogramme ou NFS (Numération et Formule Sanguine) : numération des hématies…', labelShort: 'Hémogramme (NFS)', aliases: ['nfs', 'hemogramme'] },
      { code: 'BMB000510', labelFr: 'Urines : Examen cytobactériologique des urines (ECBU)', labelShort: 'ECBU', aliases: [] },
      { code: 'BCB001840', labelFr: 'Protéine C réactive (CRP)', labelShort: null, aliases: ['crp'] },
    ],
    ...overrides,
  };
}

export function diffOf(overrides: Partial<NomenclatureDiff> = {}): NomenclatureDiff {
  return {
    releaseId: 'rel-draft',
    base: { id: 'rel-current', label: 'JORT 94-2025', effectiveFrom: '2026-11-20' },
    counts: { total: 1360, added: 42, removed: 3, changed: 15, unchanged: 1303, labelChanged: 10, keyLetterChanged: 1, coefficientChanged: 5 },
    added: [{ code: 'BBB999001', labelFr: 'Dosage nouveau', keyLetter: 'B', coefficient: 40 }],
    removed: [{ code: 'BBB010011', labelFr: 'Glycémie', keyLetter: 'B', coefficient: 20 }],
    changed: [{
      code: 'BBB010042',
      before: { code: 'BBB010042', labelFr: 'Cholestérol total', keyLetter: 'B', coefficient: 30 },
      after: { code: 'BBB010042', labelFr: 'Cholestérol total', keyLetter: 'B', coefficient: 35 },
      fields: ['COEFFICIENT'],
    }],
    affectedAliases: [],
    affectedPanels: [{ panelId: 'panel-1', label: 'Bilan glycémique', removedCodes: ['BBB010011'] }],
    ...overrides,
  };
}

// ---------------------------------------------------------------- G-10 C6a medicines

export function medicationRelease(overrides: Partial<NomenclatureRelease> = {}): NomenclatureRelease {
  return release({
    id: 'med-current',
    kind: 'MEDICATION_REGISTRY',
    label: 'DPM AMM 2024-01',
    sourceRef: 'DPM, liste des AMM (janvier 2024)',
    itemCount: 6047,
    ...overrides,
  });
}

export function medicationDraft(overrides: Partial<NomenclatureRelease> = {}): NomenclatureRelease {
  return draftRelease({
    id: 'med-draft',
    kind: 'MEDICATION_REGISTRY',
    label: 'DPM AMM 2026-01',
    sourceRef: 'DPM, liste des AMM (janvier 2026)',
    itemCount: 6047,
    ...overrides,
  });
}

export function medicine(overrides: Partial<MedicationDiffProduct> = {}): MedicationDiffProduct {
  return {
    productId: null,
    normKey: 'doliprane|1000 mg|comprime',
    name: 'DOLIPRANE',
    dosage: '1000 mg',
    form: 'Comprimé',
    dci: 'Paracétamol',
    amm: ['6943001A', '6943001B'],
    ...overrides,
  };
}

/** The real DPM file's counts: 6 047 presentations, 4 804 medicines, 12 merged duplicates, 7 canonical AMM. */
export function medicationDiffOf(overrides: Partial<MedicationDiff> = {}): MedicationDiff {
  const amoxil = medicine({ productId: 12, normKey: 'amoxil|1 g|comprime dispersible', name: 'AMOXIL', dosage: '1 g', form: 'Comprimé dispersible', dci: 'Amoxicilline', amm: ['7000001'] });
  const amoxilGe = medicine({ normKey: 'amoxil ge|1 g|comprime dispersible', name: 'AMOXIL GE', dosage: '1 g', form: 'Comprimé dispersible', dci: 'Amoxicilline', amm: ['7000001'] });
  const tramadol = medicine({ productId: 15, normKey: 'tramadol x|50 mg|gelule', name: 'TRAMADOL X', dosage: '50 mg', form: 'Gélule', dci: 'Tramadol', amm: ['7000005'] });
  return {
    releaseId: 'med-draft',
    kind: 'MEDICATION_REGISTRY',
    base: { id: 'med-current', label: 'DPM AMM 2024-01', effectiveFrom: '2026-11-20' },
    counts: {
      presentations: 6047, products: 4804, newProducts: 2, withdrawnProducts: 2, unchangedProducts: 4802,
      renameSuspicions: 1, confirmedSameProducts: 0, formsWithoutUnit: 2, warnings: 19, mergedDuplicates: 12,
    },
    newProducts: [amoxilGe, medicine({ normKey: 'ventoline|100 µg/dose|suspension pour inhalation', name: 'VENTOLINE', dosage: '100 µg/dose', form: 'Suspension pour inhalation', dci: 'Salbutamol', amm: ['8000001'] })],
    withdrawnProducts: [amoxil, tramadol],
    renameSuspicions: [{ withdrawn: amoxil, candidate: amoxilGe, sharedAmm: ['7000001'], confirmed: false }],
    formsWithoutUnit: [
      { formKey: 'comprime', form: 'Comprimé', productCount: 1180 },
      { formKey: 'sirop', form: 'Sirop', productCount: 1 },
    ],
    warnings: [
      ...Array.from({ length: 12 }, (_, index) => ({ row: 100 + index, column: 'AMM', code: 'DUPLICATE_AMM_MERGED', message: 'Numéro AMM en double : ligne fusionnée.' })),
      ...Array.from({ length: 7 }, (_, index) => ({ row: 200 + index, column: 'AMM', code: 'AMM_CANONICAL', message: 'Numéro AMM réécrit sans espace, en majuscules.' })),
    ],
    ...overrides,
  };
}
