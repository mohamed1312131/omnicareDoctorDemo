import type { HttpInterceptorFn } from '@angular/common/http';

import { demoBackendInterceptor } from './backend/demo-backend.interceptor';

/** Doctor demo HTTP pipeline: every `/api/v1` call is answered by the in-browser fake backend. */
export const APPLICATION_HTTP_INTERCEPTORS: readonly HttpInterceptorFn[] = [demoBackendInterceptor];
