import { Injectable } from '@angular/core';

import { isLabCatalogPayload, normalizePayload, type StoredLabCatalog } from './lab-catalog.models';

const DATABASE = 'omnicare-catalogs';
const STORE = 'nomenclatures';
const VERSION = 1;

/**
 * Device copy of the catalogue (§7.2): IndexedDB, key = kind. Holds only the public catalogue and
 * its ETag, never an order, a search text or a frequent list. Every IndexedDB failure (private
 * window, blocked storage, SSR, tests) falls back to memory for the rest of the session.
 */
@Injectable({ providedIn: 'root' })
export class LabCatalogStorage {
  private readonly memory = new Map<string, StoredLabCatalog>();
  private database: Promise<IDBDatabase | null> | null = null;

  async read(kind: string): Promise<StoredLabCatalog | null> {
    const cached = this.memory.get(kind);
    if (cached) return cached;
    try {
      const database = await this.open();
      if (database === null) return null;
      const value = await request<unknown>(database.transaction(STORE, 'readonly').objectStore(STORE).get(kind));
      const stored = asStored(value);
      if (stored !== null) this.memory.set(kind, stored);
      return stored;
    } catch {
      return null;
    }
  }

  async write(kind: string, value: StoredLabCatalog): Promise<void> {
    this.memory.set(kind, value);
    try {
      const database = await this.open();
      if (database === null) return;
      await request(database.transaction(STORE, 'readwrite').objectStore(STORE).put(value, kind));
    } catch {
      // Memory copy only: the next session downloads the list again.
    }
  }

  private open(): Promise<IDBDatabase | null> {
    if (this.database === null) {
      this.database = new Promise<IDBDatabase | null>((resolve) => {
        try {
          const factory = globalThis.indexedDB;
          if (!factory) {
            resolve(null);
            return;
          }
          const opening = factory.open(DATABASE, VERSION);
          opening.onupgradeneeded = () => {
            if (!opening.result.objectStoreNames.contains(STORE)) opening.result.createObjectStore(STORE);
          };
          opening.onsuccess = () => resolve(opening.result);
          opening.onerror = () => resolve(null);
          opening.onblocked = () => resolve(null);
        } catch {
          resolve(null);
        }
      });
    }
    return this.database;
  }
}

function request<T>(value: IDBRequest): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    value.onsuccess = () => resolve(value.result as T);
    value.onerror = () => reject(value.error);
  });
}

function asStored(value: unknown): StoredLabCatalog | null {
  if (typeof value !== 'object' || value === null) return null;
  const candidate = value as Record<string, unknown>;
  const etag = candidate['etag'];
  if (etag !== null && typeof etag !== 'string') return null;
  if (!isLabCatalogPayload(candidate['payload'])) return null;
  return { etag, payload: normalizePayload(candidate['payload']) };
}
