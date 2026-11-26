import { TestBed } from '@angular/core/testing';
import { of, throwError } from 'rxjs';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { MedicationCatalogApiService } from './medication-catalog-api.service';
import { MedicationCatalogStorage } from './medication-catalog-storage';
import type { MedicationCatalogPayload, StoredMedicationCatalog } from './medication-catalog.models';
import { MedicationCatalogStore } from './medication-catalog.store';

const RELEASE: MedicationCatalogPayload = {
  kind: 'MEDICATION_REGISTRY', releaseId: 'release-1', label: 'Test', effectiveFrom: '2026-12-01',
  products: [{ i: 1001, n: 'DOLIPRANE', d: '1000 mg', f: 'Comprimé', dci: 'Paracétamol', t: 'O' }],
  dci: [{ dci: 'Paracétamol', d: '1 g', f: 'Comprimé' }],
};

function setup(options: { stored?: StoredMedicationCatalog | null; current?: ReturnType<typeof vi.fn> } = {}) {
  const api = {
    current: options.current ?? vi.fn(() => of({ modified: true, etag: 'W/"1"', payload: RELEASE })),
    myFrequent: vi.fn(() => of({ kind: 'MEDICATION_REGISTRY', items: [{ productId: 1001, useCount: 3, sigs: [{ sig: { route: 'ORAL' }, useCount: 3 }] }] })),
    templates: vi.fn(() => of({ items: [{ id: 't1', label: 'Fièvre', version: 0, lines: [] }] })),
    createTemplate: vi.fn(),
  };
  const storage = { read: vi.fn(async () => options.stored ?? null), write: vi.fn(async () => undefined) };
  TestBed.configureTestingModule({
    providers: [
      { provide: MedicationCatalogApiService, useValue: api },
      { provide: MedicationCatalogStorage, useValue: storage },
    ],
  });
  return { api, storage, store: TestBed.inject(MedicationCatalogStore) };
}

afterEach(() => TestBed.resetTestingModule());

describe('MedicationCatalogStore (G-10 §22.1)', () => {
  it('downloads the list, keeps it on the device with its ETag, and asks with If-None-Match next time', async () => {
    const { api, storage, store } = setup();
    await store.revalidate();
    expect(api.current).toHaveBeenCalledWith(null);
    expect(store.status()).toBe('ready');
    expect(store.releaseId()).toBe('release-1');
    expect(storage.write).toHaveBeenCalledWith({ etag: 'W/"1"', payload: expect.objectContaining({ releaseId: 'release-1' }) });
    api.current.mockReturnValue(of({ modified: false }));
    await store.revalidate();
    expect(api.current).toHaveBeenLastCalledWith('W/"1"');
    expect(store.releaseId()).toBe('release-1');
    expect(storage.write).toHaveBeenCalledTimes(1);
  });

  it('works offline from the device copy; without a copy the list is « unavailable »', async () => {
    const offline = vi.fn(() => throwError(() => new Error('offline')));
    const cached = setup({ stored: { etag: 'W/"0"', payload: RELEASE }, current: offline });
    await cached.store.revalidate();
    expect(cached.api.current).toHaveBeenCalledWith('W/"0"');
    expect(cached.store.status()).toBe('ready');
    expect(cached.store.search('doli').map((entry) => entry.id)).toEqual(['P:1001']);
    TestBed.resetTestingModule();
    const empty = setup({ current: vi.fn(() => throwError(() => new Error('offline'))) });
    await empty.store.revalidate();
    expect(empty.store.status()).toBe('unavailable');
    expect(empty.store.search('doli')).toEqual([]);
  });

  it('ignores a malformed download', async () => {
    const { store } = setup({ current: vi.fn(() => of({ modified: true, etag: 'x', payload: { releaseId: 1 } })) });
    await store.revalidate();
    expect(store.payload()).toBeNull();
    expect(store.status()).toBe('unavailable');
  });

  it('loads my-frequent and the templates once per consultation (memory only)', async () => {
    const { api, storage, store } = setup();
    await store.revalidate();
    await store.loadPersonal('consultation-1');
    await store.loadPersonal('consultation-1');
    expect(api.myFrequent).toHaveBeenCalledTimes(1);
    expect(api.templates).toHaveBeenCalledTimes(1);
    expect(store.frequentEntries().map((entry) => entry.id)).toEqual(['P:1001']);
    expect(store.usualSigs({ kind: 'product', code: '1001' })).toEqual([{ route: 'ORAL' }]);
    expect(store.usualSigs({ kind: 'dci', code: 'paracetamol|1 g|comprime' })).toEqual([]);
    expect(store.templates().map((template) => template.label)).toEqual(['Fièvre']);
    await store.loadPersonal('consultation-2');
    expect(api.myFrequent).toHaveBeenCalledTimes(2);
    // Only the public list is ever written to the device.
    for (const call of storage.write.mock.calls) expect(JSON.stringify(call)).not.toMatch(/Fièvre|useCount|sigs/);
  });

  it('a failed personal request leaves the lists empty', async () => {
    const { api, store } = setup();
    api.myFrequent.mockReturnValue(throwError(() => new Error('500')));
    api.templates.mockReturnValue(throwError(() => new Error('500')));
    await store.loadPersonal('consultation-1');
    expect(store.frequent()).toEqual([]);
    expect(store.templates()).toEqual([]);
  });
});
