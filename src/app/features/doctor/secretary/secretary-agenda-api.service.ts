import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';

import { RUNTIME_CONFIG } from '../../../core/config/runtime-config';
import { SecretaryAppointment, SecretaryCancelReason, SecretarySlot } from './secretary-api.models';

/** `GET /appointments/availability/slots` answers an object, not an array. */
export interface SecretarySlotsResponse {
  readonly doctorId?: string;
  readonly practiceLocationId?: string;
  readonly timezone?: string;
  readonly generatedAt?: string;
  readonly slots: readonly SecretarySlot[];
}

export interface SecretaryBookingRequest {
  readonly patientId: string;
  /** Optional; when sent it must be her doctor. */
  readonly doctorId?: string;
  readonly practiceLocationId: string;
  readonly startTime: string;
  readonly endTime: string;
}

/**
 * What a delegated secretary reads and does on her doctor's agenda. The server limits everything to her
 * cabinet scope and to the permissions the doctor granted (outside the scope → 404, missing permission → 403).
 */
@Injectable({ providedIn: 'root' })
export class SecretaryAgendaApiService {
  private readonly http = inject(HttpClient);
  private readonly baseUrl = `${inject(RUNTIME_CONFIG).apiBaseUrl}/appointments`;

  /** One call for a multi-day window (the booking drawer's horizon): `from` / `to` are instants. */
  listSlotsWindow(doctorId: string, practiceLocationId: string, from: string, to: string): Observable<SecretarySlotsResponse> {
    const params = new HttpParams().set('doctorId', doctorId).set('practiceLocationId', practiceLocationId).set('from', from).set('to', to);
    return this.http.get<SecretarySlotsResponse>(`${this.baseUrl}/availability/slots`, { params });
  }

  reschedule(
    appointmentId: string,
    body: { readonly startTime: string; readonly endTime: string; readonly practiceLocationId: string; readonly version: number },
  ): Observable<SecretaryAppointment> {
    return this.http.patch<SecretaryAppointment>(`${this.baseUrl}/${encodeURIComponent(appointmentId)}/secretary-reschedule`, body);
  }

  /** `GET /appointments/{id}/secretary-detail`: the only appointment detail a secretary may read. */
  detail(appointmentId: string): Observable<SecretaryAppointment> {
    return this.http.get<SecretaryAppointment>(`${this.baseUrl}/${encodeURIComponent(appointmentId)}/secretary-detail`);
  }

  cancel(appointmentId: string, body: { readonly reason: SecretaryCancelReason; readonly version: number }): Observable<SecretaryAppointment> {
    return this.http.patch<SecretaryAppointment>(`${this.baseUrl}/${encodeURIComponent(appointmentId)}/secretary-cancel`, body);
  }

  book(request: SecretaryBookingRequest, idempotencyKey: string): Observable<SecretaryAppointment> {
    return this.http.post<SecretaryAppointment>(`${this.baseUrl}/secretary-bookings`, request, { headers: { 'Idempotency-Key': idempotencyKey } });
  }
}
