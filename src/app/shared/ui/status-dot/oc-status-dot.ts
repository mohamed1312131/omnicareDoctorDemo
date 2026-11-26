import { ChangeDetectionStrategy, Component, input } from '@angular/core';

import { OcTone } from '../tone';

/**
 * ADR-014 status dot: a small coloured dot + its text label, for dense tables and lists where a
 * pill on every row would be noise. The dot is never shown without its label.
 *
 * <oc-status-dot tone="positive">Lié à OmniCare</oc-status-dot>
 */
@Component({
  selector: 'oc-status-dot',
  template: `<span class="oc-dot" [class]="'oc-dot oc-dot--' + tone()"
    ><span class="oc-dot__mark" aria-hidden="true"></span><span class="oc-dot__label"><ng-content /></span
  ></span>`,
  styles: `
    :host { display: inline-flex; min-width: 0; }
    .oc-dot {
      display: inline-flex;
      align-items: center;
      gap: var(--oc-space-2);
      min-width: 0;
      color: var(--oc-dot-text);
      font-size: 13px;
      font-weight: var(--oc-font-weight-semibold);
      line-height: 18px;
    }
    .oc-dot__mark {
      width: 8px;
      height: 8px;
      flex: none;
      border-radius: var(--oc-radius-pill);
      background: var(--oc-dot-strong);
    }
    .oc-dot__label { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .oc-dot--neutral { --oc-dot-strong: var(--oc-tone-neutral-strong); --oc-dot-text: var(--oc-color-text-muted); }
    .oc-dot--positive { --oc-dot-strong: var(--oc-tone-positive-strong); --oc-dot-text: var(--oc-tone-positive-text); }
    .oc-dot--attention { --oc-dot-strong: var(--oc-tone-attention-strong); --oc-dot-text: var(--oc-tone-attention-text); }
    .oc-dot--danger { --oc-dot-strong: var(--oc-tone-danger-strong); --oc-dot-text: var(--oc-tone-danger-text); }
    .oc-dot--live { --oc-dot-strong: var(--oc-tone-live-strong); --oc-dot-text: var(--oc-tone-live-text); }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class OcStatusDot {
  readonly tone = input<OcTone>('neutral');
}
