import { DOCUMENT } from '@angular/common';
import { DestroyRef, Injectable, computed, effect, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Router } from '@angular/router';
import { Observable, firstValueFrom } from 'rxjs';

import { AuthTokenStore } from '../../../core/auth/auth-token.store';
import { RealtimeService } from '../../../core/realtime/realtime.service';
import { ActiveConsultationStore } from '../active-consultation.store';
import { WAITING_ROOM_API } from './waiting-room-api.token';
import {
  WAITING_ROOM_CHANGED_MESSAGE,
  waitingRoomErrorCode,
  isStateConflict,
  waitingRoomErrorMessage,
} from './waiting-room-errors';
import { WaitingRoomBadgeStore } from './waiting-room-badge.store';
import { WaitingRoomPracticeResolver } from './waiting-room-practice-resolver';
import { type BoardCard, type BoardColumnId, boardMove } from './waiting-room-board.rules';
import { rememberPractice } from './waiting-room-practice-memory';
import {
  WAITING_ROOM_CHANGED_EVENT,
  type WaitingRoomDoneEntry,
  type WaitingRoomExpectedEntry,
  type WaitingRoomQueueEntry,
  type WaitingRoomSettings,
  type WaitingRoomTimeline,
  type WaitingRoomToday,
  type WalkInOutcome,
  type WalkInRequest,
} from './waiting-room.models';

export const WAITING_ROOM_POLL_MS = 60_000;
const TOAST_MS = 4_000;
const UNDO_TOAST_MS = 8_000;

export interface WaitingRoomToast {
  readonly id: number;
  readonly message: string;
  readonly tone: 'success' | 'info' | 'error';
  /** « Annuler » after a move that can be undone. */
  readonly action?: { readonly label: string; readonly run: () => Promise<boolean> };
}

/** What a command offers to undo it, resolved AFTER the refetch (it needs the fresh entry). */
type UndoFactory = (data: WaitingRoomToday) => { readonly label: string; readonly run: () => Promise<boolean> } | null;

function newKey(): string {
  return globalThis.crypto?.randomUUID?.() ?? `${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

/**
 * State of the waiting-room screen. It shows what the backend sends: it never orders the queue or
 * computes a wait, a level or a KPI. Every command sends an Idempotency-Key (kept for a retry of the
 * same command) and the version, then refetches « today ». The screen refetches on WAITING_ROOM_CHANGED,
 * on reconnect and every 60 s.
 */
@Injectable()
export class WaitingRoomStore {
  private readonly api = inject(WAITING_ROOM_API);
  private readonly realtime = inject(RealtimeService);
  private readonly consultations = inject(ActiveConsultationStore);
  private readonly badge = inject(WaitingRoomBadgeStore);
  private readonly practices = inject(WaitingRoomPracticeResolver);
  private readonly router = inject(Router);
  private readonly tokens = inject(AuthTokenStore);
  private readonly document = inject(DOCUMENT);
  private readonly destroyRef = inject(DestroyRef);
  private readonly keys = new Map<string, string>();
  private requestSeq = 0;
  private toastSeq = 0;
  private toastTimer: ReturnType<typeof setTimeout> | null = null;

  readonly data = signal<WaitingRoomToday | null>(null);
  readonly loading = signal(true);
  readonly error = signal<string | null>(null);
  readonly selectedPracticeId = signal<string | null>(null);
  readonly busy = signal(false);
  /** Contract v1.3 timeline, loaded only while the « Frise du jour » tab is open. */
  readonly timeline = signal<WaitingRoomTimeline | null>(null);
  readonly timelineError = signal<string | null>(null);
  readonly timelineEnabled = signal(false);
  /** « Absent » / « Annulé par le patient » dialog (opened by a move from « Attendus » to « Absents · annulés »). */
  readonly closing = signal<{ readonly entry: WaitingRoomExpectedEntry; readonly choice: 'absent' | 'cancel' | null } | null>(null);
  readonly toast = signal<WaitingRoomToast | null>(null);
  /**
   * The SAME connection state as the header (`DoctorShell`): connected or not. It must NOT ask for « expected
   * activity » (`health(signal(true))`): the waiting room is quiet for minutes, so it would turn `stale` after 90 s
   * and show « Hors ligne » while the header says « active ».
   */
  readonly health = this.realtime.health(signal(false));
  readonly live = computed(() => this.health() === 'live');

  /** Another consultation is running: « Démarrer » is disabled with a hint. */
  readonly consultationRunning = computed(() => this.data()?.currentConsultation != null);
  readonly nextEntry = computed<WaitingRoomQueueEntry | null>(() => this.data()?.queue[0] ?? null);
  readonly isStartOfDay = computed(() => {
    const data = this.data();
    return data !== null && data.queue.length === 0 && data.done.length === 0 && data.expected.length > 0;
  });

  constructor() {
    this.realtime.scheduledCareEvents$
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((event) => {
        if (event.eventType === WAITING_ROOM_CHANGED_EVENT) void this.reload(true);
      });

    let epoch = this.realtime.connectionEpoch();
    effect(() => {
      const next = this.realtime.connectionEpoch();
      if (next === epoch) return;
      epoch = next;
      void this.reload(true);
    });

    const timer = this.document.defaultView?.setInterval(() => void this.reload(true), WAITING_ROOM_POLL_MS);
    this.destroyRef.onDestroy(() => {
      if (timer !== undefined) this.document.defaultView?.clearInterval(timer);
      if (this.toastTimer !== null) clearTimeout(this.toastTimer);
    });
  }

  /** Loads « today » for the selected practice. `silent` keeps the current screen while refreshing. */
  async reload(silent = false): Promise<void> {
    const seq = ++this.requestSeq;
    if (!silent || this.data() === null) this.loading.set(true);
    try {
      // The cabinet is chosen BEFORE the call: a doctor with several cabinets must send one.
      if (this.selectedPracticeId() === null) {
        const chosen = await this.practices.resolve(this.tokens.user()?.id);
        if (seq !== this.requestSeq) return;
        this.selectedPracticeId.set(chosen);
      }
      let today: WaitingRoomToday;
      try {
        today = await firstValueFrom(this.api.today(this.selectedPracticeId()));
      } catch (failure) {
        // Still « practice required »: recover the same way and retry once; it is never shown as an error.
        if (waitingRoomErrorCode(failure) !== 'WAITING_ROOM_PRACTICE_REQUIRED') throw failure;
        const chosen = await this.practices.resolve(this.tokens.user()?.id);
        if (seq !== this.requestSeq) return;
        if (chosen === null) throw failure;
        this.selectedPracticeId.set(chosen);
        today = await firstValueFrom(this.api.today(chosen));
      }
      if (seq !== this.requestSeq) return;
      this.data.set(today);
      this.error.set(null);
      rememberPractice(this.tokens.user()?.id, today.practiceLocation.id);
      this.badge.report(today.kpis.waitingCount);
      if (this.timelineEnabled()) await this.loadTimeline();
    } catch (failure) {
      if (seq !== this.requestSeq) return;
      if (!silent || this.data() === null) this.error.set(waitingRoomErrorMessage(failure));
    } finally {
      if (seq === this.requestSeq) this.loading.set(false);
    }
  }

  /** `GET /timeline` for the chosen cabinet; a failure keeps the last timeline and shows a message. */
  async loadTimeline(): Promise<void> {
    const practice = this.data()?.practiceLocation.id ?? this.selectedPracticeId();
    try {
      this.timeline.set(await firstValueFrom(this.api.timeline(practice)));
      this.timelineError.set(null);
    } catch (failure) {
      this.timelineError.set(waitingRoomErrorMessage(failure));
    }
  }

  setTimelineEnabled(enabled: boolean): void {
    this.timelineEnabled.set(enabled);
    if (enabled && this.data() !== null) void this.loadTimeline();
  }

  selectPractice(practiceLocationId: string): void {
    if (practiceLocationId === this.data()?.practiceLocation.id) return;
    this.selectedPracticeId.set(practiceLocationId);
    void this.reload();
  }

  /**
   * ONE rule set for every way of moving a card (drag, button, panel menu): `boardMove`. An allowed move calls the
   * EXISTING command; a refused one shows its reason.
   */
  async performMove(card: BoardCard, target: BoardColumnId): Promise<void> {
    const move = boardMove(card, target, { consultationRunning: this.consultationRunning() });
    if (!move.allowed) {
      this.showToast(move.reason, 'info');
      return;
    }
    switch (move.action) {
      case 'check-in':
        await this.checkIn(card.entry as WaitingRoomExpectedEntry);
        return;
      case 'close-dialog':
        this.closing.set({ entry: card.entry as WaitingRoomExpectedEntry, choice: null });
        return;
      case 'call':
        await this.call(card.entry as WaitingRoomQueueEntry);
        return;
      case 'leave':
        await this.leave(card.entry as WaitingRoomQueueEntry);
        return;
      case 'start':
        await this.startConsultation(card.entry as WaitingRoomQueueEntry);
        return;
      case 'uncall':
        await this.uncall(card.entry as WaitingRoomQueueEntry);
        return;
    }
  }

  showToast(message: string, tone: WaitingRoomToast['tone'] = 'success', action?: WaitingRoomToast['action']): void {
    this.toast.set({ id: ++this.toastSeq, message, tone, ...(action === undefined ? {} : { action }) });
    if (this.toastTimer !== null) clearTimeout(this.toastTimer);
    this.toastTimer = setTimeout(() => this.toast.set(null), action === undefined ? TOAST_MS : UNDO_TOAST_MS);
  }

  dismissToast(): void {
    this.toast.set(null);
  }

  checkIn(entry: WaitingRoomExpectedEntry): Promise<boolean> {
    const practice = this.data()?.practiceLocation.id;
    if (practice === undefined) return Promise.resolve(false);
    return this.run(`checkin:${entry.appointmentId}:${entry.version}`, (key) => this.api.checkIn(entry.appointmentId, practice, entry.version, key), 'Arrivée enregistrée.',
      (data) => this.undoOf('Annuler l’arrivée', data.queue.find((q) => q.appointmentId === entry.appointmentId), (q) => this.undoCheckIn(q)));
  }

  undoCheckIn(entry: WaitingRoomQueueEntry): Promise<boolean> {
    return this.run(`undo:${entry.checkInId}:${entry.version}`, (key) => this.api.undo(entry.checkInId, entry.version, key), 'Arrivée annulée.');
  }

  call(entry: WaitingRoomQueueEntry, recall = false): Promise<boolean> {
    return this.run(
      `call:${entry.checkInId}:${entry.version}:${entry.calledAt ?? ''}`,
      (key) => this.api.call(entry.checkInId, entry.version, key),
      recall ? 'Patient rappelé.' : 'Patient appelé.',
      recall ? undefined : (data) => this.undoOf('Annuler l’appel', data.queue.find((q) => q.checkInId === entry.checkInId), (q) => this.uncall(q)),
    );
  }

  uncall(entry: WaitingRoomQueueEntry): Promise<boolean> {
    return this.run(`uncall:${entry.checkInId}:${entry.version}`, (key) => this.api.uncall(entry.checkInId, entry.version, key), 'Appel annulé.');
  }

  defer(entry: WaitingRoomQueueEntry): Promise<boolean> {
    return this.run(`defer:${entry.checkInId}:${entry.version}`, (key) => this.api.defer(entry.checkInId, entry.version, key), 'Patient passé en fin de file.');
  }

  leave(entry: WaitingRoomQueueEntry): Promise<boolean> {
    return this.run(`leave:${entry.checkInId}:${entry.version}`, (key) => this.api.leave(entry.checkInId, entry.version, key), 'Patient retiré de la salle d’attente.',
      (data) => this.undoOf('Annuler', data.done.find((d) => d.appointmentId === entry.appointmentId && d.canReturn), (d) => this.returnToQueue(d)));
  }

  returnToQueue(entry: WaitingRoomDoneEntry): Promise<boolean> {
    const checkInId = entry.checkInId;
    if (checkInId === null) return Promise.resolve(false);
    return this.run(`return:${checkInId}:${entry.version}`, (key) => this.api.returnToQueue(checkInId, entry.version, key), 'Patient remis dans la file d’attente.');
  }

  markAbsent(entry: WaitingRoomExpectedEntry): Promise<boolean> {
    return this.run(`noshow:${entry.appointmentId}:${entry.version}`, (key) => this.api.noShow(entry.appointmentId, entry.version, key), 'Patient marqué absent.',
      (data) => this.undoOf('Annuler', data.done.find((d) => d.appointmentId === entry.appointmentId && d.canUndoAbsent), (d) => this.undoAbsent(d)));
  }

  /** Doctor cancel « Annulé par le patient »: irreversible (no undo); the patient is notified by the server. */
  cancelByPatient(entry: WaitingRoomExpectedEntry): Promise<boolean> {
    return this.run(`cancel:${entry.appointmentId}:${entry.version}`, (key) => this.api.cancelByPatient(entry.appointmentId, entry.version, key), 'Rendez-vous annulé. Le patient est prévenu.');
  }

  undoAbsent(entry: WaitingRoomDoneEntry): Promise<boolean> {
    return this.run(`noshow-undo:${entry.appointmentId}:${entry.version}`, (key) => this.api.undoNoShow(entry.appointmentId, entry.version, key), 'Absence annulée.');
  }

  /** Starts the consultation through the EXISTING start endpoint (no new endpoint), then opens it. */
  async startConsultation(entry: WaitingRoomQueueEntry): Promise<boolean> {
    if (this.busy() || this.consultationRunning()) return false;
    this.busy.set(true);
    try {
      if (this.api.isMock) {
        (this.api as unknown as { devStart(id: string): void }).devStart(entry.appointmentId);
        this.showToast('Consultation démarrée (simulation).');
        await this.reload(true);
        return true;
      }
      const outcome = await this.consultations.startScheduledAppointment(entry.appointmentId, entry.version);
      if (outcome.kind === 'STARTED' || outcome.kind === 'RECOVERED') {
        await this.router.navigate(['/doctor/consultation', outcome.consultation.consultationId]);
        return true;
      }
      this.showToast(
        outcome.kind === 'ACTIVE_CONFLICT'
          ? 'Une consultation est déjà en cours.'
          : (this.consultations.startError() ?? 'Impossible de démarrer la consultation. Réessayez.'),
        'error',
      );
      await this.reload(true);
      return false;
    } finally {
      this.busy.set(false);
    }
  }

  searchPatients(query: string): ReturnType<typeof this.api.searchPatients> {
    return this.api.searchPatients(query);
  }

  /** One walk-in attempt. The same key is reused when the doctor confirms the extra slot is NOT assumed: a new request, a new key. */
  async walkIn(request: Omit<WalkInRequest, 'practiceLocationId'>): Promise<WalkInOutcome | null> {
    const practice = this.data()?.practiceLocation.id;
    if (practice === undefined || this.busy()) return null;
    this.busy.set(true);
    try {
      const outcome = await firstValueFrom(this.api.walkIn({ ...request, practiceLocationId: practice }, newKey()));
      if (outcome.kind === 'CREATED') {
        this.showToast('Patient sans rendez-vous ajouté à la salle d’attente.');
        await this.reload(true);
      }
      return outcome;
    } catch (failure) {
      if (isStateConflict(failure)) {
        this.showToast(WAITING_ROOM_CHANGED_MESSAGE, 'info');
        await this.reload(true);
      } else {
        this.showToast(waitingRoomErrorMessage(failure), 'error');
      }
      return null;
    } finally {
      this.busy.set(false);
    }
  }

  private undoOf<T>(label: string, found: T | undefined, run: (value: T) => Promise<boolean>): ReturnType<UndoFactory> {
    return found === undefined ? null : { label, run: () => run(found) };
  }

  private async run(identity: string, call: (key: string) => Observable<void>, success: string, undo?: UndoFactory): Promise<boolean> {
    if (this.busy()) return false;
    this.busy.set(true);
    const key = this.keys.get(identity) ?? newKey();
    this.keys.set(identity, key);
    try {
      await firstValueFrom(call(key));
      this.keys.delete(identity);
      this.showToast(success);
      await this.reload(true);
      const data = this.data();
      const action = undo === undefined || data === null ? null : undo(data);
      if (action !== null) this.showToast(success, 'success', action);
      return true;
    } catch (failure) {
      if (isStateConflict(failure)) {
        this.keys.delete(identity);
        this.showToast(WAITING_ROOM_CHANGED_MESSAGE, 'info');
        await this.reload(true);
      } else {
        this.showToast(waitingRoomErrorMessage(failure), 'error');
      }
      return false;
    } finally {
      this.busy.set(false);
    }
  }
}

export type { WaitingRoomSettings };
