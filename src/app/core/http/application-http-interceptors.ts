import type { HttpInterceptorFn } from '@angular/common/http';
import { from, switchMap } from 'rxjs';

import { authInterceptor } from '../auth/auth.interceptor';
import { requestCorrelationInterceptor } from './request-correlation.interceptor';

/** Dev-only mock switch, read from the runtime config (exactly `true`; off by default). */
function secretaryMockRequested(): boolean {
  const candidate = Reflect.get(globalThis, '__OMNICARE_CONFIG__') as { readonly secretaryMock?: unknown } | undefined;
  return candidate?.secretaryMock === true;
}

/** Loads the in-memory mock lazily so it never weighs on the initial bundle. */
const lazySecretaryMockInterceptor: HttpInterceptorFn = (request, next) =>
  from(import('../../features/doctor/secretary/secretary-mock.interceptor')).pipe(
    switchMap((module) => module.secretaryMockInterceptor(request, next)),
  );

/** Production HTTP pipeline. Replaced as a composition boundary for static-demo builds. */
export const APPLICATION_HTTP_INTERCEPTORS: readonly HttpInterceptorFn[] = [
  // Correlation must precede auth so the one permitted 401 replay retains the original ID.
  requestCorrelationInterceptor,
  authInterceptor,
  // G-7 dev mock: only when `secretaryMock: true` is set in the runtime config (never in a committed environment).
  ...(secretaryMockRequested() ? [lazySecretaryMockInterceptor] : []),
];
