import { Injectable, computed, inject, signal } from '@angular/core';
import { Router } from '@angular/router';

import type { NotificationItemDto } from './appointment-api.models';
import { DoctorNotificationApiService } from './doctor-notification-api.service';
import {
  NOTIFICATION_DESTINATION_UNAVAILABLE,
  compareCreatedAt,
  newestCreatedAt,
  notificationTarget,
} from './doctor-notification-routes';

const PAGE_SIZE = 20;

/**
 * G-9 A1: state and behaviour of the doctor dashboard bell (count, panel, clicks, read-all).
 * Provided by `DoctorShell`; the shell's template and look are unchanged.
 * Texts shown are `titleFr` / `bodyFr` only, rendered by Angular interpolation (plain text).
 */
@Injectable()
export class DoctorNotificationCenter {
  private readonly api = inject(DoctorNotificationApiService);
  private readonly router = inject(Router);

  readonly unread = signal(0);
  readonly items = signal<readonly NotificationItemDto[]>([]);
  readonly panelOpen = signal(false);
  readonly loading = signal(false);
  readonly error = signal<string | null>(null);
  readonly updating = signal(false);
  readonly page = signal(0);
  readonly total = signal(0);
  readonly loadingMore = signal(false);
  /** « Cette destination n’est pas disponible. » after a click that has no page to open. */
  readonly destinationMessage = signal<string | null>(null);

  readonly triggerLabel = computed(() => {
    const unread = this.unread();
    return unread > 0 ? `Notifications, ${unread} non lues` : 'Notifications';
  });

  /** Only the newest unread-count response is applied. */
  private countGeneration = 0;

  /** Server count (it already excludes expired). Called on load, tab visible, read, read-all, close. */
  refreshUnreadCount(): void {
    const generation = ++this.countGeneration;
    this.api.unreadCount().subscribe({
      next: (response) => {
        if (generation === this.countGeneration) this.unread.set(response.unreadCount);
      },
      error: () => {},
    });
  }

  /** The browser tab became visible again. */
  onVisible(): void {
    this.reload();
  }

  /** A realtime notification event or a reconnection. */
  onRealtimeChange(): void {
    this.reload();
  }

  /** The open list reloads (and refreshes the count); otherwise only the count. */
  private reload(): void {
    if (this.panelOpen()) this.load(true);
    else this.refreshUnreadCount();
  }

  setPanelOpen(open: boolean): void {
    if (open === this.panelOpen()) return;
    if (open) {
      this.panelOpen.set(true);
      this.load();
    } else {
      this.closePanel();
    }
  }

  closePanel(refreshCount = true): void {
    const wasOpen = this.panelOpen();
    this.panelOpen.set(false);
    this.destinationMessage.set(null);
    if (wasOpen && refreshCount) this.refreshUnreadCount();
  }

  load(silent = false): void {
    if (!silent) this.loading.set(true);
    this.error.set(null);
    this.api.list(0, PAGE_SIZE).subscribe({
      next: (response) => {
        this.loading.set(false);
        this.items.set(response.items);
        this.page.set(response.page);
        this.total.set(response.totalElements);
        this.refreshUnreadCount();
      },
      error: () => {
        this.loading.set(false);
        this.error.set('Impossible de charger les notifications.');
      },
    });
  }

  loadMore(): void {
    if (this.loadingMore() || this.items().length >= this.total()) return;
    this.loadingMore.set(true);
    this.api.list(this.page() + 1, PAGE_SIZE).subscribe({
      next: (response) => {
        const known = new Set(this.items().map((item) => item.id));
        this.items.update((items) => [
          ...items,
          ...response.items.filter((item) => !known.has(item.id)),
        ]);
        this.page.set(response.page);
        this.total.set(response.totalElements);
        this.loadingMore.set(false);
      },
      error: () => {
        this.loadingMore.set(false);
        this.error.set('Impossible de charger plus de notifications.');
      },
    });
  }

  /** Marks the notification read at once, then opens its page, or stays on the list with the message. */
  open(item: NotificationItemDto): void {
    if (!item.read) this.markRead(item.id);
    const target = notificationTarget(item);
    if (target === null) {
      this.panelOpen.set(true);
      this.destinationMessage.set(NOTIFICATION_DESTINATION_UNAVAILABLE);
      return;
    }
    // A read just sent refreshes the count when the server answers.
    this.closePanel(item.read);
    if (target.kind === 'request') {
      void this.router.navigate(['/doctor/requests'], { queryParams: { requestId: target.id } });
    } else {
      void this.router.navigate(['/doctor/calendar'], {
        queryParams: { appointmentId: target.id },
      });
    }
  }

  /** « Tout marquer comme lu »: only up to the newest notification loaded (B2d). */
  markAllRead(): void {
    const upTo = newestCreatedAt(this.items());
    if (upTo === null || this.updating()) return;
    this.updating.set(true);
    this.api.markAllRead(upTo).subscribe({
      next: () => {
        this.updating.set(false);
        this.items.update((items) =>
          items.map((item) =>
            !item.read && compareCreatedAt(item.createdAt, upTo) <= 0
              ? { ...item, read: true }
              : item,
          ),
        );
        this.refreshUnreadCount();
      },
      error: () => {
        this.updating.set(false);
        this.refreshUnreadCount();
      },
    });
  }

  private markRead(id: string): void {
    this.setRead(id, true);
    this.unread.update((count) => Math.max(0, count - 1));
    this.api.markRead(id).subscribe({
      next: () => this.refreshUnreadCount(),
      error: () => {
        this.setRead(id, false);
        this.refreshUnreadCount();
      },
    });
  }

  private setRead(id: string, read: boolean): void {
    this.items.update((items) => items.map((item) => (item.id === id ? { ...item, read } : item)));
  }
}
