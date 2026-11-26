import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { SecretaryAgendaApiService } from './secretary-agenda-api.service';

const BASE = '/api/v1/appointments';

describe('SecretaryAgendaApiService', () => {
  let api: SecretaryAgendaApiService;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    api = TestBed.inject(SecretaryAgendaApiService);
    http = TestBed.inject(HttpTestingController);
  });
  afterEach(() => http.verify());

  it('reads a window of slots WITH practiceLocationId and the doctor, and reads { slots: [] }', () => {
    let slots: unknown;
    api.listSlotsWindow('doc-1', 'loc-2', '2031-04-07T23:00:00.000Z', '2031-04-14T23:00:00.000Z').subscribe((value) => (slots = value));
    const request = http.expectOne((req) => req.url === `${BASE}/availability/slots`);
    expect(request.request.params.get('practiceLocationId')).toBe('loc-2');
    expect(request.request.params.get('doctorId')).toBe('doc-1');
    expect(request.request.params.get('from')).toBe('2031-04-07T23:00:00.000Z');
    request.flush({ slots: [{ start: 'a', end: 'b' }] });
    expect(slots).toEqual({ slots: [{ start: 'a', end: 'b' }] });
  });

  it('reads the appointment from secretary-detail (her only appointment detail)', () => {
    api.detail('ap-1').subscribe();
    const request = http.expectOne(`${BASE}/ap-1/secretary-detail`);
    expect(request.request.method).toBe('GET');
    request.flush({});
  });

  it('reschedules with startTime, endTime, practiceLocationId AND version', () => {
    api.reschedule('ap-1', { startTime: 's', endTime: 'e', practiceLocationId: 'loc-1', version: 4 }).subscribe();
    const request = http.expectOne(`${BASE}/ap-1/secretary-reschedule`);
    expect(request.request.method).toBe('PATCH');
    expect(request.request.body).toEqual({ startTime: 's', endTime: 'e', practiceLocationId: 'loc-1', version: 4 });
    request.flush({});
  });

  it('cancels with a reason and the version', () => {
    api.cancel('ap-1', { reason: 'CABINET_UNAVAILABLE', version: 4 }).subscribe();
    const request = http.expectOne(`${BASE}/ap-1/secretary-cancel`);
    expect(request.request.method).toBe('PATCH');
    expect(request.request.body).toEqual({ reason: 'CABINET_UNAVAILABLE', version: 4 });
    request.flush({});
  });

  it('books with an Idempotency-Key', () => {
    api.book({ patientId: 'p', doctorId: 'd', practiceLocationId: 'l', startTime: 's', endTime: 'e' }, 'key-1').subscribe();
    const request = http.expectOne(`${BASE}/secretary-bookings`);
    expect(request.request.headers.get('Idempotency-Key')).toBe('key-1');
    expect(request.request.body).toEqual({ patientId: 'p', doctorId: 'd', practiceLocationId: 'l', startTime: 's', endTime: 'e' });
    request.flush({});
  });
});
