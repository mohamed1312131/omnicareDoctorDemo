import { HttpErrorResponse } from '@angular/common/http';
import { describe, expect, it } from 'vitest';

import { permissionRequirements, type SecretaryPermission } from './secretary-api.models';
import { permissionSaveErrorMessage, togglePermission } from './secretary-page-utils';

describe('permission dependencies (G-7 phase 2 alignment)', () => {
  it('every permission needs VIEW_AGENDA, and the waiting-room settings also need the waiting room', () => {
    expect(permissionRequirements('VIEW_AGENDA')).toEqual([]);
    expect(permissionRequirements('CREATE_PATIENT')).toEqual(['VIEW_AGENDA']);
    expect(permissionRequirements('MANAGE_WAITING_ROOM_SETTINGS')).toEqual(['VIEW_AGENDA', 'MANAGE_CHECK_IN']);
  });

  it('ticking any permission ticks VIEW_AGENDA, with a French hint', () => {
    const result = togglePermission([], 'VIEW_PRICES', true);

    expect(result.next).toEqual(['VIEW_AGENDA', 'VIEW_PRICES']);
    expect(result.hint).toContain('« Voir les tarifs » nécessite « Voir l’agenda »');
  });

  it('ticking MANAGE_WAITING_ROOM_SETTINGS ticks MANAGE_CHECK_IN and VIEW_AGENDA', () => {
    const result = togglePermission([], 'MANAGE_WAITING_ROOM_SETTINGS', true);

    expect(result.next).toEqual(['VIEW_AGENDA', 'MANAGE_CHECK_IN', 'MANAGE_WAITING_ROOM_SETTINGS']);
  });

  it('says nothing when nothing else moved', () => {
    expect(togglePermission(['VIEW_AGENDA'], 'CREATE_APPOINTMENT', true).hint).toBeNull();
  });

  it('unticking a required permission unticks the ones that need it, with a hint', () => {
    const all: SecretaryPermission[] = ['VIEW_AGENDA', 'CREATE_APPOINTMENT', 'MANAGE_CHECK_IN', 'MANAGE_WAITING_ROOM_SETTINGS'];

    const noCheckIn = togglePermission(all, 'MANAGE_CHECK_IN', false);
    expect(noCheckIn.next).toEqual(['VIEW_AGENDA', 'CREATE_APPOINTMENT']);
    expect(noCheckIn.hint).toContain('« Régler la salle d’attente » ne peut pas rester sans « Gérer la salle d’attente »');

    const noAgenda = togglePermission(all, 'VIEW_AGENDA', false);
    expect(noAgenda.next).toEqual([]);
    expect(noAgenda.hint).toContain('retiré automatiquement');
  });

  it('shows the backend 400 message when it still refuses, and the usual French message otherwise', () => {
    const refused = new HttpErrorResponse({ status: 400, error: { code: 'SECRETARY_REQUEST_INVALID', message: 'Cette permission nécessite « Voir l’agenda ».' } });
    expect(permissionSaveErrorMessage(refused)).toBe('Cette permission nécessite « Voir l’agenda ».');

    expect(permissionSaveErrorMessage(new HttpErrorResponse({ status: 403, error: { code: 'SECRETARY_PERMISSION_REQUIRED' } }))).toContain('permission');
    expect(permissionSaveErrorMessage(new HttpErrorResponse({ status: 400, error: {} }))).toContain('pas pu être effectuée');
  });
});
