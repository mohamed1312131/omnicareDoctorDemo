import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ActivatedRoute, ParamMap, Router, convertToParamMap } from '@angular/router';
import { provideNzIcons } from 'ng-zorro-antd/icon';
import { BehaviorSubject, of } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { OMNICARE_ICONS } from '../../../app.icons';
import { BookingRequestDetailPanel } from '../scheduled-care/booking-request-detail-panel';
import { ScheduledCareApiService } from '../scheduled-care/scheduled-care-api.service';
import { ScheduledCareFacade } from '../scheduled-care/scheduled-care.facade';
import { RequestsPage } from './requests-page';

const FIRST = '6f1c2a10-1b2c-4d3e-8f90-0a1b2c3d4e5f';
const SECOND = '1a2b3c4d-5e6f-4a7b-8c9d-0e1f2a3b4c5d';

/** G-9 A1-fix (F-5): « Demandes » opens the request named by `requestId`. */
describe('RequestsPage requestId deep link', () => {
  let fixture: ComponentFixture<RequestsPage>;
  let queryParams: BehaviorSubject<ParamMap>;
  let openWith: ReturnType<typeof vi.spyOn>;

  async function render(initial: Record<string, string>): Promise<void> {
    queryParams = new BehaviorSubject(convertToParamMap(initial));
    openWith = vi
      .spyOn(BookingRequestDetailPanel.prototype, 'openWith')
      .mockImplementation(() => {});
    await TestBed.configureTestingModule({
      imports: [RequestsPage],
      providers: [
        provideNzIcons(OMNICARE_ICONS),
        { provide: Router, useValue: { navigate: vi.fn() } },
        { provide: ActivatedRoute, useValue: { queryParamMap: queryParams.asObservable() } },
        {
          provide: ScheduledCareApiService,
          useValue: {
            getDoctorScheduledCare: vi.fn(() =>
              of({
                generatedAt: '2026-11-18T10:00:00Z',
                from: '2026-11-17T10:00:00Z',
                to: '2027-01-17T10:00:00Z',
                items: [],
              }),
            ),
          },
        },
        {
          provide: ScheduledCareFacade,
          useValue: {
            projectionInvalidationEpoch: signal(0),
            commandLoading: signal(false),
            commandError: signal(null),
            activeRequest: signal(null),
            requestLoading: signal(false),
            requestError: signal(null),
            availability: signal([]),
            availabilityTimezone: signal('Africa/Tunis'),
            availabilityLoading: signal(false),
            availabilityError: signal(null),
            openRequest: vi.fn(),
            closeRequest: vi.fn(),
            acceptRequest: vi.fn(),
            declineRequest: vi.fn(),
            proposeTime: vi.fn(),
            loadProposalAvailability: vi.fn(),
          },
        },
      ],
    }).compileComponents();
    fixture = TestBed.createComponent(RequestsPage);
    fixture.detectChanges();
    await fixture.whenStable();
  }

  beforeEach(() => TestBed.resetTestingModule());

  afterEach(() => {
    fixture?.destroy();
    openWith.mockRestore();
    TestBed.resetTestingModule();
  });

  it('opens the request on first load', async () => {
    await render({ requestId: FIRST });
    expect(openWith).toHaveBeenCalledExactlyOnceWith(FIRST);
  });

  it('opens a second request while the page is already open', async () => {
    await render({ requestId: FIRST });
    queryParams.next(convertToParamMap({ requestId: SECOND }));
    expect(openWith).toHaveBeenCalledTimes(2);
    expect(openWith).toHaveBeenLastCalledWith(SECOND);
  });

  it('opens nothing without an id, then the id given later', async () => {
    await render({});
    expect(openWith).not.toHaveBeenCalled();
    queryParams.next(convertToParamMap({ requestId: FIRST }));
    expect(openWith).toHaveBeenCalledExactlyOnceWith(FIRST);
  });

  it('does not reopen for an unrelated query change with the same id', async () => {
    await render({ requestId: FIRST });
    queryParams.next(convertToParamMap({ requestId: FIRST, other: 'x' }));
    expect(openWith).toHaveBeenCalledOnce();
  });

  it('stops listening when the page is destroyed', async () => {
    await render({ requestId: FIRST });
    fixture.destroy();
    queryParams.next(convertToParamMap({ requestId: SECOND }));
    expect(openWith).toHaveBeenCalledOnce();
  });
});
