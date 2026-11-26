import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideNzIcons } from 'ng-zorro-antd/icon';
import { of } from 'rxjs';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { OMNICARE_ICONS } from '../../../app.icons';
import { AuthService } from '../../../core/auth/auth.service';
import { AccountSecurityApiService } from '../settings/account-security-api.service';
import { secretaryMe } from '../secretary/testing/secretary.fixtures';
import { SecretaryContextStore } from '../secretary/secretary-context.store';
import { ProfilePage } from './profile-page';

describe('ProfilePage (Mon profil)', () => {
  let fixture: ComponentFixture<ProfilePage>;
  let account: Record<string, ReturnType<typeof vi.fn>>;

  function mount(me: ReturnType<typeof secretaryMe> | null, options: { error?: string; fee?: number | null; prices?: boolean } = {}): void {
    account = {
      getSummary: vi.fn(() => of({ accountType: 'SECRETARY', email: 'amel.demo@example.test', emailVerified: true, phone: null, phoneVerified: false, hasPassword: true, mustChangePassword: false, mfaMethod: 'NONE' })),
      getDevices: vi.fn(() => of([])),
    };
    const meSignal = signal(me);
    TestBed.configureTestingModule({
      imports: [ProfilePage],
      providers: [
        provideNzIcons(OMNICARE_ICONS),
        { provide: AccountSecurityApiService, useValue: account },
        { provide: AuthService, useValue: { logoutAll: vi.fn() } },
        {
          provide: SecretaryContextStore,
          useValue: {
            me: meSignal,
            loading: signal(false),
            error: signal(options.error ?? null),
            load: vi.fn(),
            secretaryName: signal(me === null ? null : 'Amel Demo'),
            secretaryEmail: signal(me?.secretary.email ?? null),
            practices: signal(me?.practiceLocations ?? []),
            allPracticeLocations: signal(me?.allPracticeLocations ?? false),
            consultationFee: signal(options.prices ? (options.fee ?? null) : null),
          },
        },
      ],
    });
    fixture = TestBed.createComponent(ProfilePage);
    fixture.detectChanges();
  }

  afterEach(() => {
    fixture?.destroy();
    TestBed.resetTestingModule();
  });

  const text = (): string => (fixture.nativeElement.textContent as string).replace(/\s+/g, ' ');

  it('shows her identity, her doctor, her cabinets and her permissions in French (read-only)', () => {
    mount(secretaryMe({ permissions: ['VIEW_AGENDA', 'MANAGE_SCHEDULE', 'VIEW_PRICES'] }));

    expect(text()).toContain('Mon profil');
    expect(text()).toContain('Amel Demo');
    expect(text()).toContain('amel.demo@example.test');
    expect(text()).toContain('Dr Demo');
    expect(text()).toContain('Cabinet principal, Cabinet annexe');
    expect(text()).toContain('Voir l’agenda');
    expect(text()).toContain('Gérer les horaires et fermetures');
    expect(text()).toContain('Voir les tarifs');
    expect(text()).not.toContain('Créer des rendez-vous');
    expect(fixture.nativeElement.querySelector('app-profile-page input, .profile input')).toBeNull();
  });

  it('shows « Tous les cabinets » when she has them all', () => {
    mount(secretaryMe({ allPracticeLocations: true, practiceLocations: [] }));

    expect(text()).toContain('Tous les cabinets');
  });

  it('shows the consultation fee only with VIEW_PRICES', () => {
    mount(secretaryMe(), { fee: 60, prices: false });
    expect(text()).not.toContain('Tarif de consultation');
    fixture.destroy();
    TestBed.resetTestingModule();

    mount(secretaryMe({ permissions: ['VIEW_PRICES'] }), { fee: 60, prices: true });
    expect(text()).toContain('Tarif de consultation');
    expect(text()).toContain('60 TND');
  });

  it('keeps the account-security section (password, devices) below', () => {
    mount(secretaryMe());

    expect(fixture.nativeElement.querySelector('app-account-security-section')).not.toBeNull();
    expect(account['getDevices']).toHaveBeenCalled();
  });

  it('says why and offers a retry when her context cannot load', () => {
    mount(null, { error: 'Impossible de charger votre espace.' });

    expect(text()).toContain('Impossible de charger votre espace.');
    expect(text()).toContain('Réessayer');
  });
});
