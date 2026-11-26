import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable, map } from 'rxjs';

import { RUNTIME_CONFIG } from '../../../core/config/runtime-config';
import {
  DoctorStaffItem,
  SecretaryInvitationRequest,
  SecretaryLocationsRequest,
  SecretaryMe,
  SecretaryPatientHit,
  SecretaryPermissionsRequest,
} from './secretary-api.models';

/**
 * Doctor-side management of delegated secretaries (`/api/v1/me/secretaries`, DOCTOR only). The doctor comes
 * from the session; no doctor identifier is ever sent. Commands answer with the updated item or nothing: the
 * pages always re-read the item instead of patching local state.
 */
@Injectable({ providedIn: 'root' })
export class SecretaryApiService {
  private readonly http = inject(HttpClient);
  private readonly baseUrl = `${inject(RUNTIME_CONFIG).apiBaseUrl}/me/secretaries`;

  list(): Observable<readonly DoctorStaffItem[]> {
    return this.http.get<readonly DoctorStaffItem[]>(this.baseUrl);
  }

  detail(membershipId: string): Observable<DoctorStaffItem> {
    return this.http.get<DoctorStaffItem>(`${this.baseUrl}/${encodeURIComponent(membershipId)}`);
  }

  invite(request: SecretaryInvitationRequest): Observable<DoctorStaffItem> {
    return this.http.post<DoctorStaffItem>(`${this.baseUrl}/invitations`, request);
  }

  replacePermissions(membershipId: string, request: SecretaryPermissionsRequest): Observable<void> {
    return this.http.patch<unknown>(`${this.baseUrl}/${encodeURIComponent(membershipId)}/permissions`, request).pipe(map(() => undefined));
  }

  replaceLocations(membershipId: string, request: SecretaryLocationsRequest): Observable<void> {
    return this.http.patch<unknown>(`${this.baseUrl}/${encodeURIComponent(membershipId)}/practice-locations`, request).pipe(map(() => undefined));
  }

  resendInvitation(membershipId: string): Observable<void> {
    return this.command(membershipId, 'invitation/resend');
  }

  suspend(membershipId: string): Observable<void> {
    return this.command(membershipId, 'suspension');
  }

  reactivate(membershipId: string): Observable<void> {
    return this.command(membershipId, 'reactivation');
  }

  end(membershipId: string): Observable<void> {
    return this.command(membershipId, 'end');
  }

  private command(membershipId: string, path: string): Observable<void> {
    return this.http.post<unknown>(`${this.baseUrl}/${encodeURIComponent(membershipId)}/${path}`, {}).pipe(map(() => undefined));
  }
}

/** Secretary-side reads: her own context and her doctor's patients (`/api/v1/secretary/*`). */
@Injectable({ providedIn: 'root' })
export class SecretaryMeApiService {
  private readonly http = inject(HttpClient);
  private readonly baseUrl = `${inject(RUNTIME_CONFIG).apiBaseUrl}/secretary`;

  me(): Observable<SecretaryMe> {
    return this.http.get<SecretaryMe>(`${this.baseUrl}/me`);
  }

  /** At least 2 characters; the server answers at most 10 hits of her doctor's patients. */
  searchPatients(query: string): Observable<readonly SecretaryPatientHit[]> {
    return this.http.get<readonly SecretaryPatientHit[]>(`${this.baseUrl}/patients`, { params: new HttpParams().set('query', query.trim()) });
  }
}
