import { Injectable, computed, inject, signal } from '@angular/core';
import { firstValueFrom } from 'rxjs';

import { LabCatalogApiService } from './lab-catalog-api.service';
import { buildLabSearchIndex, searchLabActs, type IndexedLabAct, type LabSearchHit } from './lab-catalog-search';
import { LabCatalogStorage } from './lab-catalog-storage';
import { LAB_CATALOG_KIND, isLabCatalogPayload, normalizePayload, type LabCatalogPayload } from './lab-catalog.models';

export type LabCatalogStatus = 'idle' | 'loading' | 'ready' | 'unavailable';

/**
 * G-6 — the lab catalogue on this device (§7.2): the last release (IndexedDB + ETag), its search
 * index, and the doctor's « Mes analyses fréquentes » (memory only, once per consultation).
 * Revalidated when a consultation opens and after a 409 `CATALOG_CHANGED`.
 */
@Injectable({ providedIn: 'root' })
export class LabCatalogStore {
  private readonly api = inject(LabCatalogApiService);
  private readonly storage = inject(LabCatalogStorage);
  private readonly kind = LAB_CATALOG_KIND;

  readonly payload = signal<LabCatalogPayload | null>(null);
  readonly status = signal<LabCatalogStatus>('idle');
  readonly frequentCodes = signal<readonly string[]>([]);

  readonly index = computed(() => {
    const payload = this.payload();
    return payload === null ? null : buildLabSearchIndex(payload);
  });
  readonly releaseId = computed(() => this.payload()?.releaseId ?? null);
  readonly frequentSet = computed(() => new Set(this.frequentCodes()));

  private etag: string | null = null;
  private storageRead = false;
  private revalidation: Promise<void> | null = null;
  private frequentConsultation: string | null = null;

  /** Reads the device copy, then asks the server (`If-None-Match`). Concurrent calls share one request. */
  revalidate(): Promise<void> {
    this.revalidation ??= this.doRevalidate().finally(() => {
      this.revalidation = null;
    });
    return this.revalidation;
  }

  /** « Mes analyses fréquentes »: one request per consultation. A failure leaves the list empty. */
  async loadFrequent(consultationId: string): Promise<void> {
    if (this.frequentConsultation === consultationId) return;
    this.frequentConsultation = consultationId;
    try {
      const response = await firstValueFrom(this.api.myFrequent(this.kind));
      if (this.frequentConsultation !== consultationId) return;
      const codes = Array.isArray(response?.items)
        ? response.items.map((item) => item?.code).filter((code): code is string => typeof code === 'string')
        : [];
      this.frequentCodes.set(codes);
    } catch {
      if (this.frequentConsultation === consultationId) this.frequentCodes.set([]);
    }
  }

  search(query: string): LabSearchHit[] {
    const index = this.index();
    return index === null ? [] : searchLabActs(index, query, this.frequentSet());
  }

  act(code: string): IndexedLabAct | undefined {
    return this.index()?.byCode.get(code);
  }

  /** Frequent codes present in the current release, in the server's order. */
  readonly frequentActs = computed<readonly LabSearchHit[]>(() => {
    const index = this.index();
    if (index === null) return [];
    return this.frequentCodes()
      .map((code) => index.byCode.get(code))
      .filter((act): act is IndexedLabAct => act !== undefined)
      .map((act) => ({ code: act.code, label: act.label, shortLabel: act.shortLabel, chapter: act.chapter, family: act.family }));
  });

  private async doRevalidate(): Promise<void> {
    if (this.payload() === null) this.status.set('loading');
    if (!this.storageRead) {
      this.storageRead = true;
      const stored = await this.storage.read(this.kind);
      if (stored !== null && this.payload() === null) {
        this.payload.set(stored.payload);
        this.etag = stored.etag;
        this.status.set('ready');
      }
    }
    try {
      const download = await firstValueFrom(this.api.current(this.kind, this.payload() === null ? null : this.etag));
      if (download.modified) {
        if (!isLabCatalogPayload(download.payload)) throw new Error('catalog payload');
        const payload = normalizePayload(download.payload);
        this.payload.set(payload);
        this.etag = download.etag;
        void this.storage.write(this.kind, { etag: download.etag, payload });
      }
      this.status.set(this.payload() === null ? 'unavailable' : 'ready');
    } catch {
      // Offline or no published list: the cached release keeps working; finalize is checked by the server.
      this.status.set(this.payload() === null ? 'unavailable' : 'ready');
    }
  }
}
