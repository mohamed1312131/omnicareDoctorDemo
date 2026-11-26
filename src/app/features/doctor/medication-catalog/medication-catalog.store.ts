import { Injectable, computed, inject, signal } from '@angular/core';
import { firstValueFrom } from 'rxjs';

import { MedicationCatalogApiService } from './medication-catalog-api.service';
import { MedicationCatalogStorage } from './medication-catalog-storage';
import {
  isMedicationCatalogPayload,
  normalizeMedicationPayload,
  type MedicationCatalogPayload,
  type RxTemplateJson,
  type RxTemplateRequest,
  type SigJson,
} from './medication-catalog.models';
import { buildMedicationIndex, searchMedications, type MedicationEntry } from './medication-search';

export type MedicationCatalogStatus = 'idle' | 'loading' | 'ready' | 'unavailable';

/** Usual posologies shown per product (§22.1: top 3). */
export const USUAL_SIG_LIMIT = 3;

/**
 * G-10 — the medication list on this device (§22.1): the last release (IndexedDB + ETag) and its
 * search index; the doctor's « Mes médicaments fréquents » with their usual posologies and
 * « Mes ordonnances types » (memory only, once per consultation). Revalidated when a consultation
 * opens and after a 409 `CATALOG_CHANGED`.
 */
@Injectable({ providedIn: 'root' })
export class MedicationCatalogStore {
  private readonly api = inject(MedicationCatalogApiService);
  private readonly storage = inject(MedicationCatalogStorage);

  readonly payload = signal<MedicationCatalogPayload | null>(null);
  readonly status = signal<MedicationCatalogStatus>('idle');
  /** Product ids, most used first, with their usual posologies (server order). */
  readonly frequent = signal<readonly { readonly productId: number; readonly sigs: readonly SigJson[] }[]>([]);
  readonly templates = signal<readonly RxTemplateJson[]>([]);

  readonly index = computed(() => {
    const payload = this.payload();
    return payload === null ? null : buildMedicationIndex(payload);
  });
  readonly releaseId = computed(() => this.payload()?.releaseId ?? null);
  readonly frequentIds = computed(() => new Set(this.frequent().map((item) => item.productId)));

  /** Frequent products still in the current list, in the server's order. */
  readonly frequentEntries = computed<readonly MedicationEntry[]>(() => {
    const index = this.index();
    if (index === null) return [];
    return this.frequent()
      .map((item) => index.byId.get(`P:${item.productId}`))
      .filter((entry): entry is MedicationEntry => entry !== undefined);
  });

  private etag: string | null = null;
  private storageRead = false;
  private revalidation: Promise<void> | null = null;
  private personalConsultation: string | null = null;

  /** Reads the device copy, then asks the server (`If-None-Match`). Concurrent calls share one request. */
  revalidate(): Promise<void> {
    this.revalidation ??= this.doRevalidate().finally(() => {
      this.revalidation = null;
    });
    return this.revalidation;
  }

  /** « Mes médicaments fréquents » and « Mes ordonnances types »: once per consultation. A failure leaves them empty. */
  async loadPersonal(consultationId: string): Promise<void> {
    if (this.personalConsultation === consultationId) return;
    this.personalConsultation = consultationId;
    const [frequent, templates] = await Promise.allSettled([
      firstValueFrom(this.api.myFrequent()),
      firstValueFrom(this.api.templates()),
    ]);
    if (this.personalConsultation !== consultationId) return;
    this.frequent.set(frequent.status === 'fulfilled' && Array.isArray(frequent.value?.items)
      ? frequent.value.items
        .filter((item) => typeof item?.productId === 'number')
        .map((item) => ({
          productId: item.productId,
          sigs: (Array.isArray(item.sigs) ? item.sigs as readonly { readonly sig?: unknown }[] : [])
            .map((value) => value?.sig)
            .filter((sig): sig is SigJson => typeof sig === 'object' && sig !== null)
            .slice(0, USUAL_SIG_LIMIT),
        }))
      : []);
    this.templates.set(templates.status === 'fulfilled' && Array.isArray(templates.value?.items) ? templates.value.items : []);
  }

  search(query: string): MedicationEntry[] {
    const index = this.index();
    return index === null ? [] : searchMedications(index, query, this.frequentIds());
  }

  entry(id: string): MedicationEntry | undefined {
    return this.index()?.byId.get(id);
  }

  /** The doctor's usual posologies for a product (none for a DCI line or free text). */
  usualSigs(entry: Pick<MedicationEntry, 'kind' | 'code'> | null): readonly SigJson[] {
    if (entry === null || entry.kind !== 'product') return [];
    return this.frequent().find((item) => String(item.productId) === entry.code)?.sigs ?? [];
  }

  /** « Enregistrer comme ordonnance type »: saved on the server, then listed with the others. */
  async createTemplate(request: RxTemplateRequest): Promise<RxTemplateJson> {
    const created = await firstValueFrom(this.api.createTemplate(request));
    this.templates.update((list) => [...list.filter((item) => item.id !== created.id), created]);
    return created;
  }

  private async doRevalidate(): Promise<void> {
    if (this.payload() === null) this.status.set('loading');
    if (!this.storageRead) {
      this.storageRead = true;
      const stored = await this.storage.read();
      if (stored !== null && this.payload() === null) {
        this.payload.set(stored.payload);
        this.etag = stored.etag;
        this.status.set('ready');
      }
    }
    try {
      const download = await firstValueFrom(this.api.current(this.payload() === null ? null : this.etag));
      if (download.modified) {
        if (!isMedicationCatalogPayload(download.payload)) throw new Error('catalog payload');
        const payload = normalizeMedicationPayload(download.payload);
        this.payload.set(payload);
        this.etag = download.etag;
        void this.storage.write({ etag: download.etag, payload });
      }
      this.status.set(this.payload() === null ? 'unavailable' : 'ready');
    } catch {
      // Offline or no published list: the cached release keeps working; the server checks on save.
      this.status.set(this.payload() === null ? 'unavailable' : 'ready');
    }
  }
}
