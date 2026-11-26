import { Injectable } from '@angular/core';

import {
  MEDICATION_CATALOG_KIND,
  isMedicationCatalogPayload,
  normalizeMedicationPayload,
  type StoredMedicationCatalog,
} from './medication-catalog.models';

/** Own database (the lab one is at version 1 with a single store; adding a store would need an upgrade there). */
const DATABASE = 'omnicare-medication-catalog';
const STORE = 'releases';
const VERSION = 1;

/**
 * Device copy of the medication list (§22.1, same rules as §7.2): IndexedDB, one key. Holds only the
 * public list and its ETag — never a prescription, a search text, a frequent list or a template.
 * Every IndexedDB failure (private window, blocked storage, tests) falls back to memory.
 */
@Injectable({ providedIn: 'root' })
export class MedicationCatalogStorage {
  private memory: StoredMedicationCatalog | null = null;
  private database: Promise<IDBDatabase | null> | null = null;

  async read(): Promise<StoredMedicationCatalog | null> {
    if (this.memory !== null) return this.memory;
    try {
      const database = await this.open();
      if (database === null) return null;
      const value = await request<unknown>(database.transaction(STORE, 'readonly').objectStore(STORE).get(MEDICATION_CATALOG_KIND));
      const stored = asStored(value);
      if (stored !== null) this.memory = stored;
      return stored;
    } catch {
      return null;
    }
  }

  async write(value: StoredMedicationCatalog): Promise<void> {
    this.memory = value;
    try {
      const database = await this.open();
      if (database === null) return;
      await request(database.transaction(STORE, 'readwrite').objectStore(STORE).put(value, MEDICATION_CATALOG_KIND));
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

function asStored(value: unknown): StoredMedicationCatalog | null {
  if (typeof value !== 'object' || value === null) return null;
  const candidate = value as Record<string, unknown>;
  const etag = candidate['etag'];
  if (etag !== null && typeof etag !== 'string') return null;
  if (!isMedicationCatalogPayload(candidate['payload'])) return null;
  return { etag, payload: normalizeMedicationPayload(candidate['payload']) };
}
