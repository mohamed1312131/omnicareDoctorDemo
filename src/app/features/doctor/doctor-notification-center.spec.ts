import { TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';
import { Observable, Subject, of, throwError } from 'rxjs';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import type {
  NotificationItemDto,
  NotificationListResponseDto,
  UnreadCountResponseDto,
} from './appointment-api.models';
import { DoctorNotificationApiService } from './doctor-notification-api.service';
import { DoctorNotificationCenter } from './doctor-notification-center';
import { NOTIFICATION_DESTINATION_UNAVAILABLE } from './doctor-notification-routes';

const REQUEST_ID = '6f1c2a10-1b2c-4d3e-8f90-0a1b2c3d4e5f';
const APPOINTMENT_ID = '0d9e8f7a-6b5c-4d3e-9f21-a0b1c2d3e4f5';

function notification(overrides: Partial<NotificationItemDto> = {}): NotificationItemDto {
  return {
    id: 'n-1',
    type: 'DOCTOR_BOOKING_REQUEST_CREATED',
    priority: 'MEDIUM',
    category: 'APPOINTMENT',
    titleFr: 'Nouvelle demande de rendez-vous',
    bodyFr: 'Nouvelle demande pour le vendredi 20 novembre à 10:30.',
    titleAr: '',
    bodyAr: '',
    deepLinkPayload: { request_id: REQUEST_ID },
    read: false,
    createdAt: '2026-11-17T08:30:00.123456Z',
    ...overrides,
  };
}

function listOf(items: readonly NotificationItemDto[]): NotificationListResponseDto {
  return {
    items,
    page: 0,
    pageSize: 20,
    totalElements: items.length,
    unreadCount: items.filter((item) => !item.read).length,
  };
}

interface ApiFake {
  calls: string[];
  list: ReturnType<typeof vi.fn<() => Observable<NotificationListResponseDto>>>;
  unreadCount: ReturnType<typeof vi.fn<() => Observable<UnreadCountResponseDto>>>;
  markRead: ReturnType<typeof vi.fn<(id: string) => Observable<void>>>;
  markAllRead: ReturnType<typeof vi.fn<(upTo: string) => Observable<{ updated: number }>>>;
}

function setup(items: readonly NotificationItemDto[] = [notification()], count = 1) {
  const calls: string[] = [];
  const api: ApiFake = {
    calls,
    list: vi.fn(() => {
      calls.push('list');
      return of(listOf(items));
    }),
    unreadCount: vi.fn(() => {
      calls.push('unreadCount');
      return of({ unreadCount: count });
    }),
    markRead: vi.fn((id: string) => {
      calls.push(`markRead:${id}`);
      return of(undefined);
    }),
    markAllRead: vi.fn((upTo: string) => {
      calls.push(`markAllRead:${upTo}`);
      return of({ updated: 1 });
    }),
  };
  const router = {
    navigate: vi.fn((commands: unknown[]) => {
      calls.push(`navigate:${String(commands[0])}`);
      return Promise.resolve(true);
    }),
  };
  TestBed.configureTestingModule({
    providers: [
      DoctorNotificationCenter,
      { provide: DoctorNotificationApiService, useValue: api },
      { provide: Router, useValue: router },
    ],
  });
  return { center: TestBed.inject(DoctorNotificationCenter), api, router, calls };
}

describe('DoctorNotificationCenter', () => {
  beforeEach(() => TestBed.resetTestingModule());

  describe('bell count', () => {
    it('comes from GET unread-count', () => {
      const { center, api } = setup([], 4);
      center.refreshUnreadCount();
      expect(api.unreadCount).toHaveBeenCalledOnce();
      expect(center.unread()).toBe(4);
      expect(center.triggerLabel()).toBe('Notifications, 4 non lues');
    });

    it('reloads when the tab becomes visible again', () => {
      const { center, api } = setup([], 2);
      center.onVisible();
      expect(api.unreadCount).toHaveBeenCalledOnce();
      expect(center.unread()).toBe(2);
    });

    it('reloads on a realtime event (and reloads the open list)', () => {
      const { center, api } = setup();
      center.onRealtimeChange();
      expect(api.unreadCount).toHaveBeenCalledTimes(1);
      expect(api.list).not.toHaveBeenCalled();

      center.setPanelOpen(true);
      api.list.mockClear();
      api.unreadCount.mockClear();
      center.onRealtimeChange();
      expect(api.list).toHaveBeenCalledOnce();
      expect(api.unreadCount).toHaveBeenCalledOnce();
    });

    it('reloads when the panel closes, by the popover or the close button', () => {
      const { center, api } = setup();
      center.setPanelOpen(true);
      api.unreadCount.mockClear();
      center.setPanelOpen(false);
      expect(api.unreadCount).toHaveBeenCalledOnce();

      center.setPanelOpen(true);
      api.unreadCount.mockClear();
      center.closePanel();
      expect(api.unreadCount).toHaveBeenCalledOnce();
    });

    it('reloads after a read, and after a failed read restores the item', () => {
      const { center, api } = setup([notification({ type: 'UNKNOWN' })], 0);
      center.setPanelOpen(true);
      api.unreadCount.mockClear();
      center.open(center.items()[0]);
      expect(api.unreadCount).toHaveBeenCalledOnce();
      expect(center.unread()).toBe(0);

      api.markRead.mockReturnValueOnce(throwError(() => new Error('offline')));
      api.unreadCount.mockReturnValue(of({ unreadCount: 1 }));
      center.items.set([notification({ id: 'n-2', type: 'UNKNOWN' })]);
      center.open(center.items()[0]);
      expect(center.items()[0].read).toBe(false);
      expect(center.unread()).toBe(1);
    });

    it('reloads after « Tout marquer comme lu », also when it fails', () => {
      const { center, api } = setup();
      center.setPanelOpen(true);
      api.unreadCount.mockClear();
      center.markAllRead();
      expect(api.unreadCount).toHaveBeenCalledOnce();

      api.markAllRead.mockReturnValueOnce(throwError(() => new Error('offline')));
      api.unreadCount.mockClear();
      center.markAllRead();
      expect(api.unreadCount).toHaveBeenCalledOnce();
      expect(center.updating()).toBe(false);
    });

    it('applies only the newest count response', () => {
      const { center, api } = setup();
      const first = new Subject<UnreadCountResponseDto>();
      const second = new Subject<UnreadCountResponseDto>();
      api.unreadCount.mockReturnValueOnce(first).mockReturnValueOnce(second);
      center.refreshUnreadCount();
      center.refreshUnreadCount();
      second.next({ unreadCount: 0 });
      first.next({ unreadCount: 5 });
      expect(center.unread()).toBe(0);
    });
  });

  describe('click', () => {
    it('marks read at once, then opens the request page', () => {
      const { center, router, calls } = setup();
      center.setPanelOpen(true);
      calls.length = 0;
      center.open(center.items()[0]);

      expect(calls.indexOf('markRead:n-1')).toBeLessThan(
        calls.indexOf('navigate:/doctor/requests'),
      );
      expect(router.navigate).toHaveBeenCalledWith(['/doctor/requests'], {
        queryParams: { requestId: REQUEST_ID },
      });
      expect(center.items()[0].read).toBe(true);
      expect(center.panelOpen()).toBe(false);
      expect(center.destinationMessage()).toBeNull();
    });

    it('opens the calendar for an appointment', () => {
      const { center, router } = setup([
        notification({
          type: 'APPOINTMENT_CANCELLED_BY_PATIENT',
          deepLinkPayload: { appointment_id: APPOINTMENT_ID },
        }),
      ]);
      center.setPanelOpen(true);
      center.open(center.items()[0]);
      expect(router.navigate).toHaveBeenCalledWith(['/doctor/calendar'], {
        queryParams: { appointmentId: APPOINTMENT_ID },
      });
    });

    it('does not send a read again for a notification already read', () => {
      const { center, api } = setup([notification({ read: true })]);
      center.setPanelOpen(true);
      center.open(center.items()[0]);
      expect(api.markRead).not.toHaveBeenCalled();
    });

    for (const [label, overrides] of [
      ['unknown type', { type: 'SOMETHING_NEW' }],
      ['missing id', { deepLinkPayload: null }],
      ['invalid id', { deepLinkPayload: { request_id: 'pas-un-identifiant' } }],
      ['no page', { type: 'URGENT_CABINET_REQUEST_TARGETED' }],
    ] as const) {
      it(`${label}: stays on the list with the message, still marked read`, () => {
        const { center, api, router } = setup([notification(overrides)]);
        center.setPanelOpen(true);
        center.open(center.items()[0]);

        expect(api.markRead).toHaveBeenCalledWith('n-1');
        expect(router.navigate).not.toHaveBeenCalled();
        expect(center.panelOpen()).toBe(true);
        expect(center.destinationMessage()).toBe(NOTIFICATION_DESTINATION_UNAVAILABLE);
        expect(NOTIFICATION_DESTINATION_UNAVAILABLE).toBe(
          'Cette destination n’est pas disponible.',
        );
      });
    }

    it('opens the list if it was closed, and the message goes away when it closes', () => {
      const { center } = setup();
      center.open(notification({ type: 'SOMETHING_NEW' }));
      expect(center.panelOpen()).toBe(true);
      center.closePanel();
      expect(center.destinationMessage()).toBeNull();
    });
  });

  describe('« Tout marquer comme lu »', () => {
    it('sends upTo = createdAt of the newest notification loaded, unchanged', () => {
      const { center, api } = setup([
        notification({ id: 'n-new', createdAt: '2026-11-17T08:30:00.123456Z' }),
        notification({ id: 'n-old', createdAt: '2026-11-17T08:00:00Z' }),
      ]);
      center.setPanelOpen(true);
      center.markAllRead();
      expect(api.markAllRead).toHaveBeenCalledWith('2026-11-17T08:30:00.123456Z');
      expect(center.items().every((item) => item.read)).toBe(true);
    });

    it('does nothing with nothing loaded', () => {
      const { center, api } = setup([]);
      center.setPanelOpen(true);
      center.markAllRead();
      expect(api.markAllRead).not.toHaveBeenCalled();
    });

    it('a notification that arrives meanwhile stays unread', () => {
      const { center, api } = setup([notification({ id: 'n-seen' })]);
      const response = new Subject<{ updated: number }>();
      api.markAllRead.mockReturnValueOnce(response);
      center.setPanelOpen(true);
      center.markAllRead();
      center.items.update((items) => [
        notification({ id: 'n-arrived', createdAt: '2026-11-17T08:30:00.123457Z' }),
        ...items,
      ]);
      response.next({ updated: 1 });

      expect(api.markAllRead).toHaveBeenCalledWith('2026-11-17T08:30:00.123456Z');
      expect(center.items().find((item) => item.id === 'n-arrived')?.read).toBe(false);
      expect(center.items().find((item) => item.id === 'n-seen')?.read).toBe(true);
    });
  });
});
