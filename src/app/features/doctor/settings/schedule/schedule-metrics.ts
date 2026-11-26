import type { AvailabilityRuleDto } from '../../appointment-api.models';

/** Display-only helpers for the « Semaine type » card. Nothing here is sent to the backend. */

export const TRACK_START_MINUTES = 7 * 60;
export const TRACK_END_MINUTES = 20 * 60;
/** Hour ticks every 2 h: 07:00, 09:00 … 19:00. */
export const TRACK_TICKS: readonly string[] = ['07:00', '09:00', '11:00', '13:00', '15:00', '17:00', '19:00'];
export const SLOT_DURATIONS: readonly number[] = [15, 20, 30, 45, 60];

export interface SchedulePeriod {
  readonly start: string;
  readonly end: string;
}

export function wallClock(value: string): string {
  return value.substring(0, 5);
}

export function toMinutes(value: string): number {
  const [hours, minutes] = wallClock(value).split(':').map(Number);
  return hours * 60 + minutes;
}

/** Percentage position on the 07:00–20:00 track, clamped to the track. */
export function trackPercent(minutes: number): number {
  const ratio = (minutes - TRACK_START_MINUTES) / (TRACK_END_MINUTES - TRACK_START_MINUTES);
  return Math.min(100, Math.max(0, ratio * 100));
}

export function hasPause(rule: AvailabilityRuleDto | null | undefined): boolean {
  return Boolean(rule?.active && rule.pauseStart && rule.pauseEnd);
}

/** One period, or two when the day has its single break (the model allows at most one). */
export function periodsOf(rule: AvailabilityRuleDto | null | undefined): readonly SchedulePeriod[] {
  if (!rule?.active) return [];
  const start = wallClock(rule.startTime);
  const end = wallClock(rule.endTime);
  if (rule.pauseStart && rule.pauseEnd) {
    return [
      { start, end: wallClock(rule.pauseStart) },
      { start: wallClock(rule.pauseEnd), end },
    ];
  }
  return [{ start, end }];
}

export function workMinutes(rule: AvailabilityRuleDto | null | undefined): number {
  return periodsOf(rule).reduce((sum, period) => sum + Math.max(0, toMinutes(period.end) - toMinutes(period.start)), 0);
}

/** Whole slots of the day's duration that fit in each period. */
export function slotCount(rule: AvailabilityRuleDto | null | undefined): number {
  if (!rule?.active || !(rule.slotDurationMinutes > 0)) return 0;
  return periodsOf(rule).reduce(
    (sum, period) =>
      sum + Math.floor(Math.max(0, toMinutes(period.end) - toMinutes(period.start)) / rule.slotDurationMinutes),
    0,
  );
}

export function formatHours(minutes: number): string {
  return String(Number((minutes / 60).toFixed(1))).replace('.', ',');
}

export function formatSlots(count: number): string {
  return `${count} ${count > 1 ? 'créneaux' : 'créneau'}`;
}

/** « 8,5 h · 17 créneaux » for an open day, « Fermé » otherwise. */
export function daySummary(rule: AvailabilityRuleDto | null | undefined): string {
  if (!rule?.active) return 'Fermé';
  return `${formatHours(workMinutes(rule))} h · ${formatSlots(slotCount(rule))}`;
}

/** « 34,5 h par semaine · 103 créneaux » (null when no day is open). */
export function weekSummary(rules: readonly AvailabilityRuleDto[]): string | null {
  const open = rules.filter((rule) => rule.active);
  if (open.length === 0) return null;
  const minutes = open.reduce((sum, rule) => sum + workMinutes(rule), 0);
  const slots = open.reduce((sum, rule) => sum + slotCount(rule), 0);
  return `${formatHours(minutes)} h par semaine · ${formatSlots(slots)}`;
}
