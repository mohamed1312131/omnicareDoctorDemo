import { HttpErrorResponse, provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { ReplaySubject, firstValueFrom, of, throwError } from 'rxjs';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { LabCatalogApiService, type CatalogDownload } from './lab-catalog-api.service';
import { LabCatalogStorage } from './lab-catalog-storage';
import { LabCatalogStore } from './lab-catalog.store';
import type { LabCatalogPayload, StoredLabCatalog } from './lab-catalog.models';

const RELEASE_1: LabCatalogPayload = {
  kind: 'BIOLOGY', releaseId: 'release-1', label: 'JORT 94-2025', effectiveFrom: '2025-10-22',
  acts: [
    { c: 'BEB000070', l: 'Hémogramme (NFS)', f: 'Hématologie', k: 'B', p: 60 },
    { c: 'BHB000310', l: 'TSH (thyréostimuline)', f: 'Hormonologie', k: 'B', p: 80 },
  ],
  aliases: [],
  panels: [],
};

describe('LabCatalogApiService', () => {
  afterEach(() => TestBed.resetTestingModule());

  function setup(): { api: LabCatalogApiService; http: HttpTestingController } {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    return { api: TestBed.inject(LabCatalogApiService), http: TestBed.inject(HttpTestingController) };
  }

  it('asks for the current list with If-None-Match and reads the ETag; no query string', async () => {
    const { api, http } = setup();
    const first = firstValueFrom(api.current('BIOLOGY', null));
    const request = http.expectOne('/api/v1/catalogs/nomenclatures/BIOLOGY/current');
    expect(request.request.headers.has('If-None-Match')).toBe(false);
    expect(request.request.urlWithParams).toBe('/api/v1/catalogs/nomenclatures/BIOLOGY/current');
    request.flush(RELEASE_1, { headers: { ETag: 'W/"abc"' } });
    expect(await first).toEqual({ modified: true, etag: 'W/"abc"', payload: RELEASE_1 });

    const second = firstValueFrom(api.current('BIOLOGY', 'W/"abc"'));
    const conditional = http.expectOne('/api/v1/catalogs/nomenclatures/BIOLOGY/current');
    expect(conditional.request.headers.get('If-None-Match')).toBe('W/"abc"');
    conditional.flush(null, { status: 304, statusText: 'Not Modified' });
    expect(await second).toEqual({ modified: false });
    http.verify();
  });

  it('reads « Mes analyses fréquentes »', async () => {
    const { api, http } = setup();
    const result = firstValueFrom(api.myFrequent('BIOLOGY'));
    http.expectOne('/api/v1/catalogs/nomenclatures/BIOLOGY/my-frequent').flush({ kind: 'BIOLOGY', items: [{ code: 'BEB000070', useCount: 3 }] });
    expect((await result).items[0].code).toBe('BEB000070');
  });
});

describe('LabCatalogStore', () => {
  afterEach(() => {
    TestBed.resetTestingModule();
    vi.unstubAllGlobals();
  });

  function setup(options: { stored?: StoredLabCatalog | null; current?: () => ReturnType<LabCatalogApiService['current']> } = {}) {
    const api = {
      current: vi.fn(options.current ?? ((): ReturnType<LabCatalogApiService['current']> =>
        of<CatalogDownload>({ modified: true, etag: 'W/"e1"', payload: RELEASE_1 }))),
      myFrequent: vi.fn(() => of({ kind: 'BIOLOGY', items: [{ code: 'BHB000310', useCount: 4 }, { code: 'GONE00001', useCount: 1 }] })),
    };
    const storage = {
      read: vi.fn(async () => options.stored ?? null),
      write: vi.fn(async () => undefined),
    };
    TestBed.configureTestingModule({
      providers: [{ provide: LabCatalogApiService, useValue: api }, { provide: LabCatalogStorage, useValue: storage }],
    });
    return { store: TestBed.inject(LabCatalogStore), api, storage };
  }

  it('downloads the list once, stores it with its ETag, then revalidates with If-None-Match', async () => {
    const { store, api, storage } = setup();
    await store.revalidate();
    expect(api.current).toHaveBeenCalledWith('BIOLOGY', null);
    expect(store.status()).toBe('ready');
    expect(store.releaseId()).toBe('release-1');
    expect(storage.write).toHaveBeenCalledWith('BIOLOGY', { etag: 'W/"e1"', payload: RELEASE_1 });
    expect(store.search('nfs').map((hit) => hit.code)).toEqual(['BEB000070']);

    api.current.mockReturnValue(of<CatalogDownload>({ modified: false }));
    await store.revalidate();
    expect(api.current).toHaveBeenLastCalledWith('BIOLOGY', 'W/"e1"');
    expect(store.releaseId()).toBe('release-1');
    expect(storage.write).toHaveBeenCalledTimes(1);
  });

  it('works offline from the device copy', async () => {
    const { store, api } = setup({
      stored: { etag: 'W/"old"', payload: RELEASE_1 },
      current: () => throwError(() => new HttpErrorResponse({ status: 0 })),
    });
    await store.revalidate();
    expect(api.current).toHaveBeenCalledWith('BIOLOGY', 'W/"old"');
    expect(store.status()).toBe('ready');
    expect(store.search('tsh').map((hit) => hit.code)).toEqual(['BHB000310']);
  });

  it('is « unavailable » with no copy and no answer, and search returns nothing', async () => {
    const { store } = setup({ current: () => throwError(() => new HttpErrorResponse({ status: 404 })) });
    await store.revalidate();
    expect(store.status()).toBe('unavailable');
    expect(store.search('nfs')).toEqual([]);
  });

  it('shares one request between concurrent revalidations', async () => {
    const answer = new ReplaySubject<CatalogDownload>(1);
    const { store, api } = setup({ current: () => answer });
    const first = store.revalidate();
    const second = store.revalidate();
    answer.next({ modified: true, etag: null, payload: RELEASE_1 });
    answer.complete();
    await Promise.all([first, second]);
    expect(api.current).toHaveBeenCalledTimes(1);
  });

  it('refuses a malformed download and keeps the previous list', async () => {
    const { store, api } = setup();
    await store.revalidate();
    api.current.mockReturnValue(of<CatalogDownload>({ modified: true, etag: 'W/"x"', payload: { acts: 'no' } }));
    await store.revalidate();
    expect(store.releaseId()).toBe('release-1');
  });

  it('loads « Mes analyses fréquentes » once per consultation and keeps only codes of the list', async () => {
    const { store, api } = setup();
    await store.revalidate();
    await store.loadFrequent('consultation-1');
    await store.loadFrequent('consultation-1');
    expect(api.myFrequent).toHaveBeenCalledTimes(1);
    expect(store.frequentActs().map((hit) => hit.code)).toEqual(['BHB000310']);
    await store.loadFrequent('consultation-2');
    expect(api.myFrequent).toHaveBeenCalledTimes(2);
  });
});

describe('LabCatalogStorage', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('falls back to memory when IndexedDB is missing or throws', async () => {
    vi.stubGlobal('indexedDB', { open: () => { throw new Error('blocked'); } });
    const storage = new LabCatalogStorage();
    expect(await storage.read('BIOLOGY')).toBeNull();
    await storage.write('BIOLOGY', { etag: 'W/"m"', payload: RELEASE_1 });
    expect((await storage.read('BIOLOGY'))?.payload.releaseId).toBe('release-1');
  });
});
