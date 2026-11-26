import { ChangeDetectionStrategy, Component, DestroyRef, ElementRef, afterNextRender, computed, inject, output, signal } from '@angular/core';

import { patientLabel } from '../calendar/calendar-privacy';
import { CalendarPreferencesStore } from '../calendar/calendar-preferences.store';
import { formatTunisTime } from '../calendar/calendar-time';
import { delaySentence, timelineKindLabel, timelineNote } from './waiting-room-format';
import { WaitingRoomStore } from './waiting-room.store';
import type { WaitingRoomTimeline, WaitingRoomTimelineRow } from './waiting-room.models';

interface TimelineSection {
  readonly title: string;
  readonly start: number;
  readonly end: number;
  readonly ticks: readonly { readonly left: number; readonly label: string }[];
  readonly nowLeft: number | null;
  readonly rows: readonly TimelineRowView[];
}

interface TimelineRowView {
  readonly row: WaitingRoomTimelineRow;
  readonly name: string;
  readonly time: string;
  readonly note: string;
  readonly boxClass: string;
  readonly box: { readonly left: number; readonly width: number };
  readonly arrival: number | null;
  readonly wait: { readonly left: number; readonly width: number } | null;
  readonly consultation: { readonly left: number; readonly width: number; readonly live: boolean } | null;
  /** « arrivé à HH:mm » at the left edge when the arrival is before the visible segment (no mark is drawn there). */
  readonly edgeLabel: string | null;
  readonly popup: readonly { readonly label: string; readonly value: string }[];
}

const FIVE_MINUTES = 5 * 60_000;
/** Below this width of the view (px) the note column is hidden. */
const NOTE_MIN_WIDTH = 900;

function segmentTitle(start: number, end: number): string {
  const hour = Number(formatTunisTime(new Date(start)).slice(0, 2));
  const name = hour < 12 ? 'Matinée' : hour < 18 ? 'Après-midi' : 'Soirée';
  return `${name} · ${formatTunisTime(new Date(start))} – ${formatTunisTime(new Date(end))}`;
}

/**
 * « Frise du jour »: one section per working segment, one row per appointment. Every figure and the kind of each row
 * come from `GET /waiting-room/timeline`; this view only places them on a time axis and words them in French.
 */
@Component({
  selector: 'app-waiting-room-timeline',
  templateUrl: './waiting-room-timeline.html',
  styleUrl: './waiting-room-timeline.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class WaitingRoomTimelineView {
  /** A row was activated (click or Enter): the page opens the patient panel for this appointment. */
  readonly openAppointment = output<string>();

  protected readonly narrow = signal(false);
  protected readonly hovered = signal<{ readonly view: TimelineRowView; readonly top: number; readonly left: number } | null>(null);
  private readonly host = inject(ElementRef<HTMLElement>);
  private readonly destroyRef = inject(DestroyRef);

  constructor() {
    // The timeline scales to the available width; below this width the right-hand note column is hidden (its text is in the popup).
    afterNextRender(() => {
      if (typeof ResizeObserver === 'undefined') return;
      const observer = new ResizeObserver((entries) => this.setWidth(entries[0]?.contentRect.width ?? 0));
      observer.observe(this.host.nativeElement as HTMLElement);
      this.destroyRef.onDestroy(() => observer.disconnect());
    });
  }

  protected setWidth(width: number): void {
    this.narrow.set(width > 0 && width < NOTE_MIN_WIDTH);
  }

  protected open(view: TimelineRowView): void {
    this.openAppointment.emit(view.row.appointmentId);
  }

  protected showPopup(view: TimelineRowView, event: Event): void {
    const rect = (event.currentTarget as HTMLElement).getBoundingClientRect();
    this.hovered.set({ view, top: rect.bottom + 4, left: Math.max(8, rect.left + 16) });
  }

  protected hidePopup(): void {
    this.hovered.set(null);
  }

  protected readonly store = inject(WaitingRoomStore);
  private readonly preferences = inject(CalendarPreferencesStore);

  protected readonly timeline = this.store.timeline;
  protected readonly minutes = (value: number | null): string => (value === null ? '—' : `${value} min`);

  protected readonly banner = computed(() => {
    const timeline = this.timeline();
    if (timeline === null) return null;
    const sentence = delaySentence(timeline.delaySource);
    if (sentence === null) return null;
    return timeline.delaySince === null ? sentence : `${sentence} Depuis ${formatTunisTime(new Date(timeline.delaySince))}.`;
  });

  protected readonly maxDelayLabel = computed(() => {
    const timeline = this.timeline();
    const max = timeline?.stats.maxEntryDelay;
    if (timeline === null || max === null || max === undefined) return null;
    const row = timeline.rows.find((candidate) => candidate.appointmentId === max.appointmentId);
    return `maximum ${max.minutes} min${row === undefined ? '' : ` (${this.name(row)})`}`;
  });

  protected readonly punctuality = computed(() => {
    const stats = this.timeline()?.stats;
    if (stats === undefined) return '';
    return `${stats.arrivedOnTimeCount} / ${stats.arrivedCount}`;
  });

  protected readonly sections = computed<readonly TimelineSection[]>(() => {
    const timeline = this.timeline();
    return timeline === null ? [] : this.buildSections(timeline);
  });

  private name(row: WaitingRoomTimelineRow): string {
    return patientLabel(row.patient.displayName, this.preferences.discreet());
  }

  private buildSections(timeline: WaitingRoomTimeline): readonly TimelineSection[] {
    const now = Date.parse(timeline.serverTime);
    const rowTimes = timeline.rows.map((row) => Date.parse(row.plannedStart));
    let segments = timeline.segments.map((segment) => ({ start: Date.parse(segment.start), end: Date.parse(segment.end) }));
    if (segments.length === 0 && rowTimes.length > 0) {
      // No working window sent: frame the rows so nothing is lost.
      const ends = timeline.rows.map((row) => Date.parse(row.plannedEnd));
      segments = [{ start: Math.min(...rowTimes), end: Math.max(...ends) }];
    }
    const buckets = segments.map(() => [] as WaitingRoomTimelineRow[]);
    for (const row of timeline.rows) {
      const start = Date.parse(row.plannedStart);
      const index = segments.findIndex((segment) => start < segment.end);
      (buckets[index === -1 ? segments.length - 1 : index] ?? []).push(row);
    }
    return segments.map((segment, index) => {
      const span = Math.max(1, segment.end - segment.start);
      const pct = (instant: number): number => Math.min(100, Math.max(0, ((instant - segment.start) / span) * 100));
      const ticks: { left: number; label: string }[] = [];
      for (let t = segment.start; t <= segment.end; t += FIVE_MINUTES) {
        const label = formatTunisTime(new Date(t));
        if (label.endsWith(':00')) ticks.push({ left: pct(t), label });
      }
      return {
        title: segmentTitle(segment.start, segment.end),
        start: segment.start,
        end: segment.end,
        ticks,
        nowLeft: now >= segment.start && now <= segment.end ? pct(now) : null,
        rows: buckets[index].map((row) => this.rowView(row, now, pct, segment.start)),
      };
    });
  }

  private rowView(row: WaitingRoomTimelineRow, now: number, pct: (instant: number) => number, segmentStart: number): TimelineRowView {
    const plannedStart = Date.parse(row.plannedStart);
    const plannedEnd = Date.parse(row.plannedEnd);
    const arrived = row.arrivedAt === null ? null : Date.parse(row.arrivedAt);
    const started = row.startedAt === null ? null : Date.parse(row.startedAt);
    const ended = row.endedAt === null ? null : Date.parse(row.endedAt);
    const waiting = row.kind === 'WAITING' || row.kind === 'CALLED';
    const waitEnd = started ?? (waiting ? now : null);
    const bar = (from: number, to: number) => ({ left: pct(from), width: Math.max(0.6, pct(to) - pct(from)) });
    const boxClass =
      row.kind === 'EXPECTED' ? 'tl__box--expected'
      : row.kind === 'NO_SHOW' || row.kind === 'LATE_NOT_ARRIVED' ? 'tl__box--absent'
      : row.kind === 'CANCELLED' ? 'tl__box--cancelled'
      : 'tl__box--solid';
    return {
      row,
      name: this.name(row),
      time: formatTunisTime(new Date(plannedStart)),
      note: timelineNote(row),
      boxClass,
      box: bar(plannedStart, plannedEnd),
      // A time before the visible segment is NOT drawn at the edge as if it happened then: a label says it instead.
      arrival: arrived === null || arrived < segmentStart ? null : pct(arrived),
      edgeLabel:
        arrived !== null && arrived < segmentStart
          ? `arrivé à ${formatTunisTime(new Date(arrived))}`
          : started !== null && started < segmentStart
            ? `début à ${formatTunisTime(new Date(started))}`
            : null,
      popup: this.popupLines(row),
      wait: arrived !== null && waitEnd !== null ? bar(arrived, waitEnd) : null,
      consultation: started === null ? null : { ...bar(started, ended ?? now), live: ended === null },
    };
  }

  private popupLines(row: WaitingRoomTimelineRow): readonly { label: string; value: string }[] {
    const time = (value: string | null): string => (value === null ? '—' : formatTunisTime(new Date(value)));
    return [
      { label: 'Heure prévue', value: `${time(row.plannedStart)} – ${time(row.plannedEnd)}` },
      { label: 'Arrivée', value: time(row.arrivedAt) },
      { label: 'Attente', value: row.waitMinutes === null ? '—' : `${row.waitMinutes} min` },
      { label: 'Consultation', value: row.startedAt === null ? '—' : `${time(row.startedAt)} – ${row.endedAt === null ? 'en cours' : time(row.endedAt)}` },
      { label: 'État', value: timelineKindLabel(row.kind) },
    ];
  }
}
