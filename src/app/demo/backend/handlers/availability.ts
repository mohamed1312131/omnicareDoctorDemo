import type { DemoDb } from '../core/db';
import { computeFreeSlots } from './scheduling/rules';

export interface DemoFreeSlot {
  readonly start: string;
  readonly end: string;
  readonly durationMinutes: number;
  readonly practiceLocationId: string;
}

/**
 * OWNER: scheduling module. Free bookable slots between two instants (ms) for a cabinet, computed
 * from the current availability rules and exceptions minus booked appointments and open requests.
 * Used by quick booking, booking-request proposals, follow-up booking from a consultation.
 */
export function freeSlots(db: DemoDb, practiceLocationId: string, fromMs: number, toMs: number): DemoFreeSlot[] {
  return computeFreeSlots(db, practiceLocationId, fromMs, toMs);
}
