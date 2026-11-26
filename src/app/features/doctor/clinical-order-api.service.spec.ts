import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { firstValueFrom } from 'rxjs';
import { afterEach, describe, expect, it } from 'vitest';

import { ClinicalOrderApiService } from './clinical-order-api.service';
import type { ClinicalOrder } from './clinical-order.models';

const BASE = '/api/v1/doctor/consultations/c-1/clinical-orders';

function lab(definition: ClinicalOrder['definition']): ClinicalOrder {
  return { clinicalOrderId: 'o-1', consultationId: 'c-1', category: 'LAB', status: 'DRAFT', clinicalOrderVersion: 4, schemaVersion: 2, definition };
}

describe('ClinicalOrderApiService (G-6 v2 LAB)', () => {
  afterEach(() => TestBed.resetTestingModule());

  function setup(): { api: ClinicalOrderApiService; http: HttpTestingController } {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    return { api: TestBed.inject(ClinicalOrderApiService), http: TestBed.inject(HttpTestingController) };
  }

  it('finalize sends the saved v2 copy back as {releaseId, code} | {freeText}, with its Idempotency-Key', async () => {
    const { api, http } = setup();
    const order = lab({
      requestedExamination: null, requestedStudy: null, targetSpecialty: null, schemaVersion: 2, urgent: false, clinicalInfo: null,
      items: [
        { position: 2, freeText: 'Dosage du zinc' },
        { position: 1, releaseId: 'release-1', releaseLabel: 'JORT 94-2025', code: 'BEB000070', labelFr: 'Hémogramme (NFS)', family: 'Hématologie', chapter: null, keyLetter: 'B', coefficient: '60' },
      ],
    });
    const done = firstValueFrom(api.finalize('c-1', order, 'consultation-order:k1'));
    const request = http.expectOne(`${BASE}/o-1/finalize`);
    expect(request.request.headers.get('Idempotency-Key')).toBe('consultation-order:k1');
    expect(request.request.body).toEqual({
      expectedClinicalOrderVersion: 4,
      category: 'LAB',
      definition: { schemaVersion: 2, items: [{ releaseId: 'release-1', code: 'BEB000070' }, { freeText: 'Dosage du zinc' }], urgent: false },
    });
    request.flush({ ...order, status: 'FINALIZED' });
    await done;
    http.verify();
  });

  it('finalize of a v1 order is unchanged', async () => {
    const { api, http } = setup();
    const definition = { requestedExamination: 'NFS', requestedStudy: null, targetSpecialty: null };
    const done = firstValueFrom(api.finalize('c-1', { ...lab(definition), schemaVersion: 1 }, 'k2'));
    const request = http.expectOne(`${BASE}/o-1/finalize`);
    expect(request.request.body).toEqual({ expectedClinicalOrderVersion: 4, category: 'LAB', definition });
    request.flush({ ...lab(definition), status: 'FINALIZED' });
    await done;
  });
});
