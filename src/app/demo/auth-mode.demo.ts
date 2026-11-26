import type { DashboardRole, LoginSession } from '../core/auth/auth.models';
import type { AuthMode } from '../core/auth/auth-mode.models';

/** Doctor demo: one workspace (DOCTOR), sessions are created in the browser and never expire. */
const DOCTOR_DEMO_USER_ID = 'demo-doctor';

function createDoctorDemoSession(): LoginSession {
  const now = Date.now();
  const week = 7 * 24 * 60 * 60 * 1000;
  return {
    accessToken: 'demo-access-doctor',
    tokenType: 'Bearer',
    expiresAt: new Date(now + week).toISOString(),
    refreshToken: 'demo-refresh-doctor',
    refreshExpiresAt: new Date(now + week).toISOString(),
    user: { id: DOCTOR_DEMO_USER_ID, role: 'DOCTOR', mustChangePassword: false },
  };
}

/**
 * Runs when the bundle loads, before Angular boots: a stored session lets the bootstrap restore it,
 * so a deep link opened first (e.g. /doctor/calendar) stays on its page instead of landing on Accueil.
 */
function storeDoctorSessionBeforeBoot(): void {
  try {
    const key = 'omnicare.dashboard.session';
    if (globalThis.sessionStorage?.getItem(key) === null) {
      globalThis.sessionStorage.setItem(key, JSON.stringify(createDoctorDemoSession()));
    }
  } catch {
    // Blocked storage: the entry guard still opens the dashboard.
  }
}
storeDoctorSessionBeforeBoot();

export const AUTH_MODE: AuthMode = Object.freeze({
  staticDemo: true,
  workspaces: [
    {
      role: 'DOCTOR' as DashboardRole,
      group: 'Cabinet',
      label: 'Médecin',
      description: 'Espace médecin de démonstration.',
    },
  ],
  canSelectWorkspace: (role: DashboardRole) => role === 'DOCTOR',
  createWorkspaceSession: (role: DashboardRole) => {
    if (role !== 'DOCTOR') throw new Error('Seul l’espace médecin est disponible dans la démonstration.');
    return createDoctorDemoSession();
  },
});
