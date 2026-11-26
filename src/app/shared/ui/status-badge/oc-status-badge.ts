import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';

import { GENERIC_STATUS_TONES } from '../status-tones';

export type OcStatus =
  | 'draft'
  | 'pending'
  | 'in-progress'
  | 'confirmed'
  | 'completed'
  | 'cancelled'
  | 'blocked'
  | 'requires-attention'
  | 'critical'
  | 'expired';

/**
 * Status pill. The status picks the ADR-014 colour role (see `status-tones.ts`); `customLabel`
 * replaces the French default label.
 */
@Component({
  selector: 'oc-status-badge',
  template: `<span
    class="oc-status"
    [class]="'oc-status oc-status--' + tone()"
    [class.oc-status--strong]="emphasis() === 'strong'"
    [class.oc-status--struck]="struck()"
    ><span class="oc-status__dot" aria-hidden="true"></span
    ><span class="oc-status__label">{{ label() }}</span></span
  >`,
  styleUrl: './oc-status-badge.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class OcStatusBadge {
  readonly status = input.required<OcStatus>();
  readonly customLabel = input<string>();
  readonly emphasis = input<'subtle' | 'strong'>('subtle');
  readonly label = computed(
    () => this.customLabel()?.trim() || GENERIC_STATUS_TONES[this.status()].label,
  );
  readonly tone = computed(() => GENERIC_STATUS_TONES[this.status()].tone);
  readonly struck = computed(() => GENERIC_STATUS_TONES[this.status()].struck);
}
