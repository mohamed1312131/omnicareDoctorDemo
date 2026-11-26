import { ChangeDetectionStrategy, Component, input } from '@angular/core';

/**
 * ADR-014 missing value: one look everywhere, never bold.
 * - `dash` (tables): a muted « — », read out as the label (default « Non renseigné »).
 * - `text` (detail views): the label in muted text.
 *
 * <oc-empty-value label="Téléphone non renseigné" />
 */
@Component({
  selector: 'oc-empty-value',
  template: `
    @if (variant() === 'dash') {
      <span class="oc-empty-value" aria-hidden="true">—</span><span class="oc-sr-only">{{ label() }}</span>
    } @else {
      <span class="oc-empty-value">{{ label() }}</span>
    }
  `,
  styles: `
    :host { display: inline; }
    .oc-empty-value {
      color: var(--oc-color-text-muted);
      font-weight: var(--oc-font-weight-regular, 400);
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class OcEmptyValue {
  readonly label = input('Non renseigné');
  readonly variant = input<'dash' | 'text'>('dash');
}
