import { registerLocaleData } from '@angular/common';
import fr from '@angular/common/locales/fr';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { LOCALE_ID } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { ActivatedRoute, Router } from '@angular/router';
import { NZ_I18N, fr_FR } from 'ng-zorro-antd/i18n';
import { provideNzIcons } from 'ng-zorro-antd/icon';
import { BehaviorSubject, of } from 'rxjs';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { OMNICARE_ICONS } from '../../../app.icons';
import { RUNTIME_CONFIG } from '../../../core/config/runtime-config';
import type { AvailabilityRuleDto } from '../appointment-api.models';
import { AppointmentApiService } from '../appointment-api.service';
import { BulkScheduleEditor } from './bulk-schedule-editor';
import { ScheduleWeekCard } from './schedule/schedule-week-card';
import { SettingsPage } from './settings-page';

registerLocaleData(fr);

const MONDAY: AvailabilityRuleDto = {
  id: 'monday',
  doctorId: 'doctor-1',
  dayOfWeek: 'MONDAY',
  active: true,
  startTime: '08:00:00',
  endTime: '18:00:00',
  pauseStart: null,
  pauseEnd: null,
  slotDurationMinutes: 30,
};
const TUESDAY: AvailabilityRuleDto = {
  id: 'tuesday',
  doctorId: 'doctor-1',
  dayOfWeek: 'TUESDAY',
  active: true,
  startTime: '09:00:00',
  endTime: '17:00:00',
  pauseStart: '12:00:00',
  pauseEnd: '13:00:00',
  slotDurationMinutes: 20,
};

interface CardInternals {
  form: { patchValue(value: Record<string, string | null>): void };
  applyEditor(): void;
}

function setup() {
  const saveRules = vi.fn((rules: readonly AvailabilityRuleDto[]) => of(rules));
  const navigate = vi.fn().mockResolvedValue(true);
  TestBed.configureTestingModule({
    providers: [
      provideHttpClient(),
      provideHttpClientTesting(),
      provideNzIcons(OMNICARE_ICONS),
      { provide: LOCALE_ID, useValue: 'fr' },
      { provide: NZ_I18N, useValue: fr_FR },
      { provide: RUNTIME_CONFIG, useValue: { apiBaseUrl: '/api/v1' } },
      { provide: AppointmentApiService, useValue: { listRules: () => of([MONDAY, TUESDAY]), saveRules } },
      { provide: ActivatedRoute, useValue: { queryParams: new BehaviorSubject({ tab: 'schedule' }).asObservable() } },
      { provide: Router, useValue: { navigate } },
    ],
  });
  const fixture: ComponentFixture<SettingsPage> = TestBed.createComponent(SettingsPage);
  fixture.detectChanges();
  const host = fixture.nativeElement as HTMLElement;
  const card = fixture.debugElement.query(By.directive(ScheduleWeekCard)).componentInstance as unknown as CardInternals;
  const row = (label: string) =>
    [...host.querySelectorAll<HTMLElement>('.wk__day')].find((el) => el.querySelector('.wk__name')?.textContent?.trim() === label)!;
  const click = (el: Element | null | undefined) => {
    (el as HTMLElement).click();
    fixture.detectChanges();
  };
  const button = (label: string) =>
    [...host.querySelectorAll('.settings-page__save-bar oc-button')].find((b) => b.textContent?.trim() === label);
  const save = () => {
    fixture.detectChanges();
    click(button('Enregistrer')?.querySelector('button'));
  };
  const sent = () => JSON.stringify(saveRules.mock.calls.at(-1)?.[0]);
  return { fixture, host, card, row, click, saveRules, navigate, sent, save, button, page: fixture.componentInstance };
}

describe('Horaires: « Semaine type » card', () => {
  afterEach(() => TestBed.resetTestingModule());

  it('renders the week summary, one row per day Monday first, track, bars, hatch and chips', () => {
    const { host, row } = setup();
    expect(host.querySelector('.wk__chip')?.textContent?.trim()).toBe('17 h par semaine · 41 créneaux');
    const names = [...host.querySelectorAll('.wk__name')].map((el) => el.textContent?.trim());
    expect(names).toEqual(['Lundi', 'Mardi', 'Mercredi', 'Jeudi', 'Vendredi', 'Samedi', 'Dimanche']);
    expect([...host.querySelectorAll('.wk__tick')].map((el) => el.textContent?.trim())).toEqual([
      '07:00', '09:00', '11:00', '13:00', '15:00', '17:00', '19:00',
    ]);
    expect(row('Lundi').querySelectorAll('.wk__bar')).toHaveLength(1);
    expect(row('Lundi').querySelector('.wk__summary')?.textContent?.trim()).toBe('10 h · 20 créneaux');
    expect(row('Mardi').querySelectorAll('.wk__bar')).toHaveLength(2);
    expect(row('Mardi').querySelector('.wk__pause')).not.toBeNull();
    expect(row('Mardi').querySelector('.wk__summary')?.textContent?.trim()).toBe('7 h · 21 créneaux');
    const chips = [...row('Mardi').querySelectorAll('.wk__period')].map((el) => el.textContent?.trim());
    expect(chips).toEqual(['09:00 – 12:00', '13:00 – 17:00', 'Pause 12:00 – 13:00']);
    expect(row('Lundi').querySelector('.wk__period--add')?.textContent).toContain('Ajouter une pause');
    expect(row('Mercredi').querySelector('.wk__track--closed .wk__closed-label')?.textContent).toContain('Fermé');
    expect(row('Mercredi').querySelector('.wk__summary')?.textContent?.trim()).toBe('Fermé');
    expect(row('Mercredi').querySelector('[role="switch"]')?.getAttribute('aria-checked')).toBe('false');
    expect(row('Lundi').querySelector('[role="switch"]')?.getAttribute('aria-checked')).toBe('true');
  });

  it('shows the accepted slot durations on each open day with the current one pressed', () => {
    const { row } = setup();
    const buttons = [...row('Mardi').querySelectorAll('oc-segmented-control button')];
    expect(buttons.map((b) => b.textContent?.trim())).toEqual(['15 min', '20 min', '30 min', '45 min', '60 min']);
    expect(buttons.map((b) => b.getAttribute('aria-pressed'))).toEqual(['false', 'true', 'false', 'false', 'false']);
    expect(row('Mercredi').querySelector('oc-segmented-control')).toBeNull();
  });

  it('keeps the closures in the calendar: a row and a link that opens it', () => {
    const { host, click, navigate } = setup();
    expect(host.textContent).toContain('Fermetures et congés');
    const link = [...host.querySelectorAll('oc-button')].find((b) => b.textContent?.includes('Gérer les fermetures dans le Calendrier'));
    click(link);
    expect(navigate).toHaveBeenCalledWith(['/doctor/calendar']);
    expect(host.textContent).toContain('Les rendez-vous existants restent inchangés.');
  });

  it('closing an open day asks the existing confirmation, then « Enregistrer » saves the list without that day', () => {
    const { row, click, page, saveRules, sent, save } = setup();
    click(row('Mardi').querySelector('[role="switch"]'));
    expect(page.deleteRuleConfirmOpen()).toBe(true);
    expect(saveRules).not.toHaveBeenCalled();
    page.confirmDeleteRule();
    expect(saveRules).not.toHaveBeenCalled(); // was: saved at once; now only on « Enregistrer »
    save();
    expect(sent()).toBe(JSON.stringify([MONDAY]));
  });

  it('opening a closed day opens the existing day dialog and saves nothing', () => {
    const { row, click, page, saveRules } = setup();
    click(row('Mercredi').querySelector('[role="switch"]'));
    expect(page.ruleDialogOpen()).toBe(true);
    expect(page.editingDay()).toBe('WEDNESDAY');
    expect(saveRules).not.toHaveBeenCalled();
  });

  it('changing the hours, then « Enregistrer », saves the exact rule the dialog would send', () => {
    const { row, click, card, saveRules, sent, host, save } = setup();
    click(row('Lundi').querySelector('.wk__period:not(.wk__period--add)'));
    expect(host.querySelector('.wk__editor')).not.toBeNull();
    card.form.patchValue({ startTime: '09:00', endTime: '13:00' });
    card.applyEditor();
    expect(saveRules).not.toHaveBeenCalled(); // was toHaveBeenCalledTimes(1): auto-save
    save();
    expect(saveRules).toHaveBeenCalledTimes(1);
    expect(sent()).toBe(
      JSON.stringify([
        { id: 'monday', dayOfWeek: 'MONDAY', startTime: '09:00', endTime: '13:00', pauseStart: null, pauseEnd: null, slotDurationMinutes: 30, active: true, doctorId: 'doctor-1' },
        TUESDAY,
      ]),
    );
  });

  it('adds the break with the same 13:00–14:00 default as the bulk editor, and removes it', () => {
    const { row, click, card, host, fixture, sent, saveRules, save } = setup();
    click(row('Lundi').querySelector('.wk__period--add'));
    card.applyEditor();
    save();
    expect(sent()).toBe(
      JSON.stringify([
        { id: 'monday', dayOfWeek: 'MONDAY', startTime: '08:00', endTime: '18:00', pauseStart: '13:00', pauseEnd: '14:00', slotDurationMinutes: 30, active: true, doctorId: 'doctor-1' },
        TUESDAY,
      ]),
    );
    fixture.detectChanges();
    click(row('Lundi').querySelector('.wk__period--pause'));
    const remove = [...host.querySelectorAll('.wk__editor oc-button')].find((b) => b.textContent?.includes('Retirer la pause'));
    click(remove);
    save();
    expect(saveRules).toHaveBeenCalledTimes(2);
    expect(sent()).toBe(
      JSON.stringify([
        { id: 'monday', dayOfWeek: 'MONDAY', startTime: '08:00', endTime: '18:00', pauseStart: null, pauseEnd: null, slotDurationMinutes: 30, active: true, doctorId: 'doctor-1' },
        TUESDAY,
      ]),
    );
  });

  it('refuses an invalid window with the existing French messages and saves nothing', () => {
    const { row, click, card, host, fixture, saveRules } = setup();
    click(row('Lundi').querySelector('.wk__period:not(.wk__period--add)'));
    card.form.patchValue({ startTime: '15:00', endTime: '10:00' });
    card.applyEditor();
    fixture.detectChanges();
    expect(saveRules).not.toHaveBeenCalled();
    expect(host.querySelector('.wk__error')?.textContent).toContain("L'heure de début doit précéder l'heure de fin.");
  });

  it('changing the slot duration saves the day with the new duration only', () => {
    const { row, click, sent, save } = setup();
    const thirty = [...row('Mardi').querySelectorAll('oc-segmented-control button')][2];
    click(thirty);
    save();
    expect(sent()).toBe(
      JSON.stringify([
        MONDAY,
        { id: 'tuesday', dayOfWeek: 'TUESDAY', startTime: '09:00', endTime: '17:00', pauseStart: '12:00', pauseEnd: '13:00', slotDurationMinutes: 30, active: true, doctorId: 'doctor-1' },
      ]),
    );
  });

  it('« Copier le lundi sur les jours ouvrés » only opens the existing copy form, prefilled', () => {
    const { host, click, page, saveRules, fixture, save } = setup();
    const button = [...host.querySelectorAll('oc-button')].find((b) => b.textContent?.includes('Copier le lundi sur les jours ouvrés'));
    click(button);
    expect(saveRules).not.toHaveBeenCalled(); // copying only fills the existing form
    expect(page.bulkEditorOpen()).toBe(true);
    expect(page.bulkEditorMode()).toBe('copy');
    expect(page.copySourceRule()).toEqual(MONDAY);
    expect(page.bulkEditorDays()).toEqual(['TUESDAY', 'WEDNESDAY', 'THURSDAY', 'FRIDAY']);

    fixture.detectChanges();
    const editor = fixture.debugElement.query(By.directive(BulkScheduleEditor)).componentInstance as BulkScheduleEditor;
    expect(editor.selectedDays()).toEqual(['TUESDAY', 'WEDNESDAY', 'THURSDAY', 'FRIDAY']);
    editor.submit();
    expect(saveRules).not.toHaveBeenCalled(); // was: saved at once
    save();

    const day = (name: string, extra: Record<string, string>) => ({
      dayOfWeek: name,
      active: true,
      startTime: '08:00',
      endTime: '18:00',
      pauseStart: null,
      pauseEnd: null,
      slotDurationMinutes: 30,
      ...extra,
    });
    expect(saveRules).toHaveBeenCalledTimes(1);
    expect(JSON.stringify(saveRules.mock.calls[0][0])).toBe(
      JSON.stringify([
        MONDAY,
        day('TUESDAY', { id: 'tuesday', doctorId: 'doctor-1' }),
        day('WEDNESDAY', {}),
        day('THURSDAY', {}),
        day('FRIDAY', {}),
      ]),
    );
  });

  it('« Copier vers… » of a day uses the existing copy flow', () => {
    const { page } = setup();
    page.openCopyRule(MONDAY);
    expect(page.bulkEditorMode()).toBe('copy');
  });

  it('keeps edits local: « Enregistrer » is disabled until a change, « Annuler les modifications » restores', () => {
    const { row, click, button, saveRules, page } = setup();
    const saveBtn = () => button('Enregistrer')!.querySelector('button') as HTMLButtonElement;
    expect(saveBtn().disabled).toBe(true);
    const thirty = [...row('Mardi').querySelectorAll('oc-segmented-control button')][2];
    click(thirty);
    expect(saveRules).not.toHaveBeenCalled();
    expect(page.scheduleDirty()).toBe(true);
    expect(saveBtn().disabled).toBe(false);
    expect(row('Mardi').querySelector('oc-segmented-control button[aria-pressed="true"]')?.textContent?.trim()).toBe('30 min');
    click(button('Annuler les modifications')?.querySelector('button'));
    expect(page.scheduleDirty()).toBe(false);
    expect(row('Mardi').querySelector('oc-segmented-control button[aria-pressed="true"]')?.textContent?.trim()).toBe('20 min');
    expect(saveRules).not.toHaveBeenCalled();
  });

  it('shows the application note under the buttons and a success toast after saving', () => {
    const { host, row, click, save, fixture } = setup();
    expect(host.querySelector('.settings-page__save-note')?.textContent?.replace(/\s+/g, ' ').trim()).toBe(
      "S'applique aux nouveaux créneaux dès l'enregistrement. Les rendez-vous déjà pris ne changent pas.",
    );
    click([...row('Mardi').querySelectorAll('oc-segmented-control button')][2]);
    save();
    fixture.detectChanges();
    expect(host.querySelector('app-secretary-toast .toast')?.textContent?.trim()).toBe('Horaires enregistrés.');
  });

  it('asks « Quitter sans enregistrer ? » when leaving with unsaved changes, and not otherwise', () => {
    const { row, click, page } = setup();
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false);
    expect(page.canDeactivate()).toBe(true);
    expect(confirm).not.toHaveBeenCalled();
    click([...row('Mardi').querySelectorAll('oc-segmented-control button')][2]);
    expect(page.canDeactivate()).toBe(false);
    expect(confirm).toHaveBeenCalledWith('Quitter sans enregistrer ?');
    confirm.mockReturnValue(true);
    expect(page.canDeactivate()).toBe(true);
    page.onTabChange('profile');
    expect(page.activeTab()).toBe('profile');
    confirm.mockRestore();
  });

  it('refuses to switch section when the doctor declines the confirmation', () => {
    const { row, click, page } = setup();
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false);
    click([...row('Mardi').querySelectorAll('oc-segmented-control button')][2]);
    page.onTabChange('profile');
    expect(page.activeTab()).toBe('schedule');
    confirm.mockRestore();
  });
});
