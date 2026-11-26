import { HttpErrorResponse } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable, catchError, map, of, throwError } from 'rxjs';

import { PageDto, PracticePatientAppointmentDto, PracticePatientDto, PracticePatientReconciliationDto } from '../practice-patient-api.models';
import { PracticePatientListOptions } from '../practice-patient-api.service';
import { PracticeLocationResponse } from '../settings/practice-location-api.models';
import type { QuickBookingGateway } from '../calendar/quick-booking.gateway';
import type { AvailabilityResponse } from '../scheduled-care/scheduled-care.models';
import { SecretaryAgendaApiService } from './secretary-agenda-api.service';
import { SensitiveStateRegistry } from '../../../core/auth/sensitive-state.registry';
import { SecretaryContextStore } from './secretary-context.store';
import { SecretaryMeApiService } from './secretary-api.service';
import { SecretaryPatientHit } from './secretary-api.models';
import { isSlotTaken, slotTakenMessage } from './secretary-page-utils';

const SLOT_MINUTES_FALLBACK = 30;

/**
 * The booking drawer for a secretary: patients come from `GET /secretary/patients` (her doctor's patients),
 * cabinets from `GET /secretary/me` (her scope only), slots from the shared availability endpoint with a
 * cabinet, and the booking goes to `POST /appointments/secretary-bookings`. No medical-record information.
 */
@Injectable({ providedIn: 'root' })
export class SecretaryBookingGateway implements QuickBookingGateway {
  private readonly me = inject(SecretaryContextStore);
  private readonly meApi = inject(SecretaryMeApiService);
  private readonly agenda = inject(SecretaryAgendaApiService);
  private readonly known = new Map<string, PracticePatientDto>();

  constructor() {
    // Patients she searched are sensitive: dropped at logout (this gateway now lives for the whole session).
    inject(SensitiveStateRegistry).register(() => this.known.clear());
  }

  readonly showMedicalRecord = false;
  readonly slotTakenMessage = slotTakenMessage();
  get canCreatePatient(): boolean {
    return this.me.can('CREATE_PATIENT');
  }

  listPatients(options: PracticePatientListOptions): Observable<PageDto<PracticePatientDto>> {
    const query = options.query?.trim() ?? '';
    // The server needs at least 2 characters; with none typed there is no « recent patients » list.
    if (query.length < 2) return of(page([]));
    return this.meApi.searchPatients(query).pipe(map((hits) => page(hits.map((hit) => this.remember(hit)))));
  }

  getPatient(patientId: string): Observable<PracticePatientDto> {
    const known = this.known.get(patientId);
    return known ? of(known) : throwError(() => new Error('Unknown patient'));
  }

  reconcileMrsPatient(): Observable<PracticePatientReconciliationDto> {
    return throwError(() => new Error('Not available to a secretary'));
  }

  listLocations(): Observable<readonly PracticeLocationResponse[]> {
    return of(this.me.practices().map((practice) => ({ id: practice.id, name: practice.name, type: 'CABINET', active: true, primary: false, revision: 0 }) as unknown as PracticeLocationResponse));
  }

  getAppointmentAvailability(_patientId: string, practiceLocationId: string, from: string, to: string): Observable<AvailabilityResponse> {
    const doctorId = this.me.me()?.doctor.id ?? '';
    return this.agenda.listSlotsWindow(doctorId, practiceLocationId, from, to).pipe(
      map((response) => ({ timezone: 'Africa/Tunis', slots: response.slots.map((slot) => ({ ...slot, durationMinutes: slot.durationMinutes ?? durationOf(slot) })) }) as unknown as AvailabilityResponse),
    );
  }

  createAppointment(patientId: string, request: { practiceLocationId: string; startTime: string; endTime: string }, idempotencyKey: string): Observable<PracticePatientAppointmentDto> {
    const doctorId = this.me.me()?.doctor.id ?? '';
    return this.agenda.book({ patientId, doctorId, ...request }, idempotencyKey).pipe(
      // A lost race (generic 409 CONFLICT, or a state conflict) is a definitive « slot taken » for the drawer.
      catchError((error: unknown) =>
        throwError(() => (isSlotTaken(error) ? new HttpErrorResponse({ status: 409, error: { code: 'CONFLICT', message: 'The requested time is no longer available' } }) : error)),
      ),
      // The drawer checks the answer's shape; the secretary endpoint's answer is mapped to it.
      map((appointment) => ({ id: appointment.id, doctorId, patientId: appointment.patientId, patientName: appointment.patientName, startTime: appointment.startTime, endTime: appointment.endTime, status: appointment.status, source: 'PRACTICE_PATIENT', createdAt: new Date().toISOString(), subjectType: 'PRACTICE_PATIENT', practicePatientId: patientId }) as PracticePatientAppointmentDto),
    );
  }

  private remember(hit: SecretaryPatientHit): PracticePatientDto {
    const [firstName, ...rest] = hit.displayName.split(' ');
    const patient = {
      id: hit.patientId, firstName, lastName: rest.join(' '), phone: hit.phone, doctorId: '', dateOfBirth: null, approximateAgeYears: null, sex: null, practiceIdentifier: null,
      email: null, address: null, source: 'PRACTICE', linkedOmniCareUserId: null, mrsPatientId: null, mrsProvisioned: false, possibleOmniCareMatch: false, possibleDuplicate: false,
      mrsReadiness: 'READY', externalPatientStatus: 'ACTIVE', lastConsultationAt: null, nextAppointmentAt: null, createdAt: '', updatedAt: '',
    } as unknown as PracticePatientDto;
    this.known.set(hit.patientId, patient);
    return patient;
  }
}

function page<T>(content: readonly T[]): PageDto<T> {
  return { content, page: 0, size: content.length, totalElements: content.length, totalPages: 1 } as unknown as PageDto<T>;
}

function durationOf(slot: { start: string; end: string }): number {
  const minutes = Math.round((Date.parse(slot.end) - Date.parse(slot.start)) / 60_000);
  return minutes > 0 ? minutes : SLOT_MINUTES_FALLBACK;
}
