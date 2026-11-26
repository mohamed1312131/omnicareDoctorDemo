import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { RUNTIME_CONFIG } from '../../../core/config/runtime-config';
import { secretaryAppointment } from '../secretary/testing/secretary.fixtures';
import { secretaryProviders } from '../testing/secretary-session.testing';
import { ScheduledCareApiService } from './scheduled-care-api.service';
import type { Appointment } from './scheduled-care.models';

/** G-7 phase 2: a secretary never reads the doctor's appointment detail and cancels through her own route. */
describe('ScheduledCareApiService as a secretary', () => {
  let api: ScheduledCareApiService;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: RUNTIME_CONFIG, useValue: { apiBaseUrl: '/api/v1' } },
        ...secretaryProviders(['VIEW_AGENDA', 'CANCEL_APPOINTMENT']),
      ],
    });
    api = TestBed.inject(ScheduledCareApiService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('reads the appointment from secretary-detail, never from GET /appointments/{id}', () => {
    let detail: Appointment | null = null;
    api.getAppointment('ap-1').subscribe((value) => (detail = value));

    const request = http.expectOne('/api/v1/appointments/ap-1/secretary-detail');
    expect(request.request.method).toBe('GET');
    request.flush(secretaryAppointment({ id: 'ap-1', patientPhone: null }));
    http.expectNone('/api/v1/appointments/ap-1');

    expect(detail).not.toBeNull();
    expect(detail!.consultationReason).toBeNull();
    expect(detail!.practicePatient).toBeNull();
    expect(detail!.availableActions).toEqual(['CANCEL_APPOINTMENT']);
  });

  it('keeps the phone only when the server sent it (VIEW_PATIENT_CONTACT) and maps the price when sent (VIEW_PRICES)', () => {
    let detail: Appointment | null = null;
    api.getAppointment('ap-1').subscribe((value) => (detail = value));
    http.expectOne('/api/v1/appointments/ap-1/secretary-detail').flush(
      secretaryAppointment({ id: 'ap-1', patientPhone: '+216 20 000 000', price: 60 }),
    );

    expect(detail!.practicePatient?.phone).toBe('+216 20 000 000');
    expect(detail!.quotedPrice?.amount).toBe(60);
  });

  it('cancels through PATCH secretary-cancel with { reason, version }, including « demande du patient »', () => {
    let version: number | null = null;
    api.cancelAppointment('ap-1', 4, 'PATIENT_REQUESTED', 'key-1').subscribe((value) => (version = value.version));

    const request = http.expectOne('/api/v1/appointments/ap-1/secretary-cancel');
    expect(request.request.method).toBe('PATCH');
    expect(request.request.body).toEqual({ reason: 'PATIENT_REQUESTED', version: 4 });
    request.flush(secretaryAppointment({ id: 'ap-1', status: 'CANCELLED', version: 5 }));
    http.expectNone('/api/v1/appointments/ap-1/cancel');

    expect(version).toBe(5);
  });

  it('still reads a booking request from the doctor path (opened to her with MANAGE_BOOKING_REQUESTS)', () => {
    api.getDoctorBookingRequest('request-1').subscribe();
    http.expectOne('/api/v1/doctor/booking-requests/request-1').flush({});
  });
});
