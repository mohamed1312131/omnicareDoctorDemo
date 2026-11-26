import { Injectable, computed, inject, signal } from '@angular/core';

import { SecretaryApiService } from '../secretary-api.service';
import { isVersionConflict, secretaryErrorMessage } from '../secretary-page-utils';
import { CONFIRMATIONS, type PendingAction, VERSION_CONFLICT_TOAST } from './team-detail-page';

/** What the host (list or detail page) gives the lifecycle: how to say things and how to refetch. */
export interface TeamLifecycleHost {
  /** Shows a short toast. */
  readonly toast: (text: string) => void;
  /** Refetches the host's data (after any call, successful or not). */
  readonly refresh: () => void;
}

/**
 * The membership lifecycle calls (renvoyer l’invitation, suspendre, réactiver, mettre fin à l’accès) and their
 * confirmation, in ONE place. Provided per component (`providers: [TeamLifecycle]`) so the « Membres et accès » list
 * and the member detail page share the code, not the state. The calls and the texts are the ones of the existing
 * team detail page (`CONFIRMATIONS`, `SecretaryApiService`).
 */
@Injectable()
export class TeamLifecycle {
  private readonly api = inject(SecretaryApiService);
  private host: TeamLifecycleHost | null = null;
  private readonly pending = signal<{ readonly id: string; readonly action: PendingAction } | null>(null);

  readonly busy = signal(false);
  readonly error = signal<string | null>(null);
  readonly confirmation = computed(() => {
    const pending = this.pending();
    return pending === null ? null : CONFIRMATIONS[pending.action];
  });

  attach(host: TeamLifecycleHost): void {
    this.host = host;
  }

  resend(id: string): void {
    if (this.busy()) return;
    this.run(() => this.api.resendInvitation(id), 'Invitation renvoyée.');
  }

  /** Opens the confirmation of a suspend / reactivate / end. Nothing is called yet. */
  request(id: string, action: PendingAction): void {
    this.error.set(null);
    this.pending.set({ id, action });
  }

  cancel(): void {
    if (!this.busy()) this.pending.set(null);
  }

  confirm(): void {
    const pending = this.pending();
    if (pending === null || this.busy()) return;
    const { id, action } = pending;
    const call =
      action === 'suspend' ? () => this.api.suspend(id) : action === 'reactivate' ? () => this.api.reactivate(id) : () => this.api.end(id);
    this.run(call, CONFIRMATIONS[action].success);
  }

  private run(call: () => ReturnType<SecretaryApiService['suspend']>, success: string): void {
    this.busy.set(true);
    this.error.set(null);
    call().subscribe({
      next: () => {
        this.busy.set(false);
        this.pending.set(null);
        this.host?.toast(success);
        this.host?.refresh();
      },
      error: (error: unknown) => {
        this.busy.set(false);
        this.pending.set(null);
        if (isVersionConflict(error)) this.host?.toast(VERSION_CONFLICT_TOAST);
        else this.error.set(secretaryErrorMessage(error));
        this.host?.refresh();
      },
    });
  }
}
