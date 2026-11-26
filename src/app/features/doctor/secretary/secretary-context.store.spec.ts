import { signal, type WritableSignal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { HttpErrorResponse } from '@angular/common/http';
import { of, throwError } from 'rxjs';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { AuthTokenStore } from '../../../core/auth/auth-token.store';
import { SensitiveStateRegistry } from '../../../core/auth/sensitive-state.registry';
import { SecretaryMeApiService } from './secretary-api.service';
import { SecretaryContextStore } from './secretary-context.store';
import { secretaryMe } from './testing/secretary.fixtures';

describe('SecretaryContextStore', () => {
  let user: WritableSignal<{ id: string; role: string } | null>;
  let api: { me: ReturnType<typeof vi.fn> };

  beforeEach(() => {
    user = signal<{ id: string; role: string } | null>(null);
    api = { me: vi.fn(() => of(secretaryMe())) };
    TestBed.configureTestingModule({
      providers: [
        { provide: AuthTokenStore, useValue: { user } },
        { provide: SecretaryMeApiService, useValue: api },
      ],
    });
  });

  function create(): SecretaryContextStore {
    const store = TestBed.inject(SecretaryContextStore);
    TestBed.flushEffects();
    return store;
  }

  it('loads /secretary/me once for a SECRETARY session: real doctor, permissions and cabinets', () => {
    user.set({ id: 's-1', role: 'SECRETARY' });
    const store = create();

    expect(api.me).toHaveBeenCalledOnce();
    expect(store.doctorName()).toBe('Dr Demo');
    expect(store.title()).toBe('Agenda du Dr Demo');
    expect(store.secretaryName()).toBe('Amel Demo');
    expect(store.secretaryInitials()).toBe('AD');
    expect(store.practices().map((p) => p.name)).toEqual(['Cabinet principal', 'Cabinet annexe']);
    expect(store.can('VIEW_AGENDA')).toBe(true);
    expect(store.can('MANAGE_CHECK_IN')).toBe(false);
    expect(store.can('CREATE_PATIENT')).toBe(false);
  });

  it('never calls the API for a doctor or an anonymous session', () => {
    user.set({ id: 'd-1', role: 'DOCTOR' });
    const store = create();

    expect(api.me).not.toHaveBeenCalled();
    expect(store.title()).toBe('Agenda');
    expect(store.can('VIEW_AGENDA')).toBe(false);
  });

  it('shows a French error when it cannot load (401 is left to the auth interceptor)', () => {
    api.me.mockReturnValue(throwError(() => new HttpErrorResponse({ status: 500 })));
    user.set({ id: 's-1', role: 'SECRETARY' });
    const store = create();

    expect(store.error()).toContain('Veuillez réessayer.');
    expect(store.me()).toBeNull();
  });

  it('is cleared on logout (sensitive state) and when the session changes', () => {
    user.set({ id: 's-1', role: 'SECRETARY' });
    const store = create();
    expect(store.me()).not.toBeNull();

    TestBed.inject(SensitiveStateRegistry).clearAll();
    expect(store.me()).toBeNull();

    user.set(null);
    TestBed.flushEffects();
    expect(store.me()).toBeNull();
  });

  it('reloads for another secretary', () => {
    user.set({ id: 's-1', role: 'SECRETARY' });
    const store = create();
    api.me.mockReturnValue(of(secretaryMe({ doctor: { id: 'doc-2', displayName: 'Dr Autre' } })));

    user.set({ id: 's-2', role: 'SECRETARY' });
    TestBed.flushEffects();

    expect(store.doctorName()).toBe('Dr Autre');
    expect(api.me).toHaveBeenCalledTimes(2);
  });
});
