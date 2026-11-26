import { Injector, inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';

import { AuthBootstrapService } from '../../core/auth/auth-bootstrap.service';
import { AuthTokenStore } from '../../core/auth/auth-token.store';
import { SecretaryContextStore } from './secretary/secretary-context.store';
import { WorkspaceCapabilities, type WorkspaceCapability } from './workspace-capabilities';

/**
 * Route guard on a capability (any of the listed ones). The doctor passes by role; a secretary passes only
 * once `/secretary/me` has loaded and grants it (fail closed); everyone else lands on /forbidden, exactly like
 * `roleGuard`.
 */
export function capabilityGuard(...anyOf: readonly WorkspaceCapability[]): CanActivateFn {
  return () => {
    const tokens = inject(AuthTokenStore);
    const bootstrap = inject(AuthBootstrapService);
    const router = inject(Router);
    const capabilities = inject(WorkspaceCapabilities);
    const injector = inject(Injector);
    return bootstrap.whenResolved().then(async () => {
      if (tokens.authState() === 'PASSWORD_CHANGE_REQUIRED') return router.createUrlTree(['/password-change']);
      if (!tokens.authenticated()) return router.createUrlTree(['/login']);
      // Only a secretary has a context to wait for; a doctor never touches /secretary/*.
      if (tokens.user()?.role === 'SECRETARY') await injector.get(SecretaryContextStore).ready();
      return anyOf.some((capability) => capabilities.has(capability)) ? true : router.createUrlTree(['/forbidden']);
    });
  };
}
