import { computed, signal, type Signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { en_GB, provideNzI18n } from 'ng-zorro-antd/i18n';
import { provideNzIcons } from 'ng-zorro-antd/icon';
import { Subject, of } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { OMNICARE_ICONS } from '../../../app.icons';
import { RealtimeService } from '../../../core/realtime/realtime.service';
import { ActiveConsultationStore } from '../active-consultation.store';
import { CalendarSummaryService } from '../calendar/calendar-summary.service';
import { at } from '../calendar/calendar-time.testing';
import { PracticePatientApiService } from '../practice-patient-api.service';
import type { SecretaryPermission } from '../secretary/secretary-api.models';
import { PracticeLocationApiService } from '../settings/practice-location-api.service';
import { secretaryProviders } from '../testing/secretary-session.testing';
import { WAITING_ROOM_API } from './waiting-room-api.token';
import { WaitingRoomPage } from './waiting-room-page';
import { minutesFrom, queueEntry, timelineFixture, todayFixture } from './testing/waiting-room.fixtures';
import type { WaitingRoomToday } from './waiting-room.models';

const NOW = at('2031-11-14', '10:00');
const ok = () => of(undefined);

/**
 * G-7 phase 2: « Salle d'attente » rendered as a secretary. Per permission, the element is present or absent
 * (never « Non renseigné » for hidden data), and no doctor-only call is made.
 */
describe('WaitingRoomPage as a secretary', () => {
  let fixture: ComponentFixture<WaitingRoomPage>;
  let locations: { list: ReturnType<typeof vi.fn> };
  let api: Record<string, ReturnType<typeof vi.fn>>;
  let consultations: { startScheduledAppointment: ReturnType<typeof vi.fn>; consultationId: ReturnType<typeof signal<string | null>> };
  let today: WaitingRoomToday;
  let summary: ReturnType<typeof vi.fn>;

  function configure(permissions: readonly SecretaryPermission[], options: { practices?: { id: string; name: string }[] } = {}): void {
    TestBed.configureTestingModule({
      imports: [WaitingRoomPage],
      providers: [
        provideRouter([]),
        provideNzI18n(en_GB),
        provideNzIcons(OMNICARE_ICONS),
        ...secretaryProviders(permissions, options),
        { provide: WAITING_ROOM_API, useValue: api },
        { provide: PracticePatientApiService, useValue: { createPatient: vi.fn(), findDuplicateCandidates: vi.fn(() => of([])), duplicateOf: vi.fn(() => null) } },
        { provide: PracticeLocationApiService, useValue: locations },
        {
          provide: RealtimeService,
          useValue: {
            scheduledCareEvents$: new Subject().asObservable(),
            connectionEpoch: signal(1),
            health: (expected: Signal<boolean>) => computed(() => (expected() ? 'stale' : 'live')),
          },
        },
        { provide: ActiveConsultationStore, useValue: { ...consultations, startError: signal(null), active: signal(null) } },
        { provide: CalendarSummaryService, useValue: { getSummary: summary } },
      ],
    });
  }

  beforeEach(() => {
    vi.useFakeTimers({ now: NOW, toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'Date'] });
    today = todayFixture(NOW);
    locations = { list: vi.fn(() => of([])) };
    summary = vi.fn(() => of({ days: [] }));
    consultations = { startScheduledAppointment: vi.fn(), consultationId: signal<string | null>(null) };
    api = {
      today: vi.fn(() => of(today)),
      timeline: vi.fn(() => of(timelineFixture(NOW))),
      cancelByPatient: vi.fn(ok), checkIn: vi.fn(ok), undo: vi.fn(ok), call: vi.fn(ok), uncall: vi.fn(ok), defer: vi.fn(ok), leave: vi.fn(ok),
      noShow: vi.fn(ok), undoNoShow: vi.fn(ok), returnToQueue: vi.fn(ok), searchPatients: vi.fn(() => of([])), walkIn: vi.fn(),
      getSettings: vi.fn(), saveSettings: vi.fn(),
    };
  });

  afterEach(() => {
    fixture?.destroy();
    TestBed.resetTestingModule();
    vi.useRealTimers();
  });

  async function render(): Promise<void> {
    fixture = TestBed.createComponent(WaitingRoomPage);
    fixture.detectChanges();
    for (let i = 0; i < 3; i += 1) {
      await vi.advanceTimersByTimeAsync(0);
      fixture.detectChanges();
    }
  }

  const text = (): string => (fixture.nativeElement.textContent as string).replace(/\s+/g, ' ');
  const buttons = (): string[] =>
    [...(fixture.nativeElement as HTMLElement).querySelectorAll('button')].map((button) => (button.textContent ?? '').replace(/\s+/g, ' ').trim());
  const has = (label: string): boolean => buttons().some((button) => button.includes(label)) || text().includes(label);

  it('with MANAGE_CHECK_IN: « Faire entrer » and « Marquer arrivé », but never Démarrer, Voir le dossier, Motif or Reprendre', async () => {
    configure(['MANAGE_CHECK_IN']);
    await render();

    expect(has('Faire entrer')).toBe(true);
    expect(has('Marquer arrivé')).toBe(true);
    expect(has('Démarrer')).toBe(false);
    expect(has('Voir le dossier')).toBe(false);
    expect(has('Reprendre la consultation')).toBe(false);
    expect(text()).not.toContain('Motif');
    expect(text()).not.toContain('Contrôle');
  });

  it('a called patient offers « Rappeler » and « Annuler l’appel » to her, never « Démarrer la consultation »', async () => {
    today = todayFixture(NOW, { queue: [queueEntry(NOW, { checkInId: 'ci-1', appointmentId: 'ap-1', position: 1, calledAt: minutesFrom(NOW, -2) })] });
    configure(['MANAGE_CHECK_IN']);
    await render();

    expect(has('Rappeler')).toBe(true);
    expect(has('Annuler l’appel')).toBe(true);
    expect(has('Démarrer la consultation')).toBe(false);
  });

  it('the walk-in button needs MANAGE_CHECK_IN and CREATE_APPOINTMENT', async () => {
    configure(['MANAGE_CHECK_IN']);
    await render();
    expect(has('Patient sans rendez-vous')).toBe(false);
    fixture.destroy();
    TestBed.resetTestingModule();

    configure(['MANAGE_CHECK_IN', 'CREATE_APPOINTMENT']);
    await render();
    expect(has('Patient sans rendez-vous')).toBe(true);
  });

  it('shows « Régler la salle d’attente » only with MANAGE_WAITING_ROOM_SETTINGS', async () => {
    configure(['MANAGE_CHECK_IN']);
    await render();
    expect(text()).not.toContain('Régler la salle d’attente');
    fixture.destroy();
    TestBed.resetTestingModule();

    configure(['MANAGE_CHECK_IN', 'MANAGE_WAITING_ROOM_SETTINGS']);
    await render();
    expect(text()).toContain('Régler la salle d’attente');
  });

  it('takes her cabinet from her own context and never calls the doctor-only practice-locations', async () => {
    configure(['MANAGE_CHECK_IN'], { practices: [{ id: 'loc-2', name: 'Cabinet annexe' }, { id: 'loc-3', name: 'Cabinet nord' }] });
    await render();

    expect(locations.list).not.toHaveBeenCalled();
    expect(api['today']).toHaveBeenCalledWith('loc-2');
  });

  it('skips the calendar-summary call without VIEW_AGENDA (no doctor-only call)', async () => {
    configure(['MANAGE_CHECK_IN']);
    await render();
    expect(summary).not.toHaveBeenCalled();
  });

  it('does read the calendar summary with VIEW_AGENDA', async () => {
    configure(['MANAGE_CHECK_IN', 'VIEW_AGENDA']);
    await render();
    expect(summary).toHaveBeenCalled();
  });
});
