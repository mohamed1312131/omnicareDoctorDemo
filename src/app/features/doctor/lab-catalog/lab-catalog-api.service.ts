import { HttpClient, HttpErrorResponse, HttpHeaders } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable, catchError, map, of, throwError } from 'rxjs';

import { RUNTIME_CONFIG } from '../../../core/config/runtime-config';
import type { LabCatalogPayload, MyFrequentResponse } from './lab-catalog.models';

export type CatalogDownload =
  | { readonly modified: true; readonly etag: string | null; readonly payload: unknown }
  | { readonly modified: false };

/**
 * §7.1 endpoints. No query string, no search text: the URL carries only the kind. The catalogue
 * is public reference data; `my-frequent` is the caller's own counters (no patient).
 */
@Injectable({ providedIn: 'root' })
export class LabCatalogApiService {
  private readonly http = inject(HttpClient);
  private readonly config = inject(RUNTIME_CONFIG);

  /** `If-None-Match` when a copy exists; 304 → `{ modified: false }`. */
  current(kind: string, etag: string | null): Observable<CatalogDownload> {
    const headers = etag ? new HttpHeaders({ 'If-None-Match': etag }) : undefined;
    return this.http.get<LabCatalogPayload>(`${this.base(kind)}/current`, { headers, observe: 'response' }).pipe(
      map((response): CatalogDownload => response.status === 304
        ? { modified: false }
        : { modified: true, etag: response.headers.get('ETag'), payload: response.body }),
      catchError((error: unknown) => error instanceof HttpErrorResponse && error.status === 304
        ? of<CatalogDownload>({ modified: false })
        : throwError(() => error)),
    );
  }

  myFrequent(kind: string): Observable<MyFrequentResponse> {
    return this.http.get<MyFrequentResponse>(`${this.base(kind)}/my-frequent`);
  }

  private base(kind: string): string {
    return `${this.config.apiBaseUrl}/catalogs/nomenclatures/${encodeURIComponent(kind)}`;
  }
}
