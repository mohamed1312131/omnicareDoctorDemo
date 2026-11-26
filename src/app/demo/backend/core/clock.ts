/**
 * Time helpers. Tunisia is UTC+1 all year (no daylight saving since 2009), so a Tunis wall-clock
 * time converts to an instant by subtracting one hour. All demo data is generated relative to the
 * real current time, so the dashboard always looks « live ».
 */
export const TUNIS_OFFSET_MS = 60 * 60 * 1000;
export const MINUTE = 60 * 1000;
export const HOUR = 60 * MINUTE;
export const DAY = 24 * HOUR;

export function nowMs(): number {
  return Date.now();
}

export function nowIso(): string {
  return new Date().toISOString();
}

/** `yyyy-MM-dd` of an instant in Tunis. */
export function tunisDay(instantMs: number = nowMs()): string {
  return new Date(instantMs + TUNIS_OFFSET_MS).toISOString().slice(0, 10);
}

/** Minutes since Tunis midnight for an instant. */
export function tunisMinutes(instantMs: number): number {
  const local = new Date(instantMs + TUNIS_OFFSET_MS);
  return local.getUTCHours() * 60 + local.getUTCMinutes();
}

/** ISO weekday of a Tunis day: 1 = Monday … 7 = Sunday. */
export function isoWeekday(day: string): number {
  const weekday = new Date(`${day}T12:00:00Z`).getUTCDay();
  return weekday === 0 ? 7 : weekday;
}

export function addDays(day: string, days: number): string {
  return new Date(Date.parse(`${day}T12:00:00Z`) + days * DAY).toISOString().slice(0, 10);
}

/** Instant (ms) of a Tunis wall-clock time on a Tunis day. `minutes` = minutes since midnight. */
export function tunisInstant(day: string, minutes: number): number {
  return Date.parse(`${day}T00:00:00Z`) + minutes * MINUTE - TUNIS_OFFSET_MS;
}

export function iso(ms: number): string {
  return new Date(ms).toISOString();
}

/** `HH:mm` → minutes. */
export function hm(value: string): number {
  const [hours, minutes] = value.split(':').map((part) => Number.parseInt(part, 10));
  return (hours ?? 0) * 60 + (minutes ?? 0);
}

export function minutesToHm(minutes: number): string {
  return `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`;
}

/** Parses an ISO instant or a `yyyy-MM-dd` day (start of the Tunis day). */
export function parseInstant(value: string | null | undefined, fallback: number): number {
  if (value === null || value === undefined || value.trim() === '') return fallback;
  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) return tunisInstant(value, 0);
  const parsed = Date.parse(value);
  return Number.isFinite(parsed) ? parsed : fallback;
}

/** Whole years between a `yyyy-MM-dd` birth date and today (Tunis). */
export function ageYears(dateOfBirth: string | null): number | null {
  if (dateOfBirth === null) return null;
  const today = tunisDay();
  let age = Number(today.slice(0, 4)) - Number(dateOfBirth.slice(0, 4));
  if (today.slice(5) < dateOfBirth.slice(5)) age -= 1;
  return Math.max(0, age);
}
