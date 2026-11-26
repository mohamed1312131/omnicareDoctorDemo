import { HttpClient, HttpHeaders, HttpParams, HttpErrorResponse } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable, map, catchError, of, throwError } from 'rxjs';

import { RUNTIME_CONFIG } from '../../../core/config/runtime-config';
import { WorkspaceCapabilities } from '../workspace-capabilities';
import { isDayFull, isNoSchedule } from './waiting-room-errors';
import type {
  WaitingRoomPatientHit,
  WaitingRoomSettings,
  WaitingRoomTimeline,
  WaitingRoomToday,
  WalkInOutcome,
  WalkInRequest,
  WalkInCreated,
} from './waiting-room.models';

/**
 * What the waiting-room screen needs from the server (CONTRACT v1). Commands answer 204 and the caller
 * refetches `today`. The real implementation is HTTP; a dev-only in-memory mock implements the same
 * class (see `waiting-room-mock.api.ts`).
 */
export abstract class WaitingRoomApi {
  abstract today(practiceLocationId: string | null): Observable<WaitingRoomToday>;
  /** Contract v1.3: the day as a timeline (rows, stats, delay source), computed by the backend. */
  abstract timeline(practiceLocationId: string | null): Observable<WaitingRoomTimeline>;
  abstract checkIn(appointmentId: string, practiceLocationId: string, version: number, key: string): Observable<void>;
  abstract undo(checkInId: string, version: number, key: string): Observable<void>;
  abstract call(checkInId: string, version: number, key: string): Observable<void>;
  abstract uncall(checkInId: string, version: number, key: string): Observable<void>;
  /** Contract v1.2: a « Parti » entry of today comes back; deferred is unchanged. */
  abstract returnToQueue(checkInId: string, version: number, key: string): Observable<void>;
  abstract defer(checkInId: string, version: number, key: string): Observable<void>;
  abstract leave(checkInId: string, version: number, key: string): Observable<void>;
  /** Doctor cancel of an appointment (existing `POST /appointments/{id}/cancel`) with the reason PATIENT_REQUESTED. */
  abstract cancelByPatient(appointmentId: string, version: number, key: string): Observable<void>;
  abstract noShow(appointmentId: string, version: number, key: string): Observable<void>;
  abstract undoNoShow(appointmentId: string, version: number, key: string): Observable<void>;
  abstract searchPatients(query: string): Observable<readonly WaitingRoomPatientHit[]>;
  abstract walkIn(request: WalkInRequest, key: string): Observable<WalkInOutcome>;
  abstract getSettings(): Observable<WaitingRoomSettings>;
  abstract saveSettings(settings: WaitingRoomSettings): Observable<void>;
  /** True only for the dev mock: the screen then starts the consultation inside the mock. */
  readonly isMock: boolean = false;
}

@Injectable({ providedIn: 'root' })
export class WaitingRoomHttpApi extends WaitingRoomApi {
  private readonly http = inject(HttpClient);
  private readonly root = inject(RUNTIME_CONFIG).apiBaseUrl;
  private readonly base = `${this.root}/waiting-room`;
  private readonly capabilities = inject(WorkspaceCapabilities);

  today(practiceLocationId: string | null): Observable<WaitingRoomToday> {
    let params = new HttpParams();
    if (practiceLocationId !== null) params = params.set('practiceLocationId', practiceLocationId);
    return this.http.get<WaitingRoomToday>(`${this.base}/today`, { params });
  }

  timeline(practiceLocationId: string | null): Observable<WaitingRoomTimeline> {
    let params = new HttpParams();
    if (practiceLocationId !== null) params = params.set('practiceLocationId', practiceLocationId);
    return this.http.get<WaitingRoomTimeline>(`${this.base}/timeline`, { params });
  }

  checkIn(appointmentId: string, practiceLocationId: string, version: number, key: string): Observable<void> {
    return this.command(`/appointments/${encodeURIComponent(appointmentId)}/check-in`, { practiceLocationId, version }, key);
  }

  undo(checkInId: string, version: number, key: string): Observable<void> {
    return this.command(`/check-ins/${encodeURIComponent(checkInId)}/undo`, { version }, key);
  }

  call(checkInId: string, version: number, key: string): Observable<void> {
    return this.command(`/check-ins/${encodeURIComponent(checkInId)}/call`, { version }, key);
  }

  uncall(checkInId: string, version: number, key: string): Observable<void> {
    return this.command(`/check-ins/${encodeURIComponent(checkInId)}/uncall`, { version }, key);
  }

  defer(checkInId: string, version: number, key: string): Observable<void> {
    return this.command(`/check-ins/${encodeURIComponent(checkInId)}/defer`, { version }, key);
  }

  returnToQueue(checkInId: string, version: number, key: string): Observable<void> {
    return this.command(`/check-ins/${encodeURIComponent(checkInId)}/return`, { version }, key);
  }

  leave(checkInId: string, version: number, key: string): Observable<void> {
    return this.command(`/check-ins/${encodeURIComponent(checkInId)}/leave`, { version }, key);
  }

  noShow(appointmentId: string, version: number, key: string): Observable<void> {
    return this.command(`/appointments/${encodeURIComponent(appointmentId)}/no-show`, { version }, key);
  }

  undoNoShow(appointmentId: string, version: number, key: string): Observable<void> {
    return this.command(`/appointments/${encodeURIComponent(appointmentId)}/no-show/undo`, { version }, key);
  }

  searchPatients(query: string): Observable<readonly WaitingRoomPatientHit[]> {
    const params = new HttpParams().set('query', query.trim());
    return this.http.get<readonly WaitingRoomPatientHit[]>(`${this.base}/patients`, { params });
  }

  walkIn(request: WalkInRequest, key: string): Observable<WalkInOutcome> {
    return this.http
      .post<WalkInCreated>(`${this.base}/walk-ins`, request, { headers: new HttpHeaders({ 'Idempotency-Key': key }) })
      .pipe(
        map((created): WalkInOutcome => ({ kind: 'CREATED', created })),
        catchError((error: unknown) => {
          if (isDayFull(error)) {
            const body = (error as HttpErrorResponse).error as { readonly extraSlotStart?: unknown } | null;
            if (typeof body?.extraSlotStart === 'string') {
              return of<WalkInOutcome>({ kind: 'DAY_FULL', extraSlotStart: body.extraSlotStart });
            }
            return of<WalkInOutcome>({ kind: 'DAY_CLOSED' });
          }
          if (isNoSchedule(error)) return of<WalkInOutcome>({ kind: 'NO_SCHEDULE' });
          return throwError(() => error);
        }),
      );
  }

  getSettings(): Observable<WaitingRoomSettings> {
    return this.http.get<WaitingRoomSettings>(`${this.base}/settings`);
  }

  saveSettings(settings: WaitingRoomSettings): Observable<void> {
    return this.http.put<void>(`${this.base}/settings`, settings).pipe(map(() => undefined));
  }

  cancelByPatient(appointmentId: string, version: number, key: string): Observable<void> {
    if (this.capabilities.isSecretary()) {
      // Her own cancel route (CANCEL_APPOINTMENT), versioned, reason « demande du patient ».
      return this.http
        .patch<unknown>(`${this.root}/appointments/${encodeURIComponent(appointmentId)}/secretary-cancel`, {
          reason: 'PATIENT_REQUESTED',
          version,
        })
        .pipe(map(() => undefined));
    }
    return this.http
      .post<unknown>(
        `${this.root}/appointments/${encodeURIComponent(appointmentId)}/cancel`,
        { expectedVersion: version, reasonCode: 'PATIENT_REQUESTED' },
        { headers: new HttpHeaders({ 'Idempotency-Key': key }) },
      )
      .pipe(map(() => undefined));
  }

  private command(path: string, body: object, key: string): Observable<void> {
    return this.http
      .post<void>(`${this.base}${path}`, body, { headers: new HttpHeaders({ 'Idempotency-Key': key }) })
      .pipe(map(() => undefined));
  }
}
