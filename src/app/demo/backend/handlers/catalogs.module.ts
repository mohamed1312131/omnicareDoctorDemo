import { DemoReply, notFound } from '../core/http';
import type { DemoModule } from '../core/module';
import {
  LAB_ETAG,
  MEDICATION_ETAG,
  labCatalog,
  labFrequent,
  medicationCatalog,
  medicationFrequent,
} from './catalog-store';

/** Fake backend area « catalogs »: public reference lists (ETag / 304) and the doctor's frequent lists. */
export const catalogsModule: DemoModule = {
  name: 'catalogs',
  routes(router) {
    router.get('/catalogs/medications/current', async (request) => {
      if (matches(request.headers.get('If-None-Match'), MEDICATION_ETAG)) {
        return new DemoReply(304, null, { ETag: MEDICATION_ETAG });
      }
      return new DemoReply(200, await medicationCatalog(), { ETag: MEDICATION_ETAG });
    });
    router.get('/catalogs/medications/my-frequent', () => medicationFrequent());

    router.get('/catalogs/nomenclatures/:kind/current', async (request) => {
      if (request.params['kind'] !== 'BIOLOGY') throw notFound('Aucune nomenclature publiée.');
      if (matches(request.headers.get('If-None-Match'), LAB_ETAG)) {
        return new DemoReply(304, null, { ETag: LAB_ETAG });
      }
      return new DemoReply(200, await labCatalog(), { ETag: LAB_ETAG });
    });
    router.get('/catalogs/nomenclatures/:kind/my-frequent', async (request) => {
      if (request.params['kind'] !== 'BIOLOGY') return { kind: request.params['kind'], items: [] };
      return labFrequent();
    });
  },
};

function matches(header: string | null, etag: string): boolean {
  if (header === null) return false;
  return header.split(',').some((part) => part.trim().replace(/^W\//, '') === etag);
}
