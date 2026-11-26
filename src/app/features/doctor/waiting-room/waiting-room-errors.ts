import { HttpErrorResponse } from '@angular/common/http';

import type { WaitingRoomErrorCode } from './waiting-room.models';

/** ProblemDetail code of a failed waiting-room call (`errorCode`, or the legacy `code`), or null. */
export function waitingRoomErrorCode(error: unknown): WaitingRoomErrorCode | null {
  if (!(error instanceof HttpErrorResponse)) return null;
  const body = error.error as { readonly errorCode?: unknown; readonly code?: unknown } | null;
  const code = body !== null && typeof body === 'object' ? (body.errorCode ?? body.code) : undefined;
  return typeof code === 'string' && code.startsWith('WAITING_ROOM_') ? (code as WaitingRoomErrorCode) : null;
}

export const WAITING_ROOM_CHANGED_MESSAGE = 'La salle d’attente a changé, liste mise à jour.';

/** True for a 409 « wrong state or stale version »: the page refetches and shows the standard toast. */
export function isStateConflict(error: unknown): boolean {
  return error instanceof HttpErrorResponse && error.status === 409 && waitingRoomErrorCode(error) !== 'WAITING_ROOM_DAY_FULL'
    && waitingRoomErrorCode(error) !== 'WAITING_ROOM_ALREADY_CHECKED_IN'
    && waitingRoomErrorCode(error) !== 'WAITING_ROOM_NO_SCHEDULE';
}

export function isNoSchedule(error: unknown): boolean {
  return error instanceof HttpErrorResponse && error.status === 409 && waitingRoomErrorCode(error) === 'WAITING_ROOM_NO_SCHEDULE';
}

export function noScheduleMessage(): string {
  return 'Configurez vos horaires de consultation';
}

export function isDayFull(error: unknown): boolean {
  return error instanceof HttpErrorResponse && error.status === 409 && waitingRoomErrorCode(error) === 'WAITING_ROOM_DAY_FULL';
}

/** French message of a failed command (never shows a technical detail). */
export function waitingRoomErrorMessage(error: unknown): string {
  if (error instanceof HttpErrorResponse && error.status === 403) {
    return 'Vous n’avez pas le droit d’effectuer cette action.';
  }
  switch (waitingRoomErrorCode(error)) {
    case 'WAITING_ROOM_PRACTICE_REQUIRED':
      return 'Choisissez un cabinet pour afficher la salle d’attente.';
    case 'WAITING_ROOM_NOT_FOUND':
      return 'Ce patient ou ce rendez-vous est introuvable.';
    case 'WAITING_ROOM_STATE_CONFLICT':
      return WAITING_ROOM_CHANGED_MESSAGE;
    case 'WAITING_ROOM_ALREADY_CHECKED_IN':
      return 'Ce patient est déjà enregistré comme arrivé.';
    case 'WAITING_ROOM_DAY_FULL':
      return 'La journée est complète.';
    case 'WAITING_ROOM_NO_SHOW_TOO_EARLY':
      return 'Le créneau n’est pas encore passé : vous ne pouvez pas marquer ce patient absent.';
    case 'WAITING_ROOM_NO_SCHEDULE':
      return noScheduleMessage();
    case 'WAITING_ROOM_SETTINGS_INVALID':
      return 'Seuils invalides : « à surveiller » entre 5 et 120 minutes, « trop longue » au-dessus et au plus 240 minutes.';
    case 'WAITING_ROOM_NOT_TODAY':
      return 'Cette action n’est possible que pour les rendez-vous d’aujourd’hui.';
    default:
      return 'Action impossible pour le moment. Réessayez.';
  }
}
