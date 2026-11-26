import { TestBed } from '@angular/core/testing';
import { en_GB, provideNzI18n } from 'ng-zorro-antd/i18n';
import { provideNzIcons } from 'ng-zorro-antd/icon';
import { of, throwError } from 'rxjs';
import { HttpErrorResponse } from '@angular/common/http';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { OMNICARE_ICONS } from '../../../app.icons';
import { WAITING_ROOM_API } from './waiting-room-api.token';
import { WaitingRoomSettingsSection } from './waiting-room-settings-section';

describe('WaitingRoomSettingsSection', () => {
  let api: { getSettings: ReturnType<typeof vi.fn>; saveSettings: ReturnType<typeof vi.fn> };

  beforeEach(() => {
    api = {
      getSettings: vi.fn(() => of({ queueOrder: 'APPOINTMENT_TIME', waitWarningMinutes: 15, waitAlertMinutes: 30 })),
      saveSettings: vi.fn(() => of(undefined)),
    };
    TestBed.configureTestingModule({
      imports: [WaitingRoomSettingsSection],
      providers: [provideNzI18n(en_GB), provideNzIcons(OMNICARE_ICONS), { provide: WAITING_ROOM_API, useValue: api }],
    });
  });

  afterEach(() => TestBed.resetTestingModule());

  async function render() {
    const fixture = TestBed.createComponent(WaitingRoomSettingsSection);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    return fixture;
  }

  it('loads the settings and offers the two queue orders and the two thresholds', async () => {
    const fixture = await render();
    const text = (fixture.nativeElement.textContent as string).replace(/\s+/g, ' ');

    expect(text).toContain('Ordre des rendez-vous');
    expect(text).toContain('Premier arrivé, premier servi');
    expect((fixture.nativeElement.querySelector('#wrs-warning') as HTMLInputElement).value).toBe('15');
    expect((fixture.nativeElement.querySelector('#wrs-alert') as HTMLInputElement).value).toBe('30');
    expect((fixture.nativeElement.querySelector('input[value="APPOINTMENT_TIME"]') as HTMLInputElement).checked).toBe(true);
  });

  it('uses the Horaires pattern: two cards, no extra « Salle d’attente » heading, the save button in the first card toolbar', async () => {
    const fixture = await render();
    const el = fixture.nativeElement as HTMLElement;

    const titles = [...el.querySelectorAll('oc-card')].map((card) => (card.querySelector('h2, h3, .oc-card__title')?.textContent ?? '').trim());
    expect(titles).toEqual(['Ordre de la file', 'Seuils d’attente']);
    expect(el.querySelector('h1, #wrs-title')).toBeNull();
    expect([...el.querySelectorAll('h2')].some((h) => (h.textContent ?? '').includes('Salle d’attente'))).toBe(false);
    const toolbar = el.querySelector('oc-card .wrs__toolbar');
    expect(toolbar?.textContent).toContain('Enregistrer');
    expect(el.querySelectorAll('oc-card')[0].contains(toolbar)).toBe(true);
  });

  it('shows the « min » suffix and the two hints', async () => {
    const fixture = await render();
    const text = (fixture.nativeElement.textContent as string).replace(/\s+/g, ' ');

    expect(fixture.nativeElement.querySelectorAll('.wrs__suffix')).toHaveLength(2);
    expect([...fixture.nativeElement.querySelectorAll('.wrs__suffix')].every((s: HTMLElement) => s.textContent?.trim() === 'min')).toBe(true);
    expect(text).toContain('Entre 5 et 120 minutes');
    expect(text).toContain('Supérieur au premier seuil, 240 minutes maximum');
  });

  it('saves the chosen order and thresholds with PUT /settings', async () => {
    const fixture = await render();
    const arrival = fixture.nativeElement.querySelector('input[value="ARRIVAL"]') as HTMLInputElement;
    arrival.click();
    const warning = fixture.nativeElement.querySelector('#wrs-warning') as HTMLInputElement;
    warning.value = '10';
    warning.dispatchEvent(new Event('input'));
    const alert = fixture.nativeElement.querySelector('#wrs-alert') as HTMLInputElement;
    alert.value = '25';
    alert.dispatchEvent(new Event('input'));
    fixture.detectChanges();

    (fixture.nativeElement.querySelector('form') as HTMLFormElement).dispatchEvent(new Event('submit'));
    await fixture.whenStable();
    fixture.detectChanges();

    expect(api.saveSettings).toHaveBeenCalledWith({ queueOrder: 'ARRIVAL', waitWarningMinutes: 10, waitAlertMinutes: 25 });
    expect(fixture.nativeElement.querySelector('.wrs__toast-region [class="wrs__toast"], .wrs__toast')?.textContent).toContain('Paramètres enregistrés.');
  });

  it.each([
    ['4', '30', 'entre 5 et 120'],
    ['121', '200', 'entre 5 et 120'],
    ['10', '241', 'dépasser 240'],
    ['30', '30', 'doit être supérieur'],
  ])('refuses warning %s / alert %s (contract v1.1 limits) without calling the API', async (warningValue, alertValue, message) => {
    const fixture = await render();
    for (const [selector, value] of [['#wrs-warning', warningValue], ['#wrs-alert', alertValue]] as const) {
      const input = fixture.nativeElement.querySelector(selector) as HTMLInputElement;
      input.value = value;
      input.dispatchEvent(new Event('input'));
    }
    fixture.detectChanges();

    expect(fixture.nativeElement.textContent as string).toContain(message);
    (fixture.nativeElement.querySelector('form') as HTMLFormElement).dispatchEvent(new Event('submit'));
    await fixture.whenStable();
    expect(api.saveSettings).not.toHaveBeenCalled();
  });

  it('accepts the limits 5 / 6 and 120 / 240', async () => {
    const fixture = await render();
    for (const [warning, alert] of [['5', '6'], ['120', '240']] as const) {
      for (const [selector, value] of [['#wrs-warning', warning], ['#wrs-alert', alert]] as const) {
        const input = fixture.nativeElement.querySelector(selector) as HTMLInputElement;
        input.value = value;
        input.dispatchEvent(new Event('input'));
      }
      fixture.detectChanges();
      expect(fixture.nativeElement.querySelector('[role="alert"]')).toBeNull();
    }
  });

  it('shows the French message when the server answers 400 WAITING_ROOM_SETTINGS_INVALID', async () => {
    api.saveSettings.mockReturnValueOnce(throwError(() => new HttpErrorResponse({ status: 400, error: { errorCode: 'WAITING_ROOM_SETTINGS_INVALID' } })));
    const fixture = await render();

    (fixture.nativeElement.querySelector('form') as HTMLFormElement).dispatchEvent(new Event('submit'));
    await fixture.whenStable();
    fixture.detectChanges();

    expect(fixture.nativeElement.textContent as string).toContain('Seuils invalides');
  });

  it('refuses a « trop longue » threshold that is not above the « à surveiller » one, without calling the API', async () => {
    const fixture = await render();
    const warning = fixture.nativeElement.querySelector('#wrs-warning') as HTMLInputElement;
    warning.value = '40';
    warning.dispatchEvent(new Event('input'));
    fixture.detectChanges();

    expect((fixture.nativeElement.textContent as string)).toContain('doit être supérieur');
    (fixture.nativeElement.querySelector('form') as HTMLFormElement).dispatchEvent(new Event('submit'));
    await fixture.whenStable();
    expect(api.saveSettings).not.toHaveBeenCalled();
  });

  it('shows a French error and « Réessayer » when the settings cannot be read, and a 403 on save', async () => {
    api.getSettings.mockReturnValueOnce(throwError(() => new HttpErrorResponse({ status: 500 })));
    const failed = await render();
    expect((failed.nativeElement.textContent as string)).toContain('Réessayez');
    expect((failed.nativeElement.textContent as string)).toContain('Réessayer');
    failed.destroy();

    api.saveSettings.mockReturnValueOnce(throwError(() => new HttpErrorResponse({ status: 403 })));
    const fixture = await render();
    (fixture.nativeElement.querySelector('form') as HTMLFormElement).dispatchEvent(new Event('submit'));
    await fixture.whenStable();
    fixture.detectChanges();
    expect((fixture.nativeElement.textContent as string)).toContain('pas le droit');
  });
});
