import { ComponentFixture, TestBed } from '@angular/core/testing';
import { MoreOutline } from '@ant-design/icons-angular/icons';
import { provideNzIcons } from 'ng-zorro-antd/icon';
import { Observable, Subject, of, throwError } from 'rxjs';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { AuthService } from '../../../core/auth/auth.service';
import {
  AccountDeviceResponse,
  AccountSecuritySummaryResponse,
  ChangePasswordRequest,
} from './account-security-api.models';
import { AccountSecurityApiService } from './account-security-api.service';
import { AccountSecuritySection } from './account-security-section';

const SUMMARY: AccountSecuritySummaryResponse = {
  accountType: 'DOCTOR',
  email: 'doctor@omnicare.tn',
  emailVerified: true,
  phone: '+21620123456',
  phoneVerified: false,
  hasPassword: true,
  mustChangePassword: false,
  mfaMethod: 'NONE',
};

const CURRENT_DEVICE: AccountDeviceResponse = {
  deviceId: 'current-device-secret-id',
  label: 'OmniCare dashboard',
  platform: 'WEB',
  current: true,
  lastSeenAt: '2026-10-06T11:00:00Z',
  activeSessionCount: 1,
  revokedAt: null,
};

const OTHER_DEVICE: AccountDeviceResponse = {
  deviceId: 'other-device-secret-id',
  label: 'Téléphone professionnel',
  platform: 'ANDROID',
  current: false,
  lastSeenAt: '2026-10-05T09:30:00Z',
  activeSessionCount: 1,
  revokedAt: null,
};

interface AccountApiStub {
  getSummary: ReturnType<typeof vi.fn<() => Observable<AccountSecuritySummaryResponse>>>;
  getDevices: ReturnType<typeof vi.fn<() => Observable<readonly AccountDeviceResponse[]>>>;
  changePassword: ReturnType<typeof vi.fn<(request: ChangePasswordRequest) => Observable<void>>>;
  logoutDevice: ReturnType<typeof vi.fn<(deviceId: string) => Observable<void>>>;
}

interface AuthStub {
  logoutAll: ReturnType<typeof vi.fn<() => Observable<void>>>;
}

describe('AccountSecuritySection render', () => {
  beforeEach(() => TestBed.resetTestingModule());

  const titles = (el: HTMLElement): string[] =>
    Array.from(el.querySelectorAll('h3')).map((h) => h.textContent?.trim() ?? '');

  it('renders three cards with labelled rows and no old duplicated headings', () => {
    const { fixture } = createComponent({
      getDevices: vi.fn(() => of([CURRENT_DEVICE, OTHER_DEVICE])),
    });
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    expect(titles(el)).toEqual(['Compte', 'Connexion', 'Appareils connectés']);
    const text = el.textContent as string;
    for (const label of [
      'Type de compte',
      'Email',
      'Téléphone',
      'Mot de passe',
      'Authentification à deux facteurs',
      'Modifier le mot de passe',
      'Déconnexion globale',
    ]) {
      expect(text).toContain(label);
    }
    expect(text).not.toContain('Compte & sécurité');
    expect(text).not.toContain('Appareils et sessions');
    expect(el.querySelector('oc-switch')).toBeNull();
  });

  it('keeps the password form reachable by label inside a wide row', () => {
    const { component, fixture } = createComponent();
    fixture.detectChanges();
    component.openPasswordForm();
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    expect(el.querySelector('.sr--wide #account-current-password')).not.toBeNull();
    expect(el.textContent).toContain('Enregistrer le mot de passe');
    expect(el.textContent).toContain('Annuler');
    expect(el.querySelector('label[for="account-new-password"]')).not.toBeNull();
  });

  it('puts logout actions in more menus, none for the current device, and opens the same dialogs', () => {
    const { component, fixture } = createComponent({
      getDevices: vi.fn(() => of([CURRENT_DEVICE, OTHER_DEVICE])),
    });
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    expect(el.querySelectorAll('.account-security__device app-settings-more-menu').length).toBe(1);
    expect(el.querySelector('.account-security__device oc-button')).toBeNull();
    expect(el.querySelector('[aria-label="Plus d’actions pour les appareils"]')).not.toBeNull();
    expect(el.textContent).not.toContain('Tout déconnecter');

    const menus = fixture.debugElement.queryAll(
      (d) => d.name === 'app-settings-more-menu',
    );
    menus[0].triggerEventHandler('chosen', 'logout-all');
    expect(component.logoutAllConfirmOpen()).toBe(true);
    menus[1].triggerEventHandler('chosen', 'logout');
    expect(component.deviceBeingRevoked()).toEqual(OTHER_DEVICE);
  });

  it('keeps loading, error and empty states without the old title', () => {
    const loading = createComponent({
      getSummary: vi.fn(() => new Subject<AccountSecuritySummaryResponse>()),
      getDevices: vi.fn(() => new Subject<readonly AccountDeviceResponse[]>()),
    });
    loading.fixture.detectChanges();
    const el = loading.fixture.nativeElement as HTMLElement;
    expect(el.querySelectorAll('oc-skeleton').length).toBeGreaterThan(0);
    expect(el.textContent).not.toContain('Compte & sécurité');

    TestBed.resetTestingModule();
    const failed = createComponent({
      getSummary: vi.fn(() => throwError(() => new Error('x'))),
    });
    failed.fixture.detectChanges();
    const fe = failed.fixture.nativeElement as HTMLElement;
    expect(fe.textContent).toContain('Impossible de charger les informations du compte.');
    expect(fe.textContent).toContain('Réessayer');
    expect(fe.textContent).not.toContain('Compte & sécurité');
    expect(fe.textContent).toContain('Aucun appareil actif');
  });
});

function createComponent(overrides: Partial<AccountApiStub> = {}): {
  component: AccountSecuritySection;
  fixture: ComponentFixture<AccountSecuritySection>;
  api: AccountApiStub;
  auth: AuthStub;
} {
  const api: AccountApiStub = {
    getSummary: vi.fn(() => of(SUMMARY)),
    getDevices: vi.fn(() => of([])),
    changePassword: vi.fn(() => of(undefined)),
    logoutDevice: vi.fn(() => of(undefined)),
    ...overrides,
  };
  const auth: AuthStub = { logoutAll: vi.fn(() => of(undefined)) };
  TestBed.configureTestingModule({
    imports: [AccountSecuritySection],
    providers: [
      provideNzIcons([MoreOutline]),
      { provide: AccountSecurityApiService, useValue: api },
      { provide: AuthService, useValue: auth },
    ],
  });
  const fixture = TestBed.createComponent(AccountSecuritySection);
  return { component: fixture.componentInstance, fixture, api, auth };
}
