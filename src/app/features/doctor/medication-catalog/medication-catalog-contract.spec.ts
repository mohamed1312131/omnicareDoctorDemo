import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

import { DOSE_UNITS, DOSE_UNITS_V3, ROUTES, ROUTES_V3 } from '../consultation/model/consultation-rules';
import { defaultDraft } from '../consultation/model/medication-line';
import type { MedicationCatalogPayload } from './medication-catalog.models';
import { buildMedicationIndex } from './medication-search';

/**
 * G-10 C6 integration: the client reads `u` (default dose unit) and `r` (default route) exactly as
 * Spring `MedicationCatalogCache` serves them on `/catalogs/medications/current`: DoseUnit /
 * AdministrationRoute names on products and DCI lines, keys absent (`@JsonInclude(NON_NULL)`) while
 * the form is not validated by a named doctor (D5).
 */

/** Specs run from the repository root; the Spring sources are checked when the sibling repo is present. */
const SPRING_CONTENT = '../OmniCare-BackEnd/src/main/java/com/omnicare/app/prescription/api/PrescriptionContent.java';

/** Same bytes as Spring writes them: record order i, n, d, f, dci, u?, r?, t, g?; null keys left out. */
const SERVED = `{"kind":"MEDICATION_REGISTRY","releaseId":"r-1","label":"DPM","effectiveFrom":"2026-11-01",
"units":{"TABLET":["comprimé","comprimés"]},
"products":[
 {"i":1,"n":"DOLIPRANE","d":"1000 mg","f":"Comprimé","dci":"Paracétamol","u":"TABLET","r":"ORAL","t":"O","g":"P"},
 {"i":2,"n":"MORPHINE Y","d":"10 mg/ml","f":"Solution injectable","dci":"Morphine","r":"IM","t":"B"},
 {"i":3,"n":"AMOXIL","d":"1 g","f":"Comprimé dispersible","dci":"Amoxicilline","t":"A"}],
"dci":[
 {"dci":"Paracétamol","d":"1000 mg","f":"Comprimé","u":"TABLET","r":"ORAL"},
 {"dci":"Amoxicilline","d":"1 g","f":"Comprimé dispersible"}]}`;

const springList = (source: string, name: string): string[] => {
  const body = new RegExp(`${name}\\s*=\\s*List\\.of\\(([^)]*)\\)`).exec(source)?.[1] ?? '';
  return [...body.matchAll(/"([A-Z_]+)"/g)].map((match) => match[1]);
};

describe('medication catalogue — u / r contract with Spring (G-10 C6)', () => {
  const index = buildMedicationIndex(JSON.parse(SERVED) as MedicationCatalogPayload);
  const entry = (id: string) => {
    const found = index.byId.get(id);
    if (!found) throw new Error(`missing ${id}`);
    return found;
  };

  it('reads u and r on products; an absent key is null', () => {
    expect(entry('P:1')).toMatchObject({ defaultUnit: 'TABLET', defaultRoute: 'ORAL' });
    expect(entry('P:2')).toMatchObject({ defaultUnit: null, defaultRoute: 'IM' });
    expect(entry('P:3')).toMatchObject({ defaultUnit: null, defaultRoute: null });
  });

  it('reads u and r on DCI lines; an absent key is null', () => {
    expect(entry('D:paracetamol|1000 mg|comprime')).toMatchObject({ defaultUnit: 'TABLET', defaultRoute: 'ORAL' });
    expect(entry('D:amoxicilline|1 g|comprime dispersible')).toMatchObject({ defaultUnit: null, defaultRoute: null });
  });

  it('the posology builder starts from the served unit and route, and from nothing when they are absent', () => {
    const draft = (id: string) => defaultDraft({ kind: 'entry', entry: entry(id), releaseId: 'r-1' });
    expect(draft('P:1')).toMatchObject({ unit: 'TABLET', route: 'ORAL' });
    expect(draft('P:2')).toMatchObject({ unit: null, route: 'IM' });
    expect(draft('P:3')).toMatchObject({ unit: null, route: null });
    expect(draft('D:paracetamol|1000 mg|comprime')).toMatchObject({ unit: 'TABLET', route: 'ORAL' });
  });

  it('a name outside DoseUnit / AdministrationRoute is not used as a default', () => {
    const odd = buildMedicationIndex({
      releaseId: 'r-1',
      products: [{ i: 9, n: 'X', d: '', f: 'Sirop', dci: 'x', u: 'SPOON', r: 'MOUTH' }],
      dci: [],
    });
    const found = odd.byId.get('P:9');
    expect(found).toBeDefined();
    expect(defaultDraft({ kind: 'entry', entry: found!, releaseId: 'r-1' })).toMatchObject({ unit: null, route: null });
  });

  it.skipIf(!existsSync(SPRING_CONTENT))('uses the same unit and route names as Spring', () => {
    const source = new TextDecoder().decode(readFileSync(SPRING_CONTENT));
    expect([...DOSE_UNITS].sort()).toEqual(springList(source, 'DOSE_UNITS').sort());
    expect([...ROUTES].sort()).toEqual(springList(source, 'ROUTES').sort());
  });

  it.skipIf(!existsSync(SPRING_CONTENT))('G-10 C5b: same order as Spring, and the v3 lists are Spring DOSE_UNITS_V3 / ROUTES_V3', () => {
    const source = new TextDecoder().decode(readFileSync(SPRING_CONTENT));
    expect([...DOSE_UNITS]).toEqual(springList(source, 'DOSE_UNITS'));
    expect([...ROUTES]).toEqual(springList(source, 'ROUTES'));
    expect([...DOSE_UNITS_V3]).toEqual(springList(source, 'DOSE_UNITS_V3'));
    expect([...ROUTES_V3]).toEqual(springList(source, 'ROUTES_V3'));
    expect(springList(source, 'DOSE_UNITS_V3')).toHaveLength(10);
    expect(springList(source, 'ROUTES_V3')).toHaveLength(12);
  });

  it('a served u / r with an added value is used as a v4 default (C5b)', () => {
    const served = buildMedicationIndex({
      releaseId: 'r-1',
      products: [{ i: 7, n: 'SUPPO', d: '300 mg', f: 'Suppositoire', dci: 'x', u: 'SUPPOSITORY', r: 'RECTAL' }],
      dci: [],
    });
    expect(defaultDraft({ kind: 'entry', entry: served.byId.get('P:7')!, releaseId: 'r-1' }))
      .toMatchObject({ unit: 'SUPPOSITORY', route: 'RECTAL' });
  });
});
