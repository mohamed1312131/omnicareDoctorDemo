import type { DemoDb } from './db';
import type { DemoRouter } from './http';
import type { Rng } from './rng';

export interface DemoSeedContext {
  readonly db: DemoDb;
  /** Deterministic generator dedicated to this module (seeded with the day + module name). */
  readonly rng: Rng;
}

/**
 * One area of the fake backend. `seed` runs once per load, after the shared world
 * (`seed/world.ts`), in the order of `DEMO_MODULES`; `routes` registers the HTTP handlers.
 */
export interface DemoModule {
  readonly name: string;
  seed?(context: DemoSeedContext): void;
  routes(router: DemoRouter, db: DemoDb): void;
}
