import { registerLocaleData } from '@angular/common';
import fr from '@angular/common/locales/fr';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { LOCALE_ID } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, Router } from '@angular/router';
import { NZ_I18N, fr_FR } from 'ng-zorro-antd/i18n';
import { provideNzIcons } from 'ng-zorro-antd/icon';
import { BehaviorSubject, of } from 'rxjs';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { OMNICARE_ICONS } from '../../../app.icons';
import { RUNTIME_CONFIG } from '../../../core/config/runtime-config';
import { AppointmentApiService } from '../appointment-api.service';
import { SETTINGS_V2 } from './settings-menu';
import { SettingsPage } from './settings-page';

registerLocaleData(fr);

function render(settingsV2: boolean, tab = 'notifications') {
  const query = new BehaviorSubject<Record<string, string>>({ tab });
  TestBed.configureTestingModule({
    providers: [
      provideHttpClient(),
      provideHttpClientTesting(),
      provideNzIcons(OMNICARE_ICONS),
      { provide: LOCALE_ID, useValue: 'fr' },
      { provide: NZ_I18N, useValue: fr_FR },
      { provide: RUNTIME_CONFIG, useValue: { apiBaseUrl: '/api/v1' } },
      { provide: AppointmentApiService, useValue: { listRules: () => of([]), saveRules: vi.fn() } },
      { provide: ActivatedRoute, useValue: { queryParams: query.asObservable() } },
      { provide: Router, useValue: { navigate: vi.fn().mockResolvedValue(true) } },
      { provide: SETTINGS_V2, useValue: settingsV2 },
    ],
  });
  const fixture = TestBed.createComponent(SettingsPage);
  fixture.detectChanges();
  return { fixture, host: fixture.nativeElement as HTMLElement };
}

describe('SettingsPage frame', () => {
  afterEach(() => TestBed.resetTestingModule());

  it('settingsV2 on: header, grouped menu, section header and the active entry', () => {
    const { host } = render(true);
    expect(host.querySelector('h1')?.textContent).toContain('Paramètres');
    expect(host.textContent).toContain('Votre profil, votre cabinet, votre équipe et votre compte.');
    const nav = host.querySelector('nav.settings-menu');
    expect(nav?.getAttribute('aria-label')).toBe('Sections des paramètres');
    expect([...host.querySelectorAll('.settings-menu__group')].map((g) => g.textContent?.trim())).toEqual([
      'Mon profil',
      'Mon cabinet',
      'Équipe',
      'Compte',
    ]);
    const current = host.querySelectorAll('[aria-current="page"]');
    expect(current).toHaveLength(1);
    expect(current[0].textContent).toContain('Notifications');
    expect(host.querySelector('.settings-section-header h2')?.textContent).toContain('Notifications');
    expect(host.querySelector('app-notification-settings-section')).not.toBeNull();
    expect(host.querySelector('.settings-section-header p')?.textContent).toBe(
      'Comment et quand OmniCare vous prévient.',
    );
  });

  it('settingsV2 on: every menu entry has its label, its oc-icon and a description line', () => {
    const { host } = render(true);
    const entries = [...host.querySelectorAll('.settings-menu__entry')].map((entry) => ({
      label: entry.textContent?.trim(),
      icon: entry.querySelector('svg')?.getAttribute('data-icon-name'),
      registered: entry.querySelector('svg')?.getAttribute('data-icon-fallback') === null,
    }));
    expect(entries).toEqual([
      { label: 'Profil public', icon: 'user', registered: true },
      { label: 'Modes de consultation', icon: 'tag', registered: true },
      { label: 'Cabinets', icon: 'location', registered: true },
      { label: 'Horaires et disponibilités', icon: 'clock', registered: true },
      { label: 'Salle d’attente', icon: 'chair', registered: true },
      { label: 'Modèles de documents', icon: 'file', registered: true },
      { label: 'Membres et accès', icon: 'staff', registered: true },
      { label: 'Notifications', icon: 'bell', registered: true },
      { label: 'Sécurité et sessions', icon: 'shield', registered: true },
    ]);
  });

  it('settingsV2 on: search ignores accents and shows « Aucun réglage trouvé »', () => {
    const { fixture, host } = render(true);
    const input = host.querySelector<HTMLInputElement>('.settings-menu__search')!;
    input.value = 'conge';
    input.dispatchEvent(new Event('input'));
    fixture.detectChanges();
    const labels = [...host.querySelectorAll('.settings-menu__entry')].map((e) => e.textContent?.trim());
    expect(labels).toEqual(['Horaires et disponibilités']);

    input.value = 'zzz';
    input.dispatchEvent(new Event('input'));
    fixture.detectChanges();
    expect(host.querySelector('.settings-menu__empty')?.textContent).toContain('Aucun réglage trouvé');
    expect(host.querySelectorAll('.settings-menu__entry')).toHaveLength(0);
  });

  it('settingsV2 on: the small-screen button names the current section and toggles the list', () => {
    const { fixture, host } = render(true, 'security');
    const toggle = host.querySelector<HTMLButtonElement>('.settings-menu__toggle')!;
    expect(toggle.textContent).toContain('Section : Sécurité et sessions');
    expect(toggle.getAttribute('aria-expanded')).toBe('false');
    toggle.click();
    fixture.detectChanges();
    expect(toggle.getAttribute('aria-expanded')).toBe('true');
  });

  it('settingsV2 off: the previous tab bar and no new frame', () => {
    const { host } = render(false);
    expect(host.querySelector('nav.settings-menu')).toBeNull();
    expect(host.querySelector('.settings-section-header')).toBeNull();
    expect(host.querySelector('oc-tabs')).not.toBeNull();
    expect(host.textContent).toContain('Gérez votre profil, vos lieux d\'exercice et vos préférences.');
    expect(host.querySelector('app-notification-settings-section')).not.toBeNull();
  });
});
