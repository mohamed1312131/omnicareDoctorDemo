import { ChangeDetectionStrategy, Component, DestroyRef, inject, input, signal } from '@angular/core';

export const SECRETARY_TOAST_MS = 4_000;

/** Small live-region toast. `Toaster.show(text)` shows it for 4 s. */
export class Toaster {
  readonly message = signal<string | null>(null);
  private timer: ReturnType<typeof setTimeout> | null = null;

  constructor(destroyRef: DestroyRef) {
    destroyRef.onDestroy(() => {
      if (this.timer !== null) clearTimeout(this.timer);
    });
  }

  show(text: string): void {
    this.message.set(text);
    if (this.timer !== null) clearTimeout(this.timer);
    this.timer = setTimeout(() => this.message.set(null), SECRETARY_TOAST_MS);
  }
}

export function createToaster(): Toaster {
  return new Toaster(inject(DestroyRef));
}

@Component({
  selector: 'app-secretary-toast',
  template: `
    <div class="toast-region" role="status" aria-live="polite">
      @if (message(); as text) {
        <p class="toast">{{ text }}</p>
      }
    </div>
  `,
  styles: `
    .toast-region { position: fixed; right: 1rem; bottom: 1rem; z-index: 1000; max-width: min(24rem, calc(100vw - 2rem)); }
    .toast { margin: 0; padding: 0.75rem 1rem; border-radius: 12px; background: var(--oc-text-strong); color: #fff; box-shadow: 0 8px 24px rgb(16 32 42 / 20%); }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SecretaryToast {
  readonly message = input<string | null>(null);
}
