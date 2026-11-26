import { HttpErrorResponse } from '@angular/common/http';
import { describe, expect, it } from 'vitest';

import {
  PREFERENCE_INVALID_HOURS_MESSAGE,
  PREFERENCE_INVALID_MESSAGE,
  PREFERENCE_PUSH_LOCKED_MESSAGE,
  PREFERENCE_SAVE_FAILED_MESSAGE,
  PREFERENCE_UNKNOWN_CATEGORY_MESSAGE,
  notificationPreferenceSaveError,
} from './notification-preference-errors';

function http(status: number, error: unknown): HttpErrorResponse {
  return new HttpErrorResponse({ status, error });
}

describe('notificationPreferenceSaveError', () => {
  it('422 locked: French message next to the push switch, draft kept', () => {
    const failure = http(422, {
      code: 'NOTIFICATION_PREFERENCE_LOCKED',
      message: 'Les notifications de cette catégorie ne peuvent pas être désactivées.',
      fieldErrors: { category: 'APPOINTMENT' },
    });
    expect(notificationPreferenceSaveError(failure, false)).toEqual({
      field: 'push',
      message: PREFERENCE_PUSH_LOCKED_MESSAGE,
      keepDraft: true,
    });
  });

  it('400 unknown category: French message under the category', () => {
    const failure = http(400, {
      code: 'NOTIFICATION_CATEGORY_UNKNOWN',
      message: 'Catégorie de notification inconnue.',
      fieldErrors: { category: 'INVALID' },
    });
    expect(notificationPreferenceSaveError(failure, false)).toMatchObject({
      field: 'form',
      message: PREFERENCE_UNKNOWN_CATEGORY_MESSAGE,
    });
  });

  it('400 on the body with quiet hours on: French message next to the hours', () => {
    const failure = http(400, {
      code: 'VALIDATION_ERROR',
      message: 'Invalid request body.',
      fieldErrors: { body: 'Malformed JSON request body.' },
    });
    expect(notificationPreferenceSaveError(failure, true)).toEqual({
      field: 'dnd',
      message: PREFERENCE_INVALID_HOURS_MESSAGE,
      keepDraft: true,
    });
    expect(notificationPreferenceSaveError(failure, false)).toMatchObject({
      field: 'form',
      message: PREFERENCE_INVALID_MESSAGE,
    });
  });

  it('any other 400 / 422: French message, never the raw server text', () => {
    for (const status of [400, 422]) {
      const result = notificationPreferenceSaveError(
        http(status, { code: 'SOMETHING', message: 'Raw English server text' }),
        false,
      );
      expect(result.message).toBe(PREFERENCE_INVALID_MESSAGE);
      expect(result.message).not.toContain('Raw');
    }
  });

  it('network or server failure: generic French message, draft restored', () => {
    for (const failure of [http(0, null), http(500, { message: 'stack trace' }), new Error('x')]) {
      expect(notificationPreferenceSaveError(failure, true)).toEqual({
        field: 'form',
        message: PREFERENCE_SAVE_FAILED_MESSAGE,
        keepDraft: false,
      });
    }
  });
});
