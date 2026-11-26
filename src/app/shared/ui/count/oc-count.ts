import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';

/** `unread`: solid red (new, unread). `action`: red tint (needs action). `plain`: outlined number. */
export type OcCountKind = 'unread' | 'action' | 'plain';

/** Caps a count for display: 0–99 as is, then « 99+ ». */
export function formatCount(value: number): string {
  if (!Number.isFinite(value) || value <= 0) return '0';
  return value > 99 ? '99+' : String(Math.floor(value));
}

/**
 * ADR-014 count badge.
 *
 * <oc-count [value]="3" kind="unread" label="3 notifications non lues" />
 */
@Component({
  selector: 'oc-count',
  template: `<span
    class="oc-count"
    [class]="'oc-count oc-count--' + kind()"
    [attr.aria-label]="label() || null"
    >{{ display() }}</span
  >`,
  styles: `
    :host { display: inline-flex; }
    .oc-count {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      box-sizing: border-box;
      min-width: 22px;
      height: 22px;
      padding: 0 6px;
      border: 1px solid transparent;
      border-radius: var(--oc-radius-pill);
      font-size: 12px;
      font-weight: var(--oc-font-weight-strong);
      line-height: 1;
      font-variant-numeric: tabular-nums;
    }
    .oc-count--unread { background: var(--oc-tone-danger-text); color: var(--oc-color-text-inverse); }
    .oc-count--action { background: var(--oc-tone-danger-tint); color: var(--oc-tone-danger-text); }
    .oc-count--plain {
      background: var(--oc-tone-neutral-tint);
      color: var(--oc-tone-neutral-text);
      border-color: var(--oc-tone-neutral-line);
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class OcCount {
  readonly value = input.required<number>();
  readonly kind = input<OcCountKind>('plain');
  /** French accessible label, e.g. « 3 demandes à traiter ». */
  readonly label = input<string>();
  readonly display = computed(() => formatCount(this.value()));
}
