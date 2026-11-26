import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { en_GB, provideNzI18n } from 'ng-zorro-antd/i18n';
import { provideNzIcons } from 'ng-zorro-antd/icon';
import { of } from 'rxjs';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { OMNICARE_ICONS } from '../../../app.icons';
import { ActiveConsultationStore } from '../active-consultation.store';
import type { Appointment, BookingRequest, DoctorScheduledCareItem } from '../scheduled-care/scheduled-care.models';
import { ScheduledCareFacade } from '../scheduled-care/scheduled-care.facade';
import type { SecretaryPermission } from '../secretary/secretary-api.models';
import { doctorProviders, secretaryProviders } from '../testing/secretary-session.testing';
import { WAITING_ROOM_API } from '../waiting-room/waiting-room-api.token';
import { CalendarDetailPanel } from './calendar-detail-panel';
import { CalendarPreferencesStore } from './calendar-preferences.store';

const PHONE = '+216 20 123 456';
const START = new Date(Date.now() - 3_600_000).toISOString();

function detail(overrides: Partial<Appointment> = {}): Appointment {
  return {
    appointmentId: 'appointment-1', sourceBookingRequestId: null, version: 3, status: 'CONFIRMED',
    doctor: { doctorId: 'doctor-1', displayName: 'Dr Test', specialty: null },
    subject: { subjectType: 'PRACTICE_PATIENT', familyMemberId: null, displayName: 'Test Patient', relationship: null },
    cabinet: { practiceLocationId: 'cabinet-1', name: 'Cabinet Test', address: '', city: '', governorate: '', timezone: 'Africa/Tunis' },
    slot: { start: START, end: START, durationMinutes: 30, timezone: 'Africa/Tunis' },
    quotedPrice: null, confirmedAt: START, createdAt: START, updatedAt: START, cancellation: null, intakeStatus: null,
    availableActions: ['CANCEL_APPOINTMENT'],
    practicePatient: { practicePatientId: 'patient-7', dateOfBirth: null, sex: null, phone: PHONE, email: null, address: null },
    consultationReason: 'Toux persistante',
    ...overrides,
  };
}

function request(): BookingRequest {
  return {
    requestId: 'request-1', version: 2, status: 'PENDING_DOCTOR',
    subject: { subjectType: 'SELF', familyMemberId: null, displayName: 'Test Patient', relationship: null },
    cabinet: { practiceLocationId: 'cabinet-1', name: 'Cabinet Test', address: '', city: '', governorate: '', timezone: 'Africa/Tunis' },
    originalRequestedSlot: { start: START, end: START }, proposedSlot: null,
    activeSlot: { start: START, end: START, durationMinutes: 30 }, createdAt: START, responseDeadline: START, patientResponseDeadline: null,
    confirmedAppointmentId: null, cancellation: null, expiredAt: null, expiryReason: null, slotReleased: false,
    availableActions: ['ACCEPT_REQUEST', 'PROPOSE_NEW_TIME', 'DECLINE_REQUEST'], updatedAt: START,
  };
}

/** G-7 phase 2: the doctor's appointment / request panel, rendered as a secretary. */
describe('CalendarDetailPanel as a secretary', () => {
  let fixture: ComponentFixture<CalendarDetailPanel>;
  let panel: CalendarDetailPanel;
  let activeAppointment: ReturnType<typeof signal<Appointment | null>>;
  let activeRequest: ReturnType<typeof signal<BookingRequest | null>>;
  let care: Record<string, ReturnType<typeof vi.fn>>;

  async function mount(session: ReturnType<typeof secretaryProviders>): Promise<void> {
    activeAppointment = signal<Appointment | null>(null);
    activeRequest = signal<BookingRequest | null>(null);
    care = {
      invalidateProjections: vi.fn(), openAppointment: vi.fn(), closeAppointment: vi.fn(), cancelAppointment: vi.fn(),
      openRequest: vi.fn(), closeRequest: vi.fn(), acceptRequest: vi.fn(), declineRequest: vi.fn(), proposeTime: vi.fn(), loadProposalAvailability: vi.fn(),
    };
    await TestBed.configureTestingModule({
      imports: [CalendarDetailPanel],
      providers: [
        provideRouter([]),
        provideNzI18n(en_GB),
        provideNzIcons(OMNICARE_ICONS),
        ...session,
        { provide: WAITING_ROOM_API, useValue: { noShow: vi.fn(() => of(undefined)) } },
        { provide: CalendarPreferencesStore, useValue: { discreet: signal(false) } },
        {
          provide: ScheduledCareFacade,
          useValue: {
            ...care,
            appointmentLoading: signal(false), appointmentError: signal(null), activeAppointment,
            requestLoading: signal(false), requestError: signal(null), activeRequest,
            commandLoading: signal(false), commandError: signal(null),
            availability: signal([]), availabilityTimezone: signal('Africa/Tunis'), availabilityLoading: signal(false), availabilityError: signal(null),
          },
        },
        {
          provide: ActiveConsultationStore,
          useValue: { active: signal(null), loading: signal(false), error: signal(null), starting: signal(false), startError: signal(null), clearStartError: vi.fn(), startScheduledAppointment: vi.fn() },
        },
      ],
    }).compileComponents();
    vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    fixture = TestBed.createComponent(CalendarDetailPanel);
    panel = fixture.componentInstance;
  }

  afterEach(() => {
    fixture?.destroy();
    TestBed.resetTestingModule();
  });

  const actions = (): string[] =>
    [...document.querySelectorAll('.cal-panel__actions oc-button, .cal-panel__actions a')].map((element) => (element.textContent ?? '').replace(/\s+/g, ' ').trim());
  const body = (): string => (document.body.textContent ?? '').replace(/\s+/g, ' ');

  function openAppointment(overview: DoctorScheduledCareItem | null = null, appointment = detail()): void {
    activeAppointment.set(appointment);
    panel.openWith(overview ?? 'appointment-1');
    fixture.detectChanges();
  }

  const ONLY_VIEW: readonly SecretaryPermission[] = ['VIEW_AGENDA'];

  it('never shows the motif, « Démarrer la consultation » or « Voir le dossier » — whatever she is granted', async () => {
    await mount(secretaryProviders(['VIEW_AGENDA', 'VIEW_PATIENT_CONTACT', 'MANAGE_CHECK_IN', 'CANCEL_APPOINTMENT', 'MANAGE_BOOKING_REQUESTS', 'VIEW_PRICES', 'CREATE_PATIENT']));
    openAppointment();

    expect(body()).not.toContain('Motif de consultation');
    expect(body()).not.toContain('Toux persistante');
    expect(actions()).not.toContain('Démarrer la consultation');
    expect(actions()).not.toContain('Voir le dossier');
    expect(actions()).not.toContain('Continuer ce rendez-vous');
  });

  it('shows the phone and « Appeler » only with VIEW_PATIENT_CONTACT, and never « Non renseigné » for hidden data', async () => {
    await mount(secretaryProviders(ONLY_VIEW));
    openAppointment();
    expect(body()).not.toContain(PHONE);
    expect(body()).not.toContain('Téléphone');
    expect(body()).not.toContain('Non renseigné');
    expect(actions()).not.toContain('Appeler');
    fixture.destroy();
    TestBed.resetTestingModule();

    await mount(secretaryProviders(['VIEW_AGENDA', 'VIEW_PATIENT_CONTACT']));
    openAppointment();
    expect(body()).toContain(PHONE);
    expect(actions()).toContain('Appeler');
  });

  it('offers « Annuler le rendez-vous » only with CANCEL_APPOINTMENT, with « Demande du patient » among her reasons', async () => {
    await mount(secretaryProviders(ONLY_VIEW));
    openAppointment();
    expect(actions()).not.toContain('Annuler le rendez-vous');
    fixture.destroy();
    TestBed.resetTestingModule();

    await mount(secretaryProviders(['VIEW_AGENDA', 'CANCEL_APPOINTMENT']));
    openAppointment();
    expect(actions()).toContain('Annuler le rendez-vous');
    panel.showCancel.set(true);
    fixture.detectChanges();
    expect(panel.cancelReasons().map((reason) => reason.code)).toEqual(['PATIENT_REQUESTED', 'CABINET_UNAVAILABLE', 'DOCTOR_UNAVAILABLE', 'SCHEDULE_CONFLICT']);
    panel.setCancelReason('PATIENT_REQUESTED');
    panel.submitCancel();
    expect(care['cancelAppointment']).toHaveBeenCalledExactlyOnceWith('PATIENT_REQUESTED');
  });

  it('offers « Marquer absent » only with MANAGE_CHECK_IN', async () => {
    const overview = {
      resourceType: 'APPOINTMENT', appointmentId: 'appointment-1', status: 'CONFIRMED', arrivedAt: null, start: START,
      subject: { subjectType: 'PRACTICE_PATIENT', displayName: 'Test Patient' },
    } as unknown as DoctorScheduledCareItem;
    await mount(secretaryProviders(ONLY_VIEW));
    openAppointment(overview);
    expect(actions()).not.toContain('Marquer absent');
    fixture.destroy();
    TestBed.resetTestingModule();

    await mount(secretaryProviders(['VIEW_AGENDA', 'MANAGE_CHECK_IN']));
    openAppointment(overview);
    expect(actions()).toContain('Marquer absent');
  });

  it('shows the request actions only with MANAGE_BOOKING_REQUESTS', async () => {
    await mount(secretaryProviders(ONLY_VIEW));
    activeRequest.set(request());
    panel.openRequest('request-1');
    fixture.detectChanges();
    expect(actions()).toEqual(['Fermer']);
    fixture.destroy();
    TestBed.resetTestingModule();

    await mount(secretaryProviders(['VIEW_AGENDA', 'MANAGE_BOOKING_REQUESTS']));
    activeRequest.set(request());
    panel.openRequest('request-1');
    fixture.detectChanges();
    expect(actions()).toEqual(['Accepter', 'Proposer un autre horaire', 'Refuser', 'Fermer']);
  });

  it('keeps every doctor control for the doctor (baseline)', async () => {
    await mount(doctorProviders() as ReturnType<typeof secretaryProviders>);
    openAppointment();

    expect(body()).toContain('Toux persistante');
    expect(actions()).toEqual(['Démarrer la consultation', 'Voir le dossier', 'Appeler', 'Annuler le rendez-vous', 'Fermer']);
  });
});
