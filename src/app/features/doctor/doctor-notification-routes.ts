import type { NotificationItemDto } from './appointment-api.models';

/** Shown in the notification list when a notification has no page to open. */
export const NOTIFICATION_DESTINATION_UNAVAILABLE = 'Cette destination n’est pas disponible.';

export type NotificationTarget =
  | { readonly kind: 'request'; readonly id: string }
  | { readonly kind: 'appointment'; readonly id: string };

type RouteRule = {
  readonly kind: 'request' | 'appointment';
  readonly key: 'request_id' | 'appointment_id';
};

const REQUEST: RouteRule = { kind: 'request', key: 'request_id' };
const APPOINTMENT: RouteRule = { kind: 'appointment', key: 'appointment_id' };

/**
 * G-9 A1: the single click table for the doctor dashboard bell.
 *
 * Every type the backend sends to a professional is listed. `null` means the type is received
 * but no dashboard page can open it today (id stripped by the backend payload policy, or no page),
 * so the click stays on the list with {@link NOTIFICATION_DESTINATION_UNAVAILABLE}.
 * Any type not in this table (patient, admin, unknown) gets the same message.
 * The ids come only from `NotificationPayloadPolicy.ROUTE_KEYS` on the backend.
 */
export const PROFESSIONAL_NOTIFICATION_ROUTES: ReadonlyMap<string, RouteRule | null> = new Map<
  string,
  RouteRule | null
>([
  ['DOCTOR_BOOKING_REQUEST_CREATED', REQUEST],
  ['DOCTOR_BOOKING_REQUEST_CANCELLED_BY_PATIENT', REQUEST],
  ['DOCTOR_BOOKING_PROPOSAL_DECLINED', REQUEST],
  ['DOCTOR_BOOKING_PROPOSAL_EXPIRED', REQUEST],
  ['DOCTOR_BOOKING_PROPOSAL_ACCEPTED', APPOINTMENT],
  ['APPOINTMENT_CANCELLED_BY_PATIENT', APPOINTMENT],
  // A1-fix (F-3, CTO): the calendar, once the backend sends appointment_id for these types.
  ['APPOINTMENT_REMINDER_PROFESSIONAL_1H', APPOINTMENT],
  ['FOLLOW_UP_ACCEPTED', APPOINTMENT],
  ['FOLLOW_UP_DECLINED', APPOINTMENT],
  ['FOLLOW_UP_EXPIRED', APPOINTMENT],
  // Urgent cabinet requests: no dashboard page opens them.
  ['URGENT_CABINET_REQUEST_TARGETED', null],
  ['URGENT_CABINET_COMMITMENT_WITHDRAWN', null],
  // Older urgent flow: no id is sent.
  ['URGENT_REQUEST_OFFER', null],
  ['URGENT_REQUEST_OFFER_EXPIRED', null],
  ['URGENT_REQUEST_CANCELLED_ENROUTE', null],
  ['URGENT_PATIENT_SELECTED_YOU', null],
]);

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** The page a notification opens, or `null` (unknown type, no page, missing or invalid id). */
export function notificationTarget(item: NotificationItemDto): NotificationTarget | null {
  const rule = PROFESSIONAL_NOTIFICATION_ROUTES.get(item.type);
  if (!rule) return null;
  const id = (item.deepLinkPayload as Readonly<Record<string, unknown>> | null)?.[rule.key];
  return typeof id === 'string' && UUID.test(id) ? { kind: rule.kind, id } : null;
}

/**
 * The `createdAt` of the newest item, exactly as the server sent it (microseconds kept),
 * or `null` when nothing is loaded or no date is readable.
 */
export function newestCreatedAt(items: readonly NotificationItemDto[]): string | null {
  let newest: string | null = null;
  for (const item of items) {
    if (Number.isNaN(Date.parse(item.createdAt))) continue;
    if (newest === null || compareCreatedAt(item.createdAt, newest) > 0) newest = item.createdAt;
  }
  return newest;
}

/** Compares two ISO-8601 instants, including digits finer than the millisecond. */
export function compareCreatedAt(left: string, right: string): number {
  const byMillis = Date.parse(left) - Date.parse(right);
  if (byMillis !== 0) return Math.sign(byMillis);
  return subMillisecond(left) - subMillisecond(right);
}

function subMillisecond(value: string): number {
  const fraction = /\.(\d+)/.exec(value)?.[1] ?? '';
  return Number(fraction.padEnd(9, '0').slice(3, 9));
}
