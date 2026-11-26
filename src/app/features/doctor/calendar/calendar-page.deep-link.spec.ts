import { registerLocaleData } from '@angular/common';
import enGb from '@angular/common/locales/en-GB';
import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ActivatedRoute, ParamMap, Router, convertToParamMap } from '@angular/router';
import { en_GB, provideNzI18n } from 'ng-zorro-antd/i18n';
import { provideNzIcons } from 'ng-zorro-antd/icon';
import { BehaviorSubject, of } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { OMNICARE_ICONS } from '../../../app.icons';
import { RealtimeService } from '../../../core/realtime/realtime.service';
import { ActiveConsultationStore } from '../active-consultation.store';
import { AppointmentApiService } from '../appointment-api.service';
import { ScheduledCareApiService } from '../scheduled-care/scheduled-care-api.service';
import { ScheduledCareFacade } from '../scheduled-care/scheduled-care.facade';
import { CalendarDetailPanel } from './calendar-detail-panel';
import { CalendarPage } from './calendar-page';

registerLocaleData(enGb);

const FIRST = '0d9e8f7a-6b5c-4d3e-9f21-a0b1c2d3e4f5';
const SECOND = '7a1b2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d';

/** G-9 A1-fix (F-5): « Calendrier » opens the appointment named by `appointmentId`. */
describe('CalendarPage appointmentId deep link', () => {
  let fixture: ComponentFixture<CalendarPage>;
  let queryParams: BehaviorSubject<ParamMap>;
  let openWith: ReturnType<typeof vi.spyOn>;

  async function render(initial: Record<string, string>): Promise<void> {
    queryParams = new BehaviorSubject(convertToParamMap(initial));
    openWith = vi.spyOn(CalendarDetailPanel.prototype, 'openWith').mockImplementation(() => {});
    await TestBed.configureTestingModule({
      imports: [CalendarPage],
      providers: [
        provideNzI18n(en_GB),
        provideNzIcons(OMNICARE_ICONS),
        { provide: Router, useValue: { navigate: vi.fn() } },
        { provide: ActivatedRoute, useValue: { queryParamMap: queryParams.asObservable() } },
        {
          provide: AppointmentApiService,
          useValue: {
            listRules: vi.fn(() => of([])),
            listExceptions: vi.fn(() => of([])),
            addException: vi.fn(),
            deleteException: vi.fn(),
          },
        },
        {
          provide: ScheduledCareApiService,
          useValue: {
            getDoctorScheduledCare: vi.fn((from: string, to: string) =>
              of({ generatedAt: from, from, to, items: [] }),
            ),
          },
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
            startScheduledAppointment: vi.fn(),
          },
        },
        { provide: RealtimeService, useValue: { health: vi.fn(() => signal('live')) } },
      ],
    }).compileComponents();
    fixture = TestBed.createComponent(CalendarPage);
    fixture.detectChanges();
    await fixture.whenStable();
  }

  beforeEach(() => TestBed.resetTestingModule());

  afterEach(() => {
    fixture?.destroy();
    openWith.mockRestore();
    TestBed.resetTestingModule();
  });

  it('opens the appointment on first load', async () => {
    await render({ appointmentId: FIRST });
    expect(openWith).toHaveBeenCalledExactlyOnceWith(FIRST);
  });

  it('opens a second appointment while the page is already open', async () => {
    await render({ appointmentId: FIRST });
    queryParams.next(convertToParamMap({ appointmentId: SECOND }));
    expect(openWith).toHaveBeenCalledTimes(2);
    expect(openWith).toHaveBeenLastCalledWith(SECOND);
  });

  it('opens nothing without an id, then the id given later', async () => {
    await render({});
    expect(openWith).not.toHaveBeenCalled();
    queryParams.next(convertToParamMap({ appointmentId: FIRST }));
    expect(openWith).toHaveBeenCalledExactlyOnceWith(FIRST);
  });

  it('does not reopen for an unrelated query change with the same id', async () => {
    await render({ appointmentId: FIRST });
    queryParams.next(convertToParamMap({ appointmentId: FIRST, other: 'x' }));
    expect(openWith).toHaveBeenCalledOnce();
  });

  it('stops listening when the page is destroyed', async () => {
    await render({ appointmentId: FIRST });
    fixture.destroy();
    queryParams.next(convertToParamMap({ appointmentId: SECOND }));
    expect(openWith).toHaveBeenCalledOnce();
  });
});
