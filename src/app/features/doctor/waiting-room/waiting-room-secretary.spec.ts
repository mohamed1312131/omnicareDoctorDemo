import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { provideNzIcons } from 'ng-zorro-antd/icon';
import { of } from 'rxjs';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { OMNICARE_ICONS } from '../../../app.icons';
import { RUNTIME_CONFIG } from '../../../core/config/runtime-config';
import { PracticeLocationApiService } from '../settings/practice-location-api.service';
import type { SecretaryPermission } from '../secretary/secretary-api.models';
import { doctorProviders, secretaryProviders } from '../testing/secretary-session.testing';
import { WaitingRoomHttpApi } from './waiting-room-api';
import { WaitingRoomPatientPanel } from './waiting-room-patient-panel';
import { WaitingRoomPracticeResolver } from './waiting-room-practice-resolver';
import { minutesFrom, patient, queueEntry } from './testing/waiting-room.fixtures';

type Session = ReturnType<typeof secretaryProviders>;

describe('WaitingRoomHttpApi.cancelByPatient (« Annulé par le patient »)', () => {
  afterEach(() => {
    TestBed.resetTestingModule();
  });

  function setup(session: Session): { api: WaitingRoomHttpApi; http: HttpTestingController } {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting(), { provide: RUNTIME_CONFIG, useValue: { apiBaseUrl: '/api/v1' } }, ...session],
    });
    return { api: TestBed.inject(WaitingRoomHttpApi), http: TestBed.inject(HttpTestingController) };
  }

  it('goes through HER cancel route (PATCH secretary-cancel, PATIENT_REQUESTED + version), never the doctor one', () => {
    const { api, http } = setup(secretaryProviders(['MANAGE_CHECK_IN', 'CANCEL_APPOINTMENT']));

    api.cancelByPatient('ap-1', 3, 'key-1').subscribe();

    const request = http.expectOne('/api/v1/appointments/ap-1/secretary-cancel');
    expect(request.request.method).toBe('PATCH');
    expect(request.request.body).toEqual({ reason: 'PATIENT_REQUESTED', version: 3 });
    request.flush({});
    http.expectNone('/api/v1/appointments/ap-1/cancel');
    http.verify();
  });

  it('keeps the doctor\'s versioned POST /appointments/{id}/cancel (baseline)', () => {
    const { api, http } = setup(doctorProviders() as Session);

    api.cancelByPatient('ap-1', 3, 'key-1').subscribe();

    const request = http.expectOne('/api/v1/appointments/ap-1/cancel');
    expect(request.request.method).toBe('POST');
    expect(request.request.body).toEqual({ expectedVersion: 3, reasonCode: 'PATIENT_REQUESTED' });
    request.flush({});
    http.verify();
  });
});

describe('WaitingRoomPracticeResolver', () => {
  afterEach(() => TestBed.resetTestingModule());

  function setup(session: Session, locations = vi.fn(() => of([{ id: 'doc-1', name: 'Doc', active: true, primary: true }]))): WaitingRoomPracticeResolver {
    TestBed.configureTestingModule({ providers: [...session, { provide: PracticeLocationApiService, useValue: { list: locations } }] });
    return TestBed.inject(WaitingRoomPracticeResolver);
  }

  it('gives a secretary one of HER cabinets, without calling the doctor-only practice-locations', async () => {
    const list = vi.fn(() => of([]));
    const resolver = setup(secretaryProviders(['MANAGE_CHECK_IN'], { practices: [{ id: 'loc-9', name: 'Cabinet 9' }, { id: 'loc-10', name: 'Cabinet 10' }] }), list);

    expect(await resolver.resolve('secretary-1')).toBe('loc-9');
    expect(list).not.toHaveBeenCalled();
  });

  it('gives null when she has no cabinet (the server then decides)', async () => {
    expect(await setup(secretaryProviders(['MANAGE_CHECK_IN'], { practices: [] })).resolve('secretary-1')).toBeNull();
  });

  it('keeps the doctor\'s own rule: his primary active cabinet (baseline)', async () => {
    expect(await setup(doctorProviders() as Session).resolve('doctor-1')).toBe('doc-1');
  });
});

describe('WaitingRoomPatientPanel as a secretary', () => {
  let fixture: ComponentFixture<WaitingRoomPatientPanel>;
  const NOW = new Date('2031-11-14T09:00:00Z');

  function mount(session: Session): void {
    TestBed.configureTestingModule({ imports: [WaitingRoomPatientPanel], providers: [provideRouter([]), provideNzIcons(OMNICARE_ICONS), ...session] });
    fixture = TestBed.createComponent(WaitingRoomPatientPanel);
    fixture.componentRef.setInput('target', {
      kind: 'queue',
      entry: queueEntry(NOW, { patient: patient('Sami Demo', { motif: 'Contrôle', phone: '+216 20 000 000' }), arrivedAt: minutesFrom(NOW, -10) }),
    });
    fixture.detectChanges();
  }

  afterEach(() => {
    fixture?.destroy();
    TestBed.resetTestingModule();
  });

  const body = (): string => (document.body.textContent ?? '').replace(/\s+/g, ' ');
  const perms = (...p: SecretaryPermission[]): Session => secretaryProviders(p);

  it('never shows the motif or « Voir le dossier »; « Faire entrer » with MANAGE_CHECK_IN', () => {
    mount(perms('MANAGE_CHECK_IN', 'VIEW_PATIENT_CONTACT'));

    expect(body()).not.toContain('Motif');
    expect(body()).not.toContain('Contrôle');
    expect(body()).not.toContain('Voir le dossier');
    expect(body()).toContain('Faire entrer');
  });

  it('hides the phone row (not « Non renseigné ») and « Appeler » without VIEW_PATIENT_CONTACT', () => {
    mount(perms('MANAGE_CHECK_IN'));

    expect(body()).not.toContain('Téléphone');
    expect(body()).not.toContain('+216 20 000 000');
    expect(body()).not.toContain('Non renseigné');
    expect(body()).not.toContain('Appeler');
  });

  it('shows the phone and « Appeler » with VIEW_PATIENT_CONTACT', () => {
    mount(perms('MANAGE_CHECK_IN', 'VIEW_PATIENT_CONTACT'));

    expect(body()).toContain('+216 20 000 000');
    expect(body()).toContain('Appeler');
  });

  it('the doctor keeps the motif, the dossier link and « Faire entrer » (baseline)', () => {
    mount(doctorProviders() as Session);

    expect(body()).toContain('Contrôle');
    expect(body()).toContain('Voir le dossier');
    expect(body()).toContain('Faire entrer');
  });
});
