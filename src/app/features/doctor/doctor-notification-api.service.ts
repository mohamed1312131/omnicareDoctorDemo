import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { HttpParams } from '@angular/common/http';
import { Observable } from 'rxjs';

import { RUNTIME_CONFIG } from '../../core/config/runtime-config';
import { NotificationListResponseDto, UnreadCountResponseDto } from './appointment-api.models';

@Injectable({ providedIn: 'root' })
export class DoctorNotificationApiService {
  private readonly http = inject(HttpClient);
  private readonly config = inject(RUNTIME_CONFIG);
  private readonly notificationsUrl = `${this.config.apiBaseUrl}/notifications`;

  list(
    page = 0,
    pageSize = 20,
    category?: string,
    unreadOnly = false,
  ): Observable<NotificationListResponseDto> {
    let params = new HttpParams()
      .set('page', page)
      .set('pageSize', pageSize)
      .set('unreadOnly', unreadOnly);
    if (category) params = params.set('category', category);
    return this.http.get<NotificationListResponseDto>(this.notificationsUrl, { params });
  }

  unreadCount(): Observable<UnreadCountResponseDto> {
    return this.http.get<UnreadCountResponseDto>(`${this.notificationsUrl}/unread-count`);
  }

  markRead(id: string): Observable<void> {
    return this.http.post<void>(`${this.notificationsUrl}/${encodeURIComponent(id)}/read`, null);
  }

  /**
   * G-9 B2d: marks read only what was created at or before `upTo` (the `createdAt` of the newest
   * notification shown, sent back unchanged), so a notification that arrives meanwhile stays unread.
   */
  markAllRead(upTo: string): Observable<{ readonly updated: number }> {
    return this.http.post<{ readonly updated: number }>(`${this.notificationsUrl}/read-all`, {
      upTo,
    });
  }
}
