import { Injectable, InjectionToken, Injector, inject } from '@angular/core';
import { Observable } from 'rxjs';

import {
  PageDto,
  PracticePatientAppointmentDto,
  PracticePatientDto,
  PracticePatientReconciliationDto,
} from '../practice-patient-api.models';
import { PracticePatientApiService, PracticePatientListOptions } from '../practice-patient-api.service';
import { PracticeLocationResponse } from '../settings/practice-location-api.models';
import { PracticeLocationApiService } from '../settings/practice-location-api.service';
import type { AvailabilityResponse } from '../scheduled-care/scheduled-care.models';
import { SecretaryBookingGateway } from '../secretary/secretary-booking.gateway';
import { WorkspaceCapabilities } from '../workspace-capabilities';

/**
 * Everything the « Nouveau rendez-vous » drawer reads and writes. The doctor's implementation is the default;
 * a secretary's page provides hers (her doctor's patients, her cabinets, the secretary booking endpoint).
 */
export interface QuickBookingGateway {
  /** The medical-record readiness block is a doctor-only concern (never shown to a secretary). */
  readonly showMedicalRecord: boolean;
  /** « Nouveau patient » is offered (the secretary needs CREATE_PATIENT). */
  readonly canCreatePatient: boolean;
  /** Wording shown when the chosen slot was taken meanwhile (the doctor's wording is the default). */
  readonly slotTakenMessage?: string;
  listPatients(options: PracticePatientListOptions): Observable<PageDto<PracticePatientDto>>;
  getPatient(patientId: string): Observable<PracticePatientDto>;
  reconcileMrsPatient(patientId: string, idempotencyKey: string): Observable<PracticePatientReconciliationDto>;
  listLocations(): Observable<readonly PracticeLocationResponse[]>;
  getAppointmentAvailability(patientId: string, practiceLocationId: string, from: string, to: string): Observable<AvailabilityResponse>;
  createAppointment(
    patientId: string,
    request: { readonly practiceLocationId: string; readonly startTime: string; readonly endTime: string },
    idempotencyKey: string,
  ): Observable<PracticePatientAppointmentDto>;
}

@Injectable({ providedIn: 'root' })
export class DoctorBookingGateway implements QuickBookingGateway {
  private readonly patients = inject(PracticePatientApiService);
  private readonly locations = inject(PracticeLocationApiService);

  readonly showMedicalRecord = true;
  readonly canCreatePatient = true;

  listPatients(options: PracticePatientListOptions): Observable<PageDto<PracticePatientDto>> {
    return this.patients.listPatients(options);
  }
  getPatient(patientId: string): Observable<PracticePatientDto> {
    return this.patients.getPatient(patientId);
  }
  reconcileMrsPatient(patientId: string, idempotencyKey: string): Observable<PracticePatientReconciliationDto> {
    return this.patients.reconcileMrsPatient(patientId, idempotencyKey);
  }
  listLocations(): Observable<readonly PracticeLocationResponse[]> {
    return this.locations.list();
  }
  getAppointmentAvailability(patientId: string, practiceLocationId: string, from: string, to: string): Observable<AvailabilityResponse> {
    return this.patients.getAppointmentAvailability(patientId, practiceLocationId, from, to);
  }
  createAppointment(patientId: string, request: { practiceLocationId: string; startTime: string; endTime: string }, idempotencyKey: string): Observable<PracticePatientAppointmentDto> {
    return this.patients.createAppointment(patientId, request, idempotencyKey);
  }
}

/**
 * The gateway the workspace uses: the doctor's own, or the secretary's (her doctor's patients, her cabinets,
 * her booking route). It chooses per call from the signed-in role, so a root singleton can never serve the
 * previous user's kind of session.
 */
@Injectable({ providedIn: 'root' })
export class WorkspaceBookingGateway implements QuickBookingGateway {
  private readonly capabilities = inject(WorkspaceCapabilities);
  private readonly injector = inject(Injector);

  private get target(): QuickBookingGateway {
    return this.capabilities.isSecretary() ? this.injector.get(SecretaryBookingGateway) : this.injector.get(DoctorBookingGateway);
  }

  get showMedicalRecord(): boolean {
    return this.target.showMedicalRecord;
  }
  get canCreatePatient(): boolean {
    return this.target.canCreatePatient;
  }
  get slotTakenMessage(): string | undefined {
    return this.target.slotTakenMessage;
  }
  listPatients(options: PracticePatientListOptions): Observable<PageDto<PracticePatientDto>> {
    return this.target.listPatients(options);
  }
  getPatient(patientId: string): Observable<PracticePatientDto> {
    return this.target.getPatient(patientId);
  }
  reconcileMrsPatient(patientId: string, idempotencyKey: string): Observable<PracticePatientReconciliationDto> {
    return this.target.reconcileMrsPatient(patientId, idempotencyKey);
  }
  listLocations(): Observable<readonly PracticeLocationResponse[]> {
    return this.target.listLocations();
  }
  getAppointmentAvailability(patientId: string, practiceLocationId: string, from: string, to: string): Observable<AvailabilityResponse> {
    return this.target.getAppointmentAvailability(patientId, practiceLocationId, from, to);
  }
  createAppointment(
    patientId: string,
    request: { readonly practiceLocationId: string; readonly startTime: string; readonly endTime: string },
    idempotencyKey: string,
  ): Observable<PracticePatientAppointmentDto> {
    return this.target.createAppointment(patientId, request, idempotencyKey);
  }
}

export const QUICK_BOOKING_GATEWAY = new InjectionToken<QuickBookingGateway>('OMNICARE_QUICK_BOOKING_GATEWAY', {
  providedIn: 'root',
  factory: () => inject(WorkspaceBookingGateway),
});
