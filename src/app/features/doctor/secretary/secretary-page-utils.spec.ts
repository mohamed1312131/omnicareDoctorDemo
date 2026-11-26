import { HttpErrorResponse } from '@angular/common/http';
import { describe, expect, it } from 'vitest';

import { secretaryPermissions } from './secretary-api.models';
import {
  cabinetSummary,
  canEnd,
  canReactivate,
  canResendInvitation,
  canSuspend,
  formatDateTimeFr,
  isVersionConflict,
  memberName,
  memberStatusLabel,
  permissionLabel,
  secretaryErrorCode,
  secretaryErrorMessage,
} from './secretary-page-utils';
import { staffItem } from './testing/secretary.fixtures';

function problem(status: number, errorCode?: string): HttpErrorResponse {
  return new HttpErrorResponse({ status, error: errorCode === undefined ? null : { errorCode } });
}

describe('secretary error messages', () => {
  it('has a distinct French message for every contract code (no raw server text)', () => {
    const codes = [
      'SECRETARY_REQUEST_INVALID',
      'SECRETARY_NOT_FOUND',
      'SECRETARY_EMAIL_ALREADY_REGISTERED',
      'SECRETARY_VERSION_CONFLICT',
      'SECRETARY_STATE_CONFLICT',
      'SECRETARY_RESEND_TOO_SOON',
      'SECRETARY_ACCESS_REVOKED',
    ];
    const messages = codes.map((code) => secretaryErrorMessage(problem(409, code)));

    expect(new Set(messages).size).toBe(codes.length);
    expect(messages.every((message) => /[a-zé]/.test(message))).toBe(true);
    expect(secretaryErrorMessage(problem(429, 'SECRETARY_RESEND_TOO_SOON'))).toContain('5 minutes');
    expect(secretaryErrorMessage(problem(403, 'SECRETARY_ACCESS_REVOKED'))).toBe('Votre accès a été suspendu ou retiré par le médecin.');
  });

  it('falls back to French generic copy, correctly spelled, for anything else', () => {
    const generic = secretaryErrorMessage(problem(500));

    expect(generic).toBe('La demande n’a pas pu être effectuée. Veuillez réessayer.');
    expect(secretaryErrorMessage(new Error('boom'))).toBe(generic);
    expect(secretaryErrorMessage(new HttpErrorResponse({ status: 500, error: { message: 'raw backend text' } }))).not.toContain('raw');
  });

  it('says « permission » for a bare 403 and « hors de votre périmètre » for a bare 404', () => {
    expect(secretaryErrorMessage(problem(403))).toContain('pas la permission');
    expect(secretaryErrorMessage(problem(404))).toContain('périmètre');
  });

  it('reads errorCode or the legacy code, whatever the case', () => {
    expect(secretaryErrorCode(new HttpErrorResponse({ status: 409, error: { code: 'secretary-version-conflict' } }))).toBe('SECRETARY_VERSION_CONFLICT');
    expect(isVersionConflict(problem(409, 'SECRETARY_VERSION_CONFLICT'))).toBe(true);
    expect(isVersionConflict(problem(409, 'SECRETARY_STATE_CONFLICT'))).toBe(false);
  });
});

describe('secretary presentation', () => {
  it('labels all 11 permissions in French', () => {
    expect(secretaryPermissions()).toHaveLength(11);
    expect(secretaryPermissions().map(permissionLabel)).toEqual([
      'Voir l’agenda',
      'Créer des rendez-vous',
      'Déplacer des rendez-vous',
      'Annuler des rendez-vous',
      'Voir les coordonnées des patients',
      'Gérer la salle d’attente',
      'Gérer les patients (administratif)',
      'Gérer les demandes de rendez-vous',
      'Gérer les horaires et fermetures',
      'Régler la salle d’attente',
      'Voir les tarifs',
    ]);
  });

  it('shows the status chips Invitée, Invitation expirée, Active, Suspendue, Terminée', () => {
    expect(memberStatusLabel(staffItem({ status: 'INVITED', invitationExpired: false }))).toBe('Invitée');
    expect(memberStatusLabel(staffItem({ status: 'INVITED', invitationExpired: true }))).toBe('Invitation expirée');
    expect(memberStatusLabel(staffItem({ status: 'ACTIVE' }))).toBe('Active');
    expect(memberStatusLabel(staffItem({ status: 'SUSPENDED' }))).toBe('Suspendue');
    expect(memberStatusLabel(staffItem({ status: 'ENDED' }))).toBe('Terminée');
  });

  it('names a member by her name, else her e-mail', () => {
    expect(memberName(staffItem())).toBe('Amel Demo');
    expect(memberName(staffItem({ firstName: null, lastName: null }))).toBe('amel.demo@example.test');
    expect(memberName(staffItem({ firstName: '  ', lastName: 'Demo' }))).toBe('Demo');
  });

  it('summarises the cabinets', () => {
    expect(cabinetSummary(staffItem({ allPracticeLocations: true }))).toBe('Tous les cabinets');
    expect(cabinetSummary(staffItem({ allPracticeLocations: false, practiceLocations: [{ id: '1', name: 'Cabinet A' }, { id: '2', name: 'Cabinet B' }] }))).toBe('Cabinet A, Cabinet B');
  });

  it('offers each lifecycle action only in the right status', () => {
    expect([canResendInvitation('INVITED'), canResendInvitation('ACTIVE')]).toEqual([true, false]);
    expect([canSuspend('ACTIVE'), canSuspend('SUSPENDED'), canSuspend('INVITED')]).toEqual([true, false, false]);
    expect([canReactivate('SUSPENDED'), canReactivate('ACTIVE')]).toEqual([true, false]);
    expect([canEnd('INVITED'), canEnd('ACTIVE'), canEnd('SUSPENDED'), canEnd('ENDED')]).toEqual([true, true, true, false]);
  });

  it('formats dates in Africa/Tunis whatever the machine zone', () => {
    // 22:30Z is 23:30 in Tunis; 23:30Z is 00:30 the next Tunis day.
    expect(formatDateTimeFr('2031-04-08T22:30:00.000Z')).toContain('23:30');
    expect(formatDateTimeFr('2031-04-08T23:30:00.000Z')).toContain('00:30');
    expect(formatDateTimeFr('2031-04-08T23:30:00.000Z')).toContain('9');
    expect(formatDateTimeFr('nope')).toBe('nope');
  });
});
