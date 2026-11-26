import { ChangeDetectionStrategy, Component, input } from '@angular/core';

import { OcTone } from '../tone';

/**
 * ADR-014 badge: a pill for a meaning (tinted), or neutral (outlined, never grey-filled).
 * Show it only when it tells the user something; for a status code use `status-tones.ts`.
 *
 * <oc-badge tone="attention">Doublon possible</oc-badge>
 */
@Component({
  selector: 'oc-badge',
  template: `<span
    class="oc-badge"
    [class]="'oc-badge oc-badge--' + tone()"
    [class.oc-badge--struck]="struck()"
    ><ng-content
  /></span>`,
  styles: `
    :host { display: inline-flex; }
    .oc-badge {
      display: inline-flex;
      align-items: center;
      gap: var(--oc-space-1);
      box-sizing: border-box;
      min-height: 24px;
      padding: 0 var(--oc-space-2);
      border: 1px solid transparent;
      border-radius: var(--oc-radius-pill);
      background: var(--oc-badge-tint);
      color: var(--oc-badge-text);
      font-size: 12px;
      font-weight: var(--oc-font-weight-semibold);
      line-height: 16px;
      white-space: nowrap;
    }
    .oc-badge--neutral {
      --oc-badge-tint: var(--oc-tone-neutral-tint);
      --oc-badge-text: var(--oc-tone-neutral-text);
      border-color: var(--oc-tone-neutral-line);
    }
    .oc-badge--positive { --oc-badge-tint: var(--oc-tone-positive-tint); --oc-badge-text: var(--oc-tone-positive-text); }
    .oc-badge--attention { --oc-badge-tint: var(--oc-tone-attention-tint); --oc-badge-text: var(--oc-tone-attention-text); }
    .oc-badge--danger { --oc-badge-tint: var(--oc-tone-danger-tint); --oc-badge-text: var(--oc-tone-danger-text); }
    .oc-badge--live { --oc-badge-tint: var(--oc-tone-live-tint); --oc-badge-text: var(--oc-tone-live-text); }
    .oc-badge--struck { text-decoration: line-through; }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class OcBadge {
  readonly tone = input<OcTone>('neutral');
  readonly struck = input(false);
}
