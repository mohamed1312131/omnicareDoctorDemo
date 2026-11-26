import { TestBed } from '@angular/core/testing';
import { of, throwError } from 'rxjs';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { PracticeLocationApiService } from '../settings/practice-location-api.service';
import { rememberPractice } from './waiting-room-practice-memory';
import { WaitingRoomPracticeResolver } from './waiting-room-practice-resolver';

const location = (id: string, over: Record<string, unknown> = {}) => ({ id, name: id, active: true, primary: false, ...over });

describe('WaitingRoomPracticeResolver', () => {
  let list: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    localStorage.clear();
    list = vi.fn(() => of([location('a'), location('b', { primary: true })]));
    TestBed.configureTestingModule({ providers: [{ provide: PracticeLocationApiService, useValue: { list } }] });
  });

  const resolve = (user = 'u1') => TestBed.inject(WaitingRoomPracticeResolver).resolve(user);

  it('nothing stored → the primary cabinet', async () => {
    expect(await resolve()).toBe('b');
  });

  it('a stored cabinet that is still active wins', async () => {
    rememberPractice('u1', 'a');
    expect(await resolve()).toBe('a');
  });

  it('a stored cabinet that is gone or inactive → the primary cabinet', async () => {
    rememberPractice('u1', 'gone');
    expect(await resolve()).toBe('b');
    list.mockReturnValue(of([location('a', { active: false }), location('b', { primary: true })]));
    rememberPractice('u1', 'a');
    expect(await resolve()).toBe('b');
  });

  it('no primary → the first active cabinet; no cabinet or a failed call → null', async () => {
    list.mockReturnValue(of([location('x', { active: false }), location('c'), location('d')]));
    expect(await resolve()).toBe('c');
    list.mockReturnValue(of([]));
    expect(await resolve()).toBeNull();
    list.mockReturnValue(throwError(() => new Error('boom')));
    expect(await resolve()).toBeNull();
  });
});
