import { Injectable, effect, inject, signal } from '@angular/core';

import { AuthTokenStore } from '../../../core/auth/auth-token.store';

export const CALENDAR_DISCREET_STORAGE_KEY = 'oc.calendar.discreet';
export const CALENDAR_SHORTCUTS_STORAGE_KEY = 'oc.calendar.shortcuts';

/**
 * Calendar display preferences, kept per browser (CTO decision a, CAL-FIX fix 9): « Mode discret » and
 * the single-key shortcuts both SURVIVE logout. Only two booleans are stored, never a name or any
 * patient data, so neither is registered with the SensitiveStateRegistry. Storage can be unavailable
 * (private mode, blocked site data, SSR), so every access is guarded; the defaults are « off » for
 * Mode discret and « on » for the shortcuts.
 *
 * G-7 phase 2: both are stored PER USER ID (`<key>.<userId>`), so a doctor and a secretary sharing a browser
 * never read each other's choice. With no signed-in user the plain key is used (nobody is on a screen then).
 */
@Injectable({ providedIn: 'root' })
export class CalendarPreferencesStore {
  private readonly tokens = inject(AuthTokenStore);
  private userId: string | null = this.tokens.user()?.id ?? null;
  private readonly _discreet = signal(readStoredDiscreet(this.userId));
  readonly discreet = this._discreet.asReadonly();
  /**
   * Single-key shortcuts on or off (WCAG 2.1 SC 2.1.4). On by default; only an explicit « off » is stored.
   */
  private readonly _shortcutsEnabled = signal(readStoredShortcutsEnabled(this.userId));
  readonly shortcutsEnabled = this._shortcutsEnabled.asReadonly();

  constructor() {
    // A different user on the same browser (logout then login) gets their own choices, not the previous user's.
    effect(() => {
      const next = this.tokens.user()?.id ?? null;
      if (next === this.userId) return;
      this.userId = next;
      this._discreet.set(readStoredDiscreet(next));
      this._shortcutsEnabled.set(readStoredShortcutsEnabled(next));
    });
  }

  toggle(): void {
    const next = !this._discreet();
    this._discreet.set(next);
    writeStoredDiscreet(this.userId, next);
  }

  toggleShortcuts(): void {
    const next = !this._shortcutsEnabled();
    this._shortcutsEnabled.set(next);
    writeStoredShortcutsEnabled(this.userId, next);
  }
}

/** The storage key of one preference for one user (the plain key when nobody is signed in). */
export function scopedPreferenceKey(base: string, userId: string | null): string {
  return userId === null ? base : `${base}.${userId}`;
}

function storage(): Storage | null {
  try {
    return globalThis.localStorage ?? null;
  } catch {
    return null;
  }
}

function readStoredDiscreet(userId: string | null): boolean {
  try {
    return storage()?.getItem(scopedPreferenceKey(CALENDAR_DISCREET_STORAGE_KEY, userId)) === 'true';
  } catch {
    return false;
  }
}

function writeStoredDiscreet(userId: string | null, value: boolean): void {
  try {
    storage()?.setItem(scopedPreferenceKey(CALENDAR_DISCREET_STORAGE_KEY, userId), String(value));
  } catch {
    // Preference stays in memory for this session.
  }
}

function readStoredShortcutsEnabled(userId: string | null): boolean {
  try {
    return storage()?.getItem(scopedPreferenceKey(CALENDAR_SHORTCUTS_STORAGE_KEY, userId)) !== 'false';
  } catch {
    return true;
  }
}

function writeStoredShortcutsEnabled(userId: string | null, value: boolean): void {
  try {
    storage()?.setItem(scopedPreferenceKey(CALENDAR_SHORTCUTS_STORAGE_KEY, userId), String(value));
  } catch {
    // The choice stays in memory for this session.
  }
}
