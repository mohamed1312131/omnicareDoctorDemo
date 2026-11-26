import { addDays, iso, minutesToHm, nowMs, tunisDay, tunisInstant } from '../../core/clock';
import { badRequest } from '../../core/http';
import type { DemoDb } from '../../core/db';
import { COLLECTIONS, type DemoAppointment, type DemoBookingRequest } from '../../seed/model';
import { heldIntervals, overlapsHeld, planDay, windowOf } from './rules';
import { isOpenRequest, activeSlotOf, TIMEZONE } from './view';

const STATUSES = ['CONFIRMED', 'IN_PROGRESS', 'COMPLETED', 'NO_SHOW', 'CANCELLED', 'PROPOSED'] as const;
const DATE = /^\d{4}-\d{2}-\d{2}$/;

export function calendarSummary(db: DemoDb, from: string | null, to: string | null) {
  if (from === null || to === null || !DATE.test(from) || !DATE.test(to) || to < from) {
    throw badRequest('CALENDAR_RANGE_INVALID', 'La période demandée n’est pas valide.');
  }
  const days: string[] = [];
  for (let day = from; day <= to && days.length <= 42; day = addDays(day, 1)) days.push(day);
  if (days.length > 42) throw badRequest('CALENDAR_RANGE_INVALID', 'La période demandée n’est pas valide.');

  const startMs = tunisInstant(from, 0);
  const endMs = tunisInstant(addDays(to, 1), 0);
  const appointments = db
    .all<DemoAppointment>(COLLECTIONS.appointments)
    .filter((a) => Date.parse(a.start) >= startMs && Date.parse(a.start) < endMs);
  const requests = db.all<DemoBookingRequest>(COLLECTIONS.bookingRequests).filter(isOpenRequest);
  const held = heldIntervals(db, startMs, endMs);
  const today = tunisDay();

  const result = days.map((day) => {
    const plan = planDay(db, day, today);
    const dayStart = tunisInstant(day, 0);
    const dayEnd = tunisInstant(addDays(day, 1), 0);
    const ofDay = appointments.filter((a) => Date.parse(a.start) >= dayStart && Date.parse(a.start) < dayEnd);
    const counts: Record<string, number> = Object.fromEntries(STATUSES.map((s) => [s, 0]));
    for (const a of ofDay) counts[a.status] = (counts[a.status] ?? 0) + 1;
    const followUps = ofDay.filter((a) => a.followUp);
    const pending = requests.filter((r) => {
      const start = Date.parse(activeSlotOf(r).start);
      return start >= dayStart && start < dayEnd;
    });
    const bookable = plan.slots.length;
    const taken = plan.slots.filter((slot) => overlapsHeld(held, tunisInstant(day, slot.startMin), tunisInstant(day, slot.endMin))).length;
    const loadPercent = bookable === 0 ? null : Math.round((100 * taken) / bookable);
    const closed = bookable === 0;
    const level = closed ? 'CLOSED' : loadPercent! >= 85 ? 'FULL' : loadPercent! >= 50 ? 'BUSY' : 'AVAILABLE';
    return {
      date: day,
      level,
      closedReason: closed ? (plan.rule !== null || plan.blocked.length > 0 ? 'EXCEPTION' : 'WEEKLY_OFF') : null,
      workingSegments: plan.segments.map(windowOf),
      breakWindow: plan.pause === null ? null : windowOf(plan.pause),
      blockedWindows: plan.blocked.map(windowOf),
      extraWindows: plan.extra.map(windowOf),
      bookableSlots: bookable,
      takenSlots: taken,
      loadPercent,
      countsByStatus: counts,
      followUpCountsByStatus: {
        CONFIRMED: followUps.filter((a) => a.status === 'CONFIRMED').length,
        COMPLETED: followUps.filter((a) => a.status === 'COMPLETED').length,
      },
      pendingRequestCount: pending.filter((r) => r.status === 'PENDING_DOCTOR').length,
      awaitingPatientRequestCount: pending.filter((r) => r.status === 'PENDING_PATIENT_TIME_CONFIRMATION').length,
    };
  });
  return { timeZone: TIMEZONE, from, to, thresholds: { busyFromPercent: 50, fullFromPercent: 85 }, days: result };
}

export function daySlots(db: DemoDb, date: string | null) {
  if (date === null || !DATE.test(date)) throw badRequest('DAY_SLOTS_DATE_INVALID', 'La date demandée n’est pas valide.');
  const now = nowMs();
  const plan = planDay(db, date);
  const held = heldIntervals(db, tunisInstant(date, 0), tunisInstant(addDays(date, 1), 0));
  return {
    timeZone: TIMEZONE,
    date,
    generatedAt: iso(now),
    slots: plan.slots.map((slot) => {
      const start = tunisInstant(date, slot.startMin);
      const end = tunisInstant(date, slot.endMin);
      const state = overlapsHeld(held, start, end) ? 'TAKEN' : end <= now ? 'PAST' : 'FREE';
      return { start: minutesToHm(slot.startMin), end: minutesToHm(slot.endMin), state };
    }),
  };
}
