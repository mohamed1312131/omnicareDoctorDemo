import { normalizeHttpError } from '../../../core/http/app-http-error';

/** Where a save error is shown: next to the push switch, next to the quiet hours, or under the category. */
export type NotificationPreferenceErrorField = 'push' | 'dnd' | 'form';

export interface NotificationPreferenceSaveError {
  readonly field: NotificationPreferenceErrorField;
  readonly message: string;
  /** A 400 / 422: the user can fix the field, so the draft is kept. */
  readonly keepDraft: boolean;
}

export const PREFERENCE_PUSH_LOCKED_MESSAGE =
  'Les notifications de cette catégorie ne peuvent pas être désactivées.';
export const PREFERENCE_UNKNOWN_CATEGORY_MESSAGE = 'Catégorie de notification inconnue.';
export const PREFERENCE_INVALID_HOURS_MESSAGE = 'Les heures indiquées ne sont pas valides.';
export const PREFERENCE_INVALID_MESSAGE =
  'Les modifications n’ont pas été enregistrées. Vérifiez les informations et réessayez.';
export const PREFERENCE_SAVE_FAILED_MESSAGE = "Les modifications n'ont pas été enregistrées.";

/**
 * G-9 A1: a failed PUT /notifications/preferences/{category} in French, placed next to its field.
 * Never shows the server's text: the message comes only from the error code and status.
 */
export function notificationPreferenceSaveError(
  error: unknown,
  dndEnabled: boolean,
): NotificationPreferenceSaveError {
  const { status, code, fieldErrors } = normalizeHttpError(error);
  if (status === 422 && code === 'NOTIFICATION_PREFERENCE_LOCKED') {
    return { field: 'push', message: PREFERENCE_PUSH_LOCKED_MESSAGE, keepDraft: true };
  }
  if (status === 400 && code === 'NOTIFICATION_CATEGORY_UNKNOWN') {
    return { field: 'form', message: PREFERENCE_UNKNOWN_CATEGORY_MESSAGE, keepDraft: true };
  }
  if (status === 400) {
    const hoursField =
      'dndStart' in fieldErrors || 'dndEnd' in fieldErrors || 'body' in fieldErrors;
    return dndEnabled && hoursField
      ? { field: 'dnd', message: PREFERENCE_INVALID_HOURS_MESSAGE, keepDraft: true }
      : { field: 'form', message: PREFERENCE_INVALID_MESSAGE, keepDraft: true };
  }
  if (status === 422) {
    return { field: 'form', message: PREFERENCE_INVALID_MESSAGE, keepDraft: true };
  }
  return { field: 'form', message: PREFERENCE_SAVE_FAILED_MESSAGE, keepDraft: false };
}
