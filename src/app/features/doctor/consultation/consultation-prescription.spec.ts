import { HttpErrorResponse } from '@angular/common/http';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { ActivatedRoute, convertToParamMap, provideRouter } from '@angular/router';
import { fr_FR, provideNzI18n } from 'ng-zorro-antd/i18n';
import { provideNzIcons } from 'ng-zorro-antd/icon';
import { of, throwError } from 'rxjs';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { OMNICARE_ICONS } from '../../../app.icons';
import type { PrescriptionResponse } from '../prescription.models';
import { ConsultationFinishFlow } from './consultation-finish.flow';
import { ConsultationPage } from './consultation-page';
import { ConsultationSessionStore } from './consultation-session.store';
import { PosologyBuilder } from './sections/posology-builder';
import {
  COMPLETE_NOTE,
  CONSULTATION_ID,
  DRAFT_PRESCRIPTION,
  MED_CATALOG,
  MED_FREQUENT,
  MED_RELEASE_ID,
  createFakes,
  fakeProviders,
  prescription,
  record,
  type FakeOptions,
  type Fakes,
} from './testing/consultation-harness';

interface Rendered {
  readonly fixture: ComponentFixture<ConsultationPage>;
  readonly fakes: Fakes;
  readonly session: ConsultationSessionStore;
  readonly flow: ConsultationFinishFlow;
  text(): string;
}

const PRESCRIBED = { record: record({ ...COMPLETE_NOTE, medicationDecision: 'MEDICATION_PRESCRIBED' }) } as const;

async function render(options: FakeOptions = {}, prepare?: (fakes: Fakes) => void): Promise<Rendered> {
  const fakes = createFakes(options);
  prepare?.(fakes);
  TestBed.configureTestingModule({
    imports: [ConsultationPage],
    providers: [
      provideNoopAnimations(), provideRouter([]), provideNzIcons(OMNICARE_ICONS), provideNzI18n(fr_FR),
      ...fakeProviders(fakes),
      { provide: ActivatedRoute, useValue: { snapshot: { paramMap: convertToParamMap({ id: CONSULTATION_ID }) } } },
    ],
  });
  const fixture = TestBed.createComponent(ConsultationPage);
  const session = fixture.debugElement.injector.get(ConsultationSessionStore);
  const flow = fixture.debugElement.injector.get(ConsultationFinishFlow);
  await stable(fixture);
  return { fixture, fakes, session, flow, text: () => document.body.textContent ?? '' };
}

async function stable(fixture: ComponentFixture<unknown>): Promise<void> {
  for (let index = 0; index < 4; index += 1) {
    await fixture.whenStable();
    fixture.detectChanges();
    await new Promise((resolve) => setTimeout(resolve));
  }
}

const clean = (element: Element | null | undefined): string => element?.textContent?.replace(/\s+/g, ' ').trim() ?? '';
const all = (selector: string): HTMLElement[] => Array.from(document.querySelectorAll<HTMLElement>(selector));
const one = (selector: string): HTMLElement => {
  const element = document.querySelector<HTMLElement>(selector);
  if (!element) throw new Error(`${selector} not rendered`);
  return element;
};

function search(): HTMLInputElement {
  return one('[data-testid="rx-search"]') as HTMLInputElement;
}

async function typeQuery(fixture: ComponentFixture<unknown>, value: string): Promise<void> {
  const input = search();
  input.focus();
  input.value = value;
  input.dispatchEvent(new Event('input'));
  await stable(fixture);
}

/** A key on the focused element (search field or posology panel). */
async function press(fixture: ComponentFixture<unknown>, key: string, target?: HTMLElement): Promise<void> {
  const element = target ?? (document.activeElement as HTMLElement | null) ?? document.body;
  element.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));
  await stable(fixture);
}

function options(): string[] {
  return all('[data-testid="rx-option"] [data-testid="rx-option-name"]').map(clean);
}

function lineNames(): string[] {
  return all('[data-testid="rx-line-name"]').map(clean);
}

function sentences(): string[] {
  return all('[data-testid="rx-line-sentence"]').map(clean);
}

function chip(testId: string, label: string): HTMLElement {
  const found = all(`[data-testid="${testId}"]`).find((element) => clean(element) === label);
  if (!found) throw new Error(`chip ${label} not found`);
  return found;
}

function problem(status: number, code: string, fieldErrorCodes: Readonly<Record<string, string>> = {}, itemIndexes: number[] = []): HttpErrorResponse {
  return new HttpErrorResponse({
    status,
    error: { code, errorCode: code, itemIndexes, fieldErrors: Object.fromEntries(Object.keys(fieldErrorCodes).map((path) => [path, '…'])), fieldErrorCodes },
  });
}

/** The last prescription body sent to the server. */
function lastBody(fakes: Fakes): unknown {
  return fakes.prescriptions.save.mock.calls.at(-1)?.[2];
}

/** Search → Entrée → key 1 (usual posology). */
async function addWithUsual(fixture: ComponentFixture<unknown>, query: string): Promise<void> {
  await typeQuery(fixture, query);
  await press(fixture, 'Enter', search());
  await press(fixture, '1');
}

afterEach(() => {
  TestBed.resetTestingModule();
  document.body.innerHTML = '';
  vi.restoreAllMocks();
});

describe('G-10 fast prescribing (Angular, v4)', () => {
  it('« Prescrire » on a new ordonnance shows the search, the no-check note and an empty list', async () => {
    const { fixture, fakes, text } = await render({ record: record({ ...COMPLETE_NOTE, medicationDecision: null }) });
    const segment = all('label.ant-segmented-item').find((element) => element.textContent?.trim() === 'Prescrire');
    segment!.click();
    await stable(fixture);
    expect(one('label[for="rx-search"]').textContent?.trim()).toBe('Médicament ou DCI');
    expect(search().placeholder).toBe('Médicament ou DCI : doliprane 1g, amoxicilline…');
    expect(clean(one('[data-testid="rx-hint"]'))).toBe('Tapez le nom ou la DCI. ↑ ↓ pour choisir, Entrée pour valider.');
    expect(clean(one('[data-testid="rx-no-check"]'))).toBe('Aucune vérification automatique d’allergie ou d’interaction.');
    expect(clean(one('[data-testid="rx-list-title"]'))).toBe('Ordonnance (0)');
    expect(text()).not.toContain('Médicament 1');
    // The list is revalidated when the consultation opens; personal lists once per consultation.
    expect(fakes.medicationCatalog.current).toHaveBeenCalledTimes(1);
    expect(fakes.medicationCatalog.myFrequent).toHaveBeenCalledTimes(1);
    expect(fakes.medicationCatalog.templates).toHaveBeenCalledTimes(1);
  });

  it('suggestions: bold name + dosage · form, DCI under, info badges, free-text row last', async () => {
    const { fixture } = await render(PRESCRIBED);
    await typeQuery(fixture, 'doli');
    expect(options()).toEqual(['DOLIPRANE 1000 mg · Comprimé', 'DOLIPRANE 500 mg · Gélule', 'Ajouter « doli » en texte libre']);
    const first = all('[data-testid="rx-option"]')[0];
    expect(clean(first.querySelector('strong'))).toBe('DOLIPRANE 1000 mg');
    expect(clean(first.querySelector('.rx__option-dci'))).toBe('Paracétamol');
    expect(clean(first.querySelector('oc-badge'))).toBe('Princeps');

    await typeQuery(fixture, 'skenan');
    const skenan = all('[data-testid="rx-option"]')[0];
    expect(clean(skenan.querySelector('[data-testid="rx-option-narcotic"]'))).toBe('Stupéfiant (tableau B)');
    expect(skenan.querySelector('[data-testid="rx-option-narcotic"] .oc-badge--attention')).toBeTruthy();

    await typeQuery(fixture, 'amox');
    expect(options()).toContain('Amoxicilline 1 g · Comprimé dispersible');
    const dci = all('[data-testid="rx-option"]').find((row) => clean(row).startsWith('Amoxicilline 1 g'));
    expect(clean(dci?.querySelector('.rx__option-dci'))).toBe('DCI · le pharmacien choisit la marque');
  });

  it('keyboard: pick with Entrée, key 1 adds the usual posology, the cursor returns to the search', async () => {
    const { fixture, session } = await render({ ...PRESCRIBED, medicationFrequent: MED_FREQUENT });
    await typeQuery(fixture, 'doli');
    await press(fixture, 'Enter', search());
    const panel = one('[data-testid="rx-builder"]');
    expect(document.activeElement).toBe(panel);
    expect(clean(one('[data-testid="rx-builder-title"]'))).toBe('DOLIPRANE 1000 mg · Comprimé');
    expect(all('[data-testid="rx-usual"] .pb__key').map(clean)).toEqual(['1', '2']);
    expect(all('[data-testid="rx-usual-text"]').map(clean)).toEqual([
      '1 comprimé · voie orale · 3 fois par jour · après les repas · pendant 5 jours',
      '2 comprimés · voie orale · 2 fois par jour · pendant 3 jours',
    ]);
    await press(fixture, '1');
    expect(session.lines()).toHaveLength(1);
    expect(sentences()).toEqual(['1 comprimé · voie orale · 3 fois par jour · après les repas · pendant 5 jours']);
    expect(lineNames()).toEqual(['DOLIPRANE 1000 mg · Comprimé']);
    expect(document.activeElement).toBe(search());
    expect(clean(one('[data-testid="rx-notice"]'))).toContain('DOLIPRANE 1000 mg ajouté. Tapez le médicament suivant.');
    expect(clean(one('[data-testid="rx-another"]'))).toBe('Ajouter un autre médicament');
  });

  it('keyboard: the builder writes the live sentence and Entrée adds the built posology', async () => {
    const { fixture, session } = await render(PRESCRIBED);
    await typeQuery(fixture, 'metformine');
    await press(fixture, 'Enter', search());
    // A new doctor: no usual posology, no proposed frequency or duration.
    expect(all('[data-testid="rx-usual"]')).toHaveLength(0);
    expect(clean(one('[data-testid="rx-sentence"]'))).toBe('1 comprimé · voie orale');
    chip('rx-times', '2').click();
    chip('rx-meal', 'Pendant').click();
    chip('rx-duration', '1 mois').click();
    await stable(fixture);
    expect(clean(one('[data-testid="rx-sentence"]'))).toBe('1 comprimé · voie orale · 2 fois par jour · au milieu des repas · pendant 1 mois');
    (one('button[aria-label="Augmenter la quantité"]')).click();
    await stable(fixture);
    expect(clean(one('[data-testid="rx-sentence"]'))).toBe('1,5 comprimé · voie orale · 2 fois par jour · au milieu des repas · pendant 1 mois');
    await press(fixture, 'Enter', one('[data-testid="rx-builder"]'));
    expect(session.lines()).toHaveLength(1);
    expect(session.lines()[0]).toMatchObject({ dose: '1,5', unit: 'TABLET', route: 'ORAL', timesPerDay: '2', meal: 'DURING', durationValue: '1', durationUnit: 'MONTH' });
    expect(document.activeElement).toBe(search());
  });

  it('Entrée with a missing unit or frequency shows the error and focuses the field; Échap goes back to the search', async () => {
    const { fixture, session } = await render(PRESCRIBED);
    await typeQuery(fixture, 'ventoline');
    await press(fixture, 'Enter', search());
    await press(fixture, 'Enter', one('[data-testid="rx-builder"]'));
    expect(session.lines()).toHaveLength(0);
    const errors = all('[data-testid="rx-builder"] .c-field__error').map(clean);
    expect(errors).toEqual(expect.arrayContaining(['Choisissez une unité.', 'Choisissez une voie d’administration.', 'Indiquez la fréquence des prises.', 'Indiquez la durée du traitement.']));
    // Focus moves to the first missing field (« Unité »).
    expect(document.activeElement?.id).toBe('rx-builder-unit');
    await press(fixture, 'Escape', one('[data-testid="rx-builder"]'));
    expect(document.querySelector('[data-testid="rx-builder"]')).toBeNull();
    expect(search().value).toBe('ventoline');
    expect(document.activeElement).toBe(search());
  });

  it('adds 4 medicines in a row with the keyboard only (search, Entrée, 1 or chips, Entrée), then saves one v4 body', async () => {
    const frequent = [...MED_FREQUENT, {
      productId: 1026, useCount: 2,
      sigs: [{ sig: { dose: { amount: 2, unit: 'TABLET' }, route: 'ORAL', frequency: { timesPerDay: 3 }, asNeeded: true, maxPerDay: 6, duration: { value: 3, unit: 'DAY' } }, useCount: 2 }],
    }];
    const { fixture, session, fakes } = await render({ ...PRESCRIBED, medicationFrequent: frequent });
    await addWithUsual(fixture, 'doli');
    await addWithUsual(fixture, 'amox');
    await typeQuery(fixture, 'metformine');
    await press(fixture, 'Enter', search());
    chip('rx-times', '2').click();
    chip('rx-long-term', 'Au long cours').click();
    await stable(fixture);
    await press(fixture, 'Enter', one('[data-testid="rx-builder"]'));
    await addWithUsual(fixture, 'spasf');
    expect(lineNames()).toEqual([
      'DOLIPRANE 1000 mg · Comprimé', 'AMOXIL 1 g · Comprimé dispersible', 'METFORMINE MYLAN 850 mg · Comprimé pelliculé', 'SPASFON 80 mg · Comprimé',
    ]);
    expect(sentences()[3]).toBe('2 comprimés · voie orale · 3 fois par jour · si besoin · 6 fois par jour au maximum · pendant 3 jours');
    expect(clean(one('[data-testid="rx-list-title"]'))).toBe('Ordonnance (4)');
    await session.flushAll();
    const body = lastBody(fakes) as { schemaVersion: number; medications: { medicationRef: unknown }[] };
    expect(body.schemaVersion).toBe(4);
    expect(body.medications.map((line) => line.medicationRef)).toEqual([
      { system: 'OMNICARE_PRODUCT', code: '1001', releaseId: MED_RELEASE_ID },
      { system: 'OMNICARE_PRODUCT', code: '1010', releaseId: MED_RELEASE_ID },
      { system: 'OMNICARE_PRODUCT', code: '1019', releaseId: MED_RELEASE_ID },
      { system: 'OMNICARE_PRODUCT', code: '1026', releaseId: MED_RELEASE_ID },
    ]);
  });

  it('v4 body: exactly the C5 shape (product, DCI, texte libre; no copy, no medicationCode)', async () => {
    const { fixture, session, fakes } = await render({ ...PRESCRIBED, medicationFrequent: MED_FREQUENT });
    await addWithUsual(fixture, 'doli');
    // DCI line: the pharmacy chooses the brand.
    await typeQuery(fixture, 'amoxicilline');
    const dciIndex = options().findIndex((name) => name.startsWith('Amoxicilline 1 g'));
    for (let index = 0; index < dciIndex; index += 1) await press(fixture, 'ArrowDown', search());
    await press(fixture, 'Enter', search());
    chip('rx-times', '2').click();
    chip('rx-duration', '7 j').click();
    await stable(fixture);
    // No default route for this DCI line: chosen by the doctor.
    builderOf(fixture).patch({ route: 'ORAL' });
    await stable(fixture);
    await press(fixture, 'Enter', one('[data-testid="rx-builder"]'));
    // Texte libre (hors liste), still with a structured posology.
    await typeQuery(fixture, 'Sérum physiologique unidoses');
    expect(options().at(-1)).toBe('Ajouter « Sérum physiologique unidoses » en texte libre');
    await press(fixture, 'ArrowUp', search());
    await press(fixture, 'Enter', search());
    builderOf(fixture).patch({ unit: 'APPLICATION', route: 'NASAL', timesPerDay: 3, asNeeded: true, maxPerDay: 6, longTerm: true, instructions: 'Dans chaque narine' });
    await stable(fixture);
    await press(fixture, 'Enter', one('[data-testid="rx-builder"]'));
    await session.flushAll();
    const itemIds = session.lines().map((line) => line.itemId);
    expect(lastBody(fakes)).toEqual({
      schemaVersion: 4,
      medications: [
        {
          itemId: itemIds[0], replacesItemId: null,
          medicationRef: { system: 'OMNICARE_PRODUCT', code: '1001', releaseId: MED_RELEASE_ID },
          dose: { amount: 1, unit: 'TABLET' }, route: 'ORAL', frequency: { timesPerDay: 3, text: null }, meal: 'AFTER',
          asNeeded: false, maxPerDay: null, duration: { value: 5, unit: 'DAY' }, longTerm: false, quantity: null, instructions: null,
        },
        {
          itemId: itemIds[1], replacesItemId: null,
          medicationRef: { system: 'DCI', code: 'amoxicilline|1 g|comprime dispersible', releaseId: MED_RELEASE_ID },
          dose: { amount: 1, unit: 'TABLET' }, route: 'ORAL', frequency: { timesPerDay: 2, text: null }, meal: null,
          asNeeded: false, maxPerDay: null, duration: { value: 7, unit: 'DAY' }, longTerm: false, quantity: null, instructions: null,
        },
        {
          itemId: itemIds[2], replacesItemId: null,
          medicationRef: { system: 'NONE' }, name: 'Sérum physiologique unidoses',
          dose: { amount: 1, unit: 'APPLICATION' }, route: 'NASAL', frequency: { timesPerDay: 3, text: null }, meal: null,
          asNeeded: true, maxPerDay: 6, duration: null, longTerm: true, quantity: null, instructions: 'Dans chaque narine',
        },
      ],
      generalInstructions: null,
    });
    expect(sentences()[2]).toBe('1 application · voie nasale · 3 fois par jour · si besoin · 6 fois par jour au maximum · Traitement au long cours · Consignes : Dans chaque narine');
  });

  it('the same medicine twice is ignored with a message', async () => {
    const { fixture, session } = await render({ ...PRESCRIBED, medicationFrequent: MED_FREQUENT });
    await addWithUsual(fixture, 'doli');
    await typeQuery(fixture, 'doliprane 1g');
    expect(clean(all('[data-testid="rx-option"]')[0])).toContain('Déjà prescrit');
    await press(fixture, 'Enter', search());
    expect(document.querySelector('[data-testid="rx-builder"]')).toBeNull();
    expect(session.lines()).toHaveLength(1);
    expect(clean(one('[data-testid="rx-notice"]'))).toBe('Ce médicament figure déjà sur l’ordonnance.');
  });

  it('field empty: « Mes médicaments fréquents » opens the panel; a line is edited by a click', async () => {
    const { fixture, session } = await render({ ...PRESCRIBED, medicationFrequent: MED_FREQUENT });
    expect(all('[data-testid="rx-frequent"]').map(clean)).toEqual(['DOLIPRANE 1000 mg', 'AMOXIL 1 g']);
    all('[data-testid="rx-frequent"]')[1].click();
    await stable(fixture);
    await press(fixture, '1');
    expect(lineNames()).toEqual(['AMOXIL 1 g · Comprimé dispersible']);
    // Already on the ordonnance: no longer offered as a frequent chip.
    expect(all('[data-testid="rx-frequent"]').map(clean)).toEqual(['DOLIPRANE 1000 mg']);

    one('[data-testid="rx-line-edit"]').click();
    await stable(fixture);
    expect(clean(one('[data-testid="rx-add"]'))).toBe('Mettre à jour la posologie ↵');
    chip('rx-duration', '10 j').click();
    await stable(fixture);
    await press(fixture, 'Enter', one('[data-testid="rx-builder"]'));
    expect(session.lines()).toHaveLength(1);
    expect(sentences()).toEqual(['1 comprimé · voie orale · 2 fois par jour · au milieu des repas · pendant 10 jours']);
  });

  it('« Mes ordonnances types » adds every line and skips a withdrawn one with a message', async () => {
    const template = {
      id: 'template-1', label: 'Angine', version: 2, withdrawnProductIds: [999],
      lines: [
        { productId: 1010, sig: { dose: { amount: 1, unit: 'TABLET' }, route: 'ORAL', frequency: { timesPerDay: 2 }, duration: { value: 7, unit: 'DAY' } } },
        { productId: 999, sig: { dose: { amount: 1, unit: 'TABLET' }, route: 'ORAL' } },
        { productId: 1001, sig: { dose: { amount: 1, unit: 'TABLET' }, route: 'ORAL', frequency: { timesPerDay: 3 }, asNeeded: true, maxPerDay: 4, duration: { value: 5, unit: 'DAY' } } },
        { name: 'Pastilles pour la gorge', sig: { dose: { amount: 1, unit: 'TABLET' }, route: 'SUBLINGUAL', frequency: { timesPerDay: 4 }, duration: { value: 3, unit: 'DAY' } } },
      ],
    };
    const { fixture, session } = await render({ ...PRESCRIBED, rxTemplates: [template] });
    expect(all('[data-testid="rx-template"]').map(clean)).toEqual(['Angine']);
    one('[data-testid="rx-template"]').click();
    await stable(fixture);
    expect(lineNames()).toEqual(['AMOXIL 1 g · Comprimé dispersible', 'DOLIPRANE 1000 mg · Comprimé', 'Pastilles pour la gorge']);
    expect(clean(one('[data-testid="rx-notice"]'))).toBe('« Angine » : 3 médicaments ajoutés. 1 médicament n’est plus sur la liste officielle : il n’a pas été ajouté.');
    expect(session.lines()[2].ref).toEqual({ system: 'NONE', code: null, releaseId: null });
    expect(document.activeElement).toBe(search());
  });

  it('« Enregistrer comme ordonnance type » sends references and posologies only (no consignes)', async () => {
    const { fixture, fakes, session } = await render({ ...PRESCRIBED, medicationFrequent: MED_FREQUENT });
    await addWithUsual(fixture, 'doli');
    session.updateMedicationLine(0, { instructions: 'Pour Mme X' });
    await stable(fixture);
    one('[data-testid="rx-template-open"]').click();
    await stable(fixture);
    const label = one('[data-testid="rx-template-label"]') as HTMLInputElement;
    // SEC-FIX-1 F4: the label is short and must not name a patient.
    expect(clean(one('[data-testid="rx-template-label-hint"]'))).toBe('N’indiquez pas de nom de patient.');
    expect(label.getAttribute('aria-describedby')).toBe('rx-template-label-hint');
    expect(label.getAttribute('maxlength')).toBe('40');
    label.value = 'Fièvre adulte';
    label.dispatchEvent(new Event('input'));
    one('[data-testid="rx-template-save"]').click();
    await stable(fixture);
    expect(fakes.medicationCatalog.createTemplate).toHaveBeenCalledWith({
      label: 'Fièvre adulte',
      lines: [{ productId: 1001, sig: { dose: { amount: 1, unit: 'TABLET' }, route: 'ORAL', frequency: { timesPerDay: 3 }, meal: 'AFTER', duration: { value: 5, unit: 'DAY' } } }],
    });
    expect(clean(one('[data-testid="rx-template-message"]'))).toBe('Ordonnance type « Fièvre adulte » enregistrée.');
  });

  it('tableau B: an information line, never a block, never a proposed duration', async () => {
    const { fixture, session } = await render(PRESCRIBED);
    await typeQuery(fixture, 'skenan');
    await press(fixture, 'Enter', search());
    expect(clean(one('[data-testid="rx-narcotic-info"]'))).toBe('Stupéfiant (tableau B) : règles de prescription particulières.');
    expect(all('[data-testid="rx-duration"][aria-pressed="true"]')).toHaveLength(0);
    chip('rx-times', '2').click();
    chip('rx-duration', '7 j').click();
    await stable(fixture);
    await press(fixture, 'Enter', one('[data-testid="rx-builder"]'));
    expect(session.lines()).toHaveLength(1);
    expect(clean(one('[data-testid="rx-line-narcotic"]'))).toBe('Stupéfiant (tableau B) : règles de prescription particulières.');
  });

  it('409 CATALOG_CHANGED on save: the list is reloaded, the lines are kept and moved to the new release, banner shown', async () => {
    const newRelease = { ...MED_CATALOG, releaseId: '9a9d7e10-2b4a-4f6e-8a1d-5e6f7a8b9c99', label: 'DPM AMM 2026-02' };
    const { fixture, fakes, session } = await render({ ...PRESCRIBED, medicationFrequent: MED_FREQUENT }, (value) => {
      const save = value.prescriptions.save.getMockImplementation()!;
      let first = true;
      value.prescriptions.save.mockImplementation((...args: unknown[]) => {
        if (first) {
          first = false;
          return throwError(() => problem(409, 'CATALOG_CHANGED'));
        }
        return (save as (...values: unknown[]) => unknown)(...args);
      });
    });
    fakes.medicationCatalog.current.mockReturnValue(of({ modified: true, etag: 'W/"new"', payload: newRelease }));
    await addWithUsual(fixture, 'doli');
    await session.flushAll();
    await stable(fixture);
    await session.flushAll();
    await stable(fixture);
    expect(clean(one('[data-testid="rx-catalog-notice"]'))).toContain('La liste des médicaments a été mise à jour. Vérifiez l’ordonnance.');
    expect(session.lines()).toHaveLength(1);
    const body = lastBody(fakes) as { medications: { medicationRef: { releaseId: string } }[] };
    expect(body.medications[0].medicationRef.releaseId).toBe(newRelease.releaseId);
    expect(fakes.prescriptions.save).toHaveBeenCalledTimes(2);
  });

  it('422 on « Terminer »: the withdrawn line says « Remplacez-le ou écrivez-le en texte libre »', async () => {
    const draft: PrescriptionResponse = prescription({
      prescriptionId: 'rx-4', prescriptionVersion: 3, schemaVersion: 4, status: 'DRAFT',
      prescription: {
        schemaVersion: 4, generalInstructions: null,
        medications: [
          {
            itemId: '21111111-1111-4111-8111-111111111111', replacesItemId: null, medicationCode: null, name: 'DOLIPRANE', strength: '1000 mg',
            form: 'Comprimé', dci: 'Paracétamol', tableau: 'O', gpb: 'P',
            medicationRef: { system: 'OMNICARE_PRODUCT', code: '1001', releaseId: MED_RELEASE_ID, releaseLabel: 'DPM AMM 2026-01', ammList: ['6943091H'] },
            dose: { amount: 1, unit: 'TABLET' }, route: 'ORAL', frequency: { timesPerDay: 3, text: null }, meal: 'AFTER', asNeeded: false,
            maxPerDay: null, duration: { value: 5, unit: 'DAY' }, longTerm: false, quantity: null, instructions: null,
          },
          {
            itemId: '31111111-1111-4111-8111-111111111111', replacesItemId: null, medicationCode: null, name: 'AMOXIL', strength: '1 g',
            form: 'Comprimé dispersible', dci: 'Amoxicilline', tableau: 'A', gpb: 'P',
            medicationRef: { system: 'OMNICARE_PRODUCT', code: '1010', releaseId: MED_RELEASE_ID },
            dose: { amount: 1, unit: 'TABLET' }, route: 'ORAL', frequency: { timesPerDay: 2, text: null }, meal: null, asNeeded: false,
            maxPerDay: null, duration: { value: 7, unit: 'DAY' }, longTerm: false, quantity: null, instructions: null,
          },
        ],
      },
    });
    const { fixture, fakes, flow } = await render({ ...PRESCRIBED, prescription: draft });
    // A v4 draft opens in the v4 editor with its saved copy.
    expect(lineNames()).toEqual(['DOLIPRANE 1000 mg · Comprimé', 'AMOXIL 1 g · Comprimé dispersible']);
    fakes.prescriptions.finalize.mockReturnValue(throwError(() => problem(422, 'MEDICATION_WITHDRAWN',
      { 'prescription.medications.1.medicationRef': 'MEDICATION_WITHDRAWN' }, [1])));
    await flow.confirmFinish();
    await stable(fixture);
    const errors = all('[data-testid="rx-line-error"]').map(clean);
    expect(errors).toEqual(['Ce médicament n’est plus sur la liste officielle. Remplacez-le ou écrivez-le en texte libre.']);
    expect(all('[data-testid="rx-line"]')[1].getAttribute('data-invalid')).toBe('true');
    expect(fakes.consultations.finish).not.toHaveBeenCalled();
  });

  it('409 CATALOG_CHANGED on « Terminer »: list reloaded, lines kept, medicine wording', async () => {
    const draft = prescription({
      prescriptionId: 'rx-4', prescriptionVersion: 3, schemaVersion: 4, status: 'DRAFT',
      prescription: {
        schemaVersion: 4, generalInstructions: null,
        medications: [{
          itemId: '21111111-1111-4111-8111-111111111111', replacesItemId: null, medicationCode: null, name: 'DOLIPRANE', strength: '1000 mg',
          medicationRef: { system: 'OMNICARE_PRODUCT', code: '1001', releaseId: MED_RELEASE_ID },
          dose: { amount: 1, unit: 'TABLET' }, route: 'ORAL', frequency: { timesPerDay: 3, text: null }, duration: { value: 5, unit: 'DAY' },
          quantity: null, instructions: null,
        }],
      },
    });
    const { fixture, fakes, flow, session } = await render({ ...PRESCRIBED, prescription: draft });
    fakes.prescriptions.finalize.mockReturnValue(throwError(() => problem(409, 'CATALOG_CHANGED')));
    const calls = fakes.medicationCatalog.current.mock.calls.length;
    await flow.confirmFinish();
    await stable(fixture);
    expect(fakes.medicationCatalog.current.mock.calls.length).toBe(calls + 1);
    expect(session.lines()).toHaveLength(1);
    expect(flow.error()).toBe('La liste des médicaments a été mise à jour. Vérifiez l’ordonnance.');
    expect(clean(one('[data-testid="rx-catalog-notice"]'))).toContain('La liste des médicaments a été mise à jour.');
  });

  it('a v3 draft stays editable as v3 and is saved as v3', async () => {
    const { fixture, fakes, session, text } = await render({ ...PRESCRIBED, prescription: DRAFT_PRESCRIPTION });
    expect(session.rxSchema()).toBe(3);
    expect(text()).toContain('Médicament 1');
    expect(document.querySelector('[data-testid="rx-search"]')).toBeNull();
    const quantity = one('#medication-0-quantity') as HTMLInputElement;
    quantity.value = '2';
    quantity.dispatchEvent(new Event('input'));
    await session.flushAll();
    const body = lastBody(fakes) as Record<string, unknown> & { medications: Record<string, unknown>[] };
    expect(body['schemaVersion']).toBeUndefined();
    expect(body.medications[0]).toMatchObject({ name: 'Amoxicilline', quantity: 2, medicationCode: null });
    expect(body.medications[0]).not.toHaveProperty('medicationRef');
    expect(body.medications[0]).not.toHaveProperty('asNeeded');
  });

  it('privacy: no search text, name or posology in URLs, console or browser storage', async () => {
    const spies = (['log', 'info', 'warn', 'error', 'debug'] as const).map((method) => vi.spyOn(console, method));
    const storage = vi.spyOn(Storage.prototype, 'setItem');
    const { fixture, fakes, session } = await render({ ...PRESCRIBED, medicationFrequent: MED_FREQUENT });
    await addWithUsual(fixture, 'doli');
    await typeQuery(fixture, 'Sérum secret');
    await session.flushAll();
    for (const spy of spies) {
      for (const call of spy.mock.calls) expect(JSON.stringify(call)).not.toMatch(/doli|DOLIPRANE|Sérum|comprimé/i);
    }
    for (const call of storage.mock.calls) expect(JSON.stringify(call)).not.toMatch(/doli|DOLIPRANE|Sérum|comprimé|1001/i);
    // The catalogue API takes no search argument (the URL carries no text).
    for (const method of ['current', 'myFrequent', 'templates'] as const) {
      for (const call of fakes.medicationCatalog[method].mock.calls) expect(JSON.stringify(call)).not.toMatch(/doli|Sérum/i);
    }
  });
});

/** The open posology builder (sets the list values, unit and route, without opening the dropdown overlay). */
function builderOf(fixture: ComponentFixture<unknown>): PosologyBuilder {
  const debug = fixture.debugElement.query(By.directive(PosologyBuilder));
  if (!debug) throw new Error('builder not rendered');
  return debug.componentInstance as PosologyBuilder;
}
