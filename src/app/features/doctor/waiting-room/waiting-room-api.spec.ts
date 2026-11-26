import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { WaitingRoomHttpApi } from './waiting-room-api';
import { WAITING_ROOM_API } from './waiting-room-api.token';
import { WaitingRoomMockApi, waitingRoomMockEnabled } from './waiting-room-mock.api';
import { todayFixture } from './testing/waiting-room.fixtures';
import type { WalkInOutcome } from './waiting-room.models';

const BASE = '/api/v1/waiting-room';

describe('WaitingRoomHttpApi', () => {
  let api: WaitingRoomHttpApi;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    api = TestBed.inject(WaitingRoomHttpApi);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('reads today without a practice, then with one', () => {
    const fixture = todayFixture(new Date('2031-04-08T09:00:00Z'));
    let result: unknown;
    api.today(null).subscribe((value) => (result = value));
    const first = http.expectOne((req) => req.url === `${BASE}/today`);
    expect(first.request.method).toBe('GET');
    expect(first.request.params.has('practiceLocationId')).toBe(false);
    first.flush(fixture);
    expect(result).toEqual(fixture);

    api.today('loc-2').subscribe();
    const second = http.expectOne((req) => req.url === `${BASE}/today`);
    expect(second.request.params.get('practiceLocationId')).toBe('loc-2');
    second.flush(fixture);
  });

  it('sends check-in with the practice, the version and an Idempotency-Key, and answers void', () => {
    let done = false;
    api.checkIn('ap 1', 'loc-1', 4, 'key-1').subscribe(() => (done = true));
    const request = http.expectOne(`${BASE}/appointments/ap%201/check-in`);
    expect(request.request.method).toBe('POST');
    expect(request.request.headers.get('Idempotency-Key')).toBe('key-1');
    expect(request.request.body).toEqual({ practiceLocationId: 'loc-1', version: 4 });
    request.flush(null, { status: 204, statusText: 'No Content' });
    expect(done).toBe(true);
  });

  it.each([
    ['undo', 'undo'],
    ['call', 'call'],
    ['uncall', 'uncall'],
    ['defer', 'defer'],
    ['leave', 'leave'],
  ] as const)('sends %s on a check-in with the version and an Idempotency-Key', (method, path) => {
    api[method]('ci-1', 7, `key-${method}`).subscribe();
    const request = http.expectOne(`${BASE}/check-ins/ci-1/${path}`);
    expect(request.request.method).toBe('POST');
    expect(request.request.headers.get('Idempotency-Key')).toBe(`key-${method}`);
    expect(request.request.body).toEqual({ version: 7 });
    request.flush(null, { status: 204, statusText: 'No Content' });
  });

  it('sends no-show with the version, and its undo with the version too (contract v1.1)', () => {
    api.noShow('ap-1', 4, 'k1').subscribe();
    const noShow = http.expectOne(`${BASE}/appointments/ap-1/no-show`);
    expect(noShow.request.body).toEqual({ version: 4 });
    expect(noShow.request.headers.get('Idempotency-Key')).toBe('k1');
    noShow.flush(null, { status: 204, statusText: 'No Content' });

    api.undoNoShow('ap-1', 5, 'k2').subscribe();
    const undo = http.expectOne(`${BASE}/appointments/ap-1/no-show/undo`);
    expect(undo.request.body).toEqual({ version: 5 });
    expect(undo.request.headers.get('Idempotency-Key')).toBe('k2');
    undo.flush(null, { status: 204, statusText: 'No Content' });
  });

  it('searches patients with the trimmed query', () => {
    api.searchPatients('  da  ').subscribe();
    const request = http.expectOne((req) => req.url === `${BASE}/patients`);
    expect(request.request.params.get('query')).toBe('da');
    request.flush([]);
  });

  it('creates a walk-in (201) with the body and an Idempotency-Key', () => {
    let outcome: WalkInOutcome | null = null;
    api.walkIn({ practiceLocationId: 'loc-1', patientId: 'p-1', allowExtraSlot: false }, 'wk-1').subscribe((value) => (outcome = value));
    const request = http.expectOne(`${BASE}/walk-ins`);
    expect(request.request.method).toBe('POST');
    expect(request.request.headers.get('Idempotency-Key')).toBe('wk-1');
    expect(request.request.body).toEqual({ practiceLocationId: 'loc-1', patientId: 'p-1', allowExtraSlot: false });
    request.flush({ appointmentId: 'a', checkInId: 'c', slotStart: '2031-04-08T09:00:00.000Z' }, { status: 201, statusText: 'Created' });
    expect(outcome).toEqual({ kind: 'CREATED', created: { appointmentId: 'a', checkInId: 'c', slotStart: '2031-04-08T09:00:00.000Z' } });
  });

  it('turns 409 WAITING_ROOM_DAY_FULL into an offer of the extra slot', () => {
    let outcome: WalkInOutcome | null = null;
    api
      .walkIn({ practiceLocationId: 'loc-1', patientId: 'p-2', allowExtraSlot: false }, 'wk-2')
      .subscribe((value) => (outcome = value));
    http
      .expectOne(`${BASE}/walk-ins`)
      .flush({ errorCode: 'WAITING_ROOM_DAY_FULL', extraSlotStart: '2031-04-08T15:30:00.000Z' }, { status: 409, statusText: 'Conflict' });
    expect(outcome).toEqual({ kind: 'DAY_FULL', extraSlotStart: '2031-04-08T15:30:00.000Z' });
  });

  it('turns 409 WAITING_ROOM_NO_SCHEDULE into its own outcome', () => {
    let outcome: WalkInOutcome | null = null;
    api.walkIn({ practiceLocationId: 'loc-1', patientId: 'p-2', allowExtraSlot: false }, 'wk-4').subscribe((value) => (outcome = value));
    http.expectOne(`${BASE}/walk-ins`).flush({ errorCode: 'WAITING_ROOM_NO_SCHEDULE' }, { status: 409, statusText: 'Conflict' });
    expect(outcome).toEqual({ kind: 'NO_SCHEDULE' });
  });

  it('turns 409 WAITING_ROOM_DAY_FULL without extraSlotStart into DAY_CLOSED (not an error)', () => {
    let outcome: WalkInOutcome | null = null;
    api.walkIn({ practiceLocationId: 'loc-1', patientId: 'p-2', allowExtraSlot: false }, 'wk-6').subscribe((value) => (outcome = value));
    http.expectOne(`${BASE}/walk-ins`).flush({ errorCode: 'WAITING_ROOM_DAY_FULL' }, { status: 409, statusText: 'Conflict' });
    expect(outcome).toEqual({ kind: 'DAY_CLOSED' });
  });

  it('never sends a newPatient: the walk-in body is {practiceLocationId, patientId, allowExtraSlot} (contract v1.2)', () => {
    api.walkIn({ practiceLocationId: 'loc-1', patientId: 'p-3', allowExtraSlot: true }, 'wk-5').subscribe();
    const request = http.expectOne(`${BASE}/walk-ins`);
    expect(Object.keys(request.request.body).sort()).toEqual(['allowExtraSlot', 'patientId', 'practiceLocationId']);
    request.flush({ appointmentId: 'a', checkInId: 'c', slotStart: 'x' }, { status: 201, statusText: 'Created' });
  });

  it('returns a « Parti » patient to the queue with the version and an Idempotency-Key', () => {
    api.returnToQueue('ci-22', 6, 'k-ret').subscribe();
    const request = http.expectOne(`${BASE}/check-ins/ci-22/return`);
    expect(request.request.method).toBe('POST');
    expect(request.request.body).toEqual({ version: 6 });
    expect(request.request.headers.get('Idempotency-Key')).toBe('k-ret');
    request.flush(null, { status: 204, statusText: 'No Content' });
  });

  it('lets other walk-in errors through', () => {
    let status = 0;
    api.walkIn({ practiceLocationId: 'loc-1', patientId: 'p', allowExtraSlot: false }, 'wk-3').subscribe({ error: (e) => (status = e.status) });
    http.expectOne(`${BASE}/walk-ins`).flush({ errorCode: 'WAITING_ROOM_STATE_CONFLICT' }, { status: 409, statusText: 'Conflict' });
    expect(status).toBe(409);
  });

  it('reads and saves the settings', () => {
    api.getSettings().subscribe();
    http.expectOne(`${BASE}/settings`).flush({ queueOrder: 'ARRIVAL', waitWarningMinutes: 10, waitAlertMinutes: 20 });
    api.saveSettings({ queueOrder: 'ARRIVAL', waitWarningMinutes: 10, waitAlertMinutes: 20 }).subscribe();
    const put = http.expectOne(`${BASE}/settings`);
    expect(put.request.method).toBe('PUT');
    expect(put.request.body).toEqual({ queueOrder: 'ARRIVAL', waitWarningMinutes: 10, waitAlertMinutes: 20 });
    put.flush(null, { status: 204, statusText: 'No Content' });
  });
});

describe('waiting-room API selection', () => {
  afterEach(() => TestBed.resetTestingModule());

  it('uses HTTP unless the runtime switch is on (off by default)', () => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    expect(waitingRoomMockEnabled()).toBe(false);
    expect(TestBed.inject(WAITING_ROOM_API)).toBeInstanceOf(WaitingRoomHttpApi);
  });

  it('reads the switch from the runtime configuration only when it is exactly true', () => {
    expect(waitingRoomMockEnabled({ __OMNICARE_CONFIG__: { waitingRoomMock: true } } as unknown as typeof globalThis)).toBe(true);
    expect(waitingRoomMockEnabled({ __OMNICARE_CONFIG__: { waitingRoomMock: 'true' } } as unknown as typeof globalThis)).toBe(false);
    expect(waitingRoomMockEnabled({} as typeof globalThis)).toBe(false);
  });
});

describe('WaitingRoomMockApi', () => {
  it('plays the contract: arrival, call, defer, absent and its same-day undo', async () => {
    const now = new Date('2031-04-08T09:00:00Z');
    const mock = new WaitingRoomMockApi(() => now);
    const read = () => new Promise<ReturnType<typeof todayFixture>>((resolve) => mock.today().subscribe(resolve));
    const run = (observable: { subscribe: (cb: { complete: () => void; error: (e: unknown) => void }) => void }) =>
      new Promise<void>((resolve, reject) => observable.subscribe({ complete: resolve, error: reject }));

    const before = await read();
    const late = before.expected.find((entry) => entry.canMarkAbsent);
    expect(late).toBeDefined();
    await run(mock.noShow(late!.appointmentId));
    const absent = (await read()).done.find((entry) => entry.appointmentId === late!.appointmentId);
    expect(absent?.version).toBe(late!.version + 1);
    expect((await read()).done.some((entry) => entry.appointmentId === late!.appointmentId && entry.canUndoAbsent)).toBe(true);
    await run(mock.undoNoShow(late!.appointmentId, absent!.version));
    expect((await read()).expected.some((entry) => entry.appointmentId === late!.appointmentId)).toBe(true);

    // « Revenu »: leave, then come back: the patient is at the same computed place (deferred untouched).
    const leaver = before.queue[1];
    await run(mock.leave(leaver.checkInId));
    const afterLeave = await read();
    expect(afterLeave.queue.some((entry) => entry.checkInId === leaver.checkInId)).toBe(false);
    const leftEntry = afterLeave.done.find((entry) => entry.outcome === 'LEFT' && entry.checkInId === leaver.checkInId);
    expect(leftEntry?.canReturn).toBe(true);
    await run(mock.returnToQueue(leaver.checkInId));
    expect((await read()).queue.map((entry) => entry.checkInId)).toEqual(before.queue.map((entry) => entry.checkInId));

    const first = before.queue[0];
    await run(mock.call(before.queue[1].checkInId));
    expect((await read()).queue[0].checkInId).toBe(before.queue[1].checkInId);
    await run(mock.defer(first.checkInId));
    const after = await read();
    expect(after.queue[after.queue.length - 1].checkInId).toBe(first.checkInId);
  });
});
