import { signal } from '@angular/core';
import type { Provider } from '@angular/core';

import { AuthTokenStore } from '../../../core/auth/auth-token.store';
import type { SecretaryPermission } from '../secretary/secretary-api.models';
import { SecretaryContextStore } from '../secretary/secretary-context.store';

/**
 * Providers that make the app believe a SECRETARY holding exactly `permissions` is signed in
 * (her context is a fake: no HTTP). Spread them into a TestBed to render a doctor screen as her.
 */
export function secretaryProviders(
  permissions: readonly SecretaryPermission[],
  options: { readonly practices?: readonly { id: string; name: string }[]; readonly allPracticeLocations?: boolean } = {},
): Provider[] {
  const store = {
    can: (permission: SecretaryPermission) => permissions.includes(permission),
    permissions: signal(permissions),
    practices: signal(options.practices ?? [{ id: 'loc-1', name: 'Cabinet principal' }]),
    allPracticeLocations: signal(options.allPracticeLocations ?? false),
    ready: () => Promise.resolve(),
    load: () => undefined,
    loading: signal(false),
    error: signal<string | null>(null),
    me: signal(null),
    secretaryName: signal<string | null>('Amel Demo'),
    secretaryInitials: signal<string | null>('AD'),
    doctorName: signal<string | null>('Dr Demo'),
    secretaryEmail: signal<string | null>(null),
    consultationFee: signal<number | null>(null),
  };
  return [
    {
      provide: AuthTokenStore,
      useValue: { user: signal({ id: 'secretary-1', role: 'SECRETARY', mustChangePassword: false }), authenticated: () => true, authState: () => 'AUTHENTICATED' },
    },
    { provide: SecretaryContextStore, useValue: store },
  ];
}

/** The doctor, for the baseline half of a spec. */
export function doctorProviders(): Provider[] {
  return [
    {
      provide: AuthTokenStore,
      useValue: { user: signal({ id: 'doctor-1', role: 'DOCTOR', mustChangePassword: false }), authenticated: () => true, authState: () => 'AUTHENTICATED' },
    },
  ];
}
