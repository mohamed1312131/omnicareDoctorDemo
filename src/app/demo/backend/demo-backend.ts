import { DemoDb, resetDemoChanges } from './core/db';
import { DemoRouter } from './core/http';
import { Rng } from './core/rng';
import { DEMO_MODULES } from './handlers/modules';
import { seedWorld } from './seed/world';

export interface DemoBackend {
  readonly db: DemoDb;
  readonly router: DemoRouter;
  readonly unhandled: string[];
}

/** Same patients every day; dates are always relative to « now ». */
const SEED = 'omnicare-doctor-demo:v1';

// Read at load time: the router drops the query string when it redirects to the dashboard.
if (new URLSearchParams(globalThis.location?.search ?? '').has('reset')) resetDemoChanges();

let instance: DemoBackend | null = null;

/** Builds the fake backend on first use: seed for today, saved changes, then the routes. */
export function demoBackend(): DemoBackend {
  if (instance !== null) return instance;
  const db = new DemoDb();
  seedWorld(db, new Rng(`${SEED}:world`));
  for (const module of DEMO_MODULES) {
    module.seed?.({ db, rng: new Rng(`${SEED}:${module.name}`) });
  }
  db.finishSeed();
  const router = new DemoRouter();
  for (const module of DEMO_MODULES) module.routes(router, db);
  instance = { db, router, unhandled: [] };
  globalThis.addEventListener?.('pagehide', () => db.flush());
  Reflect.set(globalThis, '__omnicareDemo', instance);
  Reflect.set(globalThis, 'omnicareDemoReset', () => {
    resetDemoChanges();
    globalThis.location.assign('/doctor/command');
  });
  return instance;
}
