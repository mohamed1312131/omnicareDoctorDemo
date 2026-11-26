import { addDays, hm, isoWeekday, iso, minutesToHm, nowMs, tunisDay, tunisInstant } from '../../core/clock';
import type { DemoDb } from '../../core/db';
import { COLLECTIONS, DOCTOR_ID, type DemoAppointment, type DemoBookingRequest } from '../../seed/model';
import { LOCATION_IDS, WEEKLY_SCHEDULE } from '../../seed/world';

export const RULES_DOC = 'scheduling.rules';
export const EXCEPTIONS = 'scheduling.exceptions';
export const DEFAULT_SLOT_MINUTES = 20;

export const DAY_NAMES = ['MONDAY', 'TUESDAY', 'WEDNESDAY', 'THURSDAY', 'FRIDAY', 'SATURDAY', 'SUNDAY'] as const;
export type DayName = (typeof DAY_NAMES)[number];

export interface AvailabilityRule {
  readonly id: string;
  readonly doctorId: string;
  readonly dayOfWeek: DayName;
  readonly active: boolean;
  readonly startTime: string;
  readonly endTime: string;
  readonly pauseStart: string | null;
  readonly pauseEnd: string | null;
  readonly slotDurationMinutes: number;
}

export interface AvailabilityException {
  readonly id: string;
  readonly doctorId: string;
  readonly exceptionDate: string;
  readonly type: 'BLOCK' | 'EXTRA';
  readonly startTime: string;
  readonly endTime: string;
  readonly reason: string | null;
}

export interface Win {
  readonly start: number;
  readonly end: number;
}

export interface PlanSlot {
  readonly startMin: number;
  readonly endMin: number;
  readonly locationId: string;
}

export interface DayPlan {
  readonly day: string;
  readonly weekday: number;
  readonly rule: AvailabilityRule | null;
  readonly segments: readonly Win[];
  readonly pause: Win | null;
  readonly blocked: readonly Win[];
  readonly extra: readonly Win[];
  readonly slots: readonly PlanSlot[];
}

/** `HH:mm` or `HH:mm:ss` → `HH:mm`. */
export function shortTime(value: string): string {
  return value.slice(0, 5);
}

export function defaultRules(): AvailabilityRule[] {
  const rules: AvailabilityRule[] = [];
  for (let weekday = 1; weekday <= 6; weekday++) {
    const blocks = WEEKLY_SCHEDULE.filter((block) => block.weekday === weekday);
    if (blocks.length === 0) continue;
    const start = blocks[0]!.start;
    const end = blocks[blocks.length - 1]!.end;
    const pause = blocks.length > 1 ? { start: blocks[0]!.end, end: blocks[1]!.start } : null;
    rules.push({
      id: `rule-${DAY_NAMES[weekday - 1]!.slice(0, 3).toLowerCase()}`,
      doctorId: DOCTOR_ID,
      dayOfWeek: DAY_NAMES[weekday - 1]!,
      active: true,
      startTime: start,
      endTime: end,
      pauseStart: pause?.start ?? null,
      pauseEnd: pause?.end ?? null,
      slotDurationMinutes: DEFAULT_SLOT_MINUTES,
    });
  }
  return rules;
}

export function rulesOf(db: DemoDb): AvailabilityRule[] {
  return db.doc<AvailabilityRule[]>(RULES_DOC, defaultRules);
}

export function exceptionsOf(db: DemoDb): AvailabilityException[] {
  return db.all<AvailabilityException>(EXCEPTIONS);
}

/** Today is always a working day in the seed: a Sunday today follows the Monday rule (see `blocksOf`). */
export function effectiveWeekday(day: string, today: string = tunisDay()): number {
  const weekday = isoWeekday(day);
  return day === today && weekday === 7 ? 1 : weekday;
}

/** Cabinet of a weekly block (nearest block of that weekday when outside every block). */
export function locationAt(weekday: number, minute: number): string {
  const blocks = WEEKLY_SCHEDULE.filter((block) => block.weekday === weekday);
  let best: (typeof blocks)[number] | null = null;
  let bestDistance = Number.POSITIVE_INFINITY;
  for (const block of blocks) {
    const distance = minute < hm(block.start) ? hm(block.start) - minute : minute >= hm(block.end) ? minute - hm(block.end) + 1 : 0;
    if (distance < bestDistance) {
      best = block;
      bestDistance = distance;
    }
  }
  return best?.locationId ?? LOCATION_IDS.menzah;
}

export function planDay(db: DemoDb, day: string, today: string = tunisDay()): DayPlan {
  const weekday = effectiveWeekday(day, today);
  const rules = rulesOf(db);
  const rule = rules.find((candidate) => candidate.active && DAY_NAMES.indexOf(candidate.dayOfWeek) + 1 === weekday) ?? null;
  const exceptions = exceptionsOf(db).filter((exception) => exception.exceptionDate === day);
  const blocked: Win[] = exceptions.filter((e) => e.type === 'BLOCK').map((e) => ({ start: hm(e.startTime), end: hm(e.endTime) }));
  const extra: Win[] = exceptions.filter((e) => e.type === 'EXTRA').map((e) => ({ start: hm(e.startTime), end: hm(e.endTime) }));
  const segments: Win[] = [];
  let pause: Win | null = null;
  if (rule !== null) {
    const start = hm(rule.startTime);
    const end = hm(rule.endTime);
    if (rule.pauseStart !== null && rule.pauseEnd !== null && hm(rule.pauseStart) > start && hm(rule.pauseEnd) < end) {
      pause = { start: hm(rule.pauseStart), end: hm(rule.pauseEnd) };
      segments.push({ start, end: pause.start }, { start: pause.end, end });
    } else {
      segments.push({ start, end });
    }
  }
  const step = rule?.slotDurationMinutes ?? shortestSlot(rules);
  const starts = new Map<number, PlanSlot>();
  for (const window of [...segments, ...extra]) {
    for (let minute = window.start; minute + step <= window.end; minute += step) {
      if (starts.has(minute)) continue;
      if (blocked.some((block) => minute < block.end && minute + step > block.start)) continue;
      starts.set(minute, { startMin: minute, endMin: minute + step, locationId: locationAt(weekday, minute) });
    }
  }
  const slots = [...starts.values()].sort((a, b) => a.startMin - b.startMin);
  return { day, weekday, rule, segments, pause, blocked, extra, slots };
}

function shortestSlot(rules: readonly AvailabilityRule[]): number {
  const active = rules.filter((rule) => rule.active).map((rule) => rule.slotDurationMinutes);
  return active.length === 0 ? DEFAULT_SLOT_MINUTES : Math.min(...active);
}

/* ------------------------------------------------------------------ held time (doctor is one person) */

export interface HeldInterval {
  readonly start: number;
  readonly end: number;
  readonly kind: 'APPOINTMENT' | 'REQUEST';
}

/** Appointments (not cancelled) and open booking requests that hold the doctor's time in [fromMs, toMs). */
export function heldIntervals(db: DemoDb, fromMs: number, toMs: number, excludeRequestId: string | null = null): HeldInterval[] {
  const held: HeldInterval[] = [];
  for (const appointment of db.all<DemoAppointment>(COLLECTIONS.appointments)) {
    if (appointment.status === 'CANCELLED') continue;
    const start = Date.parse(appointment.start);
    const end = Date.parse(appointment.end);
    if (end > fromMs && start < toMs) held.push({ start, end, kind: 'APPOINTMENT' });
  }
  for (const request of db.all<DemoBookingRequest>(COLLECTIONS.bookingRequests)) {
    if (request.id === excludeRequestId) continue;
    let slot: { start: string; end: string } | null = null;
    if (request.status === 'PENDING_DOCTOR') slot = { start: request.requestedStart, end: request.requestedEnd };
    else if (request.status === 'PENDING_PATIENT_TIME_CONFIRMATION' && request.proposal !== null) slot = request.proposal;
    if (slot === null) continue;
    const start = Date.parse(slot.start);
    const end = Date.parse(slot.end);
    if (end > fromMs && start < toMs) held.push({ start, end, kind: 'REQUEST' });
  }
  return held;
}

export function overlapsHeld(held: readonly HeldInterval[], start: number, end: number): boolean {
  return held.some((interval) => start < interval.end && end > interval.start);
}

export interface FreeSlotOptions {
  /** Slots already started (but not over) count too: used by walk-ins. */
  readonly includeStarted?: boolean;
  readonly excludeRequestId?: string | null;
}

export interface FreeSlot {
  readonly start: string;
  readonly end: string;
  readonly durationMinutes: number;
  readonly practiceLocationId: string;
}

const MAX_DAYS = 120;

export function computeFreeSlots(
  db: DemoDb,
  practiceLocationId: string | null,
  fromMs: number,
  toMs: number,
  options: FreeSlotOptions = {},
): FreeSlot[] {
  const now = nowMs();
  const today = tunisDay(now);
  const first = tunisDay(Math.max(fromMs, now - 24 * 3600 * 1000));
  const lastDay = tunisDay(Math.min(toMs, fromMs + MAX_DAYS * 24 * 3600 * 1000));
  const held = heldIntervals(db, Math.max(fromMs, now - 24 * 3600 * 1000), toMs, options.excludeRequestId ?? null);
  const out: FreeSlot[] = [];
  for (let day = first; day <= lastDay; day = addDays(day, 1)) {
    const plan = planDay(db, day, today);
    for (const slot of plan.slots) {
      if (practiceLocationId !== null && slot.locationId !== practiceLocationId) continue;
      const start = tunisInstant(day, slot.startMin);
      const end = tunisInstant(day, slot.endMin);
      if (start < fromMs || end > toMs) continue;
      if (options.includeStarted === true ? end <= now : start < now) continue;
      if (overlapsHeld(held, start, end)) continue;
      out.push({ start: iso(start), end: iso(end), durationMinutes: slot.endMin - slot.startMin, practiceLocationId: slot.locationId });
    }
  }
  return out;
}

export function windowOf(window: Win): { start: string; end: string } {
  return { start: minutesToHm(window.start), end: minutesToHm(window.end) };
}
