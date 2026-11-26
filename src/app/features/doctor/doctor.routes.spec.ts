import { TestBed } from '@angular/core/testing';
import {
  ActivatedRouteSnapshot,
  CanActivateFn,
  provideRouter,
  RouterStateSnapshot,
  UrlTree,
} from '@angular/router';

import { authenticatedGuard } from '../../core/auth/auth.guards';
import { AuthBootstrapService } from '../../core/auth/auth-bootstrap.service';
import { AuthTokenStore } from '../../core/auth/auth-token.store';
import type { DashboardRole } from '../../core/auth/auth.models';
import { CalendarPage } from './calendar/calendar-page';
import { DOCTOR_ROUTES } from './doctor.routes';
import { landingPath } from './secretary-landing.guard';
import { SecretaryMeApiService } from './secretary/secretary-api.service';
import { secretaryMe } from './secretary/testing/secretary.fixtures';
import { of } from 'rxjs';
import { ProductionUnavailablePage } from './unavailable/production-unavailable-page';
import { WaitingRoomPage } from './waiting-room/waiting-room-page';
import { UrgentReadinessPage } from './urgent-readiness/urgent-readiness-page';
import { unsavedChangesGuard } from './unsaved-changes.guard';

describe('doctor routes', () => {
  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        { provide: AuthBootstrapService, useValue: { whenResolved: () => Promise.resolve() } },
      ],
    });
  });

  it('defines the shell with canonical guards and title', () => {
    expect(DOCTOR_ROUTES).toHaveLength(1);
    const shell = DOCTOR_ROUTES[0];
    expect(shell.path).toBe('');
    expect(shell.title).toBe('Espace médecin | OmniCare');
    expect(shell.canActivate?.[0]).toBe(authenticatedGuard);
    expect(typeof shell.canActivate?.[1]).toBe('function');
    expect(shell.children?.length).toBeGreaterThan(5);
  });

  it('lazy-loads every page component', () => {
    for (const route of DOCTOR_ROUTES) {
      expect(typeof route.loadComponent).toBe('function');
      for (const child of route.children ?? []) {
        if (child.path === '') continue; // redirect entry has no component
        expect(typeof child.loadComponent).toBe('function');
      }
    }
  });

  it('protects the consultation route with the unsaved changes guard', () => {
    const consultation = DOCTOR_ROUTES[0].children?.find(
      (route) => route.path === 'consultation/:id',
    );

    expect(consultation?.canDeactivate).toEqual([unsavedChangesGuard]);
  });

  it('exposes list and read-only detail routes for completed consultations', () => {
    const children = DOCTOR_ROUTES[0].children ?? [];
    expect(children.some((route) => route.path === 'history')).toBe(true);
    expect(children.some((route) => route.path === 'history/:consultationId')).toBe(true);
  });

  it('exposes only the production Calendar route after FullCalendar cutover', async () => {
    const children = DOCTOR_ROUTES[0].children ?? [];
    const calendar = children.find((route) => route.path === 'calendar');

    expect(calendar).toBeDefined();
    expect(children.some((route) => route.path === 'calendar-preview')).toBe(false);
    await expect(calendar?.loadComponent?.()).resolves.toBe(CalendarPage);
  });

  it('exposes the urgent readiness page inside the guarded Doctor shell', async () => {
    const urgentReadiness = DOCTOR_ROUTES[0].children?.find(
      (route) => route.path === 'urgent-readiness',
    );

    expect(urgentReadiness?.title).toBe('Préparation aux urgences | OmniCare');
    await expect(urgentReadiness?.loadComponent?.()).resolves.toBe(UrgentReadinessPage);
  });

  it('exposes the urgent request queue separately from scheduled requests', () => {
    const children = DOCTOR_ROUTES[0].children ?? [];
    const scheduledRequests = children.find((route) => route.path === 'requests');
    const urgentRequests = children.find((route) => route.path === 'urgent-requests');

    expect(scheduledRequests).toBeDefined();
    expect(urgentRequests?.title).toBe('Demandes urgentes | OmniCare');
    expect(urgentRequests?.providers).toBeDefined();
  });

  it('opens the waiting room (its flag is intentionally on)', async () => {
    const route = DOCTOR_ROUTES[0].children?.find((candidate) => candidate.path === 'waiting-room');

    await expect(route?.loadComponent?.()).resolves.toBe(WaitingRoomPage);
  });

  it.each(['prescriptions', 'results', 'analytics'])(
    'resolves %s to an explicit production-unavailable state',
    async (path) => {
      const route = DOCTOR_ROUTES[0].children?.find((candidate) => candidate.path === path);

      expect(route?.data?.['featureDescription']).toEqual(expect.any(String));
      await expect(route?.loadComponent?.()).resolves.toBe(ProductionUnavailablePage);
    },
  );

  it('allows DOCTOR and SECRETARY sessions into the workspace', async () => {
    const tokens = TestBed.inject(AuthTokenStore);
    const roleCheck = DOCTOR_ROUTES[0].canActivate?.[1] as CanActivateFn;
    const emptySnapshot = {} as ActivatedRouteSnapshot;
    const emptyState = {} as RouterStateSnapshot;

    tokens.setSession({
      accessToken: 'doctor-access-token',
      tokenType: 'Bearer',
      expiresAt: '2999-08-06T12:00:00Z',
      refreshToken: 'doctor-refresh-token',
      refreshExpiresAt: '2999-08-06T23:59:59Z',
      user: { id: 'doctor-1', role: 'DOCTOR', mustChangePassword: false },
    });
    await expect(
      TestBed.runInInjectionContext(() => roleCheck(emptySnapshot, emptyState)),
    ).resolves.toBe(true);

    tokens.setSession(sessionFor('SECRETARY'));
    await expect(
      TestBed.runInInjectionContext(() => roleCheck(emptySnapshot, emptyState)),
    ).resolves.toBe(true);
  });

  it.each(['PATIENT', 'ADMIN'] satisfies DashboardRole[])(
    'rejects a %s session from the Doctor workspace',
    async (role) => {
      const tokens = TestBed.inject(AuthTokenStore);
      const roleCheck = DOCTOR_ROUTES[0].canActivate?.[1] as CanActivateFn;
      const emptySnapshot = {} as ActivatedRouteSnapshot;
      const emptyState = {} as RouterStateSnapshot;

      tokens.setSession(sessionFor(role));
      const result = await TestBed.runInInjectionContext(() =>
        roleCheck(emptySnapshot, emptyState),
      );

      expect(result).toBeInstanceOf(UrlTree);
      expect((result as UrlTree).toString()).toBe('/forbidden');
    },
  );

  it('guards every child route: no route is open to every role of the shell', () => {
    const children = DOCTOR_ROUTES[0].children ?? [];
    const unguarded = children
      .filter((route) => route.path !== '' && route.canActivate === undefined)
      .map((route) => route.path);

    expect(unguarded).toEqual([]);
    expect(children.some((route) => route.path === 'secretary-agenda')).toBe(false);
  });

  it('opens Calendrier, Salle d’attente, Paramètres and Mon profil to a secretary, and nothing clinical', async () => {
    TestBed.configureTestingModule({
      providers: [
        {
          provide: SecretaryMeApiService,
          useValue: {
            me: () => of(secretaryMe({ permissions: ['VIEW_AGENDA', 'MANAGE_CHECK_IN', 'MANAGE_SCHEDULE'] })),
          },
        },
      ],
    });
    TestBed.inject(AuthTokenStore).setSession(sessionFor('SECRETARY'));
    const children = DOCTOR_ROUTES[0].children ?? [];
    const check = async (path: string) => {
      const route = children.find((candidate) => candidate.path === path);
      const guards = route?.canActivate ?? [];
      const results = await Promise.all(
        guards.map((guard) =>
          TestBed.runInInjectionContext(() => (guard as CanActivateFn)({} as ActivatedRouteSnapshot, {} as RouterStateSnapshot)),
        ),
      );
      return results.every((result) => result === true);
    };

    for (const path of ['calendar', 'waiting-room', 'settings', 'profile']) {
      expect(await check(path), path).toBe(true);
    }
    for (const path of ['command', 'patients', 'patient/:id', 'consultation/:id', 'team', 'billing', 'history', 'documents']) {
      expect(await check(path), path).toBe(false);
    }
  });

  it('keeps Calendrier, Salle d’attente, Paramètres and the clinical routes open to the doctor', async () => {
    TestBed.inject(AuthTokenStore).setSession(sessionFor('DOCTOR'));
    const children = DOCTOR_ROUTES[0].children ?? [];
    for (const path of ['calendar', 'waiting-room', 'settings', 'command', 'patients', 'consultation/:id', 'team']) {
      const route = children.find((candidate) => candidate.path === path);
      const results = await Promise.all(
        (route?.canActivate ?? []).map((guard) =>
          TestBed.runInInjectionContext(() => (guard as CanActivateFn)({} as ActivatedRouteSnapshot, {} as RouterStateSnapshot)),
        ),
      );
      expect(results.every((result) => result === true), path).toBe(true);
    }
  });

  it('refuses a secretary without MANAGE_CHECK_IN the waiting room, and without any setting right Paramètres', async () => {
    TestBed.configureTestingModule({
      providers: [{ provide: SecretaryMeApiService, useValue: { me: () => of(secretaryMe({ permissions: ['VIEW_AGENDA'] })) } }],
    });
    TestBed.inject(AuthTokenStore).setSession(sessionFor('SECRETARY'));
    const children = DOCTOR_ROUTES[0].children ?? [];
    for (const path of ['waiting-room', 'settings']) {
      const route = children.find((candidate) => candidate.path === path);
      const result = await TestBed.runInInjectionContext(() =>
        (route!.canActivate![0] as CanActivateFn)({} as ActivatedRouteSnapshot, {} as RouterStateSnapshot),
      );
      expect(result, path).toBeInstanceOf(UrlTree);
      expect((result as UrlTree).toString()).toBe('/forbidden');
    }
  });

  it('lands each role on its first allowed screen', () => {
    const caps = (viewAgenda: boolean, checkIn: boolean, anySettings: boolean, isSecretary = true) => ({
      isSecretary: () => isSecretary,
      viewAgenda: () => viewAgenda,
      checkIn: () => checkIn,
      anySettings: () => anySettings,
    });
    expect(landingPath(caps(false, false, false, false))).toBe('/doctor/command');
    expect(landingPath(caps(true, true, true))).toBe('/doctor/calendar');
    expect(landingPath(caps(false, true, true))).toBe('/doctor/waiting-room');
    expect(landingPath(caps(false, false, true))).toBe('/doctor/settings');
    expect(landingPath(caps(false, false, false))).toBe('/doctor/profile');
  });
});

function sessionFor(role: DashboardRole) {
  return {
    accessToken: `${role.toLowerCase()}-access-token`,
    tokenType: 'Bearer' as const,
    expiresAt: '2999-08-06T12:00:00Z',
    refreshToken: `${role.toLowerCase()}-refresh-token`,
    refreshExpiresAt: '2999-08-06T23:59:59Z',
    user: { id: `${role.toLowerCase()}-1`, role, mustChangePassword: false },
  };
}
