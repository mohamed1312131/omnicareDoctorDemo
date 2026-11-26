import { HttpClient, HttpHeaders } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { RUNTIME_CONFIG } from '../../core/config/runtime-config';
import {
  requestDefinition,
  type ClinicalOrder,
  type ClinicalOrderCategory,
  type ClinicalOrderListResponse,
  type ClinicalOrderRequestDefinition,
} from './clinical-order.models';

@Injectable({ providedIn: 'root' })
export class ClinicalOrderApiService {
  private readonly http = inject(HttpClient);
  private readonly config = inject(RUNTIME_CONFIG);

  list(consultationId: string): Observable<ClinicalOrderListResponse> {
    return this.http.get<ClinicalOrderListResponse>(this.base(consultationId));
  }
  create(consultationId: string, category: ClinicalOrderCategory, definition: ClinicalOrderRequestDefinition, key: string): Observable<ClinicalOrder> {
    return this.http.post<ClinicalOrder>(this.base(consultationId), { category, definition }, { headers: this.headers(key) });
  }
  update(consultationId: string, order: ClinicalOrder, definition: ClinicalOrderRequestDefinition, key: string): Observable<ClinicalOrder> {
    return this.http.put<ClinicalOrder>(`${this.base(consultationId)}/${order.clinicalOrderId}`,
      { expectedClinicalOrderVersion: order.clinicalOrderVersion, category: order.category, definition }, { headers: this.headers(key) });
  }
  /**
   * Sends the saved draft back. A v2 LAB copy carries server-built fields (labels, letters,
   * positions) that Spring refuses from a client, so it is turned back into `{releaseId, code}` /
   * `{freeText}` items (G-6 B4).
   */
  finalize(consultationId: string, order: ClinicalOrder, key: string): Observable<ClinicalOrder> {
    return this.http.post<ClinicalOrder>(`${this.base(consultationId)}/${order.clinicalOrderId}/finalize`,
      { expectedClinicalOrderVersion: order.clinicalOrderVersion, category: order.category, definition: requestDefinition(order) },
      { headers: this.headers(key) });
  }
  /** Discards a DRAFT order (204). A finalized order is refused (409). */
  discard(consultationId: string, orderId: string, expectedClinicalOrderVersion: number, key: string): Observable<void> {
    return this.http.delete<void>(`${this.base(consultationId)}/${encodeURIComponent(orderId)}`,
      { params: { expectedClinicalOrderVersion }, headers: this.headers(key) });
  }
  private base(id: string): string { return `${this.config.apiBaseUrl}/doctor/consultations/${encodeURIComponent(id)}/clinical-orders`; }
  private headers(key: string): HttpHeaders { return new HttpHeaders({ 'Idempotency-Key': key }); }
}
