import type { DemoModule } from '../core/module';
import { registerSettingsRoutes } from './settings/routes';
import { seedSettings } from './settings/store';

/**
 * Fake backend area « settings »: professional profile, qualifications, cabinets and gallery,
 * services (capabilities, urgent configuration, equipment, coverage), notification preferences,
 * account security and « Mon équipe » (secretaries). Persisted under `settings.*`.
 */
export const settingsModule: DemoModule = {
  name: 'settings',
  seed({ db }) {
    seedSettings(db);
  },
  routes(router, db) {
    registerSettingsRoutes(router, db);
  },
};
