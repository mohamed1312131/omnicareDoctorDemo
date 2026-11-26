import { DOCUMENT } from '@angular/common';
import { DestroyRef, Injectable, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { firstValueFrom } from 'rxjs';

import { AuthTokenStore } from '../../../core/auth/auth-token.store';
import { RealtimeService } from '../../../core/realtime/realtime.service';
import { WAITING_ROOM_API } from './waiting-room-api.token';
import { WaitingRoomPracticeResolver } from './waiting-room-practice-resolver';
import { WAITING_ROOM_CHANGED_EVENT } from './waiting-room.models';

const BADGE_POLL_MS = 60_000;

/**
 * Number of patients waiting, for the badge of the « Salle d'attente » menu entry. It only mirrors the
 * backend's `kpis.waitingCount`. The page reports it after each answer; the shell calls `start()`
 * (only when the feature is on) so the badge also follows the queue while another page is open. It asks
 * `/today` for the same cabinet the page chooses (remembered if still valid, else primary, else first).
 */
@Injectable({ providedIn: 'root' })
export class WaitingRoomBadgeStore {
  private readonly api = inject(WAITING_ROOM_API);
  private readonly realtime = inject(RealtimeService);
  private readonly tokens = inject(AuthTokenStore);
  private readonly practices = inject(WaitingRoomPracticeResolver);
  private readonly document = inject(DOCUMENT);
  private readonly destroyRef = inject(DestroyRef);
  private readonly count = signal(0);
  private started = false;
  readonly waitingCount = this.count.asReadonly();

  report(waitingCount: number): void {
    this.count.set(Number.isFinite(waitingCount) && waitingCount > 0 ? Math.floor(waitingCount) : 0);
  }

  /** Starts following the queue (idempotent): a first read, then on WAITING_ROOM_CHANGED and every 60 s. */
  start(): void {
    if (this.started) return;
    this.started = true;
    void this.refresh();
    this.realtime.scheduledCareEvents$
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((event) => {
        if (event.eventType === WAITING_ROOM_CHANGED_EVENT) void this.refresh();
      });
    const timer = this.document.defaultView?.setInterval(() => void this.refresh(), BADGE_POLL_MS);
    this.destroyRef.onDestroy(() => {
      if (timer !== undefined) this.document.defaultView?.clearInterval(timer);
    });
  }

  private async refresh(): Promise<void> {
    const userId = this.tokens.user()?.id;
    try {
      const practice = await this.practices.resolve(userId);
      if (practice === null) {
        this.report(0);
        return;
      }
      const today = await firstValueFrom(this.api.today(practice));
      this.report(today.kpis.waitingCount);
    } catch {
      // The badge is a convenience: a failed read keeps the last count.
    }
  }
}
