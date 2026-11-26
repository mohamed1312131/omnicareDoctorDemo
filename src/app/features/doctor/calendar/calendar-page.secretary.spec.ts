import { registerLocaleData } from '@angular/common';
import enGb from '@angular/common/locales/en-GB';
import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';
import { en_GB, provideNzI18n } from 'ng-zorro-antd/i18n';
import { provideNzIcons } from 'ng-zorro-antd/icon';
import { of } from 'rxjs';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { OMNICARE_ICONS } from '../../../app.icons';
import { RealtimeService } from '../../../core/realtime/realtime.service';
import { ActiveConsultationStore } from '../active-consultation.store';
import { AppointmentApiService } from '../appointment-api.service';
import { ScheduledCareApiService } from '../scheduled-care/scheduled-care-api.service';
import { ScheduledCareFacade } from '../scheduled-care/scheduled-care.facade';
import type { SecretaryPermission } from '../secretary/secretary-api.models';
import { doctorProviders, secretaryProviders } from '../testing/secretary-session.testing';
import { CalendarPage } from './calendar-page';

registerLocaleData(enGb);

/**
 * G-7 phase 2: the doctor's Calendrier rendered as a secretary. For each permission the element is present
 * with it and absent without it, and no doctor-only call is made.
 */
describe('CalendarPage as a secretary', () => {
  let fixture: ComponentFixture<CalendarPage>;
  let component: CalendarPage;
  let navigate: ReturnType<typeof vi.fn>;
  let startScheduledAppointment: ReturnType<typeof vi.fn>;
  let addException: ReturnType<typeof vi.fn>;

  let agendaItems: unknown[] = [];

  async function setup(session: ReturnType<typeof secretaryProviders>): Promise<void> {
    navigate = vi.fn();
    startScheduledAppointment = vi.fn();
    addException = vi.fn(() => of({}));
    await TestBed.configureTestingModule({
      imports: [CalendarPage],
      providers: [
        provideNzI18n(en_GB),
        provideNzIcons(OMNICARE_ICONS),
        ...session,
        { provide: Router, useValue: { navigate } },
        {
          provide: AppointmentApiService,
          useValue: { listRules: vi.fn(() => of([])), listExceptions: vi.fn(() => of([])), addException, deleteException: vi.fn(() => of(undefined)) },
        },
        {
          provide: ScheduledCareApiService,
          useValue: { getDoctorScheduledCare: vi.fn(() => of({ generatedAt: '', from: '', to: '', items: agendaItems })) },
        },
        {
          provide: ScheduledCareFacade,
          useValue: {
            projectionInvalidationEpoch: signal(0),
            commandLoading: signal(false),
            appointmentLoading: signal(false),
            appointmentError: signal(null),
            activeAppointment: signal(null),
            commandError: signal(null),
            openAppointment: vi.fn(),
            closeAppointment: vi.fn(),
            cancelAppointment: vi.fn(),
            openRequest: vi.fn(),
            closeRequest: vi.fn(),
            acceptRequest: vi.fn(),
            declineRequest: vi.fn(),
            proposeTime: vi.fn(),
            loadProposalAvailability: vi.fn(),
            activeRequest: signal(null),
            requestLoading: signal(false),
            requestError: signal(null),
            availability: signal([]),
            availabilityTimezone: signal('Africa/Tunis'),
            availabilityLoading: signal(false),
            availabilityError: signal(null),
          },
        },
        {
          provide: ActiveConsultationStore,
          useValue: {
            active: signal(null),
            loading: signal(false),
            error: signal(null),
            starting: signal(false),
            startError: signal(null),
            clearStartError: vi.fn(),
            startScheduledAppointment,
          },
        },
        { provide: RealtimeService, useValue: { health: vi.fn(() => signal('live')) } },
      ],
    }).compileComponents();
    fixture = TestBed.createComponent(CalendarPage);
    component = fixture.componentInstance;
    fixture.detectChanges();
  }

  afterEach(() => {
    fixture?.destroy();
    TestBed.resetTestingModule();
  });

  const text = (): string => (fixture.nativeElement.textContent as string).replace(/\s+/g, ' ');
  const hasButton = (label: string): boolean =>
    [...(fixture.nativeElement as HTMLElement).querySelectorAll('button')].some((button) => (button.textContent ?? '').includes(label));

  const READ_ONLY: readonly SecretaryPermission[] = ['VIEW_AGENDA'];

  it('shows « Modifier les horaires » and « Exception » only with MANAGE_SCHEDULE', async () => {
    await setup(secretaryProviders(READ_ONLY));
    expect(hasButton('Modifier les horaires')).toBe(false);
    expect(hasButton('Exception')).toBe(false);
    TestBed.resetTestingModule();

    await setup(secretaryProviders(['VIEW_AGENDA', 'MANAGE_SCHEDULE']));
    expect(hasButton('Modifier les horaires')).toBe(true);
    expect(hasButton('Exception')).toBe(true);
  });

  it('shows « Nouveau rendez-vous » only with CREATE_APPOINTMENT', async () => {
    await setup(secretaryProviders(READ_ONLY));
    expect(hasButton('Nouveau rendez-vous')).toBe(false);
    TestBed.resetTestingModule();

    await setup(secretaryProviders(['VIEW_AGENDA', 'CREATE_APPOINTMENT']));
    expect(hasButton('Nouveau rendez-vous')).toBe(true);
  });

  it('keeps every control for the doctor', async () => {
    await setup(doctorProviders() as ReturnType<typeof secretaryProviders>);
    expect(hasButton('Modifier les horaires')).toBe(true);
    expect(hasButton('Exception')).toBe(true);
    expect(hasButton('Nouveau rendez-vous')).toBe(true);
  });

  it('ignores the actions she may not trigger (a stray event never reaches the server)', async () => {
    await setup(secretaryProviders(READ_ONLY));

    component.handleViewAction({ kind: 'ADD_EXCEPTION' });
    component.handleViewAction({ kind: 'CONFIGURE_SCHEDULE' });
    component.handleViewAction({ kind: 'NEW_APPOINTMENT' });
    component.handleViewAction({ kind: 'NEW_APPOINTMENT_ON', date: '2031-04-08' });
    component.handleViewAction({ kind: 'DAY_ADD_SLOT', date: '2031-04-08', start: '09:00' });
    component.handleViewAction({ kind: 'DAY_MENU', date: '2031-04-08', command: 'CLOSE' });
    component.handleViewAction({ kind: 'DAY_START', id: 'a1' });
    component.handleViewAction({ kind: 'DAY_ACCEPT', id: 'r1' });

    expect(component.exceptionFormOpen()).toBe(false);
    expect(component.quickBookingOpen()).toBe(false);
    expect(navigate).not.toHaveBeenCalled();
    expect(startScheduledAppointment).not.toHaveBeenCalled();
    expect(addException).not.toHaveBeenCalled();
  });

  it('opens the booking drawer with CREATE_APPOINTMENT and the form with MANAGE_SCHEDULE', async () => {
    await setup(secretaryProviders(['VIEW_AGENDA', 'CREATE_APPOINTMENT', 'MANAGE_SCHEDULE']));

    component.handleViewAction({ kind: 'NEW_APPOINTMENT' });
    component.handleViewAction({ kind: 'ADD_EXCEPTION' });

    expect(component.quickBookingOpen()).toBe(true);
    expect(component.exceptionFormOpen()).toBe(true);
  });

  it('never starts a consultation for her, even with every permission', async () => {
    await setup(secretaryProviders(['VIEW_AGENDA', 'CREATE_APPOINTMENT', 'MANAGE_SCHEDULE', 'MANAGE_CHECK_IN', 'MANAGE_BOOKING_REQUESTS', 'CANCEL_APPOINTMENT']));

    await component.startAppointment('a1');
    component.handleViewAction({ kind: 'DAY_START', id: 'a1' });

    expect(startScheduledAppointment).not.toHaveBeenCalled();
    expect(text()).not.toContain('Démarrer');
    expect(text()).not.toContain('Voir le dossier');
  });

  it('ignores a click on an empty slot without CREATE_APPOINTMENT (no drawer, no hint)', async () => {
    await setup(secretaryProviders(READ_ONLY));

    component.onDateClick({ view: { type: 'timeGridWeek' }, allDay: false, date: new Date('2031-04-08T09:00:00Z') } as never);

    expect(component.quickBookingOpen()).toBe(false);
  });

  it('shows booking requests to her only with MANAGE_BOOKING_REQUESTS', async () => {
    const week = {
      start: new Date('2031-04-07T23:00:00.000Z'),
      end: new Date('2031-04-14T23:00:00.000Z'),
    };
    const show = (): void =>
      component.onDatesSet({ start: week.start, end: week.end, startStr: '', endStr: '', timeZone: 'Africa/Tunis', view: { type: 'timeGridWeek', title: 'x', currentStart: week.start, currentEnd: week.end } } as never);
    agendaItems = [
      { resourceType: 'APPOINTMENT', appointmentId: 'a1', requestId: null, subject: { subjectType: 'SELF', displayName: 'Zied Demo', relationship: null }, cabinet: { id: 'loc-1', name: 'Cabinet' }, status: 'CONFIRMED', start: '2031-04-08T08:00:00.000Z', end: '2031-04-08T08:30:00.000Z' },
      { resourceType: 'BOOKING_REQUEST', appointmentId: null, requestId: 'r1', subject: { subjectType: 'SELF', displayName: 'Zied Demo', relationship: null }, cabinet: { id: 'loc-1', name: 'Cabinet' }, status: 'PENDING_DOCTOR', start: '2031-04-08T09:00:00.000Z', end: '2031-04-08T09:30:00.000Z' },
    ];
    await setup(secretaryProviders(['VIEW_AGENDA']));
    show();
    expect(component.appointments()).toHaveLength(1);
    expect(component.requests()).toHaveLength(0);
    fixture.destroy();
    TestBed.resetTestingModule();

    await setup(secretaryProviders(['VIEW_AGENDA', 'MANAGE_BOOKING_REQUESTS']));
    show();
    expect(component.requests()).toHaveLength(1);
  });
});
