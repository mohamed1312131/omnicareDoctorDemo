import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { provideNzIcons } from 'ng-zorro-antd/icon';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { OMNICARE_ICONS } from '../../../app.icons';
import { authInterceptor } from '../../../core/auth/auth.interceptor';
import { AuthTokenStore } from '../../../core/auth/auth-token.store';
import { RUNTIME_CONFIG } from '../../../core/config/runtime-config';
import { MeProfessionalProfileResponse } from './professional-profile-api.models';
import { ProfessionalProfileSection } from './professional-profile-section';

const PROFILE_URL = '/api/v1/me/professional-profile';

const PROFILE: MeProfessionalProfileResponse = {
  userId: 'doctor-1',
  firstName: 'Amina',
  lastName: 'Ben Salah',
  displayName: 'Dr Amina Ben Salah',
  photoUrl: null,
  professionalLicenseNumber: 'LIC-2020-001',
  specialty: 'Medecine generale',
  governorate: 'Tunis',
  affiliatedClinicId: null,
  affiliatedClinicName: null,
  alsoIndependent: true,
  verifiedAt: '2026-01-10T09:00:00Z',
  mfaMethod: 'NONE',
  consultationPriceTnd: 60,
  experienceYears: 12,
  practiceLatitude: null,
  practiceLongitude: null,
  practiceCity: null,
  acceptingNewPatients: true,
  subSpecialties: null,
  languages: ['Francais'],
  areasOfCare: null,
  expertise: null,
  visitReasons: null,
  patientAgeGroups: null,
  consultationTypes: null,
  biography: 'Generaliste a Tunis.',
  updatedAt: '2026-09-24T01:35:00Z',
  revision: 7,
} as MeProfessionalProfileResponse;

describe('ProfessionalProfileSection render (cards and rows)', () => {
  let fixture: ComponentFixture<ProfessionalProfileSection>;
  let http: HttpTestingController;
  let host: HTMLElement;

  beforeEach(() => {
    TestBed.configureTestingModule({
      imports: [ProfessionalProfileSection],
      providers: [
        provideNzIcons(OMNICARE_ICONS),
        provideHttpClient(withInterceptors([authInterceptor])),
        provideHttpClientTesting(),
        provideRouter([]),
        { provide: RUNTIME_CONFIG, useValue: { apiBaseUrl: '/api/v1' } },
      ],
    });
    TestBed.inject(AuthTokenStore).setSession({
      accessToken: 'doctor-access-token',
      tokenType: 'Bearer',
      expiresAt: '2026-09-24T12:10:00Z',
      refreshToken: 'doctor-refresh-token',
      refreshExpiresAt: '2026-09-25T00:00:00Z',
      user: { id: 'doctor-1', role: 'DOCTOR', mustChangePassword: false },
    });
    http = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(ProfessionalProfileSection);
    host = fixture.nativeElement as HTMLElement;
    fixture.detectChanges();
  });

  afterEach(() => http.verify());

  function flush(): void {
    http.expectOne((r) => r.url === PROFILE_URL).flush(PROFILE);
    fixture.detectChanges();
    http.expectOne('/api/v1/me/professional-profile/education').flush([]);
    http.expectOne('/api/v1/me/professional-profile/certifications').flush([]);
    fixture.detectChanges();
  }

  it('shows the loading skeleton before the profile arrives', () => {
    expect(host.querySelector('[aria-label="Chargement du profil professionnel"]')).not.toBeNull();
    flush();
  });

  it('reaches every control through its row label', () => {
    flush();
    for (const [id, label] of [
      ['pp-specialty', 'Spécialité'],
      ['pp-price', 'Tarif de consultation'],
      ['pp-experience', 'Années d’expérience'],
      ['pp-biography', 'Présentation professionnelle'],
      ['pp-list-languages', 'Langues'],
      ['pp-list-types', 'Modalités de consultation'],
    ]) {
      expect(host.querySelector(`label[for="${id}"]`)?.textContent?.trim()).toBe(label);
      expect(host.querySelector(`#${id}`)).not.toBeNull();
    }
    expect(host.textContent).toContain('Nouveaux patients acceptés');
    expect(host.querySelector('oc-switch [role="switch"]')).not.toBeNull();
    expect(host.textContent).toContain('TND');
    expect(host.querySelectorAll('button[type="submit"]')).toHaveLength(1);
    expect(host.textContent).toContain('Enregistrer le profil');
  });

  it('has no duplicated heading, preview, gauge or save bar', () => {
    flush();
    expect(host.querySelector('h2')).toBeNull();
    expect(host.textContent).not.toContain('Afficher mon tarif');
    expect(host.querySelector('.save-bar')).toBeNull();
  });

  it('renders field errors in red under the field', () => {
    flush();
    fixture.componentInstance.updateScalar('consultationPriceTnd', 'abc');
    fixture.componentInstance.save();
    fixture.detectChanges();
    const error = host.querySelector('#pp-price-error');
    expect(error?.getAttribute('role')).toBe('alert');
    expect(error?.textContent?.trim().length).toBeGreaterThan(0);
  });

  it('shows the load error state with a retry button', () => {
    http
      .expectOne((r) => r.url === PROFILE_URL)
      .flush({ message: 'Not Found' }, { status: 404, statusText: 'Not Found' });
    fixture.detectChanges();
    expect(host.textContent).toContain('Profil indisponible');
    expect(host.textContent).toContain('Réessayer');
  });
});
