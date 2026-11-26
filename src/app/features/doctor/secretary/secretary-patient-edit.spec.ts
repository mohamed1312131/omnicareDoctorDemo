import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { fr_FR, provideNzI18n } from 'ng-zorro-antd/i18n';
import { afterEach, describe, expect, it } from 'vitest';

import { RUNTIME_CONFIG } from '../../../core/config/runtime-config';
import type { SecretaryPatientHit } from './secretary-api.models';
import { SecretaryPatientEdit } from './secretary-patient-edit';
import { patientHit } from './testing/secretary.fixtures';

const HIT: SecretaryPatientHit = patientHit({
  patientId: 'p-1', firstName: 'Zied', lastName: 'Demo', dateOfBirth: '1990-05-01', practiceIdentifier: null,
  contactVersion: 4, editable: true, email: 'z@example.test', address: 'Rue 1',
});

describe('SecretaryPatientEdit', () => {
  let fixture: ComponentFixture<SecretaryPatientEdit>;
  let http: HttpTestingController;
  let saved: SecretaryPatientHit[];
  let stale: number;

  async function mount(canSeeContact: boolean, hit: SecretaryPatientHit = HIT): Promise<void> {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting(), provideNzI18n(fr_FR), { provide: RUNTIME_CONFIG, useValue: { apiBaseUrl: '/api/v1' } }],
    });
    http = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(SecretaryPatientEdit);
    saved = [];
    stale = 0;
    fixture.componentInstance.saved.subscribe((value) => saved.push(value));
    fixture.componentInstance.stale.subscribe(() => stale++);
    fixture.componentRef.setInput('patient', hit);
    fixture.componentRef.setInput('canSeeContact', canSeeContact);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
  }

  afterEach(() => {
    fixture?.destroy();
    TestBed.resetTestingModule();
  });

  const input = (id: string): HTMLInputElement | null => (fixture.nativeElement as HTMLElement).querySelector<HTMLInputElement>(`#${id}`);
  const type = (id: string, value: string): void => {
    const element = input(id)!;
    element.value = value;
    element.dispatchEvent(new Event('input'));
    fixture.detectChanges();
  };
  const submit = (): void => {
    (fixture.nativeElement as HTMLElement).querySelector('form')!.dispatchEvent(new Event('submit'));
    fixture.detectChanges();
  };

  it('shows phone, e-mail and address only with VIEW_PATIENT_CONTACT, never a clinical field', async () => {
    await mount(false);
    expect(input('spe-phone')).toBeNull();
    expect(input('spe-email')).toBeNull();
    expect(input('spe-address')).toBeNull();
    expect(input('spe-identifier')).not.toBeNull();
    fixture.destroy();
    TestBed.resetTestingModule();

    await mount(true);
    expect(input('spe-phone')?.value).toBe('+216 21 000 056');
    expect(input('spe-email')?.value).toBe('z@example.test');
    expect((fixture.nativeElement.textContent as string)).not.toMatch(/motif|antécédent|diagnostic/i);
  });

  it('sends only the changed fields with the contactVersion as expectedVersion, and an Idempotency-Key', async () => {
    await mount(true);
    type('spe-identifier', 'DOS-9');

    submit();

    const request = http.expectOne('/api/v1/patients/p-1/contact');
    expect(request.request.method).toBe('PATCH');
    expect(request.request.body).toEqual({ practiceIdentifier: 'DOS-9', expectedVersion: 4 });
    expect(request.request.headers.get('Idempotency-Key')).toBeTruthy();
    request.flush({ identity: { firstName: 'Zied', lastName: 'Demo', fullName: 'Zied Demo', ageYears: 36, ageApproximate: false, sex: null, dateOfBirth: '1990-05-01', phone: '+216 21 000 056', email: 'z@example.test', address: 'Rue 1', practiceIdentifier: 'DOS-9', contactVersion: 5 }, contactVersion: 5, possibleDuplicate: false });
    expect(saved[0].contactVersion).toBe(5);
    expect(saved[0].practiceIdentifier).toBe('DOS-9');
  });

  it('without VIEW_PATIENT_CONTACT never sends phone, e-mail or address, and keeps them absent in the result', async () => {
    await mount(false);
    type('spe-identifier', 'DOS-9');

    submit();

    const request = http.expectOne('/api/v1/patients/p-1/contact');
    expect(Object.keys(request.request.body as object).sort()).toEqual(['expectedVersion', 'practiceIdentifier']);
    request.flush({ identity: { firstName: 'Zied', lastName: 'Demo', fullName: 'Zied Demo', ageYears: 36, ageApproximate: false, sex: null, dateOfBirth: '1990-05-01', phone: null, email: null, address: null, practiceIdentifier: 'DOS-9', contactVersion: 5 }, contactVersion: 5, possibleDuplicate: false });
    expect(saved[0].phone).toBe('+216 21 000 056'); // the hit's own value, not blanked
    expect(saved[0].email).toBe('z@example.test');
  });

  it('sends nothing when nothing changed', async () => {
    await mount(true);

    submit();

    http.expectNone('/api/v1/patients/p-1/contact');
  });

  it('a stale version (409 PATIENT_CONTACT_VERSION_CONFLICT) says so and asks the caller for a fresh hit', async () => {
    await mount(true);
    type('spe-identifier', 'DOS-9');
    submit();

    http.expectOne('/api/v1/patients/p-1/contact').flush({ code: 'PATIENT_CONTACT_VERSION_CONFLICT', message: 'x' }, { status: 409, statusText: 'Conflict' });
    fixture.detectChanges();

    expect(stale).toBe(1);
    expect(saved).toHaveLength(0);
    expect(fixture.nativeElement.textContent).toContain('modifié ailleurs');
  });
});
