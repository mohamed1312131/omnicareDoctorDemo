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
import { ProfessionalQualificationsSection } from './professional-qualifications-section';

describe('ProfessionalQualificationsSection render (cards)', () => {
  let fixture: ComponentFixture<ProfessionalQualificationsSection>;
  let http: HttpTestingController;
  let host: HTMLElement;

  beforeEach(() => {
    TestBed.configureTestingModule({
      imports: [ProfessionalQualificationsSection],
      providers: [
        provideNzIcons(OMNICARE_ICONS),
        provideHttpClient(withInterceptors([authInterceptor])),
        provideHttpClientTesting(),
        provideRouter([]),
        { provide: RUNTIME_CONFIG, useValue: { apiBaseUrl: '/api/v1' } },
      ],
    });
    TestBed.inject(AuthTokenStore).setSession({
      accessToken: 'a',
      tokenType: 'Bearer',
      expiresAt: '2026-09-24T12:10:00Z',
      refreshToken: 'r',
      refreshExpiresAt: '2026-09-25T00:00:00Z',
      user: { id: 'doctor-1', role: 'DOCTOR', mustChangePassword: false },
    });
    http = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(ProfessionalQualificationsSection);
    host = fixture.nativeElement as HTMLElement;
    fixture.detectChanges();
  });

  afterEach(() => http.verify());

  function flush(education: unknown[], certifications: unknown[]): void {
    http.expectOne('/api/v1/me/professional-profile/education').flush(education);
    http.expectOne('/api/v1/me/professional-profile/certifications').flush(certifications);
    fixture.detectChanges();
  }

  it('shows skeletons while loading', () => {
    expect(host.querySelector('[aria-label="Chargement des formations"]')).not.toBeNull();
    flush([], []);
  });

  it('renders two cards with header add actions and empty states', () => {
    flush([], []);
    expect([...host.querySelectorAll('.sc__title')].map((t) => t.textContent?.trim())).toEqual([
      'Formation',
      'Certifications',
    ]);
    expect(host.querySelector('.sc__actions')?.textContent).toContain('Ajouter une formation');
    expect(host.textContent).toContain('Aucune formation renseignée');
    expect(host.textContent).toContain('Aucune certification renseignée');
  });

  it('puts Modifier and a red Supprimer in the more menu of each item', () => {
    flush(
      [
        {
          id: 'e1',
          qualification: 'Doctorat en médecine',
          institution: 'Faculté de Tunis',
          fieldOfStudy: null,
          completionYear: 2018,
          displayOrder: 1,
          revision: 1,
        },
      ],
      [],
    );
    expect(host.textContent).toContain('Doctorat en médecine');
    expect(host.textContent).toContain('Faculté de Tunis');
    expect(host.textContent).toContain('Obtenu en 2018');
    expect(host.querySelectorAll('app-settings-more-menu')).toHaveLength(1);
    host.querySelector<HTMLButtonElement>('app-settings-more-menu button')!.click();
    fixture.detectChanges();
    const items = [...document.querySelectorAll<HTMLElement>('.smm__item')];
    expect(items.map((i) => i.textContent?.trim())).toEqual(['Modifier', 'Supprimer']);
    expect(items[1].classList.contains('smm__item--destructive')).toBe(true);
    items[1].click();
    fixture.detectChanges();
    expect(fixture.componentInstance.deleteTarget()).not.toBeNull();
  });

  it('keeps the inline error and retry button', () => {
    http
      .expectOne('/api/v1/me/professional-profile/education')
      .flush({}, { status: 500, statusText: 'Server Error' });
    http.expectOne('/api/v1/me/professional-profile/certifications').flush([]);
    fixture.detectChanges();
    expect(host.textContent).toContain('Réessayer');
  });
});
