import type { DemoModule } from '../core/module';
import { registerClinicalRoutes } from './consultation/clinical';
import { registerLifecycleRoutes } from './consultation/lifecycle';
import { registerTemplateRoutes } from './consultation/templates';

/** Fake backend area « consultation »: /doctor/consultations/** and /doctor/rx-templates/**. */
export const consultationModule: DemoModule = {
  name: 'consultation',
  routes(router, db) {
    registerLifecycleRoutes(router, db);
    registerClinicalRoutes(router, db);
    registerTemplateRoutes(router, db);
  },
};
