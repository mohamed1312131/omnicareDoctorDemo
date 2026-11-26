import { Injectable, Injector, computed, inject, untracked } from '@angular/core';

import { AuthTokenStore } from '../../core/auth/auth-token.store';
import type { SecretaryPermission } from './secretary/secretary-api.models';
import { SecretaryContextStore } from './secretary/secretary-context.store';

/** Every capability a template, guard or rule may ask. */
export type WorkspaceCapability =
  | 'viewAgenda'
  | 'createAppointment'
  | 'rescheduleAppointment'
  | 'cancelAppointment'
  | 'seePhone'
  | 'checkIn'
  | 'createPatient'
  | 'manageRequests'
  | 'editSchedule'
  | 'configureWaitingRoom'
  | 'seePrices'
  | 'addWalkIn'
  | 'callPatient'
  // Never delegable: a secretary can never have these, whatever the doctor grants.
  | 'startConsultation'
  | 'openPatientFile'
  | 'seeMotif';

const PERMISSION_OF: Readonly<Record<string, SecretaryPermission>> = {
  viewAgenda: 'VIEW_AGENDA',
  createAppointment: 'CREATE_APPOINTMENT',
  rescheduleAppointment: 'RESCHEDULE_APPOINTMENT',
  cancelAppointment: 'CANCEL_APPOINTMENT',
  seePhone: 'VIEW_PATIENT_CONTACT',
  checkIn: 'MANAGE_CHECK_IN',
  createPatient: 'CREATE_PATIENT',
  manageRequests: 'MANAGE_BOOKING_REQUESTS',
  editSchedule: 'MANAGE_SCHEDULE',
  configureWaitingRoom: 'MANAGE_WAITING_ROOM_SETTINGS',
  seePrices: 'VIEW_PRICES',
};

/**
 * ONE source of truth for « what may this user do on the doctor's screens » (G-7 phase 2).
 *
 * - DOCTOR: every capability is true by construction (a role short-circuit, no async input).
 * - SECRETARY: derived from the permissions of `/secretary/me`; while that is loading, failed or absent,
 *   everything is false (fail closed). The three clinical capabilities are always false for her.
 * - anyone else: false.
 *
 * This only mirrors the server, which stays authoritative (403 / 404).
 */
@Injectable({ providedIn: 'root' })
export class WorkspaceCapabilities {
  private readonly tokens = inject(AuthTokenStore);
  private readonly injector = inject(Injector);
  /**
   * The secretary's context is resolved lazily, only once a SECRETARY is signed in: a doctor session (or any
   * test of a doctor screen) never instantiates it, so it never touches `/secretary/*`.
   */
  private secretaryStore: SecretaryContextStore | null = null;
  private get secretary(): SecretaryContextStore {
    // `untracked`: the store creates an effect in its constructor, which Angular refuses inside a computed.
    return (this.secretaryStore ??= untracked(() => this.injector.get(SecretaryContextStore)));
  }

  readonly isDoctor = computed(() => this.tokens.user()?.role === 'DOCTOR');
  readonly isSecretary = computed(() => this.tokens.user()?.role === 'SECRETARY');

  readonly viewAgenda = this.permission('viewAgenda');
  readonly createAppointment = this.permission('createAppointment');
  readonly rescheduleAppointment = this.permission('rescheduleAppointment');
  readonly cancelAppointment = this.permission('cancelAppointment');
  readonly seePhone = this.permission('seePhone');
  readonly checkIn = this.permission('checkIn');
  readonly createPatient = this.permission('createPatient');
  readonly manageRequests = this.permission('manageRequests');
  readonly editSchedule = this.permission('editSchedule');
  readonly configureWaitingRoom = this.permission('configureWaitingRoom');
  readonly seePrices = this.permission('seePrices');

  readonly startConsultation = computed(() => this.isDoctor());
  readonly openPatientFile = computed(() => this.isDoctor());
  readonly seeMotif = computed(() => this.isDoctor());

  /** Walk-in needs the waiting room AND the right to book. */
  readonly addWalkIn = computed(() => this.checkIn() && this.createAppointment());
  /** « Faire entrer » / « Rappeler » / « Annuler l'appel »: the doctor, or a secretary with MANAGE_CHECK_IN. */
  readonly callPatient = computed(() => this.checkIn());

  /** Any Paramètres section she may use. */
  readonly anySettings = computed(() => this.editSchedule() || this.configureWaitingRoom());

  /** `null` = every cabinet (the doctor, or a secretary on all cabinets); otherwise her cabinets only. */
  readonly practiceIds = computed<ReadonlySet<string> | null>(() => {
    if (!this.isSecretary() || this.secretary.allPracticeLocations()) return null;
    return new Set(this.secretary.practices().map((practice) => practice.id));
  });

  /** Strict check (routes, guards): true only for a DOCTOR or a SECRETARY holding it. Fails closed for anyone else. */
  has(capability: WorkspaceCapability): boolean {
    return this[capability]();
  }

  /**
   * Screen check (templates inside the doctor workspace): only a SECRETARY is ever restricted, and she fails
   * closed until `/secretary/me` has loaded. Everyone who reaches a doctor screen (the route guards already
   * refuse the others) keeps every control, so the doctor's screens never depend on an asynchronous input.
   */
  allows(capability: WorkspaceCapability): boolean {
    return !this.isSecretary() || this.has(capability);
  }

  private permission(capability: keyof typeof PERMISSION_OF) {
    return computed(() => {
      if (this.isDoctor()) return true;
      if (!this.isSecretary()) return false;
      return this.secretary.can(PERMISSION_OF[capability]);
    });
  }
}
