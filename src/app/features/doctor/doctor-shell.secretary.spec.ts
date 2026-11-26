import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { provideNzIcons } from 'ng-zorro-antd/icon';
import { NEVER, Subject, of } from 'rxjs';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { OMNICARE_ICONS } from '../../app.icons';
import { AuthService } from '../../core/auth/auth.service';
import { RealtimeService } from '../../core/realtime/realtime.service';
import { ActiveConsultationStore } from './active-consultation.store';
import { DoctorNotificationApiService } from './doctor-notification-api.service';
import { DoctorShell } from './doctor-shell';
import type { SecretaryPermission } from './secretary/secretary-api.models';
import { ProfessionalProfileApiService } from './settings/professional-profile-api.service';
import { doctorProviders, secretaryProviders } from './testing/secretary-session.testing';
import { UrgentAcceptedStore } from './urgent-accepted.store';
import { WaitingRoomBadgeStore } from './waiting-room/waiting-room-badge.store';

describe('DoctorShell navigation (G-7 phase 2)', () => {
  let profile: { getProfile: ReturnType<typeof vi.fn> };
  let notifications: { unreadCount: ReturnType<typeof vi.fn> };
  let badge: { waitingCount: ReturnType<typeof signal<number>>; start: ReturnType<typeof vi.fn> };

  function create(session: ReturnType<typeof secretaryProviders>): DoctorShell {
    profile = { getProfile: vi.fn(() => NEVER) };
    notifications = { unreadCount: vi.fn(() => NEVER) };
    badge = { waitingCount: signal(0), start: vi.fn() };
    TestBed.configureTestingModule({
      imports: [DoctorShell],
      providers: [
        provideRouter([]),
        provideNzIcons(OMNICARE_ICONS),
        ...session,
        { provide: ProfessionalProfileApiService, useValue: profile },
        { provide: DoctorNotificationApiService, useValue: notifications },
        { provide: UrgentAcceptedStore, useValue: { purgeLegacyCache: vi.fn() } },
        { provide: AuthService, useValue: { logout: vi.fn() } },
        { provide: WaitingRoomBadgeStore, useValue: badge },
        {
          provide: ActiveConsultationStore,
          useValue: { consultationId: signal(null), detach: vi.fn(), refresh: vi.fn(), active: signal(null) },
        },
        {
          provide: RealtimeService,
          useValue: {
            notificationEvents$: new Subject().asObservable(),
            connectionEpoch: signal(1),
            health: () => signal('live'),
            scheduledCareEvents$: NEVER,
          },
        },
      ],
    });
    const fixture = TestBed.createComponent(DoctorShell);
    fixture.detectChanges();
    TestBed.flushEffects();
    return fixture.componentInstance;
  }

  afterEach(() => TestBed.resetTestingModule());

  const labels = (shell: DoctorShell): string[] => shell.navigation().map((item) => item.label);
  const ALL: readonly SecretaryPermission[] = ['VIEW_AGENDA', 'MANAGE_CHECK_IN', 'MANAGE_SCHEDULE', 'MANAGE_WAITING_ROOM_SETTINGS'];

  it('gives the secretary Calendrier, Salle d’attente, Paramètres and Mon profil for those permissions', () => {
    const shell = create(secretaryProviders(ALL));

    expect(labels(shell)).toEqual(['Calendrier', 'Salle d’attente', 'Paramètres', 'Mon profil']);
  });

  it('shows only what her permissions allow, and always « Mon profil »', () => {
    expect(labels(create(secretaryProviders(['VIEW_AGENDA'])))).toEqual(['Calendrier', 'Mon profil']);
    TestBed.resetTestingModule();
    expect(labels(create(secretaryProviders(['MANAGE_CHECK_IN'])))).toEqual(['Salle d’attente', 'Mon profil']);
    TestBed.resetTestingModule();
    expect(labels(create(secretaryProviders(['MANAGE_SCHEDULE'])))).toEqual(['Paramètres', 'Mon profil']);
    TestBed.resetTestingModule();
    expect(labels(create(secretaryProviders([])))).toEqual(['Mon profil']);
  });

  it('never offers her Accueil, patients, consultation, analyses, team or the old « Agenda du… » entry', () => {
    const shell = create(secretaryProviders(ALL));
    const ids = shell.navigation().map((item) => item.id);

    expect(ids).not.toContain('command');
    expect(ids).not.toContain('patients');
    expect(ids).not.toContain('secretary-agenda');
    expect(JSON.stringify(shell.navigation())).not.toContain('Agenda du');
    expect(JSON.stringify(shell.navigation())).not.toContain('team');
  });

  it('starts her waiting-room badge only with MANAGE_CHECK_IN, and makes no doctor-only call', () => {
    create(secretaryProviders(['VIEW_AGENDA']));
    expect(badge.start).not.toHaveBeenCalled();
    TestBed.resetTestingModule();

    create(secretaryProviders(['MANAGE_CHECK_IN']));
    expect(badge.start).toHaveBeenCalled();
    expect(profile.getProfile).not.toHaveBeenCalled();
    expect(notifications.unreadCount).not.toHaveBeenCalled();
  });

  it('keeps the doctor\'s whole navigation (baseline)', () => {
    const shell = create(doctorProviders() as ReturnType<typeof secretaryProviders>);

    expect(labels(shell)).toEqual(['Activité clinique', 'Pilotage']);
    const children = shell.navigation().flatMap((item) => item.children ?? []).map((item) => item.label);
    expect(children).toEqual(['Accueil', 'Mes patients', 'Calendrier', 'Salle d’attente', 'Consultation', 'Paramètres']);
    expect(profile.getProfile).toHaveBeenCalled();
  });
});
