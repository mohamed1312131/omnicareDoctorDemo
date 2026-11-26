import { ChangeDetectionStrategy, Component, computed, inject, input, output, signal } from '@angular/core';
import { RouterLink } from '@angular/router';

import { OcAvatar, OcButton } from '../../../shared/ui';
import { ActiveConsultationStore } from '../active-consultation.store';
import { WorkspaceCapabilities } from '../workspace-capabilities';
import { CalendarPreferencesStore } from '../calendar/calendar-preferences.store';
import { patientLabel } from '../calendar/calendar-privacy';
import { BoardCard, BoardColumnId, boardColumns, boardMove } from './waiting-room-board.rules';
import { doneOutcomeLabel, minutesLabel, timeOf } from './waiting-room-format';
import { WaitingRoomStore } from './waiting-room.store';
import type { WaitingRoomDoneEntry, WaitingRoomExpectedEntry, WaitingRoomPatient, WaitingRoomQueueEntry, WaitingRoomToday } from './waiting-room.models';

export type BoardFilter = 'all' | 'followUp' | 'walkIn' | 'late';

/**
 * « Tableau »: six columns fed by `/today`. A card moves by drag and drop, by its main button or by its
 * « Déplacer vers… » menu; every path goes through the SAME rules (`boardMove`) and the existing commands.
 */
@Component({
  selector: 'app-waiting-room-board',
  imports: [RouterLink, OcAvatar, OcButton],
  templateUrl: './waiting-room-board.html',
  styleUrl: './waiting-room-board.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class WaitingRoomBoard {
  readonly data = input.required<WaitingRoomToday>();
  readonly openQueue = output<WaitingRoomQueueEntry>();
  readonly openExpected = output<WaitingRoomExpectedEntry>();

  protected readonly store = inject(WaitingRoomStore);
  protected readonly consultations = inject(ActiveConsultationStore);
  protected readonly caps = inject(WorkspaceCapabilities);
  private readonly preferences = inject(CalendarPreferencesStore);

  protected readonly columns = boardColumns();
  protected readonly minutesLabel = minutesLabel;
  protected readonly timeOf = timeOf;
  protected readonly outcome = doneOutcomeLabel;
  protected readonly filter = signal<BoardFilter>('all');
  protected readonly dragging = signal<BoardCard | null>(null);

  protected readonly filters: readonly { readonly id: BoardFilter; readonly label: string }[] = [
    { id: 'all', label: 'Tous' },
    { id: 'followUp', label: 'Suivis' },
    { id: 'walkIn', label: 'Sans rendez-vous' },
    { id: 'late', label: 'En retard ou attente longue' },
  ];

  protected readonly cards = computed<Record<BoardColumnId, readonly BoardCard[]>>(() => {
    const data = this.data();
    const filter = this.filter();
    const expected = data.expected
      .filter((entry) => filter === 'all' || (filter === 'followUp' && entry.followUp) || (filter === 'late' && entry.lateMinutes !== null))
      .map((entry): BoardCard => ({ column: 'expected', id: `e:${entry.appointmentId}`, entry }));
    const queue = (called: boolean) =>
      data.queue
        .filter((entry) => (entry.calledAt !== null) === called)
        .filter(
          (entry) =>
            filter === 'all' ||
            (filter === 'followUp' && entry.followUp) ||
            (filter === 'walkIn' && entry.walkIn) ||
            (filter === 'late' && (entry.waitLevel !== 'NORMAL' || entry.arrivedLate)),
        )
        .map((entry): BoardCard => ({ column: called ? 'called' : 'waiting', id: `q:${entry.checkInId}`, entry }));
    const current = data.currentConsultation;
    return {
      expected,
      waiting: queue(false),
      called: queue(true),
      consultation: current === null ? [] : [{ column: 'consultation', id: `c:${current.appointmentId}`, entry: current }],
      completed: data.done.filter((e) => e.outcome === 'COMPLETED').map((entry): BoardCard => ({ column: 'completed', id: `d:${entry.appointmentId}`, entry })),
      closed: data.done.filter((e) => e.outcome !== 'COMPLETED').map((entry): BoardCard => ({ column: 'closed', id: `d:${entry.appointmentId}`, entry })),
    };
  });

  /** « Flux du jour »: one bar split by the number of cards in each state (counts as sent by /today). */
  protected readonly flow = computed(() => {
    const all = this.columns.map((column) => ({ id: column.id, title: column.title, count: this.cardCountOf(column.id) }));
    const total = all.reduce((sum, part) => sum + part.count, 0);
    return { total, parts: all.map((part) => ({ ...part, width: total === 0 ? 0 : (part.count / total) * 100 })) };
  });

  private cardCountOf(id: BoardColumnId): number {
    const data = this.data();
    switch (id) {
      case 'expected':
        return data.expected.length;
      case 'waiting':
        return data.queue.filter((entry) => entry.calledAt === null).length;
      case 'called':
        return data.queue.filter((entry) => entry.calledAt !== null).length;
      case 'consultation':
        return data.currentConsultation === null ? 0 : 1;
      case 'completed':
        return data.done.filter((entry) => entry.outcome === 'COMPLETED').length;
      default:
        return data.done.filter((entry) => entry.outcome !== 'COMPLETED').length;
    }
  }

  protected label(patient: WaitingRoomPatient): string {
    return patientLabel(patient.displayName, this.preferences.discreet());
  }

  protected cardPatient(card: BoardCard): WaitingRoomPatient {
    return card.column === 'consultation' ? this.data().currentConsultation!.patient : (card.entry as { patient: WaitingRoomPatient }).patient;
  }

  protected metric(column: BoardColumnId): string {
    const data = this.data();
    switch (column) {
      case 'expected': {
        const late = data.expected.filter((entry) => entry.lateMinutes !== null).length;
        return late === 0 ? '' : `${late} en retard`;
      }
      case 'waiting':
        return data.kpis.waitingCount > 0 ? `plus longue : ${minutesLabel(data.kpis.longestWaitMinutes)}` : '';
      case 'consultation':
        return data.currentConsultation === null ? '' : `depuis ${timeOf(data.currentConsultation.startedAt)}`;
      case 'completed':
        return `${data.kpis.seenCount} / ${data.kpis.totalCount} vus`;
      default:
        return '';
    }
  }

  // ---- moves (one rule set for drag, button and menu) ----
  private move(card: BoardCard, target: BoardColumnId) {
    return boardMove(card, target, {
      consultationRunning: this.store.consultationRunning(),
      canCall: this.caps.allows('callPatient'),
      canStart: this.caps.allows('startConsultation'),
    });
  }

  protected canDrag(card: BoardCard): boolean {
    return !this.store.busy() && this.columns.some((column) => this.move(card, column.id).allowed);
  }

  protected hint(target: BoardColumnId): string | null {
    const card = this.dragging();
    if (card === null || card.column === target) return null;
    const move = this.move(card, target);
    return move.allowed ? `Déposer ici · ${move.label}` : move.reason;
  }

  protected dropAllowed(target: BoardColumnId): boolean {
    const card = this.dragging();
    return card !== null && card.column !== target && this.move(card, target).allowed;
  }

  protected onDragStart(event: DragEvent, card: BoardCard): void {
    if (!this.canDrag(card)) {
      event.preventDefault();
      return;
    }
    event.dataTransfer?.setData('text/plain', card.id);
    if (event.dataTransfer !== null) event.dataTransfer.effectAllowed = 'move';
    this.dragging.set(card);
  }

  protected onDragOver(event: DragEvent, target: BoardColumnId): void {
    if (this.dropAllowed(target)) event.preventDefault();
  }

  protected onDrop(event: DragEvent, target: BoardColumnId): void {
    event.preventDefault();
    const card = this.dragging();
    this.dragging.set(null);
    if (card !== null) void this.perform(card, target);
  }

  protected onDragEnd(): void {
    this.dragging.set(null);
  }

  /** The card's main button: the natural next move of its column (consultation: opens it; done / closed: none). */
  protected mainTarget(card: BoardCard): BoardColumnId | null {
    switch (card.column) {
      case 'expected':
        return 'waiting';
      case 'waiting':
        return this.caps.allows('callPatient') ? 'called' : null;
      case 'called':
        // Starting a consultation is the doctor's alone: a secretary gets no « Démarrer » button.
        return this.caps.allows('startConsultation') ? 'consultation' : null;
      default:
        return null;
    }
  }

  protected mainLabel(card: BoardCard): string {
    return card.column === 'expected' ? 'Arrivé' : card.column === 'waiting' ? 'Faire entrer' : 'Démarrer';
  }

  protected main(card: BoardCard): void {
    const target = this.mainTarget(card);
    if (target !== null) void this.perform(card, target);
  }

  protected perform(card: BoardCard, target: BoardColumnId): Promise<void> {
    return this.store.performMove(card, target);
  }

  protected open(card: BoardCard): void {
    if (card.column === 'expected') this.openExpected.emit(card.entry);
    else if (card.column === 'waiting' || card.column === 'called') this.openQueue.emit(card.entry);
  }

  protected asQueue(card: BoardCard): WaitingRoomQueueEntry {
    return card.entry as WaitingRoomQueueEntry;
  }

  protected asExpected(card: BoardCard): WaitingRoomExpectedEntry {
    return card.entry as WaitingRoomExpectedEntry;
  }

  protected asDone(card: BoardCard): WaitingRoomDoneEntry {
    return card.entry as WaitingRoomDoneEntry;
  }
}
