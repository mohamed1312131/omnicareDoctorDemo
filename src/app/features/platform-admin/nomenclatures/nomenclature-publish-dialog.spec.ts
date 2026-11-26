import { ApplicationRef } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { provideNzIcons } from 'ng-zorro-antd/icon';
import { fr_FR, provideNzI18n } from 'ng-zorro-antd/i18n';

import { OMNICARE_ICONS } from '../../../app.icons';
import { NomenclatureRelease, PublishNomenclatureInput } from './nomenclature-api.models';
import { NomenclaturePublishDialog } from './nomenclature-publish-dialog';
import { draftRelease, release } from './nomenclature.testing';

describe('NomenclaturePublishDialog (G-6 A5)', () => {
  function open(options: { current?: NomenclatureRelease | null; releases?: readonly NomenclatureRelease[]; helpers?: string | null } = {}) {
    TestBed.configureTestingModule({
      imports: [NomenclaturePublishDialog],
      providers: [provideNoopAnimations(), provideNzIcons(OMNICARE_ICONS), provideNzI18n(fr_FR)],
    });
    const fixture = TestBed.createComponent(NomenclaturePublishDialog);
    const current = options.current === undefined ? release() : options.current;
    fixture.componentRef.setInput('draft', draftRelease());
    fixture.componentRef.setInput('current', current);
    fixture.componentRef.setInput('releases', options.releases ?? (current ? [current, draftRelease()] : [draftRelease()]));
    fixture.componentRef.setInput('today', '2026-11-20');
    fixture.componentRef.setInput('summary', '1 360 actes · 42 nouveaux · 15 modifiés · 3 supprimés');
    fixture.componentRef.setInput('helpers', options.helpers ?? null);
    fixture.componentInstance.open.set(true);
    fixture.detectChanges();
    const emitted: PublishNomenclatureInput[] = [];
    fixture.componentInstance.submitted.subscribe((value) => emitted.push(value));
    return { fixture, dialog: fixture.componentInstance, emitted };
  }

  const overlay = (testId: string): HTMLElement | null => document.querySelector(`[data-testid="${testId}"]`);

  afterEach(() => document.querySelectorAll('.cdk-overlay-container').forEach((node) => (node.innerHTML = '')));

  function fillValid(dialog: NomenclaturePublishDialog): void {
    dialog.effectiveFrom.setValue('2027-01-01');
    dialog.typedCount.setValue('1360');
  }

  it('B4c: no « vérifiés par » field when the file has no short name nor abbreviation', () => {
    const { fixture, dialog, emitted } = open();
    TestBed.inject(ApplicationRef).tick();
    fixture.detectChanges();
    expect(overlay('validated-by')).toBeNull();
    fillValid(dialog);
    dialog.validatedBy.setValue('Dr');
    dialog.submit();
    expect(emitted).toHaveLength(1);
    expect(emitted[0].helpersValidatedBy).toBeUndefined();
  });

  it('B4c: « Noms courts et abréviations vérifiés par : » is optional, 3–120 characters, sent trimmed', () => {
    const { fixture, dialog, emitted } = open({ helpers: '2 noms courts · 3 abréviations (à vérifier)' });
    TestBed.inject(ApplicationRef).tick();
    fixture.detectChanges();
    expect(overlay('validated-by')).not.toBeNull();
    expect(document.body.textContent).toContain('Noms courts et abréviations vérifiés par :');
    expect(document.body.textContent).toContain('2 noms courts · 3 abréviations (à vérifier). Facultatif');
    fillValid(dialog);

    dialog.validatedBy.setValue('Dr');
    dialog.validatedBy.markAsDirty();
    TestBed.inject(ApplicationRef).tick();
    expect(dialog.canSubmit()).toBe(false);
    expect(overlay('validated-by-error')?.textContent).toBe('Indiquez le nom du médecin (3 à 120 caractères), ou laissez le champ vide.');

    dialog.validatedBy.setValue('');
    dialog.submit();
    expect(emitted[0]).toEqual({ effectiveFrom: '2027-01-01', expectedVersion: 0, confirmItemCount: 1360 });

    dialog.validatedBy.setValue('  Dr Amel   Ben Salah ');
    dialog.submit();
    expect(emitted[1]).toEqual({ effectiveFrom: '2027-01-01', expectedVersion: 0, confirmItemCount: 1360, helpersValidatedBy: 'Dr Amel Ben Salah' });
  });

  it('titles the dialog with the version and the chosen date (§6.4 copy)', () => {
    const { fixture, dialog } = open();
    expect(dialog.title()).toBe('Publier la version JORT 12-2026');
    dialog.effectiveFrom.setValue('2027-01-01');
    fixture.detectChanges();
    // The modal lives in the overlay container, attached to the application, not to the fixture.
    TestBed.inject(ApplicationRef).tick();
    expect(dialog.title()).toBe('Publier la version JORT 12-2026 à partir du 01/01/2027');
    expect(overlay('publish-title')?.textContent).toBe('Publier la version JORT 12-2026 à partir du 01/01/2027');
    expect(overlay('publish-form')).not.toBeNull();
  });

  it('allows today to today + 2 years only, Africa/Tunis', () => {
    const { dialog } = open({ current: null });
    expect(dialog.maxDate()).toBe('2028-11-20');
    dialog.effectiveFrom.setValue('2026-11-19');
    expect(dialog.dateError()).toBe('La date d’effet ne peut pas être antérieure à aujourd’hui.');
    dialog.effectiveFrom.setValue('2028-11-21');
    expect(dialog.dateError()).toContain('ne peut pas dépasser le 20/11/2028');
    dialog.effectiveFrom.setValue('2026-11-20');
    expect(dialog.dateError()).toBeNull();
    dialog.effectiveFrom.setValue(null);
    expect(dialog.dateError()).toBe('Choisissez la date d’effet.');
  });

  it('requires the retyped act count before « Publier »', () => {
    const { fixture, dialog, emitted } = open({ current: null });
    dialog.effectiveFrom.setValue('2027-01-01');
    dialog.typedCount.setValue('1350');
    dialog.typedCount.markAsDirty();
    fixture.detectChanges();
    expect(dialog.canSubmit()).toBe(false);
    expect(overlay('count-error')?.textContent).toContain('ne correspond pas au fichier importé (1 360 actes)');
    expect((overlay('publish-submit')?.querySelector('button') as HTMLButtonElement).disabled).toBe(true);
    dialog.submit();
    expect(emitted).toEqual([]);

    dialog.typedCount.setValue('1 360');
    fixture.detectChanges();
    expect(dialog.canSubmit()).toBe(true);
    // Enter in a field submits the form: handled by the dialog, never a native submit.
    const enter = new Event('submit', { cancelable: true });
    overlay('publish-form')!.dispatchEvent(enter);
    expect(enter.defaultPrevented).toBe(true);
    expect(emitted).toEqual([{ effectiveFrom: '2027-01-01', expectedVersion: 0, confirmItemCount: 1360 }]);
  });

  it('explains a date already used by the version in force and points to « Remplacer »', () => {
    const { dialog } = open();
    dialog.effectiveFrom.setValue('2026-11-20');
    expect(dialog.dateError()).toContain('Cochez « Remplacer la version en vigueur »');
  });

  it('« Remplacer la version en vigueur » fixes the date to the replaced one and requires a reason', () => {
    const { fixture, dialog, emitted } = open();
    dialog.effectiveFrom.setValue('2027-01-01');
    dialog.replace.setValue(true);
    dialog.typedCount.setValue('1360');
    fixture.detectChanges();
    expect(dialog.effectiveFrom.value).toBe('2026-11-20');
    expect(dialog.effectiveFrom.disabled).toBe(true);
    expect(dialog.title()).toBe('Publier la version JORT 12-2026 à partir du 20/11/2026');
    expect(overlay('replace-date-note')?.textContent).toContain('même date');
    expect(dialog.reasonMessage()).toBe('Indiquez la raison.');
    dialog.reason.setValue('abc');
    expect(dialog.canSubmit()).toBe(false);

    dialog.reason.setValue('  Mauvais fichier publié  ');
    dialog.submit();
    expect(emitted).toEqual([{
      effectiveFrom: '2026-11-20', expectedVersion: 0, confirmItemCount: 1360,
      replacesReleaseId: 'rel-current', replaceReason: 'Mauvais fichier publié',
    }]);

    dialog.replace.setValue(false);
    expect(dialog.effectiveFrom.value).toBe('2027-01-01');
    expect(dialog.effectiveFrom.enabled).toBe(true);
  });

  it('drops the error outline on the date when « Remplacer » fixes the date', () => {
    const { fixture, dialog } = open();
    dialog.effectiveFrom.markAsTouched();
    dialog.effectiveFrom.setValue(null);
    fixture.detectChanges();
    TestBed.inject(ApplicationRef).tick();
    const picker = (): Element => document.querySelector('#publish-effective-from')!.closest('nz-date-picker')!;
    expect(picker().classList).toContain('ant-picker-status-error');

    dialog.replace.setValue(true);
    fixture.detectChanges();
    TestBed.inject(ApplicationRef).tick();
    expect(picker().classList).not.toContain('ant-picker-status-error');
  });

  it('offers no replacement when nothing is in force', () => {
    const { fixture } = open({ current: null });
    fixture.detectChanges();
    expect(overlay('replace-toggle')).toBeNull();
  });

  it('shows the server message given by the page', () => {
    const { fixture } = open();
    fixture.componentRef.setInput('error', 'Une autre publication vient d\'avoir lieu. Rechargez.');
    fixture.detectChanges();
    expect(overlay('publish-error')?.textContent).toBe('Une autre publication vient d\'avoir lieu. Rechargez.');
  });

  it('G-10 medicines: the dialog speaks of « présentations » and prescriptions, without the helpers field', () => {
    TestBed.configureTestingModule({
      imports: [NomenclaturePublishDialog],
      providers: [provideNoopAnimations(), provideNzIcons(OMNICARE_ICONS), provideNzI18n(fr_FR)],
    });
    const fixture = TestBed.createComponent(NomenclaturePublishDialog);
    const draft = draftRelease({ kind: 'MEDICATION_REGISTRY', label: 'DPM AMM 2026-01', itemCount: 6047 });
    fixture.componentRef.setInput('kind', 'MEDICATION_REGISTRY');
    fixture.componentRef.setInput('draft', draft);
    fixture.componentRef.setInput('current', null);
    fixture.componentRef.setInput('releases', [draft]);
    fixture.componentRef.setInput('today', '2026-11-20');
    fixture.componentInstance.open.set(true);
    fixture.detectChanges();
    const dialog = fixture.componentInstance;

    expect(overlay('publish-note')?.textContent).toBe(
      'À partir de cette date, les médecins prescriront dans cette liste. Les ordonnances déjà enregistrées gardent leur référence.');
    expect(document.querySelector('label[for="publish-confirm-count"]')?.textContent).toContain('Confirmez le nombre de présentations : tapez 6\u00a0047');
    expect(overlay('validated-by')).toBeNull();
    dialog.typedCount.setValue('6000');
    dialog.typedCount.markAsDirty();
    fixture.detectChanges();
    expect(overlay('count-error')?.textContent).toContain('ne correspond pas au fichier importé (6\u00a0047 présentations)');
  });
});
