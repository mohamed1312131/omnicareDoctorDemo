import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { provideRouter } from '@angular/router';
import { provideNzIcons } from 'ng-zorro-antd/icon';
import { describe, expect, it, vi } from 'vitest';

import { OMNICARE_ICONS } from '../../../app.icons';
import { AuthService } from '../../../core/auth/auth.service';
import { RUNTIME_CONFIG } from '../../../core/config/runtime-config';
import { CabinetCard } from './cabinet-card';
import { CabinetSettingsSection } from './cabinet-settings-section';
import { PracticeLocationResponse } from './practice-location-api.models';

const URL = '/api/v1/me/practice-locations';

describe('CabinetSettingsSection render', () => {
  let fixture: ComponentFixture<CabinetSettingsSection>;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      imports: [CabinetSettingsSection],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([]),
        provideNzIcons(OMNICARE_ICONS),
        { provide: RUNTIME_CONFIG, useValue: { apiBaseUrl: '/api/v1' } },
        { provide: AuthService, useValue: { logout: vi.fn() } },
      ],
    });
    http = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(CabinetSettingsSection);
    fixture.detectChanges();
  });

  afterEach(() => http.verify());

  const root = () => fixture.nativeElement as HTMLElement;

  it('shows a skeleton while loading and no own title or description', () => {
    expect(root().querySelector('[aria-label="Chargement des cabinets"]')).not.toBeNull();
    expect(root().querySelector('h2')).toBeNull();
    expect(root().textContent).not.toContain('Gérez vos lieux de consultation');
    expect(root().textContent).toContain('Ajouter un cabinet');
    http.expectOne(URL).flush([]);
  });

  it('keeps the load error with Réessayer and the empty state', () => {
    http.expectOne(URL).flush({}, { status: 500, statusText: 'Server Error' });
    fixture.detectChanges();
    expect(root().querySelector('.cabinet-settings__load-error')).not.toBeNull();
    expect(root().textContent).toContain('Réessayer');
  });

  it('renders the empty state', () => {
    http.expectOne(URL).flush([]);
    fixture.detectChanges();
    expect(root().textContent).toContain('Aucun cabinet');
  });

  it('renders one card per cabinet with rows, badges and a menu with Modifier and Supprimer', () => {
    http.expectOne(URL).flush([
      location(),
      location({ id: 'c2', name: 'Cabinet Carthage', primary: false, active: false }),
    ]);
    fixture.detectChanges();
    expect(root().querySelectorAll('app-settings-card')).toHaveLength(2);
    const first = root().querySelectorAll('app-settings-card')[0] as HTMLElement;
    expect(first.querySelector('h3')?.textContent).toContain('Cabinet La Marsa');
    const labels = Array.from(first.querySelectorAll('.sr__label')).map((n) => n.textContent);
    expect(labels).toEqual([
      'Adresse',
      'Téléphone public',
      'Accessibilité',
      'Instructions pour les patients',
    ]);
    expect(first.textContent).toContain('Principal');
    expect(first.textContent).toContain('Actif');
    expect((root().querySelectorAll('app-settings-card')[1] as HTMLElement).textContent).toContain(
      'Inactif',
    );
    expect(first.querySelector('.cabinet-gallery__upload')).not.toBeNull();
    // old inline buttons are gone
    expect(first.querySelector('oc-action-menu')).toBeNull();
    expect(first.textContent).not.toContain('Supprimer');
  });

  it('opens the menu and emits edit / delete on the same outputs', () => {
    http.expectOne(URL).flush([location()]);
    fixture.detectChanges();
    const card = fixture.debugElement.query(By.directive(CabinetCard))
      .componentInstance as CabinetCard;
    const edit = vi.fn();
    const del = vi.fn();
    card.editRequested.subscribe(edit);
    card.deleteRequested.subscribe(del);
    const trigger = root().querySelector('app-settings-more-menu button') as HTMLButtonElement;
    trigger.click();
    fixture.detectChanges();
    const items = Array.from(document.querySelectorAll('.smm__item')) as HTMLElement[];
    expect(items.map((i) => i.textContent?.trim())).toEqual(['Modifier', 'Supprimer']);
    expect(items[1].classList.contains('smm__item--destructive')).toBe(true);
    items[0].click();
    fixture.detectChanges();
    expect(edit).toHaveBeenCalledTimes(1);
    expect(del).not.toHaveBeenCalled();
  });
});

function location(overrides: Partial<PracticeLocationResponse> = {}): PracticeLocationResponse {
  return {
    id: 'cabinet-1',
    type: 'CABINET',
    name: 'Cabinet La Marsa',
    governorate: 'Tunis',
    city: 'La Marsa',
    address: '10 avenue Habib Bourguiba',
    latitude: 36.8782,
    longitude: 10.3247,
    publicPhone: '+216 71 000 000',
    wheelchairAccessible: true,
    patientInstructions: '2e étage, ascenseur à droite.',
    primary: true,
    active: true,
    revision: 4,
    createdAt: '2026-01-01T00:00:00Z',
    updatedAt: '2026-01-02T00:00:00Z',
    gallery: [],
    ...overrides,
  };
}
