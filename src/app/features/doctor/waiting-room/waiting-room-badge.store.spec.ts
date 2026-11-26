import { signal, type WritableSignal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Subject, of } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { AuthTokenStore } from '../../../core/auth/auth-token.store';
import type { ScheduledCareEvent } from '../../../core/realtime/live-event.models';
import { RealtimeService } from '../../../core/realtime/realtime.service';
import { WAITING_ROOM_API } from './waiting-room-api.token';
import { WaitingRoomBadgeStore } from './waiting-room-badge.store';
import { WaitingRoomPracticeResolver } from './waiting-room-practice-resolver';
import { practiceMemoryKey, readRememberedPractice, rememberPractice } from './waiting-room-practice-memory';
import { todayFixture } from './testing/waiting-room.fixtures';

describe('WaitingRoomBadgeStore (menu badge)', () => {
  let user: WritableSignal<{ id: string } | null>;
  let events: Subject<ScheduledCareEvent>;
  let api: { today: ReturnType<typeof vi.fn> };
  // The resolver (remembered if valid, else primary, else first) is covered by its own spec; here it mirrors the memory.
  const resolver = { resolve: vi.fn(async (userId: string) => readRememberedPractice(userId)) };

  beforeEach(() => {
    localStorage.clear();
    user = signal<{ id: string } | null>({ id: 'u1' });
    events = new Subject<ScheduledCareEvent>();
    api = { today: vi.fn(() => of(todayFixture(new Date('2031-04-08T09:00:00Z')))) };
    TestBed.configureTestingModule({
      providers: [
        { provide: WAITING_ROOM_API, useValue: api },
        { provide: WaitingRoomPracticeResolver, useValue: resolver },
        { provide: AuthTokenStore, useValue: { user } },
        { provide: RealtimeService, useValue: { scheduledCareEvents$: events.asObservable() } },
      ],
    });
  });

  afterEach(() => {
    localStorage.clear();
    TestBed.resetTestingModule();
  });

  it('shows no badge, and calls nothing, while no practice is remembered', async () => {
    const store = TestBed.inject(WaitingRoomBadgeStore);
    store.report(5);

    store.start();
    await Promise.resolve();

    expect(api.today).not.toHaveBeenCalled();
    expect(store.waitingCount()).toBe(0);
  });

  it('asks /today for the remembered practice and mirrors the waiting count', async () => {
    rememberPractice('u1', 'loc-7');
    const store = TestBed.inject(WaitingRoomBadgeStore);

    store.start();
    await Promise.resolve();
    await Promise.resolve();

    expect(api.today).toHaveBeenCalledWith('loc-7');
    expect(store.waitingCount()).toBe(3);
  });

  it('refreshes on WAITING_ROOM_CHANGED only', async () => {
    rememberPractice('u1', 'loc-7');
    const store = TestBed.inject(WaitingRoomBadgeStore);
    store.start();
    await Promise.resolve();
    const base = { eventId: 'e', resourceType: 'APPOINTMENT', resourceId: 'a', version: 1, occurredAt: 'x' } as const;

    events.next({ ...base, eventType: 'APPOINTMENT_CREATED' });
    await Promise.resolve();
    expect(api.today).toHaveBeenCalledTimes(1);
    events.next({ ...base, eventId: 'e2', eventType: 'WAITING_ROOM_CHANGED' });
    await Promise.resolve();
    expect(api.today).toHaveBeenCalledTimes(2);
  });

  it('keeps the practice per user', () => {
    rememberPractice('u1', 'loc-1');
    rememberPractice('u2', 'loc-2');

    expect(readRememberedPractice('u1')).toBe('loc-1');
    expect(readRememberedPractice('u2')).toBe('loc-2');
    expect(readRememberedPractice('u3')).toBeNull();
    expect(readRememberedPractice(null)).toBeNull();
    expect(localStorage.getItem(practiceMemoryKey('u1'))).toBe('loc-1');
  });

  it('only mirrors a positive waiting count', () => {
    const store = TestBed.inject(WaitingRoomBadgeStore);

    store.report(3);
    expect(store.waitingCount()).toBe(3);
    store.report(-2);
    expect(store.waitingCount()).toBe(0);
    store.report(Number.NaN);
    expect(store.waitingCount()).toBe(0);
  });
});
