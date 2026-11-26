import { Injectable, computed, effect, inject, signal } from '@angular/core';

import { AuthTokenStore } from '../../../core/auth/auth-token.store';
import { SensitiveStateRegistry } from '../../../core/auth/sensitive-state.registry';
import { PracticeRef, SecretaryMe, SecretaryPermission } from './secretary-api.models';
import { SecretaryMeApiService } from './secretary-api.service';
import { secretaryErrorMessage } from './secretary-page-utils';

/**
 * The signed-in secretary's own context (`GET /secretary/me`): her doctor, her permissions and her cabinets.
 * Everything the secretary UI shows or hides comes from here; the backend stays authoritative (403 / 404).
 * Loaded once per SECRETARY session, cleared on logout. A 401 is handled by the existing auth interceptor
 * (refresh, then logout), never here.
 */
@Injectable({ providedIn: 'root' })
export class SecretaryContextStore {
  private readonly api = inject(SecretaryMeApiService);
  private readonly tokens = inject(AuthTokenStore);

  private readonly meState = signal<SecretaryMe | null>(null);
  readonly me = this.meState.asReadonly();
  readonly loading = signal(false);
  readonly error = signal<string | null>(null);

  /** Her own name from `/secretary/me`; null when both names are null (callers fall back to « Secrétaire »). */
  readonly secretaryName = computed(() => {
    const secretary = this.meState()?.secretary;
    const name = [secretary?.firstName, secretary?.lastName].map((part) => part?.trim() ?? '').filter((part) => part !== '').join(' ');
    return name === '' ? null : name;
  });
  readonly secretaryInitials = computed(() => {
    const secretary = this.meState()?.secretary;
    const letters = [secretary?.firstName, secretary?.lastName].map((part) => part?.trim().charAt(0).toUpperCase() ?? '').join('');
    return letters === '' ? null : letters;
  });
  readonly doctorName = computed(() => this.meState()?.doctor.displayName ?? null);
  /** The doctor's consultation fee (TND); null unless she holds VIEW_PRICES and it is set. */
  readonly consultationFee = computed(() => (this.can('VIEW_PRICES') ? (this.meState()?.doctor.consultationFee ?? null) : null));
  readonly secretaryEmail = computed(() => this.meState()?.secretary.email ?? null);
  readonly permissions = computed<readonly SecretaryPermission[]>(() => this.meState()?.permissions ?? []);
  readonly practices = computed<readonly PracticeRef[]>(() => this.meState()?.practiceLocations ?? []);
  readonly allPracticeLocations = computed(() => this.meState()?.allPracticeLocations ?? false);

  private loadedFor: string | null = null;

  constructor() {
    inject(SensitiveStateRegistry).register(() => this.clear());
    effect(() => {
      const user = this.tokens.user();
      const userId = user?.role === 'SECRETARY' ? user.id : null;
      if (userId === this.loadedFor) return;
      this.loadedFor = userId;
      this.clear();
      if (userId !== null) this.load();
    });
  }

  /** « Agenda du Dr X », or a neutral fallback while it loads. */
  readonly title = computed(() => {
    const name = this.doctorName();
    return name === null ? 'Agenda' : `Agenda du ${name}`;
  });

  can(permission: SecretaryPermission): boolean {
    return this.permissions().includes(permission);
  }

  private pending: Promise<void> | null = null;

  /**
   * Resolves once her context has loaded or failed (never rejects). Used by the capability route guard so a
   * hard refresh on /doctor/calendar waits for `/secretary/me` instead of failing closed for a still-loading
   * context. Resolves immediately for anyone who is not a SECRETARY.
   */
  ready(): Promise<void> {
    const user = this.tokens.user();
    if (user?.role !== 'SECRETARY') return Promise.resolve();
    if (this.loadedFor !== user.id) {
      this.loadedFor = user.id;
      this.clear();
      this.load();
    }
    return this.pending ?? Promise.resolve();
  }

  load(): void {
    this.loading.set(true);
    this.error.set(null);
    this.pending = new Promise<void>((resolve) => {
      this.api.me().subscribe({
        next: (me) => {
          this.meState.set(me);
          this.loading.set(false);
          this.pending = null;
          resolve();
        },
        error: (error: unknown) => {
          this.error.set(secretaryErrorMessage(error));
          this.loading.set(false);
          this.pending = null;
          resolve();
        },
      });
    });
  }

  private clear(): void {
    this.pending = null;
    this.meState.set(null);
    this.error.set(null);
    this.loading.set(false);
  }
}
