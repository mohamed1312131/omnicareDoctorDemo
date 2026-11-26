import { notFound } from './http';
import { tunisDay } from './clock';

/** Bump when the seed shape changes: older saved demo changes are then dropped. */
export const DEMO_SEED_VERSION = 1;
const STORAGE_KEY = 'omnicare.doctorDemo.changes';

interface StoredChanges {
  readonly version: number;
  readonly day: string;
  readonly collections: Record<string, Record<string, unknown>>;
  readonly docs: Record<string, unknown>;
}

const DELETED = { __deleted: true } as const;

/**
 * In-memory database of the demo. The seed is regenerated on every load (deterministic for the
 * day); what the doctor changes is kept in `localStorage` (same browser, same day) and replayed
 * over the seed. Files (blobs) live in memory only.
 */
export class DemoDb {
  private readonly collections = new Map<string, Map<string, unknown>>();
  private readonly docs = new Map<string, unknown>();
  private readonly changedEntities = new Map<string, Map<string, unknown>>();
  private readonly changedDocs = new Map<string, unknown>();
  readonly files = new Map<string, Blob>();
  private seeding = true;
  private saveTimer: ReturnType<typeof setTimeout> | null = null;

  /** Ends the seed phase and replays the doctor's saved changes. */
  finishSeed(): void {
    const stored = readStored();
    if (stored !== null) {
      for (const [collection, entities] of Object.entries(stored.collections)) {
        for (const [id, value] of Object.entries(entities)) {
          if (isDeleted(value)) this.bucket(collection).delete(id);
          else this.bucket(collection).set(id, value);
          this.changes(collection).set(id, value);
        }
      }
      for (const [key, value] of Object.entries(stored.docs)) {
        this.docs.set(key, value);
        this.changedDocs.set(key, value);
      }
    }
    this.seeding = false;
  }

  all<T>(collection: string): T[] {
    return [...this.bucket(collection).values()] as T[];
  }

  find<T>(collection: string, id: string | null | undefined): T | undefined {
    if (id === null || id === undefined) return undefined;
    return this.bucket(collection).get(id) as T | undefined;
  }

  require<T>(collection: string, id: string | null | undefined, message?: string): T {
    const found = this.find<T>(collection, id);
    if (found === undefined) throw notFound(message);
    return found;
  }

  put<T extends { readonly id: string }>(collection: string, entity: T): T {
    this.bucket(collection).set(entity.id, entity);
    this.track(collection, entity.id, entity);
    return entity;
  }

  update<T extends { readonly id: string }>(
    collection: string,
    id: string,
    change: Partial<T> | ((current: T) => T),
  ): T {
    const current = this.require<T>(collection, id);
    const next = typeof change === 'function' ? change(current) : { ...current, ...change };
    return this.put(collection, next);
  }

  remove(collection: string, id: string): void {
    this.bucket(collection).delete(id);
    this.track(collection, id, DELETED);
  }

  /** Singleton documents (settings, profile…). */
  doc<T>(key: string, init?: () => T): T {
    if (!this.docs.has(key)) {
      if (init === undefined) throw notFound();
      this.docs.set(key, init());
    }
    return this.docs.get(key) as T;
  }

  setDoc<T>(key: string, value: T): T {
    this.docs.set(key, value);
    if (!this.seeding) {
      this.changedDocs.set(key, value);
      this.saveSoon();
    }
    return value;
  }

  private bucket(collection: string): Map<string, unknown> {
    let bucket = this.collections.get(collection);
    if (bucket === undefined) {
      bucket = new Map();
      this.collections.set(collection, bucket);
    }
    return bucket;
  }

  private changes(collection: string): Map<string, unknown> {
    let bucket = this.changedEntities.get(collection);
    if (bucket === undefined) {
      bucket = new Map();
      this.changedEntities.set(collection, bucket);
    }
    return bucket;
  }

  private track(collection: string, id: string, value: unknown): void {
    if (this.seeding) return;
    this.changes(collection).set(id, value);
    this.saveSoon();
  }

  private saveSoon(): void {
    if (this.saveTimer !== null) return;
    this.saveTimer = setTimeout(() => this.flush(), 300);
  }

  /** Writes pending changes now (also called when the page is hidden or unloaded). */
  flush(): void {
    if (this.saveTimer !== null) {
      clearTimeout(this.saveTimer);
      this.saveTimer = null;
    }
    {
      const stored: StoredChanges = {
        version: DEMO_SEED_VERSION,
        day: tunisDay(),
        collections: Object.fromEntries(
          [...this.changedEntities].map(([name, bucket]) => [name, Object.fromEntries(bucket)]),
        ),
        docs: Object.fromEntries(this.changedDocs),
      };
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(stored));
      } catch {
        // Private window or full storage: the demo keeps working in memory.
      }
    }
  }
}

function isDeleted(value: unknown): boolean {
  return typeof value === 'object' && value !== null && (value as { __deleted?: unknown }).__deleted === true;
}

function readStored(): StoredChanges | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw === null) return null;
    const parsed = JSON.parse(raw) as StoredChanges;
    if (parsed.version !== DEMO_SEED_VERSION || parsed.day !== tunisDay()) {
      localStorage.removeItem(STORAGE_KEY);
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

/** Drops every change made during the demo (used by `?reset` and `omnicareDemoReset()`). */
export function resetDemoChanges(): void {
  try {
    localStorage.removeItem(STORAGE_KEY);
    sessionStorage.clear();
  } catch {
    // ignore
  }
}
