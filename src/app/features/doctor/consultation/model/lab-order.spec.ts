import { describe, expect, it } from 'vitest';

import { labRequestFromDefinition, requestDefinition, type ClinicalOrderDefinition } from '../../clinical-order.models';
import { mapServerFieldErrors } from './consultation-errors';
import {
  EMPTY_LAB_ORDER,
  LAB_MESSAGES,
  addCodedItem,
  addFreeItem,
  labFormFromDefinition,
  labItemIds,
  labOrderRequest,
  matchServerItemIds,
  rebaseLabForm,
  removeLabItem,
  validateLabOrder,
  type LabOrderForm,
} from './lab-order';

const NFS = { code: 'BEB000070', label: 'Hémogramme (NFS)', family: 'Hématologie' };
const TSH = { code: 'BHB000310', label: 'TSH (thyréostimuline)', family: 'Hormonologie' };

function form(): LabOrderForm {
  let value = addCodedItem(EMPTY_LAB_ORDER, 'release-1', NFS).form;
  value = addFreeItem(value, '  Dosage   du zinc ').form;
  value = addCodedItem(value, 'release-1', TSH).form;
  return { ...value, urgent: true, clinicalInfo: '  À jeun depuis 12 h. ' };
}

/** The MRS copy Spring returns after a save (§8.4), items out of order. */
const SNAPSHOT: ClinicalOrderDefinition = {
  requestedExamination: null, requestedStudy: null, targetSpecialty: null, schemaVersion: 2, urgent: true, clinicalInfo: 'À jeun depuis 12 h.',
  items: [
    { position: 3, releaseId: 'release-1', releaseLabel: 'JORT 94-2025', code: 'BHB000310', labelFr: 'TSH (thyréostimuline)', family: 'Hormonologie', keyLetter: 'B', coefficient: '80' },
    { position: 1, releaseId: 'release-1', releaseLabel: 'JORT 94-2025', code: 'BEB000070', labelFr: 'Hémogramme (NFS)', family: 'Hématologie', keyLetter: 'B', coefficient: '60' },
    { position: 2, freeText: 'Dosage du zinc' },
  ],
};

describe('lab order v2 form (G-6 §8.2)', () => {
  it('builds exactly the v2 body: {releaseId, code} | {freeText}, urgent, trimmed clinical info', () => {
    expect(labOrderRequest(form())).toEqual({
      schemaVersion: 2,
      items: [{ releaseId: 'release-1', code: 'BEB000070' }, { freeText: 'Dosage du zinc' }, { releaseId: 'release-1', code: 'BHB000310' }],
      urgent: true,
      clinicalInfo: 'À jeun depuis 12 h.',
    });
    expect(labOrderRequest({ ...EMPTY_LAB_ORDER, items: form().items })).not.toHaveProperty('clinicalInfo');
  });

  it('ignores the same code twice and the same free text twice', () => {
    const value = form();
    expect(addCodedItem(value, 'release-1', NFS)).toEqual({ form: value, outcome: 'duplicate' });
    expect(addFreeItem(value, 'DOSAGE DU ZINC').outcome).toBe('duplicate');
    expect(addFreeItem(value, 'z').outcome).toBe('invalid');
    expect(addFreeItem(value, 'x'.repeat(201)).outcome).toBe('invalid');
  });

  it('stops at 60 tests', () => {
    let value = EMPTY_LAB_ORDER;
    for (let index = 0; index < 60; index += 1) value = addFreeItem(value, `Analyse ${index}`).form;
    expect(addCodedItem(value, 'release-1', NFS).outcome).toBe('full');
    expect(validateLabOrder(value)).toEqual({});
  });

  it('removes a chip by id and keeps the others in order', () => {
    const value = removeLabItem(form(), 'free-1');
    expect(value.items.map((item) => item.id)).toEqual(['BEB000070', 'BHB000310']);
  });

  it('validates: at least one test, a test missing from the list, clinical info length', () => {
    expect(validateLabOrder(EMPTY_LAB_ORDER)).toEqual({ items: LAB_MESSAGES.itemsRequired });
    expect(validateLabOrder(form(), (code) => code !== 'BHB000310')).toEqual({ 'item.BHB000310': LAB_MESSAGES.removed });
    expect(validateLabOrder({ ...form(), clinicalInfo: 'é'.repeat(1001) })).toEqual({ clinicalInfo: LAB_MESSAGES.clinicalInfoLong });
    expect(validateLabOrder({ ...form(), clinicalInfo: 'é'.repeat(1000) })).toEqual({});
  });

  it('reads a saved copy back into the form, by position, with labels', () => {
    const value = labFormFromDefinition(SNAPSHOT);
    expect(value.items.map((item) => (item.kind === 'coded' ? `${item.label} · ${item.code}` : item.text)))
      .toEqual(['Hémogramme (NFS) · BEB000070', 'Dosage du zinc', 'TSH (thyréostimuline) · BHB000310']);
    expect(value.urgent).toBe(true);
    expect(value.clinicalInfo).toBe('À jeun depuis 12 h.');
  });

  it('finalize sends the saved copy back as a client body (no label, letter, coefficient or position)', () => {
    const body = labRequestFromDefinition(SNAPSHOT);
    expect(body).toEqual({
      schemaVersion: 2,
      items: [{ releaseId: 'release-1', code: 'BEB000070' }, { freeText: 'Dosage du zinc' }, { releaseId: 'release-1', code: 'BHB000310' }],
      urgent: true,
      clinicalInfo: 'À jeun depuis 12 h.',
    });
    expect(JSON.stringify(body)).not.toMatch(/labelFr|keyLetter|coefficient|position|requestedExamination/);
    const v1: ClinicalOrderDefinition = { requestedExamination: 'NFS', requestedStudy: null, targetSpecialty: null };
    expect(requestDefinition({ definition: v1 })).toBe(v1);
  });

  it('after a list change, moves the tests still in the new list and keeps the removed one', () => {
    const lookup = (code: string) => (code === 'BEB000070' ? { label: 'Hémogramme (NFS) — révisé', family: 'Hématologie' } : undefined);
    const value = rebaseLabForm(form(), 'release-2', lookup);
    expect(value.items).toHaveLength(3);
    expect(value.items[0]).toMatchObject({ releaseId: 'release-2', code: 'BEB000070', label: 'Hémogramme (NFS) — révisé' });
    expect(value.items[2]).toMatchObject({ releaseId: 'release-1', code: 'BHB000310' });
    const same = form();
    expect(rebaseLabForm(same, 'release-1', lookup)).toBe(same);
  });

  it('maps a server error on items.N to that chip (save: sent order; finalize: matched by code or text)', () => {
    const value = form();
    const error = {
      fieldErrors: { 'order.definition.items.2.code': 'x' },
      fieldErrorCodes: { 'order.definition.items.2.code': 'LAB_CODE_UNKNOWN', 'order.definition.clinicalInfo': 'TOO_LONG' },
    };
    expect(mapServerFieldErrors(error, { kind: 'order', rowKey: 'r1', itemIds: labItemIds(value) })).toEqual({
      'order:r1.item.BHB000310': LAB_MESSAGES.removed,
      'order:r1.clinicalInfo': LAB_MESSAGES.clinicalInfoLong,
    });
    // The form's free chip is « free-2 » after an earlier removal: still matched by its text.
    const edited = removeLabItem(addFreeItem(addFreeItem(EMPTY_LAB_ORDER, 'Autre').form, 'Dosage du zinc').form, 'free-1');
    const withTests = addCodedItem(addCodedItem(edited, 'release-1', TSH).form, 'release-1', NFS).form;
    expect(matchServerItemIds(withTests, SNAPSHOT)).toEqual(['BEB000070', 'free-2', 'BHB000310']);
    const removed = { fieldErrors: {}, fieldErrorCodes: { 'order.definition.items.1.code': 'LAB_CODE_REMOVED', 'order.definition.items.9.code': 'LAB_CODE_REMOVED' } };
    expect(mapServerFieldErrors(removed, { kind: 'order', rowKey: 'r1', itemIds: matchServerItemIds(withTests, SNAPSHOT) })).toEqual({
      'order:r1.item.free-2': LAB_MESSAGES.removed,
      'order:r1.items': 'Une analyse demandée n\'existe plus dans la nomenclature. Remplacez-la.',
    });
  });

  it('v1 rows keep the v1 mapping', () => {
    const error = { fieldErrors: {}, fieldErrorCodes: { 'order.definition.requestedExamination': 'TOO_SHORT' } };
    expect(Object.keys(mapServerFieldErrors(error, { kind: 'order', rowKey: 'r1' }))).toEqual(['order:r1.target']);
  });
});
