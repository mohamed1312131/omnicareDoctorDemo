import type { DemoModule } from '../core/module';
import { registerAuthRoutes } from './shell/auth';
import { registerNotificationRoutes, seedNotifications } from './shell/notifications';
import { registerTemplateRoutes, seedTemplates } from './shell/templates';

/**
 * Fake backend area « shell »: `/auth/**`, `/me/access`, `/notifications/**` and
 * `/me/document-templates/**` (sick-leave PDF templates, collection `shell.documentTemplates`).
 */
export const shellModule: DemoModule = {
  name: 'shell',
  seed({ db, rng }) {
    seedNotifications(db, rng);
    seedTemplates(db, rng);
  },
  routes(router, db) {
    registerAuthRoutes(router);
    registerNotificationRoutes(router, db);
    registerTemplateRoutes(router, db);
  },
};
