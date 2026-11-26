import type { DemoModule } from '../core/module';
import { catalogsModule } from './catalogs.module';
import { consultationModule } from './consultation.module';
import { patientsModule } from './patients.module';
import { schedulingModule } from './scheduling.module';
import { settingsModule } from './settings.module';
import { shellModule } from './shell.module';

/**
 * Every area of the fake backend, one file each. Order matters only for `seed` (a module may read
 * what an earlier one seeded); the shared world (`seed/world.ts`) is seeded before all of them.
 */
export const DEMO_MODULES: readonly DemoModule[] = [
  settingsModule,
  catalogsModule,
  patientsModule,
  schedulingModule,
  consultationModule,
  shellModule,
];
