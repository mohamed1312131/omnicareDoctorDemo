import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { AuthTokenStore } from '../../../core/auth/auth-token.store';
import { CalendarPreferencesStore, scopedPreferenceKey } from './calendar-preferences.store';

function memoryStorage(): Storage {
  const values = new Map<string, string>();
  return {
    get length() {
      return values.size;
    },
    clear: () => values.clear(),
    getItem: (key) => values.get(key) ?? null,
    key: (index) => [...values.keys()][index] ?? null,
    removeItem: (key) => void values.delete(key),
    setItem: (key, value) => void values.set(key, String(value)),
  };
}

describe('CalendarPreferencesStore per user (G-7 phase 2)', () => {
  afterEach(() => vi.unstubAllGlobals());

  function create(user: ReturnType<typeof signal<{ id: string; role: string } | null>>) {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({ providers: [{ provide: AuthTokenStore, useValue: { user } }] });
    const store = TestBed.inject(CalendarPreferencesStore);
    TestBed.flushEffects();
    return store;
  }

  it('stores Mode discret and the shortcuts under the user id, never the plain key', () => {
    const storage = memoryStorage();
    vi.stubGlobal('localStorage', storage);
    const store = create(signal({ id: 'doctor-1', role: 'DOCTOR' }));

    store.toggle();
    store.toggleShortcuts();

    expect(storage.getItem('oc.calendar.discreet.doctor-1')).toBe('true');
    expect(storage.getItem('oc.calendar.shortcuts.doctor-1')).toBe('false');
    expect(storage.getItem('oc.calendar.discreet')).toBeNull();
    expect(scopedPreferenceKey('k', null)).toBe('k');
  });

  it('a doctor and a secretary on the same browser never share them', () => {
    vi.stubGlobal('localStorage', memoryStorage());
    const doctor = create(signal({ id: 'doctor-1', role: 'DOCTOR' }));
    doctor.toggle();
    expect(doctor.discreet()).toBe(true);

    const secretary = create(signal({ id: 'secretary-1', role: 'SECRETARY' }));
    expect(secretary.discreet()).toBe(false);
    secretary.toggleShortcuts();

    expect(create(signal({ id: 'doctor-1', role: 'DOCTOR' })).discreet()).toBe(true);
    expect(create(signal({ id: 'doctor-1', role: 'DOCTOR' })).shortcutsEnabled()).toBe(true);
  });

  it('re-reads the choices when another user signs in without a reload', () => {
    vi.stubGlobal('localStorage', memoryStorage());
    const user = signal<{ id: string; role: string } | null>({ id: 'doctor-1', role: 'DOCTOR' });
    const store = create(user);
    store.toggle();
    expect(store.discreet()).toBe(true);

    user.set({ id: 'secretary-1', role: 'SECRETARY' });
    TestBed.flushEffects();

    expect(store.discreet()).toBe(false);
  });
});
