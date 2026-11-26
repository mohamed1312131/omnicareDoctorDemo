import { describe, expect, it } from 'vitest';

import type { AvailabilityRuleDto } from '../../appointment-api.models';
import {
  daySummary,
  formatHours,
  periodsOf,
  slotCount,
  trackPercent,
  weekSummary,
  workMinutes,
} from './schedule-metrics';

function rule(overrides: Partial<AvailabilityRuleDto>): AvailabilityRuleDto {
  return {
    id: 'r',
    dayOfWeek: 'MONDAY',
    active: true,
    startTime: '08:00',
    endTime: '16:30',
    pauseStart: null,
    pauseEnd: null,
    slotDurationMinutes: 30,
    ...overrides,
  };
}

describe('schedule metrics (display only)', () => {
  it('shows « 8,5 h · 17 créneaux » for 08:00–16:30 in 30 min slots', () => {
    expect(daySummary(rule({}))).toBe('8,5 h · 17 créneaux');
  });

  it('removes the break from hours and counts slots per period', () => {
    const day = rule({ startTime: '09:00:00', endTime: '17:00:00', pauseStart: '12:00:00', pauseEnd: '13:00:00', slotDurationMinutes: 20 });
    expect(periodsOf(day)).toEqual([
      { start: '09:00', end: '12:00' },
      { start: '13:00', end: '17:00' },
    ]);
    expect(workMinutes(day)).toBe(420);
    expect(slotCount(day)).toBe(9 + 12);
    expect(daySummary(day)).toBe('7 h · 21 créneaux');
  });

  it('is « Fermé » for an inactive day and sums the open days for the week chip', () => {
    expect(daySummary(rule({ active: false }))).toBe('Fermé');
    expect(daySummary(null)).toBe('Fermé');
    expect(weekSummary([])).toBeNull();
    expect(weekSummary([rule({}), rule({ dayOfWeek: 'TUESDAY' }), rule({ dayOfWeek: 'FRIDAY', active: false })])).toBe(
      '17 h par semaine · 34 créneaux',
    );
  });

  it('uses the singular for one slot and a French decimal comma', () => {
    expect(daySummary(rule({ startTime: '08:00', endTime: '08:30' }))).toBe('0,5 h · 1 créneau');
    expect(formatHours(90)).toBe('1,5');
  });

  it('places times on the 07:00–20:00 track and clamps outside it', () => {
    expect(trackPercent(7 * 60)).toBe(0);
    expect(trackPercent(20 * 60)).toBe(100);
    expect(trackPercent(5 * 60)).toBe(0);
    expect(trackPercent(23 * 60)).toBe(100);
    expect(Math.round(trackPercent(13.5 * 60))).toBe(50);
  });
});
