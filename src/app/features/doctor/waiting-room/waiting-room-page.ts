import { ChangeDetectionStrategy, Component, DestroyRef, computed, effect, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { DOCUMENT } from '@angular/common';

import { OcAvatar, OcButton, OcConfirmDialog, OcIcon, OcSelect, OcSwitch, type OcSelectOption } from '../../../shared/ui';
import { ActiveConsultationStore } from '../active-consultation.store';
import { WorkspaceCapabilities } from '../workspace-capabilities';
import { CalendarPreferencesStore } from '../calendar/calendar-preferences.store';
import { patientLabel } from '../calendar/calendar-privacy';
import type { CalendarSummaryDay } from '../calendar/calendar-summary.models';
import { CalendarSummaryService } from '../calendar/calendar-summary.service';
import { formatTunisTime } from '../calendar/calendar-time';
import { AuthTokenStore } from '../../../core/auth/auth-token.store';
import { WaitingRoomBoard } from './waiting-room-board';
import { type BoardCard, type BoardColumnId, boardColumns, boardMove } from './waiting-room-board.rules';
import { WaitingRoomCloseDialog } from './waiting-room-close-dialog';
import { WaitingRoomTimelineView } from './waiting-room-timeline';
import { WaitingRoomPatientPanel } from './waiting-room-patient-panel';
import { WaitingRoomWalkInDrawer } from './waiting-room-walk-in-drawer';
import { cancellationReasonLabel, discreetMask, dayLabelOf, levelLabel, minutesLabel, telHref, timeOf } from './waiting-room-format';
import { type WaitingRoomTab, readRememberedTab, rememberTab } from './waiting-room-practice-memory';
import { WaitingRoomStore } from './waiting-room.store';
import type {
  WaitingRoomDoneEntry,
  WaitingRoomExpectedEntry,
  WaitingRoomPatient,
  WaitingRoomQueueEntry,
} from './waiting-room.models';

type PendingConfirm =
  | { readonly kind: 'absent'; readonly entry: WaitingRoomExpectedEntry }
  | { readonly kind: 'leave'; readonly entry: WaitingRoomQueueEntry };

export type PanelTarget =
  | { readonly kind: 'queue'; readonly id: string }
  | { readonly kind: 'expected'; readonly id: string };

/**
 * « Salle d'attente »: today's queue for one practice. Everything shown (order, waits, levels, KPIs)
 * comes from the backend; this screen only presents it and sends commands.
 */
@Component({
  selector: 'app-waiting-room-page',
  imports: [FormsModule, RouterLink, OcAvatar, OcButton, OcConfirmDialog, OcIcon, OcSelect, OcSwitch, WaitingRoomPatientPanel, WaitingRoomWalkInDrawer, WaitingRoomBoard, WaitingRoomTimelineView, WaitingRoomCloseDialog],
  providers: [WaitingRoomStore],
  templateUrl: './waiting-room-page.html',
  styleUrl: './waiting-room-page.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class WaitingRoomPage {
  protected readonly store = inject(WaitingRoomStore);
  protected readonly preferences = inject(CalendarPreferencesStore);
  protected readonly consultations = inject(ActiveConsultationStore);
  protected readonly caps = inject(WorkspaceCapabilities);
  private readonly summaries = inject(CalendarSummaryService);
  private readonly tokens = inject(AuthTokenStore);
  private readonly document = inject(DOCUMENT);
  private readonly destroyRef = inject(DestroyRef);

  protected readonly discreet = this.preferences.discreet;
  protected readonly mask = discreetMask();
  protected readonly clock = signal(formatTunisTime(new Date()));
  protected readonly tab = signal<WaitingRoomTab>(readRememberedTab(this.tokens.user()?.id));
  protected readonly tabs: readonly { readonly id: WaitingRoomTab; readonly label: string }[] = [
    { id: 'file', label: 'File' },
    { id: 'board', label: 'Tableau' },
    { id: 'timeline', label: 'Frise du jour' },
  ];
  protected readonly walkInOpen = signal(false);
  protected readonly panelTarget = signal<PanelTarget | null>(null);
  protected readonly confirm = signal<PendingConfirm | null>(null);
  protected readonly daySummary = signal<CalendarSummaryDay | null>(null);

  protected readonly timeOf = timeOf;
  protected readonly minutesLabel = minutesLabel;
  protected readonly levelLabel = levelLabel;
  protected readonly telHref = telHref;

  /** « Lundi 16 novembre 2026 »: the capital is on the first letter of the line only. */
  protected readonly dateLine = computed(() => {
    const data = this.store.data();
    if (data === null) return '';
    const label = dayLabelOf(data.date);
    return label.charAt(0).toLocaleUpperCase('fr-FR') + label.slice(1);
  });
  /** The queue list starts at position 2: the next patient lives in the « Patient suivant » card only. */
  protected readonly queueRest = computed(() => this.store.data()?.queue.slice(1) ?? []);
  protected readonly practiceOptions = computed<readonly OcSelectOption[]>(() =>
    (this.store.data()?.practiceLocations ?? []).map((practice) => ({ value: practice.id, label: practice.name })),
  );
  protected readonly hasSeveralPractices = computed(() => (this.store.data()?.practiceLocations.length ?? 0) > 1);
  /** Day timeline bar: done / in progress / upcoming over today's working segments, break hatched, « now » marker. */
  protected readonly dayBar = computed(() => {
    const day = this.daySummary();
    const data = this.store.data();
    if (day === null || data === null || day.workingSegments.length === 0) return null;
    const minutes = (hhmm: string): number => Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3, 5));
    const segments = day.workingSegments.map((segment) => ({ start: minutes(segment.start), end: minutes(segment.end) }));
    const first = Math.min(...segments.map((segment) => segment.start));
    const last = Math.max(...segments.map((segment) => segment.end));
    const span = Math.max(1, last - first);
    const pct = (value: number): number => ((value - first) / span) * 100;
    const now = minutes(formatTunisTime(new Date(data.serverTime)));
    const startedAt = data.currentConsultation === null ? null : minutes(formatTunisTime(new Date(data.currentConsultation.startedAt)));
    const parts: { kind: 'done' | 'active' | 'upcoming' | 'break'; left: number; width: number }[] = [];
    const add = (kind: 'done' | 'active' | 'upcoming' | 'break', from: number, to: number): void => {
      if (to > from) parts.push({ kind, left: pct(from), width: pct(to) - pct(from) });
    };
    for (const segment of segments) {
      add('done', segment.start, Math.min(now, segment.end));
      add('upcoming', Math.max(now, segment.start), segment.end);
      if (startedAt !== null) add('active', Math.max(startedAt, segment.start), Math.min(now, segment.end));
    }
    if (day.breakWindow != null) add('break', minutes(day.breakWindow.start), minutes(day.breakWindow.end));
    const nowLeft = now >= first && now <= last ? pct(now) : null;
    return { parts, nowLeft, summary: `Avancement de la journée : ${data.kpis.seenCount} patients vus sur ${data.kpis.totalCount} rendez-vous` };
  });

  protected readonly firstExpected = computed(() => this.store.data()?.expected[0] ?? null);
  protected readonly seenPercent = computed(() => {
    const kpis = this.store.data()?.kpis;
    if (kpis === undefined || kpis.totalCount <= 0) return 0;
    return Math.min(100, Math.round((kpis.seenCount / kpis.totalCount) * 100));
  });
  protected readonly blockedHint = 'Une consultation est déjà en cours. Terminez-la avant d’en démarrer une autre.';
  protected readonly panelEntry = computed(() => {
    const target = this.panelTarget();
    const data = this.store.data();
    if (target === null || data === null) return null;
    return target.kind === 'queue'
      ? ({ kind: 'queue', entry: data.queue.find((entry) => entry.checkInId === target.id) ?? null } as const)
      : ({ kind: 'expected', entry: data.expected.find((entry) => entry.appointmentId === target.id) ?? null } as const);
  });

  constructor() {
    this.store.timelineEnabled.set(this.tab() === 'timeline');
    void this.store.reload();

    const tick = this.document.defaultView?.setInterval(() => this.clock.set(formatTunisTime(new Date())), 15_000);
    this.destroyRef.onDestroy(() => {
      if (tick !== undefined) this.document.defaultView?.clearInterval(tick);
    });

    // Day bar: the calendar summary of today (Tunis date given by the backend).
    let loadedDay: string | null = null;
    effect(() => {
      const date = this.store.data()?.date ?? null;
      // « Journée » comes from the calendar summary (VIEW_AGENDA): without it the card says « indisponible », no call.
      if (date === null || date === loadedDay || !this.caps.allows('viewAgenda')) return;
      loadedDay = date;
      this.summaries.getSummary(date, date).subscribe({
        next: (summary) => this.daySummary.set(summary.days.find((day) => day.date === date) ?? null),
        error: () => this.daySummary.set(null),
      });
    });
  }

  protected motifOf(patient: WaitingRoomPatient): string {
    if (this.discreet()) return 'Masqué';
    return patient.motif ?? 'Non renseigné';
  }

  /** Journey shown in the patient panel: Prévu → Arrivé → Appelé → Consultation → Terminé, with the times reached (from /today). */
  protected readonly panelJourney = computed(() => {
    const target = this.panelEntry();
    if (target === null || target.entry === null) return [];
    const step = (label: string, time: string | null) => ({ label, time: time === null ? null : timeOf(time), reached: time !== null });
    if (target.kind === 'expected') {
      return [step('Prévu', target.entry.appointmentStart), step('Arrivé', null), step('Appelé', null), step('Consultation', null), step('Terminé', null)];
    }
    return [step('Prévu', target.entry.appointmentStart), step('Arrivé', target.entry.arrivedAt), step('Appelé', target.entry.calledAt), step('Consultation', null), step('Terminé', null)];
  });

  private panelCard(): BoardCard | null {
    const target = this.panelEntry();
    if (target === null || target.entry === null) return null;
    if (target.kind === 'expected') return { column: 'expected', id: `e:${target.entry.appointmentId}`, entry: target.entry };
    return { column: target.entry.calledAt === null ? 'waiting' : 'called', id: `q:${target.entry.checkInId}`, entry: target.entry };
  }

  /** « Déplacer vers… »: the same rules as the Tableau. */
  protected readonly panelMoves = computed(() => {
    const card = this.panelCard();
    if (card === null) return [];
    return boardColumns()
      .filter((column) => column.id !== card.column)
      .map((column) => {
        const move = boardMove(card, column.id, { consultationRunning: this.store.consultationRunning() });
        return { id: column.id, text: move.allowed ? column.title : `${column.title} — ${move.reason}`, disabled: !move.allowed };
      });
  });

  protected async panelMove(target: BoardColumnId): Promise<void> {
    const card = this.panelCard();
    if (card === null) return;
    await this.store.performMove(card, target);
    this.closePanel();
  }

  protected label(patient: WaitingRoomPatient): string {
    return patientLabel(patient.displayName, this.discreet());
  }

  protected chooseTab(tab: WaitingRoomTab): void {
    this.tab.set(tab);
    rememberTab(this.tokens.user()?.id, tab);
    this.store.setTimelineEnabled(tab === 'timeline');
  }

  protected toggleDiscreet(): void {
    this.preferences.toggle();
  }

  protected choosePractice(value: string | null): void {
    if (value !== null && value !== '') this.store.selectPractice(value);
  }

  protected openQueue(entry: WaitingRoomQueueEntry): void {
    this.panelTarget.set({ kind: 'queue', id: entry.checkInId });
  }

  protected openExpected(entry: WaitingRoomExpectedEntry): void {
    this.panelTarget.set({ kind: 'expected', id: entry.appointmentId });
  }

  /** A « Frise du jour » row was activated: opens the panel of that patient when he or she is waiting or expected. */
  protected openAppointment(appointmentId: string): void {
    const data = this.store.data();
    if (data === null) return;
    const waiting = data.queue.find((entry) => entry.appointmentId === appointmentId);
    if (waiting !== undefined) {
      this.openQueue(waiting);
      return;
    }
    const expected = data.expected.find((entry) => entry.appointmentId === appointmentId);
    if (expected !== undefined) this.openExpected(expected);
  }

  protected closePanel(): void {
    this.panelTarget.set(null);
  }

  protected askAbsent(entry: WaitingRoomExpectedEntry): void {
    this.confirm.set({ kind: 'absent', entry });
  }

  protected askLeave(entry: WaitingRoomQueueEntry): void {
    this.confirm.set({ kind: 'leave', entry });
  }

  protected cancelConfirm(): void {
    this.confirm.set(null);
  }

  protected async runConfirm(): Promise<void> {
    const pending = this.confirm();
    if (pending === null) return;
    const done = pending.kind === 'absent' ? await this.store.markAbsent(pending.entry) : await this.store.leave(pending.entry);
    this.confirm.set(null);
    if (done || pending.kind === 'leave') this.closePanel();
  }

  protected confirmTitle(): string {
    return this.confirm()?.kind === 'absent' ? 'Marquer ce patient absent ?' : 'Retirer de la salle d’attente ?';
  }

  protected confirmMessage(): string {
    const pending = this.confirm();
    if (pending === null) return '';
    const who = this.label(pending.entry.patient);
    return pending.kind === 'absent'
      ? `${who} sera marqué absent et son créneau sera libéré. Vous pourrez annuler jusqu’à la fin de la journée.`
      : `${who} quittera la file d’attente. Son rendez-vous ne sera pas modifié.`;
  }

  protected confirmLabel(): string {
    return this.confirm()?.kind === 'absent' ? 'Marquer absent' : 'Retirer';
  }

  protected async bringIn(entry: WaitingRoomQueueEntry): Promise<void> {
    await this.store.call(entry, entry.calledAt !== null);
  }

  protected async panelBringIn(entry: WaitingRoomQueueEntry): Promise<void> {
    if (await this.store.call(entry, entry.calledAt !== null)) this.closePanel();
  }

  protected async panelDefer(entry: WaitingRoomQueueEntry): Promise<void> {
    if (await this.store.defer(entry)) this.closePanel();
  }

  protected async panelUndo(entry: WaitingRoomQueueEntry): Promise<void> {
    if (await this.store.undoCheckIn(entry)) this.closePanel();
  }

  protected async panelCheckIn(entry: WaitingRoomExpectedEntry): Promise<void> {
    if (await this.store.checkIn(entry)) this.closePanel();
  }

  protected outcomeLabel(entry: WaitingRoomDoneEntry): string {
    switch (entry.outcome) {
      case 'COMPLETED':
        return 'Terminé';
      case 'NO_SHOW':
        return 'Absent';
      case 'CANCELLED':
        return entry.cancellationReason === null ? 'Annulé' : `Annulé · ${cancellationReasonLabel(entry.cancellationReason)}`;
      default:
        return 'Parti';
    }
  }

  protected retry(): void {
    void this.store.reload();
  }

  protected dayBarText(): string {
    const day = this.daySummary();
    if (day === null) return '';
    if (day.level === 'CLOSED') return 'Cabinet fermé aujourd’hui';
    const hours = day.workingSegments.map((segment) => `${segment.start}–${segment.end}`).join(' · ');
    return `${day.takenSlots} créneaux pris sur ${day.bookableSlots}${hours === '' ? '' : ` · ${hours}`}`;
  }
}
