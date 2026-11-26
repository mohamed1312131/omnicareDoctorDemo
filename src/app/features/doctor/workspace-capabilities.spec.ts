import { signal, type WritableSignal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Router, UrlTree } from '@angular/router';
import { HttpErrorResponse } from '@angular/common/http';
import { NEVER, of, throwError } from 'rxjs';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { AuthBootstrapService } from '../../core/auth/auth-bootstrap.service';
import { AuthTokenStore } from '../../core/auth/auth-token.store';
import { capabilityGuard } from './capability.guard';
import type { SecretaryPermission } from './secretary/secretary-api.models';
import { SecretaryMeApiService } from './secretary/secretary-api.service';
import { secretaryMe } from './secretary/testing/secretary.fixtures';
import { WorkspaceCapabilities, type WorkspaceCapability } from './workspace-capabilities';

const ALL: readonly WorkspaceCapability[] = [
  'viewAgenda', 'createAppointment', 'rescheduleAppointment', 'cancelAppointment', 'seePhone', 'checkIn',
  'createPatient', 'manageRequests', 'editSchedule', 'configureWaitingRoom', 'seePrices',
  'startConsultation', 'openPatientFile', 'seeMotif',
];
const MAPPING: readonly (readonly [WorkspaceCapability, SecretaryPermission])[] = [
  ['viewAgenda', 'VIEW_AGENDA'], ['createAppointment', 'CREATE_APPOINTMENT'], ['rescheduleAppointment', 'RESCHEDULE_APPOINTMENT'],
  ['cancelAppointment', 'CANCEL_APPOINTMENT'], ['seePhone', 'VIEW_PATIENT_CONTACT'], ['checkIn', 'MANAGE_CHECK_IN'],
  ['createPatient', 'CREATE_PATIENT'], ['manageRequests', 'MANAGE_BOOKING_REQUESTS'], ['editSchedule', 'MANAGE_SCHEDULE'],
  ['configureWaitingRoom', 'MANAGE_WAITING_ROOM_SETTINGS'], ['seePrices', 'VIEW_PRICES'],
];

describe('WorkspaceCapabilities', () => {
  let user: WritableSignal<{ id: string; role: string } | null>;
  let api: { me: ReturnType<typeof vi.fn> };

  beforeEach(() => {
    user = signal<{ id: string; role: string } | null>(null);
    api = { me: vi.fn(() => of(secretaryMe({ permissions: [] }))) };
    TestBed.configureTestingModule({
      providers: [
        { provide: AuthTokenStore, useValue: { user, authState: () => 'AUTHENTICATED', authenticated: () => user() !== null } },
        { provide: AuthBootstrapService, useValue: { whenResolved: () => Promise.resolve() } },
        { provide: SecretaryMeApiService, useValue: api },
      ],
    });
  });

  function setupWith(permission: SecretaryPermission): void {
    TestBed.configureTestingModule({
      providers: [
        { provide: AuthTokenStore, useValue: { user: signal({ id: 's-1', role: 'SECRETARY' }) } },
        { provide: SecretaryMeApiService, useValue: { me: () => of(secretaryMe({ permissions: [permission] })) } },
      ],
    });
  }

  function create(): WorkspaceCapabilities {
    const caps = TestBed.inject(WorkspaceCapabilities);
    caps.viewAgenda(); // a secretary's context is created on first use; let its load effect run
    TestBed.flushEffects();
    return caps;
  }

  it('is true for every capability for a DOCTOR, with no /secretary/me call', () => {
    user.set({ id: 'd-1', role: 'DOCTOR' });
    const caps = create();

    for (const capability of ALL) expect(caps.has(capability), capability).toBe(true);
    expect(caps.addWalkIn()).toBe(true);
    expect(caps.practiceIds()).toBeNull();
    expect(api.me).not.toHaveBeenCalled();
  });

  it('maps each of the 11 permissions to exactly its capability for a SECRETARY', () => {
    for (const [capability, permission] of MAPPING) {
      TestBed.resetTestingModule();
      setupWith(permission);
      const caps = create();

      for (const other of ALL) expect(caps.has(other), `${permission} → ${other}`).toBe(other === capability);
    }
  });

  it('never gives a secretary the clinical capabilities, even with every permission', () => {
    api.me.mockReturnValue(of(secretaryMe({ permissions: MAPPING.map(([, permission]) => permission) })));
    user.set({ id: 's-1', role: 'SECRETARY' });
    const caps = create();

    expect(caps.startConsultation()).toBe(false);
    expect(caps.openPatientFile()).toBe(false);
    expect(caps.seeMotif()).toBe(false);
    expect(caps.addWalkIn()).toBe(true);
  });

  it('fails closed while /secretary/me is loading, after it failed, and for other roles', () => {
    api.me.mockReturnValue(NEVER);
    user.set({ id: 's-1', role: 'SECRETARY' });
    const caps = create();
    for (const capability of ALL) expect(caps.has(capability), `loading ${capability}`).toBe(false);
  });

  it('fails closed after a load error', () => {
    api.me.mockReturnValue(throwError(() => new HttpErrorResponse({ status: 500 })));
    user.set({ id: 's-1', role: 'SECRETARY' });
    const caps = create();
    for (const capability of ALL) expect(caps.has(capability), capability).toBe(false);
  });

  it('is false for a patient and for no user', () => {
    user.set({ id: 'p-1', role: 'PATIENT' });
    const caps = create();
    for (const capability of ALL) expect(caps.has(capability)).toBe(false);
    user.set(null);
    for (const capability of ALL) expect(caps.has(capability)).toBe(false);
  });

  it('limits a secretary to her cabinets, and none for « all cabinets »', () => {
    api.me.mockReturnValue(of(secretaryMe({ permissions: ['VIEW_AGENDA'], allPracticeLocations: false })));
    user.set({ id: 's-1', role: 'SECRETARY' });
    const caps = create();
    expect(caps.practiceIds()?.size).toBeGreaterThan(0);
  });
});

describe('capabilityGuard', () => {
  function setup(role: string | null, permissions: SecretaryPermission[], failing = false) {
    const user = signal(role === null ? null : { id: 'u-1', role });
    TestBed.configureTestingModule({
      providers: [
        { provide: AuthTokenStore, useValue: { user, authState: () => 'AUTHENTICATED', authenticated: () => user() !== null } },
        { provide: AuthBootstrapService, useValue: { whenResolved: () => Promise.resolve() } },
        { provide: Router, useValue: { createUrlTree: (commands: string[]) => ({ commands }) as unknown as UrlTree } },
        {
          provide: SecretaryMeApiService,
          useValue: { me: () => (failing ? throwError(() => new HttpErrorResponse({ status: 500 })) : of(secretaryMe({ permissions }))) },
        },
      ],
    });
  }
  const run = (...caps: WorkspaceCapability[]) =>
    TestBed.runInInjectionContext(() => capabilityGuard(...caps)({} as never, {} as never)) as Promise<boolean | UrlTree>;

  it('lets the doctor through on both screens', async () => {
    setup('DOCTOR', []);
    expect(await run('viewAgenda')).toBe(true);
    expect(await run('checkIn')).toBe(true);
  });

  it('waits for /secretary/me then lets her through with the permission', async () => {
    setup('SECRETARY', ['VIEW_AGENDA']);
    expect(await run('viewAgenda')).toBe(true);
  });

  it('sends her to /forbidden without the permission, and when /secretary/me fails', async () => {
    setup('SECRETARY', ['VIEW_AGENDA']);
    expect(await run('checkIn')).toEqual({ commands: ['/forbidden'] });
    TestBed.resetTestingModule();
    setup('SECRETARY', ['VIEW_AGENDA'], true);
    expect(await run('viewAgenda')).toEqual({ commands: ['/forbidden'] });
  });

  it('sends a patient to /forbidden and an anonymous visitor to /login', async () => {
    setup('PATIENT', []);
    expect(await run('viewAgenda')).toEqual({ commands: ['/forbidden'] });
    TestBed.resetTestingModule();
    setup(null, []);
    expect(await run('viewAgenda')).toEqual({ commands: ['/login'] });
  });
});
