import { describe, expect, it } from 'vitest';

import type { PrescriptionContent } from '../../prescription.models';
import { PosologyBuilder } from '../sections/posology-builder';
import { TreatmentSection } from '../sections/treatment-section';
import {
  medicationLinesFromContent,
  newMedicationLine,
  prescriptionPayloadV4,
  validatePrescription,
} from './consultation-form';
import {
  DEFAULT_CONSULTATION_RULES,
  DOSE_UNITS,
  DOSE_UNITS_V3,
  ROUTES,
  ROUTES_V3,
  normalizeDoseUnit,
} from './consultation-rules';
import { draftFromSig, draftSentence, newPrescribedLine, validateDraft, type MedicationTarget } from './medication-line';

/** G-10 C5b: six dose units and two routes accepted in PRESCRIPTION v4 only. */
const ADDED_UNITS = ['SUPPOSITORY', 'PESSARY', 'AMPOULE', 'SPRAY', 'PATCH', 'DOSE'];
const ADDED_ROUTES = ['BUCCAL', 'TRANSDERMAL'];
const FREE: MedicationTarget = { kind: 'free', name: 'Paracétamol 300 mg suppositoire' };

/** A getter of a component class, read without creating the component (it uses no injected state). */
const getter = <T>(type: { prototype: object }, name: string): T =>
  Object.getOwnPropertyDescriptor(type.prototype, name)!.get!.call({}) as T;

describe('added dose units and routes (G-10 C5b)', () => {
  it('v4 lists = the v3 lists in their order, then the added values; the v3 lists are unchanged', () => {
    expect(DOSE_UNITS_V3).toEqual(['TABLET', 'CAPSULE', 'MG', 'G', 'ML', 'DROP', 'SACHET', 'IU', 'PUFF', 'APPLICATION']);
    expect(ROUTES_V3).toEqual(['ORAL', 'SUBLINGUAL', 'CUTANEOUS', 'IM', 'IV', 'SC', 'INHALED', 'RECTAL', 'OPHTHALMIC', 'AURICULAR', 'NASAL', 'VAGINAL']);
    expect(DOSE_UNITS).toEqual([...DOSE_UNITS_V3, ...ADDED_UNITS]);
    expect(ROUTES).toEqual([...ROUTES_V3, ...ADDED_ROUTES]);
  });

  it('the posology builder offers the added values after the existing ones; the v3 form keeps the old lists', () => {
    expect(getter<readonly string[]>(PosologyBuilder, 'units')).toEqual(DOSE_UNITS);
    expect(getter<readonly string[]>(PosologyBuilder, 'routes')).toEqual(ROUTES);
    const v3Units = getter<readonly string[]>(TreatmentSection, 'units');
    const v3Routes = getter<readonly string[]>(TreatmentSection, 'routes');
    expect(v3Units).toEqual(DOSE_UNITS_V3);
    expect(v3Routes).toEqual(ROUTES_V3);
    for (const value of [...ADDED_UNITS, ...ADDED_ROUTES]) {
      expect(v3Units).not.toContain(value);
      expect(v3Routes).not.toContain(value);
    }
  });

  it('a v4 line « 1 suppositoire · voie rectale » is complete and sent as SUPPOSITORY + RECTAL', () => {
    const draft = draftFromSig({ dose: { amount: 1, unit: 'SUPPOSITORY' }, route: 'RECTAL', frequency: { timesPerDay: 3 }, duration: { value: 3, unit: 'DAY' } }, FREE);
    expect(validateDraft(draft)).toEqual({});
    expect(draftSentence(draft)).toBe('1 suppositoire · voie rectale · 3 fois par jour · pendant 3 jours');
    const line = newPrescribedLine('item-1', FREE, draft);
    expect(validatePrescription([line], DEFAULT_CONSULTATION_RULES, () => true)).toEqual({});
    const body = prescriptionPayloadV4([line], null);
    expect(body.schemaVersion).toBe(4);
    expect(body.medications[0]).toMatchObject({
      medicationRef: { system: 'NONE' }, name: 'Paracétamol 300 mg suppositoire', dose: { amount: 1, unit: 'SUPPOSITORY' }, route: 'RECTAL',
    });
  });

  it('every added value is a valid v4 line; « 2 pulvérisations · voie nasale », « 1 patch · voie transdermique »', () => {
    for (const unit of ADDED_UNITS) {
      const line = newPrescribedLine('item-1', FREE, draftFromSig({ dose: { amount: 2, unit }, route: 'BUCCAL', frequency: { timesPerDay: 1 }, duration: { value: 1, unit: 'DAY' } }, FREE));
      expect(validatePrescription([line], DEFAULT_CONSULTATION_RULES, () => true)).toEqual({});
      expect(prescriptionPayloadV4([line], null).medications[0]).toMatchObject({ dose: { unit }, route: 'BUCCAL' });
    }
    expect(draftSentence(draftFromSig({ dose: { amount: 2, unit: 'SPRAY' }, route: 'NASAL', frequency: { timesPerDay: 3 } }, FREE)))
      .toBe('2 pulvérisations · voie nasale · 3 fois par jour');
    expect(draftSentence(draftFromSig({ dose: { amount: 1, unit: 'PATCH' }, route: 'TRANSDERMAL', frequency: { timesPerDay: 1 } }, FREE)))
      .toBe('1 patch · voie transdermique · 1 fois par jour');
  });

  it('a v3 line (no reference) refuses the added values, with the existing French messages', () => {
    const v3 = { ...newMedicationLine('item-1'), name: 'X', dose: '1', unit: 'SUPPOSITORY' as const, route: 'TRANSDERMAL' as const, timesPerDay: '1', durationValue: '3' };
    const errors = validatePrescription([v3], DEFAULT_CONSULTATION_RULES);
    expect(errors['prescription.medications.0.dose.unit']).toBe('Choisissez une unité.');
    expect(errors['prescription.medications.0.route']).toBe('Choisissez une voie d’administration.');
    expect(validatePrescription([{ ...v3, unit: 'TABLET', route: 'ORAL' }], DEFAULT_CONSULTATION_RULES)).toEqual({});
  });

  it('a saved line reads the added values only when it is a v4 line', () => {
    const saved = (v4: boolean): PrescriptionContent => ({
      ...(v4 ? { schemaVersion: 4 } : {}),
      generalInstructions: null,
      medications: [{
        itemId: 'item-1', replacesItemId: null, medicationCode: null, name: 'X', strength: null,
        ...(v4 ? { medicationRef: { system: 'NONE' } } : {}),
        dose: { amount: 1, unit: 'PESSARY' }, route: 'BUCCAL', frequency: { timesPerDay: 1, text: null },
        duration: { value: 3, unit: 'DAY' }, longTerm: false, quantity: null, instructions: null,
      }],
    } as PrescriptionContent);
    expect(medicationLinesFromContent(saved(true))[0]).toMatchObject({ unit: 'PESSARY', route: 'BUCCAL' });
    expect(medicationLinesFromContent(saved(false))[0]).toMatchObject({ unit: null, route: null });
    // A v2 draft's French unit is matched against the v3 labels only (« ovule » is a v4 word).
    expect(normalizeDoseUnit('ovule')).toBeNull();
    expect(normalizeDoseUnit('ovule', DOSE_UNITS)).toBe('PESSARY');
    expect(normalizeDoseUnit('comprimé')).toBe('TABLET');
  });
});
