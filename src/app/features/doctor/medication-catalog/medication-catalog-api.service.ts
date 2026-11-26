import { HttpClient, HttpErrorResponse, HttpHeaders } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable, catchError, map, of, throwError } from 'rxjs';

import { RUNTIME_CONFIG } from '../../../core/config/runtime-config';
import type { CatalogDownload } from '../lab-catalog/lab-catalog-api.service';
import type {
  MedicationCatalogPayload,
  MedicationMyFrequentResponse,
  RxTemplateJson,
  RxTemplateListResponse,
  RxTemplateRequest,
} from './medication-catalog.models';

/**
 * §22.1 endpoints. No query string and no search text: the search runs on the device. A template is
 * sent in the body only (its label and lines never appear in a URL).
 */
@Injectable({ providedIn: 'root' })
export class MedicationCatalogApiService {
  private readonly http = inject(HttpClient);
  private readonly config = inject(RUNTIME_CONFIG);

  /** `If-None-Match` when a copy exists; 304 → `{ modified: false }`. */
  current(etag: string | null): Observable<CatalogDownload> {
    const headers = etag ? new HttpHeaders({ 'If-None-Match': etag }) : undefined;
    return this.http.get<MedicationCatalogPayload>(`${this.base()}/current`, { headers, observe: 'response' }).pipe(
      map((response): CatalogDownload => response.status === 304
        ? { modified: false }
        : { modified: true, etag: response.headers.get('ETag'), payload: response.body }),
      catchError((error: unknown) => error instanceof HttpErrorResponse && error.status === 304
        ? of<CatalogDownload>({ modified: false })
        : throwError(() => error)),
    );
  }

  myFrequent(): Observable<MedicationMyFrequentResponse> {
    return this.http.get<MedicationMyFrequentResponse>(`${this.base()}/my-frequent`);
  }

  templates(): Observable<RxTemplateListResponse> {
    return this.http.get<RxTemplateListResponse>(this.templatesUrl());
  }

  createTemplate(request: RxTemplateRequest): Observable<RxTemplateJson> {
    return this.http.post<RxTemplateJson>(this.templatesUrl(), request);
  }

  private base(): string {
    return `${this.config.apiBaseUrl}/catalogs/medications`;
  }

  private templatesUrl(): string {
    return `${this.config.apiBaseUrl}/doctor/rx-templates`;
  }
}
