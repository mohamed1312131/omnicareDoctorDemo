import { DemoReply, type DemoRouter } from '../../core/http';
import { HOUR, nowMs, iso } from '../../core/clock';
import { DOCTOR_ID } from '../../seed/model';

/** Safe answers for everything under `/auth/**`: the demo never leaves the doctor session. */
function session() {
  const now = nowMs();
  return {
    accessToken: 'demo-access-doctor',
    tokenType: 'Bearer',
    expiresAt: iso(now + 12 * HOUR),
    refreshToken: 'demo-refresh-doctor',
    refreshExpiresAt: iso(now + 7 * 24 * HOUR),
    user: { id: DOCTOR_ID, role: 'DOCTOR', mustChangePassword: false },
  };
}

export function registerAuthRoutes(router: DemoRouter): void {
  router.post('/auth/refresh', () => session());
  router.post('/auth/login', () => ({ status: 'AUTHENTICATED', session: session(), phone: null }));
  router.post('/auth/login/phone/initiate', () => new DemoReply(204, null));
  router.post('/auth/login/phone/verify', () => session());
  router.post('/auth/logout', () => new DemoReply(204, null));
  router.post('/auth/logout-all', () => new DemoReply(204, null));
  router.post('/auth/password/change', () => new DemoReply(204, null));
  router.get('/me/access', () => ({
    contractVersion: '1',
    accessFamily: 'DOCTOR',
    resolvedAt: iso(nowMs()),
  }));
}
