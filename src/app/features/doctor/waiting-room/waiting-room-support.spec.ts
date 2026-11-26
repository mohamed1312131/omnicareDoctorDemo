import { HttpErrorResponse } from '@angular/common/http';
import { describe, expect, it } from 'vitest';

import { at } from '../calendar/calendar-time.testing';
import { dayLabelOf, maskPhone, minutesLabel, telHref, timeOf } from './waiting-room-format';
import {
  WAITING_ROOM_CHANGED_MESSAGE,
  isDayFull,
  isStateConflict,
  waitingRoomErrorCode,
  waitingRoomErrorMessage,
} from './waiting-room-errors';

function problem(status: number, errorCode?: string): HttpErrorResponse {
  return new HttpErrorResponse({ status, error: errorCode === undefined ? null : { errorCode } });
}

describe('waiting-room formatting (Africa/Tunis, whatever the machine zone)', () => {
  it('prints times as Tunis wall clock', () => {
    expect(timeOf(at('2031-11-14', '09:05').toISOString())).toBe('09:05');
    // 22:30Z is 23:30 in Tunis (UTC+1, no daylight saving): still the same Tunis day.
    expect(timeOf('2031-11-14T22:30:00.000Z')).toBe('23:30');
    // 23:30Z is already 00:30 the next Tunis day.
    expect(timeOf('2031-11-14T23:30:00.000Z')).toBe('00:30');
  });

  it('handles a missing or invalid instant', () => {
    expect(timeOf(null)).toBe('—');
    expect(timeOf(undefined)).toBe('—');
    expect(timeOf('not a date')).toBe('—');
  });

  it('labels the Tunis day and the minutes', () => {
    expect(dayLabelOf('2031-11-14')).toBe('vendredi 14 novembre 2031');
    expect(minutesLabel(0)).toBe('0 min');
    expect(minutesLabel(34)).toBe('34 min');
    expect(minutesLabel(60)).toBe('1 h');
    expect(minutesLabel(65)).toBe('1 h 05');
    expect(minutesLabel(null)).toBe('—');
  });

  it('masks a phone except its last 2 digits, keeping the separators', () => {
    expect(maskPhone('+216 21 000 056')).toBe('+••• •• ••• •56');
    expect(maskPhone('20123456')).toBe('••••••56');
    expect(maskPhone('7')).toBe('7');
    expect(maskPhone('')).toBe('');
  });

  it('builds a tel: link from digits only', () => {
    expect(telHref('+216 20 123 456')).toBe('tel:+21620123456');
  });
});

describe('waiting-room errors', () => {
  it('reads the ProblemDetail code', () => {
    expect(waitingRoomErrorCode(problem(409, 'WAITING_ROOM_STATE_CONFLICT'))).toBe('WAITING_ROOM_STATE_CONFLICT');
    expect(waitingRoomErrorCode(problem(500))).toBeNull();
    expect(waitingRoomErrorCode(new Error('x'))).toBeNull();
  });

  it('tells a stale state (refetch) from a full day and an existing check-in', () => {
    expect(isStateConflict(problem(409, 'WAITING_ROOM_STATE_CONFLICT'))).toBe(true);
    expect(isStateConflict(problem(409, 'WAITING_ROOM_DAY_FULL'))).toBe(false);
    expect(isStateConflict(problem(409, 'WAITING_ROOM_ALREADY_CHECKED_IN'))).toBe(false);
    expect(isStateConflict(problem(500))).toBe(false);
    expect(isDayFull(problem(409, 'WAITING_ROOM_DAY_FULL'))).toBe(true);
  });

  it('has a French message for every contract code and for 403', () => {
    const codes = [
      'WAITING_ROOM_PRACTICE_REQUIRED',
      'WAITING_ROOM_NOT_FOUND',
      'WAITING_ROOM_STATE_CONFLICT',
      'WAITING_ROOM_ALREADY_CHECKED_IN',
      'WAITING_ROOM_DAY_FULL',
      'WAITING_ROOM_NO_SHOW_TOO_EARLY',
      'WAITING_ROOM_NOT_TODAY',
    ];
    const messages = new Set(codes.map((code) => waitingRoomErrorMessage(problem(409, code))));
    expect(messages.size).toBe(codes.length);
    expect(waitingRoomErrorMessage(problem(409, 'WAITING_ROOM_STATE_CONFLICT'))).toBe(WAITING_ROOM_CHANGED_MESSAGE);
    expect(waitingRoomErrorMessage(problem(403))).toContain('pas le droit');
    expect(waitingRoomErrorMessage(problem(500))).toContain('Réessayez');
  });
});

it('has the French message of WAITING_ROOM_SETTINGS_INVALID', () => {
  expect(waitingRoomErrorMessage(problem(400, 'WAITING_ROOM_SETTINGS_INVALID'))).toContain('Seuils invalides');
});

it('has the French message of WAITING_ROOM_NO_SCHEDULE and does not treat it as a stale state', () => {
  expect(waitingRoomErrorMessage(problem(409, 'WAITING_ROOM_NO_SCHEDULE'))).toBe('Configurez vos horaires de consultation');
  expect(isStateConflict(problem(409, 'WAITING_ROOM_NO_SCHEDULE'))).toBe(false);
});
