import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';

import { RUNTIME_CONFIG } from '../../../core/config/runtime-config';
import {
  FormUnitImportResult,
  MedicationDiff,
  NomenclatureDiff,
  NomenclatureKind,
  NomenclatureRelease,
  PublishNomenclatureInput,
  SameProductInput,
  SameProductResult,
  UploadNomenclatureInput,
} from './nomenclature-api.models';

/**
 * G-6 A5: ADMIN lifecycle of an official nomenclature (§6.1). Every write takes an
 * `Idempotency-Key` minted by the caller with `newIdempotencyKey()` (admin-api.service) and kept
 * across a failed attempt, so a retry replays the first answer instead of acting twice.
 */
@Injectable({ providedIn: 'root' })
export class NomenclatureApiService {
  private readonly http = inject(HttpClient);
  private readonly config = inject(RUNTIME_CONFIG);

  private releases(kind: NomenclatureKind): string {
    return `${this.config.apiBaseUrl}/admin/nomenclatures/${kind}/releases`;
  }

  list(kind: NomenclatureKind): Observable<readonly NomenclatureRelease[]> {
    return this.http.get<readonly NomenclatureRelease[]>(this.releases(kind));
  }

  diff(kind: NomenclatureKind, releaseId: string): Observable<NomenclatureDiff> {
    return this.http.get<NomenclatureDiff>(`${this.releases(kind)}/${releaseId}/diff`);
  }

  /** G-10: the DPM list's diff (« Nouveaux / Retirés / Renommés ? / Formes sans unité »). */
  medicationDiff(releaseId: string): Observable<MedicationDiff> {
    return this.http.get<MedicationDiff>(`${this.releases('MEDICATION_REGISTRY')}/${releaseId}/diff`);
  }

  /** G-10 « Même médicament »: the withdrawn medicine keeps its id under the new name (DRAFT only). */
  sameProduct(releaseId: string, input: SameProductInput, idempotencyKey: string): Observable<SameProductResult> {
    return this.http.post<SameProductResult>(`${this.releases('MEDICATION_REGISTRY')}/${releaseId}/same-product`, input, {
      headers: { 'Idempotency-Key': idempotencyKey },
    });
  }

  /** G-10 C6a « Unités et voies par forme »: `validatedBy` empty → saved but hidden from doctors. */
  uploadFormUnits(file: File, validatedBy: string, idempotencyKey: string): Observable<FormUnitImportResult> {
    const body = new FormData();
    body.append('file', file, file.name);
    if (validatedBy) body.append('validatedBy', validatedBy);
    return this.http.post<FormUnitImportResult>(
      `${this.config.apiBaseUrl}/admin/nomenclatures/MEDICATION_REGISTRY/form-units`,
      body,
      { headers: { 'Idempotency-Key': idempotencyKey } },
    );
  }

  upload(kind: NomenclatureKind, input: UploadNomenclatureInput, idempotencyKey: string): Observable<NomenclatureRelease> {
    const body = new FormData();
    body.append('file', input.file, input.file.name);
    body.append('label', input.label);
    body.append('sourceRef', input.sourceRef);
    return this.http.post<NomenclatureRelease>(this.releases(kind), body, {
      headers: { 'Idempotency-Key': idempotencyKey },
    });
  }

  publish(
    kind: NomenclatureKind,
    releaseId: string,
    input: PublishNomenclatureInput,
    idempotencyKey: string,
  ): Observable<NomenclatureRelease> {
    return this.http.post<NomenclatureRelease>(`${this.releases(kind)}/${releaseId}/publish`, input, {
      headers: { 'Idempotency-Key': idempotencyKey },
    });
  }

  discard(kind: NomenclatureKind, releaseId: string, expectedVersion: number, idempotencyKey: string): Observable<NomenclatureRelease> {
    return this.http.post<NomenclatureRelease>(
      `${this.releases(kind)}/${releaseId}/discard`,
      { expectedVersion },
      { headers: { 'Idempotency-Key': idempotencyKey } },
    );
  }

  retire(
    kind: NomenclatureKind,
    releaseId: string,
    reason: string,
    expectedVersion: number,
    idempotencyKey: string,
  ): Observable<NomenclatureRelease> {
    return this.http.post<NomenclatureRelease>(
      `${this.releases(kind)}/${releaseId}/retire`,
      { reason, expectedVersion },
      { headers: { 'Idempotency-Key': idempotencyKey } },
    );
  }
}
