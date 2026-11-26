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
import { CabinetServiceConfig } from './cabinet-service-config';
import { ServicesSettingsSection } from './services-settings-section';

const BASE = '/api/v1/me';

describe('ServicesSettingsSection render', () => {
  let fixture: ComponentFixture<ServicesSettingsSection>;
  let http: HttpTestingController;
  let root: HTMLElement;

  beforeEach(() => {
    TestBed.configureTestingModule({
      imports: [ServicesSettingsSection],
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
    fixture = TestBed.createComponent(ServicesSettingsSection);
    root = fixture.nativeElement as HTMLElement;
    fixture.detectChanges();
  });

  afterEach(() => http.verify());

  const titles = (): string[] =>
    Array.from(root.querySelectorAll('h3')).map((h) => h.textContent?.trim() ?? '');

  function flushAll(options: { capabilities?: string[]; locations?: unknown[] } = {}): void {
    const capabilities = options.capabilities ?? ['URGENT_HOME', 'URGENT_CABINET'];
    http.expectOne(`${BASE}/care-capabilities`).flush({ revision: 1, capabilities });
    http
      .expectOne(`${BASE}/care-capabilities/urgent-configuration`)
      .flush(
        '{"revision":1,"home":{"consultationFeeTnd":75.000,"feeConfigured":true,"maxTravelKm":20.5,"maxTravelDistanceConfigured":true},"cabinet":{"consultationFeeTnd":60.000,"feeConfigured":true}}',
      );
    http.expectOne(`${BASE}/care-capabilities/urgent-configuration/readiness`).flush({
      revision: 1,
      professionalEligible: true,
      home: {
        capabilityEnabled: false,
        configurationReady: false,
        runtimeAvailabilityIntent: false,
        effectiveCurrentEligibility: false,
        blockingReasons: [],
      },
      cabinet: {
        capabilityEnabled: false,
        configurationReady: false,
        runtimeAvailabilityIntent: false,
        effectiveCurrentEligibility: false,
        blockingReasons: [],
      },
      completeLiveMatchingEligibilityEvaluated: false,
      evaluatedAt: '2026-10-15T10:00:00Z',
    });
    http.expectOne(`${BASE}/practice-locations`).flush(options.locations ?? [cabinet('a')]);
    http.expectOne(`${BASE}/equipment`).flush({
      catalog: [{ code: 'DEV', displayName: 'Dispositif X', portable: true, active: true }],
      mobile: { revision: 1, equipment: [] },
    });
    fixture.detectChanges();
  }

  it('renders one card per block, without the old « Services » heading', () => {
    flushAll();
    expect(titles()).toEqual([
      'Modes de prise en charge',
      'Configuration permanente des urgences',
      'Préparation actuelle aux urgences',
      'Matériel mobile',
      'Configuration des cabinets',
    ]);
    expect(titles()).not.toContain('Services');
    expect(root.querySelector('h2')).toBeNull();
    expect(root.textContent).not.toContain('Configurez vos modes de prise en charge');
    expect(root.querySelectorAll('app-settings-card')).toHaveLength(4);
  });

  it('shows the three capability switches as labelled rows and keeps explicit save buttons', () => {
    flushAll();
    const rows = root.querySelectorAll('app-care-capabilities-settings app-setting-row');
    expect(rows).toHaveLength(3);
    const switches = root.querySelectorAll('[role="switch"]');
    expect(switches).toHaveLength(3);
    expect(root.querySelector('#capability-CABINET-label')?.textContent).toContain(
      'Consultation au cabinet',
    );
    expect(switches[0]?.getAttribute('aria-labelledby')).toBe('capability-CABINET-label');
    const buttons = Array.from(root.querySelectorAll('button')).map((b) => b.textContent?.trim());
    expect(buttons).toContain('Enregistrer les modes');
    expect(buttons).toContain('Enregistrer la configuration urgente');
    expect(buttons).toContain('Enregistrer le matériel mobile');
  });

  it('renders the urgent fields as rows reachable by label, with unit suffixes', () => {
    flushAll();
    const labels = Array.from(
      root.querySelectorAll('app-urgent-care-configuration-settings label'),
    ).map((l) => l.textContent?.trim());
    expect(labels).toEqual([
      'Tarif de consultation à domicile',
      'Distance maximale d’intervention',
      'Tarif de consultation urgente au cabinet',
    ]);
    expect(root.querySelector<HTMLLabelElement>('#urgent-home-fee-label')?.htmlFor).toBe(
      'urgent-home-fee',
    );
    expect(root.querySelector('#urgent-home-fee-hint')?.textContent).toContain('3 décimales');
    const units = Array.from(root.querySelectorAll('.urgent-configuration__input-affix span')).map(
      (s) => s.textContent?.trim(),
    );
    expect(units).toEqual(['TND', 'km', 'TND']);
    expect(root.querySelector('oc-field')).toBeNull();
  });

  it('keeps the read-only readiness card with its refresh action', () => {
    flushAll();
    const refresh = Array.from(
      root.querySelectorAll('app-urgent-care-readiness-settings button'),
    ).find((b) => b.textContent?.trim() === 'Actualiser');
    expect(refresh).toBeDefined();
    expect(root.textContent).toContain('Lecture seule');
    expect(root.querySelector('app-urgent-care-readiness-settings input')).toBeNull();
  });

  it('renders mobile equipment as checkbox rows', () => {
    flushAll();
    const rows = root.querySelectorAll('app-mobile-equipment-settings app-setting-row');
    expect(rows).toHaveLength(1);
    expect(root.querySelector('#mobile-equipment-DEV-label')?.textContent).toContain(
      'Dispositif X',
    );
    expect(root.querySelector('app-mobile-equipment-settings [role="checkbox"]')).not.toBeNull();
  });

  it('renders one collapsible cabinet card, lazy-mounting equipment and coverage rows', () => {
    flushAll();
    expect(root.querySelectorAll('app-cabinet-service-config')).toHaveLength(1);
    expect(root.querySelector('app-cabinet-equipment-settings')).toBeNull();
    const config = fixture.debugElement.query(By.directive(CabinetServiceConfig));
    (config.componentInstance as CabinetServiceConfig).toggle();
    fixture.detectChanges();
    http
      .expectOne(`${BASE}/practice-locations/a/equipment`)
      .flush({ practiceLocationId: 'a', revision: 1, equipment: [] });
    const claim = { acceptance: 'NOT_DECLARED', provenance: null, verified: false };
    http.expectOne(`${BASE}/practice-locations/a/coverage`).flush({
      practiceLocationId: 'a',
      revision: 1,
      cnam: claim,
      privateInsurance: claim,
      selfPay: claim,
      specificPrivateInsurerDetailsAvailable: false,
    });
    fixture.detectChanges();
    expect(root.querySelectorAll('app-cabinet-coverage-settings app-setting-row')).toHaveLength(3);
    expect(root.querySelectorAll('[role="radiogroup"]')).toHaveLength(3);
    expect(root.querySelector('app-cabinet-equipment-settings [role="checkbox"]')).not.toBeNull();
    const buttons = Array.from(root.querySelectorAll('button')).map((b) => b.textContent?.trim());
    expect(buttons).toContain('Enregistrer le matériel');
    expect(buttons).toContain('Enregistrer la couverture');
  });

  it('renders loading skeletons inside cards before data arrives', () => {
    expect(root.querySelector('[aria-label="Chargement des modes proposés"]')).not.toBeNull();
    expect(root.querySelector('[aria-label="Chargement des cabinets"]')).not.toBeNull();
    expect(
      root.querySelector('[aria-label="Chargement du catalogue et du matériel mobile"]'),
    ).not.toBeNull();
    flushAll();
  });

  it('renders the empty state when there is no cabinet and keeps « Réessayer » on errors', () => {
    flushAll({ locations: [] });
    expect(root.textContent).toContain('Aucun cabinet actif');
  });

  it('keeps the load error and « Réessayer » button for cabinets', () => {
    http.expectOne(`${BASE}/care-capabilities`).flush({ revision: 0, capabilities: [] });
    http.expectOne(`${BASE}/care-capabilities/urgent-configuration`).flush('{}');
    http.match(`${BASE}/care-capabilities/urgent-configuration/readiness`);
    http
      .expectOne(`${BASE}/practice-locations`)
      .flush({ code: 'X' }, { status: 500, statusText: 'Server Error' });
    http.expectOne(`${BASE}/equipment`).flush({ code: 'X' }, { status: 500, statusText: 'Err' });
    fixture.detectChanges();
    const alerts = root.querySelectorAll('.services-settings__notice');
    expect(alerts.length).toBeGreaterThanOrEqual(2);
    expect(root.textContent).toContain('Réessayer');
  });
});

function cabinet(id: string) {
  return {
    id,
    type: 'CABINET',
    name: `Cabinet ${id}`,
    governorate: 'Tunis',
    city: 'Tunis',
    address: '1 rue du Cabinet',
    latitude: 36.8,
    longitude: 10.1,
    publicPhone: null,
    wheelchairAccessible: false,
    patientInstructions: null,
    primary: true,
    active: true,
    revision: 1,
    createdAt: '2026-01-01T00:00:00Z',
    updatedAt: '2026-01-01T00:00:00Z',
    gallery: [],
  };
}
