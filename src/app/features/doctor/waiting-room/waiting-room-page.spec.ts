import { HttpErrorResponse } from '@angular/common/http';
import { computed, signal, type Signal, type WritableSignal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { en_GB, provideNzI18n } from 'ng-zorro-antd/i18n';
import { provideNzIcons } from 'ng-zorro-antd/icon';
import { NEVER, Subject, of, throwError } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { OMNICARE_ICONS } from '../../../app.icons';
import { AuthTokenStore } from '../../../core/auth/auth-token.store';
import { RealtimeService } from '../../../core/realtime/realtime.service';
import type { ScheduledCareEvent } from '../../../core/realtime/live-event.models';
import { ActiveConsultationStore } from '../active-consultation.store';
import { CalendarPreferencesStore } from '../calendar/calendar-preferences.store';
import { CalendarSummaryService } from '../calendar/calendar-summary.service';
import { at } from '../calendar/calendar-time.testing';
import { By } from '@angular/platform-browser';
import { PracticePatientForm } from '../patients/practice-patient-form';
import { PracticePatientApiService } from '../practice-patient-api.service';
import { PracticeLocationApiService } from '../settings/practice-location-api.service';
import { WaitingRoomApi } from './waiting-room-api';
import { WAITING_ROOM_API } from './waiting-room-api.token';
import { WaitingRoomPage } from './waiting-room-page';
import { WAITING_ROOM_POLL_MS } from './waiting-room.store';
import { practiceMemoryKey, tabMemoryKey } from './waiting-room-practice-memory';
import { doneEntry, emptyQueueFixture, minutesFrom, patient, queueEntry, timelineFixture, todayFixture } from './testing/waiting-room.fixtures';
import type { WaitingRoomToday } from './waiting-room.models';

/** 14 Nov 2031, 10:00 in Tunis: the same instant in every machine zone. */
const NOW = at('2031-11-14', '10:00');

type Api = Record<Exclude<keyof WaitingRoomApi, 'isMock'>, ReturnType<typeof vi.fn>>;

function conflict(code = 'WAITING_ROOM_STATE_CONFLICT'): HttpErrorResponse {
  return new HttpErrorResponse({ status: 409, error: { errorCode: code } });
}

const location = (id: string, over: Record<string, unknown> = {}) => ({ id, name: id, active: true, primary: false, ...over });
const TWO = [{ id: 'loc-1', name: 'Cabinet principal' }, { id: 'loc-2', name: 'Cabinet annexe' }];

/** Visible text of an element with a space between its parts (textContent glues sibling elements together). */
function spaced(element: Element): string {
  const parts: string[] = [];
  const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
  while (walker.nextNode()) {
    const value = (walker.currentNode.textContent ?? '').trim();
    if (value !== '') parts.push(value);
  }
  return parts.join(' ').replace(/\s+/g, ' ');
}

describe('WaitingRoomPage', () => {
  let locations: { list: ReturnType<typeof vi.fn> };
  let fixture: ComponentFixture<WaitingRoomPage>;
  let api: Api;
  let events: Subject<ScheduledCareEvent>;
  let discreet: WritableSignal<boolean>;
  let consultations: { startScheduledAppointment: ReturnType<typeof vi.fn>; consultationId: WritableSignal<string | null> };
  let today: WaitingRoomToday;
  let connected: WritableSignal<boolean>;
  let patientApi: { createPatient: ReturnType<typeof vi.fn>; findDuplicateCandidates: ReturnType<typeof vi.fn>; duplicateOf: ReturnType<typeof vi.fn> };

  const ok = () => of(undefined);

  beforeEach(() => {
    localStorage.removeItem(tabMemoryKey('user-1'));
    vi.useFakeTimers({ now: NOW, toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'Date'] });
    today = todayFixture(NOW);
    locations = { list: vi.fn(() => of([location('loc-1', { primary: true })])) };
    events = new Subject<ScheduledCareEvent>();
    discreet = signal(false);
    connected = signal(true);
    consultations = { startScheduledAppointment: vi.fn().mockResolvedValue({ kind: 'FAILED', consultation: null }), consultationId: signal(null) };
    patientApi = {
      findDuplicateCandidates: vi.fn(() => of([])),
      createPatient: vi.fn(() => of({ id: 'p-new', doctorId: 'd', firstName: 'Ines', lastName: 'Demo', phone: '+21622000000' })),
      duplicateOf: vi.fn(() => null),
    };
    api = {
      today: vi.fn(() => of(today)),
      timeline: vi.fn(() => of(timelineFixture(NOW))), cancelByPatient: vi.fn(ok),
      checkIn: vi.fn(ok), undo: vi.fn(ok), call: vi.fn(ok), uncall: vi.fn(ok), defer: vi.fn(ok), leave: vi.fn(ok),
      noShow: vi.fn(ok), undoNoShow: vi.fn(ok), returnToQueue: vi.fn(ok), searchPatients: vi.fn(() => of([])), walkIn: vi.fn(),
      getSettings: vi.fn(), saveSettings: vi.fn(),
    };

    TestBed.configureTestingModule({
      imports: [WaitingRoomPage],
      providers: [
        provideRouter([]),
        provideNzI18n(en_GB),
        provideNzIcons(OMNICARE_ICONS),
        { provide: WAITING_ROOM_API, useValue: api },
        { provide: PracticePatientApiService, useValue: patientApi },
        { provide: PracticeLocationApiService, useValue: locations },
        { provide: AuthTokenStore, useValue: { user: signal({ id: 'user-1' }) } },
        {
          provide: RealtimeService,
          useValue: { scheduledCareEvents$: events.asObservable(), connectionEpoch: signal(1), // Like the real service: `down` when the socket is not connected; `stale` only when activity is EXPECTED and quiet.
            health: (expected: Signal<boolean>) => computed(() => (!connected() ? 'down' : expected() ? 'stale' : 'live')) },
        },
        { provide: ActiveConsultationStore, useValue: { ...consultations, startError: signal(null), active: signal(null) } },
        { provide: CalendarPreferencesStore, useValue: { discreet, toggle: () => discreet.update((value) => !value) } },
        {
          provide: CalendarSummaryService,
          useValue: {
            getSummary: vi.fn(() =>
              of({ days: [{ date: today.date, level: 'BUSY', workingSegments: [{ start: '09:00', end: '17:00' }], bookableSlots: 16, takenSlots: 9, loadPercent: 56 }] }),
            ),
          },
        },
      ],
    });
  });

  afterEach(() => {
    fixture?.destroy();
    TestBed.resetTestingModule();
    vi.useRealTimers();
  });

  async function render(): Promise<void> {
    fixture = TestBed.createComponent(WaitingRoomPage);
    fixture.detectChanges();
    await flush();
  }

  async function flush(): Promise<void> {
    await vi.advanceTimersByTimeAsync(0);
    fixture.detectChanges();
    await vi.advanceTimersByTimeAsync(0);
    fixture.detectChanges();
  }

  function text(): string {
    return (fixture.nativeElement.textContent as string).replace(/\s+/g, ' ');
  }

  function bodyText(): string {
    return (document.body.textContent ?? '').replace(/\s+/g, ' ');
  }

  function button(label: string, root: ParentNode = fixture.nativeElement): HTMLButtonElement {
    const found = [...root.querySelectorAll<HTMLButtonElement>('button')].find((candidate) => (candidate.textContent ?? '').replace(/\s+/g, ' ').trim() === label);
    expect(found, `bouton « ${label} »`).toBeTruthy();
    return found as HTMLButtonElement;
  }

  async function click(label: string, root?: ParentNode): Promise<void> {
    button(label, root).click();
    await flush();
  }

  describe('states', () => {
    it('shows a loading state until the first answer', async () => {
      api['today'].mockReturnValue(NEVER);
      await render();

      expect(fixture.nativeElement.querySelector('.wr__loading')).toBeTruthy();
      expect(text()).toContain('Chargement de la salle d’attente');
    });

    it('shows an error with « Réessayer » that loads again', async () => {
      api['today'].mockReturnValueOnce(throwError(() => new HttpErrorResponse({ status: 500 })));
      await render();

      expect(fixture.nativeElement.querySelector('[role="alert"]')?.textContent).toContain('Impossible de charger');
      await click('Réessayer');

      expect(api['today']).toHaveBeenCalledTimes(2);
      expect(text()).toContain('En salle d’attente');
    });

    it('shows the start-of-day state with the first expected patient and « Marquer arrivé »', async () => {
      today = emptyQueueFixture(NOW);
      await render();

      expect(text()).toContain('La salle d’attente est vide');
      expect(text()).toContain('Le premier patient attendu est');
      expect(text()).toContain('Rim Demo');
      await click('Marquer arrivé');

      expect(api['checkIn']).toHaveBeenCalledWith('ap-9', 'loc-1', 1, expect.any(String));
      expect(api['today']).toHaveBeenCalledTimes(2);
      expect(text()).toContain('Arrivée enregistrée.');
    });

    it('shows the populated queue exactly as the backend sent it (order, waits, levels, KPIs)', async () => {
      await render();

      const rows = [...fixture.nativeElement.querySelectorAll('.wr__queue .wr__row')] as HTMLElement[];
      // The next patient lives in « Patient suivant » ONLY: the list starts at position 2.
      expect(rows.map((row) => row.querySelector('.wr__name')?.textContent?.trim())).toEqual(['Leila Demo', 'Walid Demo']);
      expect(rows.map((row) => row.querySelector('.wr__position')?.textContent?.trim())).toEqual(['2', '3']);
      expect(rows[0].textContent).toContain('Suivi');
      expect(rows[0].textContent).toContain('En avance');
      expect(rows[1].textContent).toContain('Sans RDV');
      expect(rows[1].textContent).toContain('Arrivé en retard');
      expect(rows[1].querySelector('.wr__wait')?.classList.contains('wr__level--alert')).toBe(true);
      expect(rows[0].querySelector('.wr__wait')?.classList.contains('wr__level--warning')).toBe(true);
      const next = fixture.nativeElement.querySelector('.wr__next') as HTMLElement;
      expect(next.textContent).toContain('Sami Demo');
      expect(fixture.nativeElement.querySelector('.wr__queue')?.textContent).not.toContain('Sami Demo');
      // Arrival 12 minutes before 10:00 Tunis, appointment 20 minutes before: Tunis wall clock.
      const facts = [...next.querySelectorAll('.wr__facts div')].map((fact) => spaced(fact));
      expect(facts).toEqual(['Rendez-vous 09:40', 'Arrivée 09:48', 'Attente 12 min', 'Motif Contrôle']);
      expect(next.querySelector('.wr__facts .wr__level--normal')).toBeTruthy();
      // KPIs are shown, never recomputed: the sample says 21 min on purpose (not the mean of the rows).
      expect(text()).toContain('21 min');
      expect(text()).toContain('Attente à surveiller');
      expect(text()).toContain('4 / 9');
      expect(text()).toContain('12 min');
      expect(text()).toContain('Aucune consultation en cours');
      expect(fixture.nativeElement.querySelector('.wr__kpi-value.wr__level--warning')).toBeTruthy();
    });

    it('never shows ticket numbers, the room screen or the delay SMS', async () => {
      await render();

      for (const hidden of ['Ticket', 'Écran de la salle', 'SMS']) {
        expect(text()).not.toContain(hidden);
      }
    });

    it('shows the practice selector only when there is more than one practice', async () => {
      await render();
      expect(fixture.nativeElement.querySelector('.wr__practice')).toBeNull();

      fixture.destroy();
      today = todayFixture(NOW, { practiceLocations: [{ id: 'loc-1', name: 'Cabinet principal' }, { id: 'loc-2', name: 'Cabinet annexe' }] });
      await render();
      expect(fixture.nativeElement.querySelector('.wr__practice')).toBeTruthy();
    });

    describe('cabinet choice (doctor with 2 cabinets)', () => {
      beforeEach(() => {
        localStorage.removeItem(practiceMemoryKey('user-1'));
        locations.list.mockReturnValue(of([location('loc-1'), location('loc-2', { primary: true })]));
        api['today'].mockImplementation((id: string | null) =>
          of(todayFixture(NOW, { practiceLocation: TWO.find((p) => p.id === id) ?? TWO[0], practiceLocations: TWO })),
        );
      });

      it('with nothing stored, asks for the PRIMARY cabinet before calling /today, and shows no error', async () => {
        await render();

        expect(api['today']).toHaveBeenCalledTimes(1);
        expect(api['today']).toHaveBeenCalledWith('loc-2');
        expect(text()).not.toContain('Choisissez un cabinet');
        expect(text()).not.toContain('Impossible de charger');
      });

      it('uses the stored cabinet when it is still an active cabinet', async () => {
        localStorage.setItem(practiceMemoryKey('user-1'), 'loc-1');
        await render();

        expect(api['today']).toHaveBeenCalledWith('loc-1');
      });

      it('falls back to the primary cabinet when the stored one is no longer valid', async () => {
        localStorage.setItem(practiceMemoryKey('user-1'), 'loc-gone');
        await render();

        expect(api['today']).toHaveBeenCalledWith('loc-2');
        expect(localStorage.getItem(practiceMemoryKey('user-1'))).toBe('loc-2');
      });

      it('takes the first cabinet when none is primary', async () => {
        locations.list.mockReturnValue(of([location('loc-1'), location('loc-2')]));
        await render();

        expect(api['today']).toHaveBeenCalledWith('loc-1');
      });

      it('recovers from 400 WAITING_ROOM_PRACTICE_REQUIRED by choosing a cabinet and retrying once, without an error', async () => {
        locations.list.mockReturnValueOnce(of([])).mockReturnValue(of([location('loc-1'), location('loc-2', { primary: true })]));
        api['today'].mockReset();
        api['today']
          .mockReturnValueOnce(throwError(() => new HttpErrorResponse({ status: 400, error: { code: 'WAITING_ROOM_PRACTICE_REQUIRED' } })))
          .mockImplementation((id: string | null) => of(todayFixture(NOW, { practiceLocation: TWO.find((p) => p.id === id) ?? TWO[0], practiceLocations: TWO })));
        await render();

        expect(api['today']).toHaveBeenCalledTimes(2);
        expect(api['today']).toHaveBeenLastCalledWith('loc-2');
        expect(text()).not.toContain('Choisissez un cabinet');
      });

      it('switching the cabinet in the header reloads /today for it and stores the choice', async () => {
        await render();
        expect(fixture.nativeElement.querySelector('.wr__practice')).toBeTruthy();

        (fixture.componentInstance as unknown as { choosePractice(value: string): void }).choosePractice('loc-1');
        await flush();

        expect(api['today']).toHaveBeenLastCalledWith('loc-1');
        expect(localStorage.getItem(practiceMemoryKey('user-1'))).toBe('loc-1');
      });
    });

    it('remembers the practice it opened, per user, for the menu badge', async () => {
      localStorage.removeItem(practiceMemoryKey('user-1'));
      await render();

      expect(localStorage.getItem(practiceMemoryKey('user-1'))).toBe('loc-1');
    });

    it('prints the day in Tunis and the live indicator', async () => {
      await render();

      // One separate line: « Vendredi 14 novembre 2031 · Cabinet principal · En direct HH:mm » (capital on the first letter only).
      const line = spaced(fixture.nativeElement.querySelector('.wr__subline') as HTMLElement);
      expect(line).toBe('Vendredi 14 novembre 2031 · Cabinet principal · En direct 10:00');
      expect(text()).toContain('En direct');
      // No « active » line under the title: the line only exists when the connection is interrupted.
      expect(text()).not.toContain('Connexion temps réel active');
      expect(fixture.nativeElement.querySelector('.wr__connection')).toBeNull();
    });

    it('shows the day bar from the calendar summary of today', async () => {
      await render();

      expect(text()).toContain('9 créneaux pris sur 16');
      // A day timeline bar (done / upcoming parts, « now » marker) and the four counts.
      const bar = fixture.nativeElement.querySelector('.wr__daybar') as HTMLElement;
      expect(bar.querySelector('.wr__daybar-part--done')).toBeTruthy();
      expect(bar.querySelector('.wr__daybar-part--upcoming')).toBeTruthy();
      expect(bar.querySelector('.wr__daybar-now')).toBeTruthy();
      const counts = [...fixture.nativeElement.querySelectorAll('.wr__counts div')].map((c) => spaced(c));
      expect(counts).toEqual(['Vus 4', 'En cours 0', 'En attente 3', 'Attendus 2']);
      // One clear total: rendez-vous and créneaux are labelled apart.
      expect(text()).toContain('sur 9 rendez-vous du jour');
    });
  });

  describe('next patient', () => {
    it('« Faire entrer » calls the first patient with its version and an Idempotency-Key, then refetches', async () => {
      await render();
      const next = fixture.nativeElement.querySelector('.wr__next') as HTMLElement;

      await click('Faire entrer', next);

      expect(api['call']).toHaveBeenCalledWith('ci-1', 3, expect.stringMatching(/\S{8,}/));
      expect(api['today']).toHaveBeenCalledTimes(2);
      expect(text()).toContain('Patient appelé.');
    });

    it('shows the called state with Rappeler / Annuler l’appel / Démarrer la consultation', async () => {
      today = todayFixture(NOW, { queue: [queueEntry(NOW, { calledAt: minutesFrom(NOW, -1) })] });
      await render();
      const next = fixture.nativeElement.querySelector('.wr__next') as HTMLElement;

      expect(next.textContent).toContain('Patient appelé');
      expect(next.textContent).toContain('Appel en cours depuis 09:59');
      for (const label of ['Démarrer la consultation', 'Rappeler', 'Annuler l’appel']) expect(button(label, next)).toBeTruthy();

      await click('Rappeler', next);
      expect(api['call']).toHaveBeenCalledWith('ci-1', 3, expect.any(String));
      await click('Annuler l’appel', next);
      expect(api['uncall']).toHaveBeenCalledWith('ci-1', 3, expect.any(String));
    });

    it('starts the consultation through the existing start endpoint with the appointment version', async () => {
      today = todayFixture(NOW, { queue: [queueEntry(NOW, { calledAt: minutesFrom(NOW, -1) })] });
      await render();

      await click('Démarrer la consultation');

      expect(consultations.startScheduledAppointment).toHaveBeenCalledWith('ap-1', 3);
    });

    it('disables « Démarrer » with a hint while another consultation runs', async () => {
      today = todayFixture(NOW, {
        queue: [queueEntry(NOW, { calledAt: minutesFrom(NOW, -1) })],
        currentConsultation: { appointmentId: 'ap-50', patient: patient('Karim Demo'), appointmentStart: minutesFrom(NOW, -30), startedAt: minutesFrom(NOW, -25) },
      });
      await render();

      expect(button('Démarrer la consultation').disabled).toBe(true);
      expect(text()).toContain('Une consultation est déjà en cours');
      expect(text()).toContain('Karim Demo');
      expect(text()).toContain('depuis 09:35');
      await click('Démarrer la consultation');
      expect(consultations.startScheduledAppointment).not.toHaveBeenCalled();
    });
  });

  describe('commands', () => {
    it('on 409 STATE_CONFLICT it refetches and shows « La salle d’attente a changé, liste mise à jour »', async () => {
      api['call'].mockReturnValueOnce(throwError(() => conflict()));
      await render();

      await click('Faire entrer', fixture.nativeElement.querySelector('.wr__next'));

      expect(text()).toContain('La salle d’attente a changé, liste mise à jour.');
      expect(api['today']).toHaveBeenCalledTimes(2);
    });

    it('reuses the same Idempotency-Key when the same command is retried after a failure', async () => {
      api['call'].mockReturnValueOnce(throwError(() => new HttpErrorResponse({ status: 503 })));
      await render();
      const next = fixture.nativeElement.querySelector('.wr__next') as HTMLElement;

      await click('Faire entrer', next);
      await click('Faire entrer', next);

      expect(api['call']).toHaveBeenCalledTimes(2);
      expect(api['call'].mock.calls[0][2]).toBe(api['call'].mock.calls[1][2]);
    });

    it('marks an expected patient absent only after a confirmation, with the version', async () => {
      await render();

      await click('Absent');
      expect(api['noShow']).not.toHaveBeenCalled();
      expect(bodyText()).toContain('Marquer ce patient absent ?');
      expect(bodyText()).toContain('Vous pourrez annuler jusqu’à la fin de la journée');

      const confirm = [...document.querySelectorAll<HTMLButtonElement>('.oc-confirm-dialog__actions button, .ant-modal-footer button')].find((b) => (b.textContent ?? '').trim() === 'Marquer absent');
      expect(confirm).toBeTruthy();
      confirm?.click();
      await flush();

      expect(api['noShow']).toHaveBeenCalledWith('ap-9', 1, expect.any(String));
      expect(text()).toContain('Patient marqué absent.');
    });

    it('offers « Absent » only when the backend says canMarkAbsent', async () => {
      await render();

      const expected = [...fixture.nativeElement.querySelectorAll('.wr__side .wr__list')[0].querySelectorAll('.wr__item')] as HTMLElement[];
      expect(expected[0].textContent).toContain('Absent');
      expect(expected[1].textContent).not.toContain('Absent');
      expect(expected[0].textContent).toContain('En retard · 40 min');
      // « Appeler » lives in the panel only.
      expect(expected[0].querySelector('a[href^="tel:"]')).toBeNull();
    });

    it('undoes an absence from « Terminés aujourd’hui » when canUndoAbsent', async () => {
      await render();
      const done = fixture.nativeElement.querySelectorAll('.wr__side .wr__list')[1] as HTMLElement;

      expect(done.textContent).toContain('Terminé');
      expect(done.textContent).toContain('Absent');
      expect(done.textContent).toContain('Parti');
      await click('Annuler', done);

      expect(api['undoNoShow']).toHaveBeenCalledWith('ap-21', 6, expect.any(String));
    });
  });

  describe('« Revenu » and chips (contract v1.2)', () => {
    it('offers « Revenu » only on « Parti » entries that can return, and sends return with the version', async () => {
      await render();
      const done = fixture.nativeElement.querySelectorAll('.wr__side .wr__list')[1] as HTMLElement;
      const items = [...done.querySelectorAll('.wr__item')] as HTMLElement[];

      expect(items.find((item) => item.textContent?.includes('Parti'))?.textContent).toContain('Revenu');
      expect(items.find((item) => item.textContent?.includes('Terminé'))?.textContent).not.toContain('Revenu');
      await click('Revenu', done);

      expect(api['returnToQueue']).toHaveBeenCalledWith('ci-22', 6, expect.any(String));
      expect(text()).toContain('Patient remis dans la file d’attente.');
      expect(api['today']).toHaveBeenCalledTimes(2);
    });

    it('hides « Revenu » when the backend says canReturn is false', async () => {
      today = todayFixture(NOW, { done: [doneEntry(NOW, { outcome: 'LEFT', checkInId: 'ci-9', canReturn: false })] });
      await render();

      expect(text()).not.toContain('Revenu');
    });

    it('shows the chips Arrivé en retard / En avance exactly as sent, never from its own comparison', async () => {
      today = todayFixture(NOW, {
        queue: [
          // Flags say late, but the times say early: the flag wins.
          queueEntry(NOW, { checkInId: 'c1', appointmentId: 'a1', patient: patient('Aya Demo'), appointmentStart: minutesFrom(NOW, 30), arrivedAt: minutesFrom(NOW, -5), arrivedLate: true, arrivedEarly: false }),
          // Flags say neither, but the arrival is 40 minutes after the slot: no chip.
          queueEntry(NOW, { checkInId: 'c2', appointmentId: 'a2', position: 2, patient: patient('Bilel Demo'), appointmentStart: minutesFrom(NOW, -60), arrivedAt: minutesFrom(NOW, -20), arrivedLate: false, arrivedEarly: false }),
        ],
      });
      await render();
      const rows = [...fixture.nativeElement.querySelectorAll('.wr__queue .wr__row')] as HTMLElement[];
      const next = fixture.nativeElement.querySelector('.wr__next') as HTMLElement;

      expect(next.textContent).toContain('Arrivé en retard');
      expect(next.textContent).not.toContain('En avance');
      expect(rows[0].textContent).not.toContain('Arrivé en retard');
      expect(rows[0].textContent).not.toContain('En avance');
    });
  });

  describe('patient panel', () => {
    async function openPanel(label: string): Promise<void> {
      const row = fixture.nativeElement.querySelector(`button[aria-label="Plus d’actions pour ${label}"]`) as HTMLButtonElement | null;
      const trigger = row ?? button('Détails', fixture.nativeElement.querySelector('.wr__next') as HTMLElement);
      expect(trigger).toBeTruthy();
      trigger.click();
      await flush();
    }

    function panelButton(label: string): HTMLButtonElement {
      return button(label, document.body);
    }

    it('offers Faire entrer, Passer en fin de file, Annuler l’arrivée, Retirer and Voir le dossier for a waiting patient', async () => {
      await render();
      await openPanel('Sami Demo');

      for (const label of ['Faire entrer', 'Passer en fin de file', 'Annuler l’arrivée', 'Retirer de la salle d’attente']) expect(panelButton(label)).toBeTruthy();
      expect(document.body.querySelector('a[href="/doctor/patient/patient-sami-demo"]')?.textContent).toContain('Voir le dossier');

      panelButton('Passer en fin de file').click();
      await flush();
      expect(api['defer']).toHaveBeenCalledWith('ci-1', 3, expect.any(String));
    });

    it('asks for a confirmation before « Retirer de la salle d’attente »', async () => {
      await render();
      await openPanel('Sami Demo');

      panelButton('Retirer de la salle d’attente').click();
      await flush();
      expect(api['leave']).not.toHaveBeenCalled();
      expect(bodyText()).toContain('Retirer de la salle d’attente ?');
      expect(bodyText()).toContain('Son rendez-vous ne sera pas modifié');

      const confirm = [...document.querySelectorAll<HTMLButtonElement>('.ant-modal-footer button')].find((b) => (b.textContent ?? '').trim() === 'Retirer');
      confirm?.click();
      await flush();
      expect(api['leave']).toHaveBeenCalledWith('ci-1', 3, expect.any(String));
    });

    it('hides « Annuler l’arrivée » once the patient is called', async () => {
      today = todayFixture(NOW, { queue: [queueEntry(NOW, { calledAt: minutesFrom(NOW, -1) })] });
      await render();
      await openPanel('Sami Demo');

      expect([...document.body.querySelectorAll('button')].some((b) => (b.textContent ?? '').includes('Annuler l’arrivée'))).toBe(false);
      expect(panelButton('Rappeler')).toBeTruthy();
    });

    it('offers Marquer arrivé / Appeler / Marquer absent for an expected patient', async () => {
      await render();
      const link = [...(fixture.nativeElement as HTMLElement).querySelectorAll<HTMLButtonElement>('.wr__side .wr__link')][0];
      link.click();
      await flush();

      expect(panelButton('Marquer arrivé')).toBeTruthy();
      expect(panelButton('Marquer absent')).toBeTruthy();
      expect(document.body.querySelector('.wr-panel__call')?.getAttribute('href')).toBe('tel:+21620000000');
      panelButton('Marquer arrivé').click();
      await flush();
      expect(api['checkIn']).toHaveBeenCalledWith('ap-9', 'loc-1', 1, expect.any(String));
    });

    it('shows the journey Prévu → Arrivé → Appelé → Consultation → Terminé with the times reached', async () => {
      today = todayFixture(NOW, { queue: [queueEntry(NOW, { calledAt: minutesFrom(NOW, -1) })] });
      await render();
      await openPanel('Sami Demo');

      const steps = [...document.body.querySelectorAll('.wr-panel__journey li')].map((li) => spaced(li));
      expect(steps).toEqual(['Prévu 09:40', 'Arrivé 09:48', 'Appelé 09:59', 'Consultation —', 'Terminé —']);
    });

    it('« Déplacer vers… » follows the Tableau rules: disabled targets carry their reason, allowed ones run the command', async () => {
      await render();
      await openPanel('Sami Demo');

      const options = [...document.body.querySelectorAll<HTMLOptionElement>('.wr-panel__move option')].filter((o) => o.value !== '');
      const byValue = Object.fromEntries(options.map((o) => [o.value, o]));
      expect(byValue['called'].disabled).toBe(false);
      expect(byValue['closed'].disabled).toBe(false);
      expect(byValue['completed'].disabled).toBe(true);
      expect(byValue['completed'].textContent).toContain('page Consultation');
      expect(byValue['consultation'].disabled).toBe(true);

      const select = document.body.querySelector('.wr-panel__move select') as HTMLSelectElement;
      select.value = 'called';
      select.dispatchEvent(new Event('change'));
      await flush();
      expect(api['call']).toHaveBeenCalledWith('ci-1', 3, expect.any(String));
    });

    it('offers « Appeler » (tel:) only with a phone, and « Voir le dossier »', async () => {
      today = todayFixture(NOW, { queue: [queueEntry(NOW, { patient: patient('Sami Demo', { phone: null }) })] });
      await render();
      await openPanel('Sami Demo');
      expect(document.body.querySelector('.wr-panel__call')).toBeNull();
      expect(document.body.querySelector('a[href="/doctor/patient/patient-sami-demo"]')?.textContent).toContain('Voir le dossier');
    });

    it('opens from the « ⋯ » of a row (aria-label « Plus d’actions pour … ») and from « Détails » of the next patient', async () => {
      await render();
      expect(fixture.nativeElement.querySelector('button[aria-label="Plus d’actions pour Leila Demo"]')).toBeTruthy();
      expect(fixture.nativeElement.querySelector('.wr__queue .wr__row button[aria-label*="Voir le détail"]')).toBeNull();
      expect(fixture.nativeElement.querySelector('.wr__queue .oc-icon')).toBeNull();
      await openPanel('Leila Demo');
      expect(document.body.querySelector('.wr-panel__journey')).toBeTruthy();
    });
  });

  describe('visual pass 1 (page)', () => {
    it('shows the same actions on every row: « Faire entrer » and « ⋯ » (no eye icon, no blue « Appeler » link)', async () => {
      await render();
      const rows = [...fixture.nativeElement.querySelectorAll('.wr__queue .wr__row')] as HTMLElement[];
      for (const row of rows) {
        expect(row.querySelector('.wr__row-actions')?.textContent).toContain('Faire entrer');
        expect(row.querySelector('.wr__more')?.textContent?.trim()).toBe('⋯');
        expect(row.querySelector('a[href^="tel:"]')).toBeNull();
      }
    });

    it('the secondary « Patient sans rendez-vous » button and the tiles: a mint icon square, label, value, sub-line', async () => {
      await render();
      const tiles = [...fixture.nativeElement.querySelectorAll('.wr__kpi')] as HTMLElement[];
      expect(tiles.length).toBe(4);
      for (const tile of tiles) {
        expect(tile.querySelector('.wr__kpi-icon oc-icon')).toBeTruthy();
        expect(tile.querySelector('.wr__kpi-label')).toBeTruthy();
        expect(tile.querySelector('.wr__kpi-value')).toBeTruthy();
        expect(tile.querySelector('.wr__kpi-note')).toBeTruthy();
      }
      expect((fixture.nativeElement.querySelector('.wr__tools oc-button[leadingIcon="user"]') ?? fixture.nativeElement.querySelector('.wr__tools oc-button:last-child'))?.textContent).toContain('Patient sans rendez-vous');
    });

    it('« Patient suivant »: avatar, chips (Suivi, En avance, Arrivé en retard, Sans RDV), four labelled facts, no ticket number', async () => {
      today = todayFixture(NOW, { queue: [queueEntry(NOW, { followUp: true, arrivedEarly: true, walkIn: true, ticketNumber: 7 })] });
      await render();
      const next = fixture.nativeElement.querySelector('.wr__next') as HTMLElement;
      expect(next.querySelector('oc-avatar')).toBeTruthy();
      for (const chip of ['Suivi', 'En avance', 'Sans RDV']) expect(next.textContent).toContain(chip);
      expect([...next.querySelectorAll('.wr__facts dt')].map((dt) => dt.textContent?.trim())).toEqual(['Rendez-vous', 'Arrivée', 'Attente', 'Motif']);
      expect(next.textContent).not.toContain('Ticket');
      expect(next.textContent).not.toContain('N° 7');
      expect(button('Détails', next)).toBeTruthy();
    });

    it('Mode discret hides names on the three views (File, Tableau, Frise du jour) and masks the motif', async () => {
      discreet.set(true);
      for (const tab of ['file', 'board', 'timeline'] as const) {
        localStorage.setItem(tabMemoryKey('user-1'), tab);
        await render();
        expect(text(), tab).not.toContain('Sami Demo');
        expect(text(), tab).not.toContain('Rim Demo');
        if (tab === 'file') expect(text()).toContain('Masqué');
        fixture.destroy();
      }
    });

    it('queue rows: the wait is a coloured chip by waitLevel right after the patient, actions on the right (no empty middle)', async () => {
      await render();
      const rows = [...fixture.nativeElement.querySelectorAll('.wr__queue .wr__row')] as HTMLElement[];
      const wait = (row: HTMLElement) => row.querySelector('.wr__wait') as HTMLElement;
      expect(wait(rows[0]).classList.contains('wr__waitchip--warning')).toBe(true);
      expect(wait(rows[1]).classList.contains('wr__waitchip--alert')).toBe(true);
      for (const row of rows) {
        const children = [...row.children].map((child) => (child.classList.contains('wr__wait') ? 'wr__wait' : child.classList[0]));
        expect(children).toEqual(['wr__position', 'wr__who', 'wr__wait', 'wr__row-actions']);
      }
    });

    it('a Frise row opens the existing patient panel for that patient', async () => {
      localStorage.setItem(tabMemoryKey('user-1'), 'timeline');
      await render();
      (fixture.componentInstance as unknown as { openAppointment(id: string): void }).openAppointment('ap-2');
      await flush();
      expect(fixture.nativeElement.ownerDocument.body.textContent).toContain('Leila Demo');
      expect(document.body.querySelector('.wr-panel__journey')).toBeTruthy();
    });

    it('counter tile titles wrap instead of being cut with « … »', async () => {
      await render();
      const label = fixture.nativeElement.querySelector('.wr__kpi-label') as HTMLElement;
      expect(label.textContent?.trim().endsWith('…')).toBe(false);
      expect(label.className).toBe('wr__kpi-label');
    });

    it('the three views use the whole width: no per-page max-width on the page host', async () => {
      await render();
      expect(getComputedStyle(fixture.nativeElement as HTMLElement).maxWidth).not.toMatch(/^\d/);
    });
  });

  describe('Mode discret', () => {
    it('shows initials instead of names and masks motif and phone', async () => {
      discreet.set(true);
      today = todayFixture(NOW, { queue: [queueEntry(NOW, { calledAt: null })] });
      await render();

      expect(text()).not.toContain('Sami Demo');
      expect(text()).not.toContain('Rim Demo');
      expect(text()).toContain('S. D.');
      expect(text()).toContain('Masqué');
      expect(fixture.nativeElement.querySelector('a[href^="tel:"]')).toBeNull();
      expect(text()).not.toContain('+216 20 000 000');
    });

    it('shows full names, motif and a tel: link when it is off', async () => {
      await render();

      expect(text()).toContain('Sami Demo');
      expect(text()).toContain('Contrôle');
    });

    it('uses the same preference as the calendar (the switch toggles the shared store)', async () => {
      await render();

      fixture.nativeElement.querySelector('#wr-discreet button, #wr-discreet')?.click();
      await flush();

      expect(discreet()).toBe(true);
      expect(text()).not.toContain('Sami Demo');
    });
  });

  describe('realtime status (FE-1)', () => {
    it('shows the interruption line under the title ONLY when the connection is down, and « En direct » otherwise', async () => {
      await render();
      expect(text()).toContain('En direct');
      expect(fixture.nativeElement.querySelector('.wr__connection')).toBeNull();

      connected.set(false);
      fixture.detectChanges();
      await flush();

      expect(fixture.nativeElement.querySelector('.wr__connection')?.textContent).toContain('Connexion temps réel interrompue');
      expect(text()).toContain('Hors ligne');
    });

    it('stays « En direct » when the quiet connection is connected (same state as the header, no staleness)', async () => {
      await render();
      await vi.advanceTimersByTimeAsync(10 * 60_000);
      fixture.detectChanges();

      expect(text()).toContain('En direct');
      expect(fixture.nativeElement.querySelector('.wr__connection')).toBeNull();
    });

    it('enter → leave → re-enter: still active, and an event refetches exactly once (the old subscription is released)', async () => {
      await render();
      fixture.destroy(); // leave (e.g. to Paramètres)
      api['today'].mockClear();

      await render(); // re-enter
      expect(text()).toContain('En direct');
      expect(api['today']).toHaveBeenCalledTimes(1);
      const base = { eventId: 'e1', resourceType: 'APPOINTMENT', resourceId: 'x', version: 1, occurredAt: NOW.toISOString() } as const;

      events.next({ ...base, eventType: 'WAITING_ROOM_CHANGED' });
      await flush();

      expect(api['today']).toHaveBeenCalledTimes(2);
      expect(text()).toContain('En direct');
    });

    it('prints the date with a capital on the first letter only', async () => {
      await render();

      const date = fixture.nativeElement.querySelector('.wr__date') as HTMLElement;
      expect(date.textContent?.trim()).toBe('Vendredi 14 novembre 2031');
      expect(getComputedStyle(date).textTransform).not.toBe('capitalize');
    });
  });

  describe('empty wording (FE-1)', () => {
    it('says « Personne en attente » when nobody waits, and the longest wait otherwise', async () => {
      today = emptyQueueFixture(NOW);
      await render();
      expect(text()).toContain('Personne en attente');
      expect(text()).not.toContain('Plus longue attente');

      fixture.destroy();
      today = todayFixture(NOW);
      await render();
      expect(text()).toContain('Plus longue attente : 34 min');
      expect(text()).not.toContain('Personne en attente');
    });

    it('says « Aucun patient attendu aujourd’hui » when the day has no appointment, else keeps the current text', async () => {
      today = todayFixture(NOW, {
        queue: [], expected: [], done: [],
        kpis: { waitingCount: 0, longestWaitMinutes: 0, averageWaitMinutes: null, averageWaitLevel: 'NORMAL', delayMinutes: null, seenCount: 0, totalCount: 0 },
      });
      await render();
      expect(text()).toContain('Aucun patient attendu aujourd’hui');
      expect(text()).not.toContain('Tous les patients attendus sont arrivés');

      fixture.destroy();
      today = todayFixture(NOW, { expected: [] });
      await render();
      expect(text()).toContain('Tous les patients attendus sont arrivés.');
      expect(text()).not.toContain('Aucun patient attendu');
    });
  });

  describe('live updates', () => {
    it('refetches on WAITING_ROOM_CHANGED and ignores other events', async () => {
      await render();
      const base = { eventId: 'e1', resourceType: 'APPOINTMENT', resourceId: 'x', version: 1, occurredAt: NOW.toISOString() } as const;

      events.next({ ...base, eventType: 'APPOINTMENT_CREATED' });
      await flush();
      expect(api['today']).toHaveBeenCalledTimes(1);

      events.next({ ...base, eventId: 'e2', eventType: 'WAITING_ROOM_CHANGED' });
      await flush();
      expect(api['today']).toHaveBeenCalledTimes(2);
    });

    it('refetches every 60 seconds', async () => {
      await render();

      await vi.advanceTimersByTimeAsync(WAITING_ROOM_POLL_MS);
      fixture.detectChanges();
      expect(api['today']).toHaveBeenCalledTimes(2);
      await vi.advanceTimersByTimeAsync(WAITING_ROOM_POLL_MS);
      expect(api['today']).toHaveBeenCalledTimes(3);
    });

    it('keeps the screen when a background refresh fails', async () => {
      await render();
      api['today'].mockReturnValueOnce(throwError(() => new HttpErrorResponse({ status: 500 })));

      await vi.advanceTimersByTimeAsync(WAITING_ROOM_POLL_MS);
      fixture.detectChanges();

      expect(text()).toContain('Sami Demo');
      expect(fixture.nativeElement.querySelector('.wr__error')).toBeNull();
    });
  });

  describe('walk-in', () => {
    async function openWalkIn(): Promise<void> {
      await click('Patient sans rendez-vous');
    }

    async function type(value: string): Promise<void> {
      const input = document.body.querySelector<HTMLInputElement>('#wr-walk-search');
      expect(input).toBeTruthy();
      input!.value = value;
      input!.dispatchEvent(new Event('input'));
      await vi.advanceTimersByTimeAsync(350);
      fixture.detectChanges();
      await flush();
    }

    it('searches (2 characters minimum), picks a patient and sends the walk-in', async () => {
      api['searchPatients'].mockReturnValue(of([{ patientId: 'p-9', displayName: 'Zied Demo', initials: 'ZD', phone: '+216 21 000 000' }]));
      api['walkIn'].mockReturnValue(of({ kind: 'CREATED', created: { appointmentId: 'a-9', checkInId: 'c-9', slotStart: minutesFrom(NOW, 0) } }));
      await render();
      await openWalkIn();

      await type('z');
      expect(api['searchPatients']).not.toHaveBeenCalled();
      await type('zi');
      expect(api['searchPatients']).toHaveBeenCalledWith('zi');
      expect(bodyText()).toContain('Zied Demo');

      document.body.querySelector<HTMLButtonElement>('.wr-walk__hit')!.click();
      await flush();
      button('Ajouter à la salle d’attente', document.body).click();
      await flush();

      expect(api['walkIn']).toHaveBeenCalledWith({ practiceLocationId: 'loc-1', patientId: 'p-9', allowExtraSlot: false }, expect.any(String));
      expect(text()).toContain('Patient sans rendez-vous ajouté à la salle d’attente.');
      expect(api['today']).toHaveBeenCalledTimes(2);
    });

    it('in Mode discret keeps the full name but masks the phone except its last 2 digits', async () => {
      discreet.set(true);
      api['searchPatients'].mockReturnValue(of([{ patientId: 'p-9', displayName: 'Zied Demo', initials: 'ZD', phone: '+216 21 000 056' }]));
      await render();
      await openWalkIn();
      await type('zi');

      expect(bodyText()).toContain('Zied Demo');
      expect(bodyText()).toContain('+••• •• ••• •56');
      expect(bodyText()).not.toContain('21 000 056');
    });

    it('« Nouveau patient » reuses the doctor\'s patient form and endpoint, then sends the walk-in with the returned patientId', async () => {
      api['walkIn'].mockReturnValue(of({ kind: 'CREATED', created: { appointmentId: 'a-9', checkInId: 'c-9', slotStart: minutesFrom(NOW, 0) } }));
      await render();
      await openWalkIn();

      button('Créer un nouveau patient', document.body).click();
      await flush();
      const form = fixture.debugElement.query(By.directive(PracticePatientForm)).componentInstance as PracticePatientForm;
      form.form.patchValue({ firstName: 'Ines', lastName: 'Demo', sex: 'F', phone: '+21622000000', dateOfBirth: '1990-01-01' });
      form.submit();
      await flush();

      expect(patientApi.createPatient).toHaveBeenCalledOnce();
      expect(api['walkIn']).toHaveBeenCalledWith({ practiceLocationId: 'loc-1', patientId: 'p-new', allowExtraSlot: false }, expect.any(String));
      expect(text()).toContain('Patient sans rendez-vous ajouté');
    });

    it('does not create the patient twice when the walk-in fails and is retried', async () => {
      api['walkIn']
        .mockReturnValueOnce(throwError(() => new HttpErrorResponse({ status: 503 })))
        .mockReturnValueOnce(of({ kind: 'CREATED', created: { appointmentId: 'a-9', checkInId: 'c-9', slotStart: minutesFrom(NOW, 0) } }));
      await render();
      await openWalkIn();
      button('Créer un nouveau patient', document.body).click();
      await flush();
      const form = fixture.debugElement.query(By.directive(PracticePatientForm)).componentInstance as PracticePatientForm;
      form.form.patchValue({ firstName: 'Ines', lastName: 'Demo', sex: 'F', phone: '+21622000000', dateOfBirth: '1990-01-01' });
      form.submit();
      await flush();

      button('Ajouter à la salle d’attente', document.body).click();
      await flush();

      expect(patientApi.createPatient).toHaveBeenCalledOnce();
      expect(api['walkIn']).toHaveBeenCalledTimes(2);
      expect(api['walkIn'].mock.calls[1][0].patientId).toBe('p-new');
    });

    it('on DAY_FULL without extraSlotStart shows the closed-day message with a Calendrier link and no confirm button', async () => {
      api['searchPatients'].mockReturnValue(of([{ patientId: 'p-9', displayName: 'Zied Demo', initials: 'ZD', phone: null }]));
      api['walkIn'].mockReturnValue(of({ kind: 'DAY_CLOSED' }));
      await render();
      await openWalkIn();
      await type('zi');
      document.body.querySelector<HTMLButtonElement>('.wr-walk__hit')!.click();
      await flush();
      button('Ajouter à la salle d’attente', document.body).click();
      await flush();

      expect(bodyText()).toContain('Aucun créneau possible aujourd’hui : la journée est fermée dans vos horaires. Vous pouvez rouvrir une plage depuis le Calendrier.');
      expect(document.body.querySelector('.wr-walk__settings')?.getAttribute('href')).toBe('/doctor/calendar');
      expect([...document.body.querySelectorAll('button')].some((b) => (b.textContent ?? '').includes('Ouvrir ce créneau'))).toBe(false);
      expect(api['walkIn']).toHaveBeenCalledTimes(1);
    });

    it('on NO_SCHEDULE shows « Configurez vos horaires de consultation » with a link to the schedule settings', async () => {
      api['searchPatients'].mockReturnValue(of([{ patientId: 'p-9', displayName: 'Zied Demo', initials: 'ZD', phone: null }]));
      api['walkIn'].mockReturnValue(of({ kind: 'NO_SCHEDULE' }));
      await render();
      await openWalkIn();
      await type('zi');
      document.body.querySelector<HTMLButtonElement>('.wr-walk__hit')!.click();
      await flush();
      button('Ajouter à la salle d’attente', document.body).click();
      await flush();

      expect(bodyText()).toContain('Configurez vos horaires de consultation');
      const link = document.body.querySelector<HTMLAnchorElement>('.wr-walk__settings');
      expect(link?.getAttribute('href')).toBe('/doctor/settings?tab=schedule');
      expect(api['walkIn']).toHaveBeenCalledTimes(1);
    });

    it('on DAY_FULL asks « Ouvrir un créneau à HH:mm ? » (Tunis time), then resends with allowExtraSlot:true', async () => {
      const extra = at('2031-11-14', '17:30');
      api['searchPatients'].mockReturnValue(of([{ patientId: 'p-9', displayName: 'Zied Demo', initials: 'ZD', phone: null }]));
      api['walkIn']
        .mockReturnValueOnce(of({ kind: 'DAY_FULL', extraSlotStart: extra.toISOString() }))
        .mockReturnValueOnce(of({ kind: 'CREATED', created: { appointmentId: 'a-9', checkInId: 'c-9', slotStart: extra.toISOString() } }));
      await render();
      await openWalkIn();
      await type('zi');
      document.body.querySelector<HTMLButtonElement>('.wr-walk__hit')!.click();
      await flush();
      button('Ajouter à la salle d’attente', document.body).click();
      await flush();

      expect(bodyText()).toContain('Ouvrir un créneau à 17:30 ?');
      expect(api['walkIn']).toHaveBeenCalledTimes(1);

      button('Ouvrir ce créneau', document.body).click();
      await flush();

      expect(api['walkIn']).toHaveBeenCalledTimes(2);
      expect(api['walkIn'].mock.calls[1][0]).toEqual({ practiceLocationId: 'loc-1', patientId: 'p-9', allowExtraSlot: true });
      expect(text()).toContain('Patient sans rendez-vous ajouté');
    });
  });

  describe('Tableau (contract v1.3 views)', () => {
    beforeEach(() => localStorage.removeItem(tabMemoryKey('user-1')));

    const cards = (): HTMLElement[] => [...(fixture.nativeElement as HTMLElement).querySelectorAll<HTMLElement>('.wrb__card')];
    const card = (name: string): HTMLElement => {
      const found = cards().find((candidate) => (candidate.textContent ?? '').includes(name));
      expect(found, `carte « ${name} »`).toBeTruthy();
      return found as HTMLElement;
    };
    const column = (id: string): HTMLElement => (fixture.nativeElement as HTMLElement).querySelector(`.wrb__column[data-column="${id}"]`) as HTMLElement;
    const names = (id: string): string => (column(id).textContent ?? '').replace(/\s+/g, ' ');
    const toastText = (): string => (fixture.nativeElement.querySelector('.wr__toast')?.textContent ?? '').replace(/\s+/g, ' ');

    async function board(overrides: Partial<WaitingRoomToday> = {}): Promise<void> {
      today = todayFixture(NOW, overrides);
      localStorage.setItem(tabMemoryKey('user-1'), 'board');
      await render();
    }

    /** A move by drag and drop (the main button and the panel menu go through the same rules). */
    async function move(name: string, target: string): Promise<void> {
      drag('dragstart', card(name));
      await flush();
      drag('drop', column(target));
      await flush();
    }

    async function pressToastAction(label: string): Promise<void> {
      const action = [...(fixture.nativeElement as HTMLElement).querySelectorAll<HTMLButtonElement>('.wr__toast-action')].find((b) => (b.textContent ?? '').trim() === label);
      expect(action, `action de toast « ${label} »`).toBeTruthy();
      action!.click();
      await flush();
    }

    function drag(type: string, target: Element): Event {
      const event = new Event(type, { bubbles: true, cancelable: true });
      Object.defineProperty(event, 'dataTransfer', { value: { setData: () => undefined, effectAllowed: '' } });
      target.dispatchEvent(event);
      return event;
    }

    const calledSami = (): Partial<WaitingRoomToday> => ({
      queue: [queueEntry(NOW, { calledAt: minutesFrom(NOW, -2) }), ...todayFixture(NOW).queue.slice(1)],
    });
    const running = (): Partial<WaitingRoomToday> => ({
      currentConsultation: { appointmentId: 'ap-5', patient: patient('Nadia Demo'), appointmentStart: minutesFrom(NOW, -30), startedAt: minutesFrom(NOW, -20) },
    });

    describe('tabs', () => {
      it('opens on « File » by default and remembers the last tab per user', async () => {
        await render();
        expect(fixture.nativeElement.querySelector('.wrb')).toBeNull();
        const tab = (label: string) => [...(fixture.nativeElement as HTMLElement).querySelectorAll<HTMLButtonElement>('.wr__tab')].find((b) => (b.textContent ?? '').trim() === label)!;
        expect([...(fixture.nativeElement as HTMLElement).querySelectorAll('.wr__tab')].map((b) => b.textContent?.trim())).toEqual(['File', 'Tableau', 'Frise du jour']);

        tab('Tableau').click();
        await flush();
        expect(fixture.nativeElement.querySelector('.wrb')).toBeTruthy();
        expect(localStorage.getItem(tabMemoryKey('user-1'))).toBe('board');

        fixture.destroy();
        await render();
        expect(fixture.nativeElement.querySelector('.wrb')).toBeTruthy();
      });

      it('« Frise du jour » asks /timeline for the chosen cabinet, then follows the realtime event and the 60 s refresh', async () => {
        localStorage.setItem(tabMemoryKey('user-1'), 'timeline');
        await render();
        expect(api['timeline']).toHaveBeenCalledWith('loc-1');
        const calls = api['timeline'].mock.calls.length;

        events.next({ eventId: 'e9', eventType: 'WAITING_ROOM_CHANGED' } as unknown as ScheduledCareEvent);
        await flush();
        expect(api['timeline'].mock.calls.length).toBe(calls + 1);

        await vi.advanceTimersByTimeAsync(WAITING_ROOM_POLL_MS);
        fixture.detectChanges();
        expect(api['timeline'].mock.calls.length).toBe(calls + 2);
      });

      it('does not call /timeline while another tab is open', async () => {
        await render();
        expect(api['timeline']).not.toHaveBeenCalled();
      });
    });

    describe('columns and filters', () => {
      it('shows the six columns fed by /today', async () => {
        await board(calledSami());
        const titles = [...(fixture.nativeElement as HTMLElement).querySelectorAll('.wrb__head h3')].map((h) => spaced(h));
        expect(titles).toEqual(['Attendus 2', 'En salle d’attente 2', 'Appelés 1', 'En consultation 0', 'Terminés 1', 'Absents · annulés 2']);
        expect(names('expected')).toContain('Rim Demo');
        expect(names('called')).toContain('Sami Demo');
        expect(names('closed')).toContain('Omar Demo');
      });

      it('puts the consultation in progress, and cancelled appointments with their reason, in the right columns', async () => {
        await board({
          ...running(),
          done: [doneEntry(NOW, { appointmentId: 'ap-30', outcome: 'CANCELLED', patient: patient('Karim Demo'), cancellationReason: 'PATIENT_REQUESTED', durationMinutes: null })],
        });
        expect(names('consultation')).toContain('Nadia Demo');
        expect(names('closed')).toContain('Annulé · demande du patient');
      });

      it.each([
        ['Suivis', ['Leila Demo'], ['Sami Demo', 'Walid Demo', 'Rim Demo']],
        ['Sans rendez-vous', ['Walid Demo'], ['Sami Demo', 'Leila Demo']],
        ['En retard ou attente longue', ['Rim Demo', 'Leila Demo', 'Walid Demo'], ['Sami Demo', 'Hela Demo']],
      ])('filter « %s »', async (label, shown, hidden) => {
        await board();
        const filter = [...(fixture.nativeElement as HTMLElement).querySelectorAll<HTMLButtonElement>('.wrb__filter')].find((b) => (b.textContent ?? '').trim() === label)!;
        filter.click();
        await flush();
        const content = fixture.nativeElement.querySelector('.wrb__columns').textContent as string;
        for (const name of shown) expect(content).toContain(name);
        for (const name of hidden) expect(content).not.toContain(name);
      });

      it('Mode discret shows initials only', async () => {
        discreet.set(true);
        await board();
        expect(text()).not.toContain('Sami Demo');
      });
    });

    describe('allowed moves (one rule set for drag, button and panel)', () => {
      it('Attendus → En salle = check-in, then « Annuler l’arrivée » undoes it', async () => {
        await board();
        api['checkIn'].mockImplementation(() => {
          today = todayFixture(NOW, { queue: [...todayFixture(NOW).queue, queueEntry(NOW, { checkInId: 'ci-9', appointmentId: 'ap-9', version: 2, patient: patient('Rim Demo') })] });
          return of(undefined);
        });
        await move('Rim Demo', 'waiting');

        expect(api['checkIn']).toHaveBeenCalledWith('ap-9', 'loc-1', 1, expect.any(String));
        await pressToastAction('Annuler l’arrivée');
        expect(api['undo']).toHaveBeenCalledWith('ci-9', 2, expect.any(String));
      });

      it('Attendus → Absents · annulés opens the dialog; « Absent » is refused before the slot start, with a hint', async () => {
        await board();
        await move('Hela Demo', 'closed');

        const dialog = fixture.nativeElement.querySelector('.wrb__dialog') as HTMLElement;
        expect(dialog).toBeTruthy();
        const absent = [...dialog.querySelectorAll<HTMLButtonElement>('.wrb__choice')][0];
        expect(absent.disabled).toBe(true);
        expect(dialog.textContent).toContain('Possible à partir de l’heure du rendez-vous');
        const confirm = [...dialog.querySelectorAll<HTMLElement>('oc-button')].pop()!;
        expect((confirm.querySelector('button') as HTMLButtonElement).disabled).toBe(true);
        expect(api['noShow']).not.toHaveBeenCalled();
      });

      it('« Absent » marks the no-show once the slot has started, and « Annuler » undoes it', async () => {
        await board();
        api['noShow'].mockImplementation(() => {
          today = todayFixture(NOW, { done: [doneEntry(NOW, { appointmentId: 'ap-9', version: 2, checkInId: null, outcome: 'NO_SHOW', canUndoAbsent: true, durationMinutes: null })], expected: [] });
          return of(undefined);
        });
        await move('Rim Demo', 'closed');
        (fixture.nativeElement as HTMLElement).querySelectorAll<HTMLButtonElement>('.wrb__choice')[0].click();
        await flush();
        const confirm = [...(fixture.nativeElement as HTMLElement).querySelectorAll<HTMLElement>('.wrb__dialog-actions oc-button')].pop()!;
        (confirm.querySelector('button') as HTMLButtonElement).click();
        await flush();

        expect(api['noShow']).toHaveBeenCalledWith('ap-9', 1, expect.any(String));
        await pressToastAction('Annuler');
        expect(api['undoNoShow']).toHaveBeenCalledWith('ap-9', 2, expect.any(String));
      });

      it('« Annulé par le patient » warns it cannot be undone, cancels with the existing endpoint, and offers no undo', async () => {
        await board();
        await move('Rim Demo', 'closed');
        (fixture.nativeElement as HTMLElement).querySelectorAll<HTMLButtonElement>('.wrb__choice')[1].click();
        await flush();
        const dialog = fixture.nativeElement.querySelector('.wrb__dialog') as HTMLElement;
        expect(dialog.textContent).toContain('irréversible');
        expect(dialog.textContent).toContain('le patient sera prévenu');
        const confirm = [...dialog.querySelectorAll<HTMLElement>('.wrb__dialog-actions oc-button')].pop()!;
        (confirm.querySelector('button') as HTMLButtonElement).click();
        await flush();

        expect(api['cancelByPatient']).toHaveBeenCalledWith('ap-9', 1, expect.any(String));
        expect(toastText()).toContain('Rendez-vous annulé. Le patient est prévenu.');
        expect(fixture.nativeElement.querySelector('.wr__toast-action')).toBeNull();
        expect(fixture.nativeElement.querySelector('.wrb__dialog')).toBeNull();
      });

      it('En salle → Appelés = call, then « Annuler l’appel » undoes it', async () => {
        await board();
        api['call'].mockImplementation(() => {
          today = todayFixture(NOW, calledSami());
          return of(undefined);
        });
        await move('Sami Demo', 'called');

        expect(api['call']).toHaveBeenCalledWith('ci-1', 3, expect.any(String));
        await pressToastAction('Annuler l’appel');
        expect(api['uncall']).toHaveBeenCalledWith('ci-1', 3, expect.any(String));
      });

      it('En salle → Absents · annulés = « Parti sans consultation » (leave), then « Annuler » brings the patient back', async () => {
        await board();
        api['leave'].mockImplementation(() => {
          today = todayFixture(NOW, { done: [doneEntry(NOW, { appointmentId: 'ap-1', checkInId: 'ci-1', version: 4, outcome: 'LEFT', canReturn: true, durationMinutes: null })] });
          return of(undefined);
        });
        await move('Sami Demo', 'closed');

        expect(api['leave']).toHaveBeenCalledWith('ci-1', 3, expect.any(String));
        await pressToastAction('Annuler');
        expect(api['returnToQueue']).toHaveBeenCalledWith('ci-1', 4, expect.any(String));
      });

      it('Appelés → En consultation = start, through the existing start endpoint', async () => {
        await board(calledSami());
        await move('Sami Demo', 'consultation');

        expect(consultations.startScheduledAppointment).toHaveBeenCalledWith('ap-1', 3);
      });

      it('Appelés → En consultation is refused while another consultation runs: « Une consultation est déjà en cours »', async () => {
        await board({ ...calledSami(), ...running() });
        drag('dragstart', card('Sami Demo'));
        await flush();
        expect(names('consultation')).toContain('Une consultation est déjà en cours');
        drag('drop', column('consultation'));
        await flush();
        expect(toastText()).toContain('Une consultation est déjà en cours');

        const main = [...card('Sami Demo').querySelectorAll<HTMLElement>('oc-button')].find((b) => (b.textContent ?? '').includes('Démarrer'))!;
        (main.querySelector('button') as HTMLButtonElement).click();
        await flush();
        expect(consultations.startScheduledAppointment).not.toHaveBeenCalled();
      });

      it('Appelés → En salle = uncall (no undo)', async () => {
        await board(calledSami());
        await move('Sami Demo', 'waiting');

        expect(api['uncall']).toHaveBeenCalledWith('ci-1', 3, expect.any(String));
        expect(fixture.nativeElement.querySelector('.wr__toast-action')).toBeNull();
      });

      it('one main button per card: Arrivé · Faire entrer · Démarrer · Ouvrir la consultation; none on Terminés and Absents · annulés; no menu on cards', async () => {
        consultations.consultationId.set('c-1');
        await board({ ...calledSami(), ...running() });
        const buttons = (el: HTMLElement) => [...el.querySelectorAll('oc-button, a.wrb__main')].map((b) => (b.textContent ?? '').trim());
        expect(buttons(card('Rim Demo'))).toEqual(['Arrivé']);
        expect(buttons(card('Leila Demo'))).toEqual(['Faire entrer']);
        expect(buttons(card('Sami Demo'))).toEqual(['Démarrer']);
        expect(buttons(card('Nadia Demo'))).toEqual(['Ouvrir la consultation']);
        expect(buttons(card('Nour Demo'))).toEqual([]);
        expect(buttons(card('Omar Demo'))).toEqual([]);
        expect(buttons(card('Sana Demo'))).toEqual([]);
        expect(fixture.nativeElement.querySelector('.wrb__card select')).toBeNull();
        expect(fixture.nativeElement.querySelector('.wrb__card .wrb__menu')).toBeNull();
      });

      it('the main button runs the same command as the drag', async () => {
        await board();
        const main = [...card('Rim Demo').querySelectorAll<HTMLElement>('oc-button')][0];
        (main.querySelector('button') as HTMLButtonElement).click();
        await flush();
        expect(api['checkIn']).toHaveBeenCalledWith('ap-9', 'loc-1', 1, expect.any(String));
      });
    });

    describe('cards and columns (visual pass)', () => {
      it('colours the wait chip by waitLevel, and keeps the column on the card for its left edge', async () => {
        await board();
        const chip = (name: string) => card(name).querySelector('.wrb__wait') as HTMLElement;
        expect(chip('Sami Demo').classList.contains('wrb__wait--normal')).toBe(true);
        expect(chip('Leila Demo').classList.contains('wrb__wait--warning')).toBe(true);
        expect(chip('Walid Demo').classList.contains('wrb__wait--alert')).toBe(true);
        expect(card('Sami Demo').getAttribute('data-column')).toBe('waiting');
        expect(card('Rim Demo').getAttribute('data-column')).toBe('expected');
      });

      it('shows the consultation card as a solid card, with an avatar and no overflow structure (name truncates)', async () => {
        await board(running());
        const consult = card('Nadia Demo');
        expect(consult.getAttribute('data-column')).toBe('consultation');
        expect(consult.querySelector('oc-avatar')).toBeTruthy();
        expect(consult.querySelector('.wrb__name')?.classList.contains('wrb__name')).toBe(true);
      });

      it('has six columns, each with a coloured header dot, and the « Flux du jour » bar with a label per state', async () => {
        await board(calledSami());
        expect(fixture.nativeElement.querySelectorAll('.wrb__column').length).toBe(6);
        expect(fixture.nativeElement.querySelectorAll('.wrb__column .wrb__head .wrb__dot').length).toBe(6);
        const flow = fixture.nativeElement.querySelector('.wrb__flow') as HTMLElement;
        expect(flow.textContent).toContain('Flux du jour');
        expect((flow.textContent ?? '').replace(/\s+/g, ' ')).toContain('Attendus 2');
        expect((flow.textContent ?? '').replace(/\s+/g, ' ')).toContain('En salle d’attente 2');
        expect((flow.textContent ?? '').replace(/\s+/g, ' ')).toContain('Appelés 1');
        expect(flow.querySelectorAll('.wrb__flow-part').length).toBeGreaterThan(0);
      });
    });

    describe('drag and drop', () => {
      it('shows « Déposer ici · … » on allowed columns and the reason on the others while dragging', async () => {
        await board();
        drag('dragstart', card('Rim Demo'));
        await flush();

        expect(names('waiting')).toContain('Déposer ici · Marquer arrivé');
        expect(names('closed')).toContain('Déposer ici · Absent ou annulé');
        expect(names('completed')).toContain('Une consultation se termine depuis la page Consultation.');
        expect(names('called')).toContain('Le patient doit d’abord être marqué arrivé.');
      });

      it('drops on an allowed column = the command; on a refused one = nothing, with the reason', async () => {
        await board();
        drag('dragstart', card('Rim Demo'));
        await flush();
        expect(drag('dragover', column('completed')).defaultPrevented).toBe(false);
        drag('drop', column('completed'));
        await flush();
        expect(api['checkIn']).not.toHaveBeenCalled();
        expect(toastText()).toContain('page Consultation');

        drag('dragstart', card('Rim Demo'));
        await flush();
        expect(drag('dragover', column('waiting')).defaultPrevented).toBe(true);
        drag('drop', column('waiting'));
        await flush();
        expect(api['checkIn']).toHaveBeenCalledWith('ap-9', 'loc-1', 1, expect.any(String));
      });

      it('a card with no allowed move is not draggable', async () => {
        await board(running());
        expect(card('Nadia Demo').getAttribute('draggable')).toBeNull();
        expect(card('Rim Demo').getAttribute('draggable')).toBe('true');
      });
    });

    it('a click on a card opens the existing patient drawer', async () => {
      await board();
      (card('Sami Demo').querySelector('.wrb__name') as HTMLButtonElement).click();
      await flush();
      expect(fixture.nativeElement.querySelector('app-waiting-room-patient-panel')).toBeTruthy();
    });
  });
});
