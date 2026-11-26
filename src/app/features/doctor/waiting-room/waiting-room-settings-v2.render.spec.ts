import { HttpErrorResponse } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { en_GB, provideNzI18n } from 'ng-zorro-antd/i18n';
import { provideNzIcons } from 'ng-zorro-antd/icon';
import { NEVER, of, throwError } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { OMNICARE_ICONS } from '../../../app.icons';
import { WAITING_ROOM_API } from './waiting-room-api.token';
import { WaitingRoomSettingsV2 } from './waiting-room-settings-v2';

describe('WaitingRoomSettingsV2 (Paramètres V2)', () => {
  let api: { getSettings: ReturnType<typeof vi.fn>; saveSettings: ReturnType<typeof vi.fn> };

  beforeEach(() => {
    api = {
      getSettings: vi.fn(() => of({ queueOrder: 'APPOINTMENT_TIME', waitWarningMinutes: 15, waitAlertMinutes: 30 })),
      saveSettings: vi.fn(() => of(undefined)),
    };
    TestBed.configureTestingModule({
      imports: [WaitingRoomSettingsV2],
      providers: [provideNzI18n(en_GB), provideNzIcons(OMNICARE_ICONS), { provide: WAITING_ROOM_API, useValue: api }],
    });
  });

  afterEach(() => TestBed.resetTestingModule());

  async function render() {
    const fixture = TestBed.createComponent(WaitingRoomSettingsV2);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    return fixture;
  }
  const textOf = (el: Element): string => (el.textContent ?? '').replace(/\s+/g, ' ').trim();

  it('uses the settings cards and rows, with a French help line under each setting', async () => {
    const fixture = await render();
    const el = fixture.nativeElement as HTMLElement;

    expect([...el.querySelectorAll('app-settings-card h3')].map(textOf)).toEqual(['Ordre de la file', 'Seuils d’attente']);
    expect(el.querySelectorAll('app-setting-row')).toHaveLength(3);
    expect([...el.querySelectorAll('app-setting-row .sr__help')].map(textOf).every((help) => help.length > 20)).toBe(true);
    expect((el.querySelector('#wrs-warning') as HTMLInputElement).value).toBe('15');
    expect((el.querySelector('#wrs-alert') as HTMLInputElement).value).toBe('30');
    expect((el.querySelector('input[value="APPOINTMENT_TIME"]') as HTMLInputElement).checked).toBe(true);
    expect(el.querySelector('oc-card')).toBeNull();
  });

  it('saves the same payload as the previous screen', async () => {
    const fixture = await render();
    const el = fixture.nativeElement as HTMLElement;
    const warning = el.querySelector('#wrs-warning') as HTMLInputElement;
    warning.value = '20';
    warning.dispatchEvent(new Event('input'));
    (el.querySelector('input[value="ARRIVAL"]') as HTMLInputElement).click();
    fixture.detectChanges();

    el.querySelector('form')!.dispatchEvent(new Event('submit'));
    await fixture.whenStable();
    fixture.detectChanges();

    expect(api.saveSettings).toHaveBeenCalledWith({ queueOrder: 'ARRIVAL', waitWarningMinutes: 20, waitAlertMinutes: 30 });
    expect(textOf(el)).toContain('Paramètres enregistrés.');
  });

  it('shows the threshold error under the field and blocks saving', async () => {
    const fixture = await render();
    const el = fixture.nativeElement as HTMLElement;
    const alert = el.querySelector('#wrs-alert') as HTMLInputElement;
    alert.value = '10';
    alert.dispatchEvent(new Event('input'));
    fixture.detectChanges();

    expect(textOf(el)).toContain('doit être supérieur au seuil');
    el.querySelector('form')!.dispatchEvent(new Event('submit'));
    await fixture.whenStable();
    expect(api.saveSettings).not.toHaveBeenCalled();
  });

  it('shows a loading state, then a load error with « Réessayer »', async () => {
    api.getSettings.mockReturnValueOnce(NEVER);
    let fixture = TestBed.createComponent(WaitingRoomSettingsV2);
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('[role="status"][aria-busy="true"]')).toBeTruthy();
    fixture.destroy();

    api.getSettings.mockReturnValueOnce(throwError(() => new HttpErrorResponse({ status: 500 })));
    fixture = await render();
    const el = fixture.nativeElement as HTMLElement;
    expect(el.querySelector('[role="alert"]')).toBeTruthy();
    const retry = [...el.querySelectorAll('oc-button')].find((button) => textOf(button) === 'Réessayer')!;
    (retry.querySelector('button') as HTMLButtonElement).click();
    await fixture.whenStable();
    fixture.detectChanges();
    expect(api.getSettings).toHaveBeenCalledTimes(3);
    expect(el.querySelector('#wrs-warning')).toBeTruthy();
  });
});
