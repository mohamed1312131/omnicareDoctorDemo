import { HttpErrorResponse } from '@angular/common/http';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { ActivatedRoute, convertToParamMap, provideRouter } from '@angular/router';
import { fr_FR, provideNzI18n } from 'ng-zorro-antd/i18n';
import { provideNzIcons } from 'ng-zorro-antd/icon';
import { of, throwError } from 'rxjs';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { OMNICARE_ICONS } from '../../../app.icons';
import type { ClinicalOrder } from '../clinical-order.models';
import { ConsultationFinishFlow } from './consultation-finish.flow';
import { ConsultationPage } from './consultation-page';
import { ConsultationSessionStore } from './consultation-session.store';
import { ConsultationUi, revealsOnLeave } from './consultation-ui';
import { MESSAGES } from './model/consultation-form';
import { LAB_MESSAGES } from './model/lab-order';
import { aliasBadge } from './sections/lab-order-editor';
import {
  COMPLETE_NOTE,
  CONSULTATION_ID,
  LAB_CATALOG,
  createFakes,
  fakeProviders,
  order,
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

async function requestExam(fixture: ComponentFixture<unknown>): Promise<void> {
  const item = Array.from(document.querySelectorAll<HTMLElement>('label.ant-segmented-item'))
    .find((element) => element.textContent?.trim() === 'Demander un examen');
  if (!item) throw new Error('segment not found');
  item.click();
  await stable(fixture);
}

function search(): HTMLInputElement {
  const input = document.querySelector<HTMLInputElement>('input[role="combobox"]');
  if (!input) throw new Error('lab search not rendered');
  return input;
}

function typeQuery(fixture: ComponentFixture<unknown>, value: string): void {
  const input = search();
  input.focus();
  input.value = value;
  input.dispatchEvent(new Event('input'));
  fixture.detectChanges();
}

function press(fixture: ComponentFixture<unknown>, key: string): void {
  search().dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));
  fixture.detectChanges();
}

const clean = (element: Element | null | undefined): string => element?.textContent?.replace(/\s+/g, ' ').trim() ?? '';

/** Name shown on each suggestion row (short name, else official label; free-text row text). */
function options(): string[] {
  return Array.from(document.querySelectorAll('[data-testid="lab-option"] .lab__option-name')).map(clean);
}

/** One suggestion row, part by part: name | badge | family | code | action. */
function optionRow(index: number): string {
  const row = document.querySelectorAll('[data-testid="lab-option"]')[index];
  return ['.lab__option-name', '[data-testid="lab-alias"]', '.lab__option-family', '.lab__code', '.lab__option-action']
    .map((selector) => clean(row?.querySelector(selector))).join(' | ');
}

/** Names in « Analyses demandées ». */
function chips(): string[] {
  return Array.from(document.querySelectorAll('[data-testid="lab-item"] [data-testid="lab-item-name"]')).map(clean);
}

/** Codes in « Analyses demandées » (« Sans code officiel » for free text). */
function chipMeta(): string[] {
  return Array.from(document.querySelectorAll('[data-testid="lab-item"] [data-testid="lab-item-code"]')).map(clean);
}

function chip(index: number): HTMLElement {
  return document.querySelectorAll<HTMLElement>('[data-testid="lab-item"]')[index];
}

function problem(status: number, code: string, itemCodes: Readonly<Record<string, string>> = {}): HttpErrorResponse {
  return new HttpErrorResponse({
    status,
    error: { code, errorCode: code, itemIndexes: [], fieldErrors: Object.fromEntries(Object.keys(itemCodes).map((path) => [path, '…'])), fieldErrorCodes: itemCodes },
  });
}

const DEFINITION_V1 = { requestedExamination: null, requestedStudy: null, targetSpecialty: null };

function labV2Order(patch: Partial<ClinicalOrder> = {}, extra: { code: string; label: string } | null = null): ClinicalOrder {
  return order({
    clinicalOrderId: 'order-v2', schemaVersion: 2,
    definition: {
      ...DEFINITION_V1, schemaVersion: 2, urgent: true, clinicalInfo: 'À jeun.',
      items: [
        { position: 1, releaseId: 'release-1', releaseLabel: 'JORT 94-2025', code: 'BEB000070', labelFr: 'Hémogramme (NFS)', family: 'Hématologie', keyLetter: 'B', coefficient: '60' },
        { position: 2, freeText: 'Dosage du zinc' },
        ...(extra ? [{ position: 3, releaseId: 'release-1', code: extra.code, labelFr: extra.label, family: 'Biochimie', keyLetter: 'B', coefficient: '10' }] : []),
      ],
    },
    ...patch,
  });
}

describe('Consultation « Examens et orientation » — lab tests with codes (G-6 B4)', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    TestBed.resetTestingModule();
    document.body.innerHTML = '';
  });

  it('revalidates the list and loads « Mes analyses fréquentes » once when the consultation opens', async () => {
    const { fakes } = await render();
    expect(fakes.labCatalog.current).toHaveBeenCalledTimes(1);
    expect(fakes.labCatalog.current).toHaveBeenCalledWith('BIOLOGY', null);
    expect(fakes.labCatalog.myFrequent).toHaveBeenCalledTimes(1);
  });

  it('suggestions keyboard flow: type, ↓ ↑, Entrée picks, Échap closes then clears', async () => {
    const { fixture, session } = await render();
    await requestExam(fixture);

    typeQuery(fixture, 'nfs');
    expect(options()).toEqual(['Hémogramme (NFS)', 'Ajouter « nfs » en texte libre']);
    expect(search().getAttribute('aria-expanded')).toBe('true');
    expect(search().getAttribute('aria-activedescendant')).toBe(document.querySelector('[data-testid="lab-option"]')!.id);
    press(fixture, 'Enter');
    expect(chips()).toEqual(['Hémogramme (NFS)']);
    expect(chipMeta()).toEqual(['BEB000070']);
    expect(search().value).toBe('');
    expect(options()).toEqual([]);

    typeQuery(fixture, 'glyc');
    expect(options()).toEqual(['Glycémie à jeun', 'Glycémie post-prandiale', 'Ajouter « glyc » en texte libre']);
    press(fixture, 'ArrowDown');
    press(fixture, 'ArrowDown');
    press(fixture, 'ArrowDown');
    press(fixture, 'ArrowUp');
    expect(document.querySelector('[data-testid="lab-option"][aria-selected="true"]')?.textContent).toContain('Ajouter « glyc »');
    press(fixture, 'ArrowUp');
    expect(document.querySelector('[data-testid="lab-option"][aria-selected="true"]')?.textContent).toContain('Glycémie post-prandiale');
    press(fixture, 'Enter');
    expect(chips()).toEqual(['Hémogramme (NFS)', 'Glycémie post-prandiale']);

    typeQuery(fixture, 'tsh');
    expect(options()[0]).toContain('TSH (thyréostimuline)');
    press(fixture, 'Escape');
    expect(options()).toEqual([]);
    expect(search().getAttribute('aria-expanded')).toBe('false');
    expect(search().value).toBe('tsh');
    press(fixture, 'Escape');
    expect(search().value).toBe('');
    expect(session.orders()[0].form.lab?.items).toHaveLength(2);
  });

  it('mouse pick, same code twice ignored with a short message, chip removed', async () => {
    const { fixture } = await render();
    await requestExam(fixture);
    typeQuery(fixture, 'nfs');
    const first = document.querySelector<HTMLElement>('[data-testid="lab-option"]')!;
    first.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true }));
    first.click();
    fixture.detectChanges();
    expect(chips()).toEqual(['Hémogramme (NFS)']);

    typeQuery(fixture, 'NFS');
    press(fixture, 'Enter');
    expect(chips()).toEqual(['Hémogramme (NFS)']);
    expect(document.querySelector('[data-testid="lab-duplicate"]')?.textContent?.trim()).toBe(LAB_MESSAGES.duplicate);

    typeQuery(fixture, 'cr');
    expect(document.querySelector('[data-testid="lab-duplicate"]')).toBeNull();
    (document.querySelector('button[aria-label="Retirer Hémogramme (NFS)"]') as HTMLButtonElement).click();
    await stable(fixture);
    expect(chips()).toEqual([]);
  });

  it('free text « hors nomenclature », Urgent and clinical info are saved as a v2 order with codes', async () => {
    const { fixture, session, fakes } = await render();
    await requestExam(fixture);
    typeQuery(fixture, '  Dosage   du zinc ');
    expect(options()).toEqual(['Ajouter « Dosage du zinc » en texte libre']);
    press(fixture, 'Enter');
    typeQuery(fixture, 'nfs');
    press(fixture, 'Enter');
    expect(chips()).toEqual(['Dosage du zinc', 'Hémogramme (NFS)']);
    expect(chipMeta()).toEqual(['Sans code officiel', 'BEB000070']);

    const key = session.orders()[0].key;
    (document.querySelector(`#order-${key}-lab-urgent`) as HTMLElement).click();
    const info = document.querySelector<HTMLTextAreaElement>(`#order-${key}-lab-info`)!;
    info.value = 'À jeun depuis 12 h.';
    info.dispatchEvent(new Event('input'));
    await stable(fixture);
    await session.flushAll();

    expect(fakes.orders.create).toHaveBeenCalledTimes(1);
    expect(fakes.orders.create).toHaveBeenCalledWith(CONSULTATION_ID, 'LAB', {
      schemaVersion: 2,
      items: [{ freeText: 'Dosage du zinc' }, { releaseId: 'release-1', code: 'BEB000070' }],
      urgent: true,
      clinicalInfo: 'À jeun depuis 12 h.',
    }, expect.stringMatching(/^order-save:/));
  });

  it('« Mes analyses fréquentes » chips show when the field is empty and add the test', async () => {
    const { fixture, fakes } = await render({ frequent: ['BHB000310', 'BEB000070', 'NOT000000'] });
    await requestExam(fixture);
    const frequent = (): string[] => Array.from(document.querySelectorAll('[data-testid="lab-frequent"]')).map((element) => element.textContent?.trim() ?? '');
    expect(document.body.textContent).toContain('Mes analyses fréquentes');
    expect(frequent()).toEqual(['TSH (thyréostimuline)', 'Hémogramme (NFS)']);
    (document.querySelector('[data-testid="lab-frequent"]') as HTMLButtonElement).click();
    await stable(fixture);
    expect(chips()).toEqual(['TSH (thyréostimuline)']);
    expect(frequent()).toEqual(['Hémogramme (NFS)']);
    typeQuery(fixture, 'h');
    expect(frequent()).toEqual([]);
    expect(fakes.labCatalog.myFrequent).toHaveBeenCalledTimes(1);
  });

  it('409 CATALOG_CHANGED on save: reloads the list, keeps the selection, shows the banner, marks a removed test', async () => {
    const release2 = { ...LAB_CATALOG, releaseId: 'release-2', acts: LAB_CATALOG.acts.filter((act) => act.c !== 'BHB000310') };
    const { fixture, session, fakes } = await render({}, (value) => {
      value.orders.create.mockReturnValueOnce(throwError(() => problem(409, 'CATALOG_CHANGED')));
    });
    await requestExam(fixture);
    typeQuery(fixture, 'nfs');
    press(fixture, 'Enter');
    typeQuery(fixture, 'tsh');
    press(fixture, 'Enter');
    fakes.labCatalog.current.mockReturnValue(of({ modified: true, etag: 'W/"release-2"', payload: release2 }));

    await session.flushAll();
    await stable(fixture);
    expect(fakes.labCatalog.current).toHaveBeenLastCalledWith('BIOLOGY', 'W/"release-1"');
    expect(document.querySelector('[data-testid="lab-notice"]')?.textContent).toContain(LAB_MESSAGES.catalogChanged);
    expect(chips()).toEqual(['Hémogramme (NFS)', 'TSH (thyréostimuline)']);
    expect(chip(1).getAttribute('data-invalid')).toBe('true');
    expect(chip(1).textContent).toContain('Cette analyse n\'existe plus dans la nomenclature. Remplacez-la.');

    // Nothing is sent while the removed test is there; once replaced, the new list is used.
    await session.flushAll();
    expect(fakes.orders.create).toHaveBeenCalledTimes(1);
    (document.querySelector('button[aria-label="Retirer TSH (thyréostimuline)"]') as HTMLButtonElement).click();
    await stable(fixture);
    await session.flushAll();
    expect(fakes.orders.create).toHaveBeenCalledTimes(2);
    expect(fakes.orders.create.mock.calls[1][2]).toEqual({ schemaVersion: 2, items: [{ releaseId: 'release-2', code: 'BEB000070' }], urgent: false });
  });

  it('422 on a line (save) marks that chip « Remplacez-la »', async () => {
    const { fixture, session } = await render({}, (value) => {
      value.orders.create.mockReturnValueOnce(throwError(() => problem(422, 'LAB_CODE_UNKNOWN', { 'order.definition.items.1.code': 'LAB_CODE_UNKNOWN' })));
    });
    await requestExam(fixture);
    typeQuery(fixture, 'nfs');
    press(fixture, 'Enter');
    typeQuery(fixture, 'tsh');
    press(fixture, 'Enter');
    await session.flushAll();
    await stable(fixture);
    expect(chip(0).getAttribute('data-invalid')).toBeNull();
    expect(chip(1).getAttribute('data-invalid')).toBe('true');
    expect(chip(1).querySelector('[role="alert"]')?.textContent?.trim()).toBe(LAB_MESSAGES.removed);
  });

  it('422 at « Terminer » (finalize) marks the line; the finalize body has no catalogue field', async () => {
    const { fixture, flow, fakes } = await render(
      { record: record(COMPLETE_NOTE), orders: [labV2Order()] },
      (value) => value.orders.finalize.mockReturnValueOnce(throwError(() => problem(422, 'LAB_CODE_REMOVED', { 'order.definition.items.0.code': 'LAB_CODE_REMOVED' }))),
    );
    expect(chips()).toEqual(['Hémogramme (NFS)', 'Dosage du zinc']);
    await flow.confirmFinish();
    await stable(fixture);
    expect(fakes.orders.finalize).toHaveBeenCalledTimes(1);
    expect(chip(0).getAttribute('data-invalid')).toBe('true');
    expect(chip(0).textContent).toContain(LAB_MESSAGES.removed);
    expect(chip(1).getAttribute('data-invalid')).toBeNull();
    expect(flow.error()).toBe('Certains champs sont à corriger.');
    expect(fakes.consultations.finish).not.toHaveBeenCalled();
  });

  it('409 at « Terminer »: reloads the list, keeps the selection, saves it on the new list', async () => {
    const release2 = { ...LAB_CATALOG, releaseId: 'release-2' };
    const { fixture, flow, fakes, session } = await render(
      { record: record(COMPLETE_NOTE), orders: [labV2Order({ clinicalOrderVersion: 3 })] },
      (value) => value.orders.finalize.mockReturnValueOnce(throwError(() => problem(409, 'CATALOG_CHANGED'))),
    );
    fakes.labCatalog.current.mockReturnValue(of({ modified: true, etag: 'W/"release-2"', payload: release2 }));
    await flow.confirmFinish();
    await stable(fixture);
    expect(flow.error()).toBe(LAB_MESSAGES.catalogChanged);
    expect(document.querySelector('[data-testid="lab-notice"]')?.textContent).toContain(LAB_MESSAGES.catalogChanged);
    expect(chips()).toEqual(['Hémogramme (NFS)', 'Dosage du zinc']);
    await session.flushAll();
    expect(fakes.orders.update).toHaveBeenCalledTimes(1);
    expect(fakes.orders.update.mock.calls[0][2]).toEqual({
      schemaVersion: 2, items: [{ releaseId: 'release-2', code: 'BEB000070' }, { freeText: 'Dosage du zinc' }], urgent: true, clinicalInfo: 'À jeun.',
    });
  });

  it('an existing v1 LAB draft is still shown and edited as v1 (no conversion)', async () => {
    const { fixture, session, fakes } = await render({ orders: [order()] });
    const row = session.orders()[0];
    expect(row.form.lab).toBeNull();
    expect(document.querySelector('input[role="combobox"]')).toBeNull();
    const input = document.querySelector<HTMLInputElement>(`#order-${row.key}-target`)!;
    expect(input.value).toBe('NFS');
    input.value = 'NFS, CRP';
    input.dispatchEvent(new Event('input'));
    await stable(fixture);
    await session.flushAll();
    expect(fakes.orders.update).toHaveBeenCalledTimes(1);
    expect(fakes.orders.update.mock.calls[0][2]).toEqual({ requestedExamination: 'NFS, CRP', requestedStudy: null, targetSpecialty: null });
  });

  it('a new IMAGING or REFERRAL row stays a v1 text field', async () => {
    const { fixture, session } = await render();
    await requestExam(fixture);
    const key = session.orders()[0].key;
    session.updateOrder(key, { category: 'IMAGING' });
    await stable(fixture);
    expect(session.orders()[0].form.lab).toBeNull();
    expect(document.querySelector(`#order-${key}-target`)).toBeTruthy();
    expect(document.querySelector('input[role="combobox"]')).toBeNull();
    session.updateOrder(key, { category: 'LAB' });
    await stable(fixture);
    expect(document.querySelector('input[role="combobox"]')).toBeTruthy();
  });

  it('a validated v2 order is read-only and never flagged, even for a code gone from the list', async () => {
    const { session } = await render({ orders: [labV2Order({ status: 'FINALIZED' }, { code: 'BXX999999', label: 'Ancienne analyse' })] });
    expect(chips()).toEqual(['Hémogramme (NFS)', 'Dosage du zinc', 'Ancienne analyse']);
    expect(chipMeta()).toEqual(['BEB000070', 'Sans code officiel', 'BXX999999']);
    expect(document.querySelector('input[role="combobox"]')).toBeNull();
    expect(document.querySelectorAll('.lab__item-remove')).toHaveLength(0);
    expect(document.querySelector('[data-testid="lab-clear"]')).toBeNull();
    expect(Object.keys(session.clientErrors()).filter((key) => key.startsWith('order:'))).toEqual([]);
    expect(document.body.textContent).toContain('Validée');
  });

  it('without a published list, the doctor can still add a free-text test', async () => {
    const { fixture } = await render({ labCatalog: 'unavailable' });
    await requestExam(fixture);
    expect(document.body.textContent).toContain('La liste des analyses n’est pas disponible pour le moment.');
    typeQuery(fixture, 'nfs');
    expect(options()).toEqual(['Ajouter « nfs » en texte libre']);
    press(fixture, 'Enter');
    expect(chipMeta()).toEqual(['Sans code officiel']);
  });

  it('keeps the search text and the order out of URLs, logs and browser storage', async () => {
    const spies = (['log', 'info', 'warn', 'error', 'debug'] as const).map((name) => vi.spyOn(console, name));
    const { fixture, fakes, session } = await render();
    await requestExam(fixture);
    typeQuery(fixture, 'glycemie secrete');
    typeQuery(fixture, 'Dosage du zinc');
    press(fixture, 'Enter');
    await session.flushAll();
    for (const spy of spies) {
      for (const call of spy.mock.calls) expect(JSON.stringify(call)).not.toMatch(/glycemie secrete|Dosage du zinc/);
    }
    for (const call of fakes.labCatalog.current.mock.calls) {
      expect(call[0]).toBe('BIOLOGY');
      expect(JSON.stringify(call)).not.toMatch(/glycemie|zinc/i);
    }
    const stored = JSON.stringify({ ...localStorage }) + JSON.stringify({ ...sessionStorage });
    expect(stored).not.toMatch(/glycemie|Dosage du zinc|BEB000070/);
    expect(search().getAttribute('autocomplete')).toBe('off');
  });
  // ------------------------------------------------------------------ B4c layout

  const NFS_OFFICIAL = 'Hémogramme ou NFS (Numération et Formule Sanguine) : numération des hématies, des leucocytes et des plaquettes';
  const FROTTIS_OFFICIAL = 'Examen d’un frottis de sang à la recherche de cellules anormales (blastes, schizocytes). Non cumulable avec la NFS';
  const LONG_CHAPTER = 'Actes de prélèvement des produits biologiques aux fins d’analyses médicales humaines';
  const SHORT_CATALOG = {
    ...LAB_CATALOG,
    acts: [
      { c: 'BEB000070', l: NFS_OFFICIAL, s: 'Hémogramme (NFS)', h: 'Hématologie', f: 'Biologie médicale', k: 'B', p: 60 },
      { c: 'BEB000071', l: FROTTIS_OFFICIAL, h: 'Hématologie', f: 'Biologie médicale', k: 'B', p: 30 },
      { c: 'BKA000010', l: 'Prélèvement de sang veineux (un prélèvement)', h: LONG_CHAPTER, f: 'Biologie médicale', k: 'B', p: 5 },
      ...LAB_CATALOG.acts.filter((act) => act.c !== 'BEB000070'),
    ],
    aliases: [{ a: 'nfs', c: 'BEB000070' }],
  };

  it('B4c suggestion row: name, family under, code and « Ajouter » on the right', async () => {
    const { fixture } = await render({ labCatalog: SHORT_CATALOG });
    await requestExam(fixture);
    typeQuery(fixture, 'nfs');

    expect(optionRow(0)).toBe('Hémogramme (NFS) |  | Hématologie | BEB000070 | Ajouter');
    expect(optionRow(1)).toBe(`${FROTTIS_OFFICIAL} |  | Hématologie | BEB000071 | Ajouter`);
    expect(optionRow(2)).toBe('Ajouter « nfs » en texte libre |  | Sans code officiel |  | ');
    const rows = document.querySelectorAll<HTMLElement>('[data-testid="lab-option"]');
    expect(rows[0].classList).toContain('lab__option--active');
    expect(rows[1].classList).not.toContain('lab__option--active');
    // The short name is one line; the official label is clamped to 2 lines with the full text on hover.
    const shortName = rows[0].querySelector('.lab__option-name')!;
    expect(shortName.classList).not.toContain('lab__clamp');
    expect(shortName.getAttribute('title')).toBe(NFS_OFFICIAL);
    const official = rows[1].querySelector('.lab__option-name')!;
    expect(official.classList).toContain('lab__clamp');
    expect(official.getAttribute('title')).toBe(FROTTIS_OFFICIAL);
    // « NFS » is already in the name: no badge (B4c §9 badge rule).
    expect(rows[0].querySelector('oc-badge')).toBeNull();

    press(fixture, 'ArrowDown');
    expect(rows[1].classList).toContain('lab__option--active');
    press(fixture, 'ArrowUp');
    press(fixture, 'Enter');
    typeQuery(fixture, 'nfs');
    expect(optionRow(0)).toBe('Hémogramme (NFS) |  | Hématologie | BEB000070 | Déjà ajoutée');
    expect(document.querySelector('[data-testid="lab-option"]')!.getAttribute('aria-disabled')).toBe('true');
    press(fixture, 'Enter');
    expect(chips()).toEqual(['Hémogramme (NFS)']);
    expect(document.querySelector('[data-testid="lab-duplicate"]')?.textContent?.trim()).toBe(LAB_MESSAGES.duplicate);
  });

  it('B4c follow-up: suggestions and « Analyses demandées » show the chapter, never the family', async () => {
    const { fixture } = await render({ labCatalog: SHORT_CATALOG });
    await requestExam(fixture);
    typeQuery(fixture, 'nfs');
    expect(optionRow(0)).toBe('Hémogramme (NFS) |  | Hématologie | BEB000070 | Ajouter');
    expect(document.querySelector('.lab__options')?.textContent).not.toContain('Biologie médicale');
    press(fixture, 'Enter');
    typeQuery(fixture, 'veineux');
    expect(optionRow(0)).toBe(`Prélèvement de sang veineux (un prélèvement) |  | ${LONG_CHAPTER} | BKA000010 | Ajouter`);
    press(fixture, 'Enter');
    await stable(fixture);

    const pills = Array.from(document.querySelectorAll('[data-testid="lab-item-family"]'));
    expect(pills.map(clean)).toEqual(['Hématologie', LONG_CHAPTER]);
    // Same neutral pill; a long chapter ends with « … » and shows in full on hover.
    expect(pills.every((pill) => pill.getAttribute('tone') === 'neutral')).toBe(true);
    expect(pills[1].getAttribute('title')).toBe(LONG_CHAPTER);
    expect(pills[1].querySelector('.lab__family-text')).not.toBeNull();
    expect(document.querySelector('.lab__items')?.textContent).not.toContain('Biologie médicale');
  });

  it('B4c follow-up: no chapter in the list (older server) → the family; a saved test takes the chapter from the list', async () => {
    const { fixture } = await render();
    await requestExam(fixture);
    typeQuery(fixture, 'glyc');
    expect(optionRow(0)).toBe('Glycémie à jeun |  | Biochimie | BBB010010 | Ajouter');
    TestBed.resetTestingModule();
    document.body.innerHTML = '';

    // The saved copy says « Hématologie » (its family); the device list gives the chapter.
    const chaptered = { ...SHORT_CATALOG, acts: SHORT_CATALOG.acts.map((act) => (act.c === 'BEB000070' ? { ...act, h: 'Cytologie sanguine' } : act)) };
    await render({ labCatalog: chaptered, orders: [labV2Order()] });
    expect(Array.from(document.querySelectorAll('[data-testid="lab-item-family"]')).map(clean)).toEqual(['Cytologie sanguine', 'Texte libre']);
  });

  it('B4c at most 8 suggestions, then the free-text row', async () => {
    const many = { ...LAB_CATALOG, acts: Array.from({ length: 12 }, (_, index) => ({ c: `BBB0100${String(index).padStart(2, '0')}`, l: `Dosage numéro ${index}`, f: 'Biochimie', k: 'B', p: 10 })) };
    const { fixture } = await render({ labCatalog: many });
    await requestExam(fixture);
    typeQuery(fixture, 'dosage');
    expect(options()).toHaveLength(9);
    expect(options()[8]).toBe('Ajouter « dosage » en texte libre');
  });

  it('B4c hint above the field, « ↑ ↓ Entrée » inside it, frequent tests by short name', async () => {
    const { fixture } = await render({ labCatalog: SHORT_CATALOG, frequent: ['BEB000070'] });
    await requestExam(fixture);
    const hint = document.querySelector('[data-testid="lab-hint"]')!;
    expect(clean(hint)).toBe('Tapez quelques lettres, choisissez avec ↑ ↓ et Entrée.');
    expect(hint.compareDocumentPosition(search()) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(search().getAttribute('aria-describedby')).toBe(hint.id);
    const keys = document.querySelector('[data-testid="lab-keys"]')!;
    expect(clean(keys)).toBe('↑ ↓ Entrée');
    expect(keys.getAttribute('aria-hidden')).toBe('true');
    expect(keys.parentElement).toBe(search().parentElement);

    expect(document.body.textContent).toContain('Mes analyses fréquentes');
    const frequent = document.querySelector('[data-testid="lab-frequent"]')!;
    expect(clean(frequent)).toBe('Hémogramme (NFS)');
    expect(frequent.getAttribute('title')).toBe(NFS_OFFICIAL);
    expect(document.body.textContent).not.toContain('Bilans en un clic');
    expect(document.body.textContent).not.toContain('Renouveler');
  });

  it('B4c « Analyses demandées (n) »: empty dashed state, one row per test, « Tout retirer » after a confirmation', async () => {
    const { fixture, session } = await render({ labCatalog: SHORT_CATALOG });
    await requestExam(fixture);
    const title = (): string => clean(document.querySelector('[data-testid="lab-list-title"]'));
    expect(title()).toBe('Analyses demandées (0)');
    expect(clean(document.querySelector('[data-testid="lab-empty"]'))).toBe('Aucune analyse pour l’instant. Tapez un nom.');
    expect(document.querySelector('[data-testid="lab-clear"]')).toBeNull();
    // The list sits under the search field.
    expect(search().compareDocumentPosition(document.querySelector('[data-testid="lab-empty"]')!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();

    typeQuery(fixture, 'nfs');
    press(fixture, 'Enter');
    typeQuery(fixture, 'frottis');
    press(fixture, 'Enter');
    typeQuery(fixture, 'Dosage du zinc');
    press(fixture, 'Enter');
    await stable(fixture);
    expect(title()).toBe('Analyses demandées (3)');
    expect(document.querySelector('[data-testid="lab-empty"]')).toBeNull();
    const rows = Array.from(document.querySelectorAll('[data-testid="lab-item"]')).map((row) => [
      clean(row.querySelector('[data-testid="lab-item-family"]')),
      clean(row.querySelector('[data-testid="lab-item-name"]')),
      clean(row.querySelector('[data-testid="lab-item-code"]')),
      row.querySelector('button')?.getAttribute('aria-label'),
    ]);
    expect(rows).toEqual([
      ['Hématologie', 'Hémogramme (NFS)', 'BEB000070', 'Retirer Hémogramme (NFS)'],
      ['Hématologie', FROTTIS_OFFICIAL, 'BEB000071', `Retirer ${FROTTIS_OFFICIAL}`],
      ['Texte libre', 'Dosage du zinc', 'Sans code officiel', 'Retirer Dosage du zinc'],
    ]);
    const names = document.querySelectorAll('[data-testid="lab-item-name"]');
    expect(names[0].getAttribute('title')).toBe(NFS_OFFICIAL);
    expect(names[1].classList).toContain('lab__clamp');

    const ui = fixture.debugElement.injector.get(ConsultationUi);
    (document.querySelector('[data-testid="lab-clear"]') as HTMLButtonElement).click();
    await stable(fixture);
    expect(ui.confirmRequest()?.title).toBe('Retirer toutes les analyses ?');
    ui.answerConfirm(false);
    await stable(fixture);
    expect(chips()).toHaveLength(3);
    (document.querySelector('[data-testid="lab-clear"]') as HTMLButtonElement).click();
    await stable(fixture);
    ui.answerConfirm(true);
    await stable(fixture);
    expect(chips()).toEqual([]);
    expect(title()).toBe('Analyses demandées (0)');
    expect(session.orders()[0].form.lab?.items).toEqual([]);
  });

  it('B4c « Renseignements cliniques pour le laboratoire » and « Urgent » sit under the list', async () => {
    const { fixture, session } = await render();
    await requestExam(fixture);
    const key = session.orders()[0].key;
    const info = document.querySelector<HTMLTextAreaElement>(`#order-${key}-lab-info`)!;
    expect(clean(document.querySelector(`label[for="order-${key}-lab-info"]`))).toBe('Renseignements cliniques pour le laboratoire');
    expect(info.getAttribute('placeholder')).toBe('Ex. : à jeun depuis 12 h, sous anticoagulant…');
    const list = document.querySelector('[data-testid="lab-list-title"]')!;
    const urgent = document.querySelector(`#order-${key}-lab-urgent`)!;
    expect(list.compareDocumentPosition(info) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(list.compareDocumentPosition(urgent) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('B4c error timing: an empty request shows nothing on leave or on a type switch; « Terminer » shows it', async () => {
    const { fixture, session } = await render({ record: record(COMPLETE_NOTE) });
    await requestExam(fixture);
    const ui = fixture.debugElement.injector.get(ConsultationUi);
    const key = session.orders()[0].key;
    const errors = (): string[] => Array.from(document.querySelectorAll('[data-section="examens"] .c-field__error')).map(clean);

    ui.leaveSection('examens');
    await stable(fixture);
    expect(errors()).toEqual([]);

    session.updateOrder(key, { category: 'IMAGING' });
    await stable(fixture);
    ui.leaveSection('examens');
    await stable(fixture);
    expect(errors()).toEqual([]);
    expect(document.body.textContent).not.toContain(MESSAGES.orderTarget);

    // « Terminer » shows it.
    const finish = Array.from(document.querySelectorAll<HTMLButtonElement>('button')).find((button) => clean(button) === 'Terminer la consultation')!;
    finish.click();
    await stable(fixture);
    expect(errors()).toEqual([MESSAGES.orderTarget]);

    // Once shown, the field re-checks live (page rule): a too-short text replaces the message at once.
    const target = document.querySelector<HTMLInputElement>(`#order-${key}-target`)!;
    target.value = 'x';
    target.dispatchEvent(new Event('input'));
    await stable(fixture);
    expect(errors()).toEqual([MESSAGES.orderTargetShort]);
  });

  it('B4c error timing: other order rules keep the leave rule', async () => {
    const { fixture, session } = await render();
    await requestExam(fixture);
    const ui = fixture.debugElement.injector.get(ConsultationUi);
    const key = session.orders()[0].key;
    session.updateOrder(key, { category: 'REFERRAL' });
    await stable(fixture);
    const target = document.querySelector<HTMLInputElement>(`#order-${key}-target`)!;
    target.value = 'x';
    target.dispatchEvent(new Event('input'));
    await stable(fixture);
    expect(Array.from(document.querySelectorAll('[data-section="examens"] .c-field__error')).map(clean)).toEqual([]);
    ui.leaveSection('examens');
    await stable(fixture);
    expect(Array.from(document.querySelectorAll('[data-section="examens"] .c-field__error')).map(clean)).toEqual([MESSAGES.orderTargetShort]);
  });

  it('B4c revealsOnLeave: only an empty exam request waits for « Terminer »', () => {
    expect(revealsOnLeave('order:r1.target', MESSAGES.orderTarget)).toBe(false);
    expect(revealsOnLeave('order:r1.items', LAB_MESSAGES.itemsRequired)).toBe(false);
    expect(revealsOnLeave('order:r1.target', MESSAGES.orderTargetShort)).toBe(true);
    expect(revealsOnLeave('order:r1.clinicalInfo', LAB_MESSAGES.clinicalInfoLong)).toBe(true);
    expect(revealsOnLeave('clinicalRecord.chiefComplaint', MESSAGES.chiefComplaintRequired)).toBe(true);
  });

  // §9 — display fixes after the CTO's manual test (2026-11-20).
  const LONG_NAME = `Recherche et dosage ${'des anticorps anti-nucléaires par immunofluorescence indirecte '.repeat(6)}`.trim().slice(0, 370);
  const DISPLAY_CATALOG = {
    ...LAB_CATALOG,
    acts: [
      ...SHORT_CATALOG.acts,
      { c: 'BEB000200', l: 'Temps de Quick (TP)', h: 'Hémostase', f: 'Biologie médicale', k: 'B', p: 20 },
      { c: 'BIB000900', l: LONG_NAME, h: 'Immunologie', f: 'Biologie médicale', k: 'B', p: 90 },
    ],
    aliases: [
      { a: 'nfs', c: 'BEB000070' },
      { a: 'tsh', c: 'BHB000310' },
      { a: 'hba1c', c: 'BBB010150' },
      { a: 'gaj', c: 'BBB010010' },
      { a: 'taux de prothrombine', c: 'BEB000200' },
      { a: 'anticorpsantinucleaires', c: 'BIB000900' },
    ],
  };

  /** The badge (or '') on the first suggestion after typing `query`. */
  function firstBadge(fixture: ComponentFixture<unknown>, query: string): string {
    typeQuery(fixture, query);
    return clean(document.querySelector('[data-testid="lab-option"]')?.querySelector('[data-testid="lab-alias"]'));
  }

  it('§9 badge rule: only a short single word that the name does not already show', async () => {
    const { fixture } = await render({ labCatalog: DISPLAY_CATALOG });
    await requestExam(fixture);
    expect(firstBadge(fixture, 'tsh')).toBe('');
    expect(firstBadge(fixture, 'nfs')).toBe('');
    expect(firstBadge(fixture, 'taux de pro')).toBe('');
    expect(options()[0]).toBe('Temps de Quick (TP)');
    expect(firstBadge(fixture, 'hba1c')).toBe('');
    expect(firstBadge(fixture, 'gaj')).toBe('GAJ');
    expect(options()[0]).toBe('Glycémie à jeun');
    expect(firstBadge(fixture, 'anticorpsantinu')).toBe('');
  });

  it('§9 aliasBadge: length, spaces, already in the name, accents and case', () => {
    expect(aliasBadge('tsh', 'TSH (thyréostimuline)')).toBeNull();
    expect(aliasBadge('nfs', 'Hémogramme (NFS)')).toBeNull();
    expect(aliasBadge('taux de prothrombine', 'Temps de Quick (TP)')).toBeNull();
    expect(aliasBadge('hba1c', 'Hémoglobine glyquée (HbA1c)')).toBeNull();
    expect(aliasBadge('gaj', 'Glycémie à jeun')).toBe('GAJ');
    expect(aliasBadge('t4l', 'Thyroxine libre')).toBe('T4L');
    expect(aliasBadge('ferritin', 'Dosage du fer')).toBe('FERRITIN');
    expect(aliasBadge('ferritine', 'Dosage du fer')).toBeNull();
    expect(aliasBadge('glycemie', 'Glycémie à jeun')).toBeNull();
    expect(aliasBadge(null, 'Glycémie à jeun')).toBeNull();
    expect(aliasBadge('', 'Glycémie à jeun')).toBeNull();
  });

  it('§9 a 370-character name with a long abbreviation wraps by words, never letter by letter', async () => {
    expect(LONG_NAME).toHaveLength(370);
    const { fixture } = await render({ labCatalog: DISPLAY_CATALOG });
    await requestExam(fixture);
    typeQuery(fixture, 'anticorpsantinu');
    const row = document.querySelector<HTMLElement>('[data-testid="lab-option"]')!;
    const name = row.querySelector<HTMLElement>('.lab__option-name')!;
    expect(clean(name)).toBe(LONG_NAME);
    // No badge (more than 8 characters), so nothing competes with the name on its line.
    expect(row.querySelector('[data-testid="lab-alias"]')).toBeNull();
    // Name, badge slot and chapter share one text block; code and action sit beside it.
    expect(name.parentElement?.classList).toContain('lab__option-text');
    expect(row.querySelector('.lab__option-text .lab__option-family')).not.toBeNull();
    expect(Array.from(row.children).map((child) => child.className.split(' ')[0])).toEqual(['lab__option-main', 'lab__code', 'lab__option-action']);
    // Breaks between words: the « anywhere » rule (which let the column shrink to one letter) is gone.
    const style = getComputedStyle(name);
    expect(style.overflowWrap).toBe('break-word');
    expect(style.wordBreak).toBe('normal');
    // The text column keeps a readable minimum width (12rem ≈ 192 px, never 0).
    const css = Array.from(document.querySelectorAll('style')).map((element) => element.textContent ?? '').join('\n');
    expect(css).toMatch(/\.lab__option\[[^\]]+\]\s*\{[^}]*grid-template-columns:\s*minmax\(min\(12rem, 100%\), 1fr\) auto auto/);
    expect(css).not.toMatch(/\.lab__option-name[^{]*\{[^}]*overflow-wrap:\s*anywhere/);
  });

  it('§9 ↓ / ↑ keep the highlighted row in view (block « nearest »); a new search starts at the top', async () => {
    const { fixture } = await render({ labCatalog: DISPLAY_CATALOG });
    await requestExam(fixture);
    const scroll = vi.spyOn(HTMLElement.prototype, 'scrollIntoView');
    typeQuery(fixture, 'gly');
    await stable(fixture);
    const list = document.querySelector<HTMLElement>('.lab__options')!;
    expect(list.scrollTop).toBe(0);
    const rows = document.querySelectorAll<HTMLElement>('[data-testid="lab-option"]');

    press(fixture, 'ArrowDown');
    await stable(fixture);
    expect(scroll).toHaveBeenLastCalledWith({ block: 'nearest' });
    expect(scroll.mock.contexts.at(-1)).toBe(rows[1]);

    press(fixture, 'ArrowUp');
    await stable(fixture);
    expect(scroll).toHaveBeenLastCalledWith({ block: 'nearest' });
    expect(scroll.mock.contexts.at(-1)).toBe(rows[0]);
    expect(scroll.mock.calls.every(([options]) => (options as ScrollIntoViewOptions).block === 'nearest')).toBe(true);
  });

  it('§9 the field keeps room for « ↑ ↓ Entrée »: placeholder and text are never covered', async () => {
    vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
      if (this.matches('[data-testid="lab-keys"]')) return new DOMRect(410, 10, 82, 20);
      if (this.matches('input[role="combobox"]')) return new DOMRect(0, 0, 504, 40);
      return new DOMRect(0, 0, 0, 0);
    });
    const { fixture } = await render({ labCatalog: DISPLAY_CATALOG });
    await requestExam(fixture);
    await stable(fixture);
    // Hint from 410 px to the field's right edge (504 px) = 94 px, + 8 px gap.
    expect(search().style.paddingRight).toBe('102px');
    expect(search().getAttribute('placeholder')).toBe('Rechercher : NFS, glycémie, TSH…');
  });

  it('§9 without a measured hint (server, tests) the field still keeps a right padding', async () => {
    const { fixture } = await render({ labCatalog: DISPLAY_CATALOG });
    await requestExam(fixture);
    expect(search().style.paddingRight).toBe('');
    expect(getComputedStyle(search()).paddingRight).toBe('7.5rem');
  });
});
