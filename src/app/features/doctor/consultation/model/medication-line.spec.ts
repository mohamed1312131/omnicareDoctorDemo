import { describe, expect, it } from 'vitest';

import type { MedicationEntry } from '../../medication-catalog/medication-search';
import {
  medicationLinesFromContent,
  prescriptionPayloadV4,
  validatePrescription,
} from './consultation-form';
import { DEFAULT_CONSULTATION_RULES } from './consultation-rules';
import {
  defaultDraft,
  draftFromLine,
  draftFromSig,
  draftSentence,
  newPrescribedLine,
  resolveTemplateLine,
  sigFromLine,
  stepQuantity,
  targetRefKey,
  validateDraft,
  type MedicationTarget,
} from './medication-line';

const DOLIPRANE: MedicationEntry = {
  kind: 'product', id: 'P:1001', code: '1001', name: 'DOLIPRANE', dosage: '1000 mg', form: 'Comprimé', dci: 'Paracétamol',
  defaultUnit: 'TABLET', defaultRoute: null, tableau: 'O', gpb: 'P',
};
const TARGET: MedicationTarget = { kind: 'entry', entry: DOLIPRANE, releaseId: 'release-1' };

describe('posology builder model (G-10)', () => {
  it('starts with 1 unit per prise and the validated unit only: no frequency, no duration is proposed', () => {
    const draft = defaultDraft(TARGET);
    expect(draft).toMatchObject({ quantity: 1, unit: 'TABLET', route: null, timesPerDay: null, duration: null, longTerm: false, meal: null });
    expect(Object.keys(validateDraft(draft)).sort()).toEqual(['duration', 'frequency', 'route']);
    expect(draftSentence(draft)).toBe('1 comprimé');
  });

  it('steps the quantity by ½, never below ½', () => {
    expect(stepQuantity(1, 1)).toBe(1.5);
    expect(stepQuantity(1, -1)).toBe(0.5);
    expect(stepQuantity(0.5, -1)).toBe(0.5);
    expect(stepQuantity(1.3, 1)).toBe(2);
  });

  it('a usual posology becomes a complete draft; unknown values are dropped', () => {
    const draft = draftFromSig({
      dose: { amount: 0.5, unit: 'TABLET' }, route: 'ORAL', frequency: { timesPerDay: 2 }, meal: 'AFTER', asNeeded: true, maxPerDay: 3,
      duration: { value: 7, unit: 'DAY' },
    }, TARGET);
    expect(validateDraft(draft)).toEqual({});
    expect(draftSentence(draft)).toBe('½ comprimé · voie orale · 2 fois par jour · après les repas · si besoin · 3 fois par jour au maximum · pendant 7 jours');
    const odd = draftFromSig({ dose: { amount: 1, unit: 'SPOON' }, route: 'MOUTH', meal: 'BEDTIME', duration: { value: 2, unit: 'YEAR' } }, TARGET);
    expect(odd).toMatchObject({ unit: 'TABLET', route: null, meal: null, duration: null });
  });

  it('a line round-trips through the builder and its sig keeps no consignes or quantity', () => {
    const line = newPrescribedLine('item-1', TARGET, { ...draftFromSig({
      dose: { amount: 1, unit: 'TABLET' }, route: 'ORAL', frequency: { timesPerDay: 3 }, duration: { value: 5, unit: 'DAY' },
    }, TARGET), instructions: 'Avant le coucher', quantityBoxes: 2 });
    expect(line).toMatchObject({
      name: 'DOLIPRANE', strength: '1000 mg', form: 'Comprimé', dci: 'Paracétamol', tableau: 'O', gpb: 'P',
      ref: { system: 'OMNICARE_PRODUCT', code: '1001', releaseId: 'release-1' }, dose: '1', timesPerDay: '3', quantity: '2',
    });
    expect(draftFromLine(line)).toMatchObject({ quantity: 1, timesPerDay: 3, duration: { value: 5, unit: 'DAY' }, instructions: 'Avant le coucher', quantityBoxes: 2 });
    expect(sigFromLine(line)).toEqual({
      dose: { amount: 1, unit: 'TABLET' }, route: 'ORAL', frequency: { timesPerDay: 3 }, duration: { value: 5, unit: 'DAY' },
    });
  });

  it('same medicine = same reference; free text compared without case or accents', () => {
    expect(targetRefKey(TARGET)).toBe('OMNICARE_PRODUCT:1001');
    expect(targetRefKey({ kind: 'free', name: 'Sérum  Physiologique' })).toBe(targetRefKey({ kind: 'free', name: 'serum physiologique' }));
  });

  it('a template line is skipped when its product left the list', () => {
    const lookup = (id: string) => (id === 'P:1001' ? DOLIPRANE : undefined);
    expect(resolveTemplateLine({ productId: 1001 }, { withdrawnProductIds: [] }, lookup, 'release-1').kind).toBe('target');
    expect(resolveTemplateLine({ productId: 1001 }, { withdrawnProductIds: [1001] }, lookup, 'release-1').kind).toBe('withdrawn');
    expect(resolveTemplateLine({ productId: 2002 }, {}, lookup, 'release-1').kind).toBe('withdrawn');
    expect(resolveTemplateLine({ dci: { dci: 'X', dosage: '1 g', form: 'Gel' } }, {}, lookup, 'release-1').kind).toBe('withdrawn');
    expect(resolveTemplateLine({ name: 'Sirop maison' }, {}, lookup, null)).toMatchObject({ kind: 'target', target: { kind: 'free', name: 'Sirop maison' } });
  });

  it('validation: a coded line missing from the device list must be replaced; « maximum par jour » is 1–24', () => {
    const line = { ...newPrescribedLine('item-1', TARGET, draftFromSig({ dose: { amount: 1, unit: 'TABLET' }, route: 'ORAL', frequency: { timesPerDay: 3 }, duration: { value: 5, unit: 'DAY' } }, TARGET)), maxPerDay: '30' };
    const errors = validatePrescription([line], DEFAULT_CONSULTATION_RULES, () => false);
    expect(errors['prescription.medications.0.medicationRef']).toBe('Ce médicament n’est plus sur la liste officielle. Remplacez-le ou écrivez-le en texte libre.');
    expect(errors['prescription.medications.0.maxPerDay']).toBe('Maximum par jour : entre 1 et 24.');
    expect(validatePrescription([{ ...line, maxPerDay: '' }], DEFAULT_CONSULTATION_RULES, () => true)).toEqual({});
  });

  it('a saved v4 line is read back with its copy, and sent again without it', () => {
    const lines = medicationLinesFromContent({
      schemaVersion: 4, generalInstructions: 'Revoir dans 8 jours.',
      medications: [{
        itemId: 'item-1', replacesItemId: null, medicationCode: null, name: 'DOLIPRANE', strength: '1000 mg', form: 'Comprimé', dci: 'Paracétamol',
        tableau: 'O', gpb: 'P', medicationRef: { system: 'OMNICARE_PRODUCT', code: '1001', releaseId: 'release-1', releaseLabel: 'DPM', ammList: ['6943091H'] },
        dose: { amount: 0.5, unit: 'TABLET' }, route: 'ORAL', frequency: { timesPerDay: 3, text: null }, meal: 'BEFORE', asNeeded: true, maxPerDay: 4,
        duration: null, longTerm: true, quantity: 2, instructions: null,
      }],
    });
    expect(lines[0]).toMatchObject({ dose: '0,5', meal: 'BEFORE', asNeeded: true, maxPerDay: '4', ref: { system: 'OMNICARE_PRODUCT', code: '1001', releaseId: 'release-1' } });
    expect(prescriptionPayloadV4(lines, { medications: [], generalInstructions: 'Revoir dans 8 jours.' })).toEqual({
      schemaVersion: 4,
      medications: [{
        itemId: 'item-1', replacesItemId: null, medicationRef: { system: 'OMNICARE_PRODUCT', code: '1001', releaseId: 'release-1' },
        dose: { amount: 0.5, unit: 'TABLET' }, route: 'ORAL', frequency: { timesPerDay: 3, text: null }, meal: 'BEFORE', asNeeded: true,
        maxPerDay: 4, duration: null, longTerm: true, quantity: 2, instructions: null,
      }],
      generalInstructions: 'Revoir dans 8 jours.',
    });
  });
});
