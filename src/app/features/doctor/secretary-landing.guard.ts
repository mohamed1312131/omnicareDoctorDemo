import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';

import { AuthTokenStore } from '../../core/auth/auth-token.store';
import { SecretaryContextStore } from './secretary/secretary-context.store';
import { WorkspaceCapabilities } from './workspace-capabilities';

/**
 * Where a login lands inside the doctor workspace: the doctor on « Accueil »; a secretary on the first screen
 * her permissions allow (Calendrier, Salle d'attente, Paramètres, then Mon profil, which is always allowed).
 */
export function landingPath(
  capabilities: {
    readonly isSecretary: () => boolean;
    readonly viewAgenda: () => boolean;
    readonly checkIn: () => boolean;
    readonly anySettings: () => boolean;
  },
): string {
  if (!capabilities.isSecretary()) return '/doctor/command';
  if (capabilities.viewAgenda()) return '/doctor/calendar';
  if (capabilities.checkIn()) return '/doctor/waiting-room';
  if (capabilities.anySettings()) return '/doctor/settings';
  return '/doctor/profile';
}

export const doctorWorkspaceLandingGuard: CanActivateFn = async () => {
  const router = inject(Router);
  const capabilities = inject(WorkspaceCapabilities);
  const tokens = inject(AuthTokenStore);
  if (tokens.user()?.role === 'SECRETARY') await inject(SecretaryContextStore).ready();
  return router.parseUrl(landingPath(capabilities));
};
