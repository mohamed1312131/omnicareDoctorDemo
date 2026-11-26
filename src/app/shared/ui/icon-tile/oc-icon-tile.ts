import { ChangeDetectionStrategy, Component, input } from '@angular/core';

import { OcTone } from '../tone';

export type OcIconTileSize = 'sm' | 'md' | 'lg';

/**
 * ADR-014 icon tile: the tinted square behind an icon. The icon uses the tone's text colour
 * (never the brand #1FBF9A). Neutral tiles use the tile grey so they stay visible on white.
 *
 * <oc-icon-tile tone="attention"><oc-icon name="tasks" /></oc-icon-tile>
 */
@Component({
  selector: 'oc-icon-tile',
  template: `<span class="oc-icon-tile" [class]="'oc-icon-tile oc-icon-tile--' + tone() + ' oc-icon-tile--' + size()" aria-hidden="true"
    ><ng-content
  /></span>`,
  styles: `
    :host { display: inline-flex; flex: none; }
    .oc-icon-tile {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      border-radius: var(--oc-radius-icon, 12px);
      background: var(--oc-tile-bg);
      color: var(--oc-tile-fg);
    }
    .oc-icon-tile--sm { width: 32px; height: 32px; border-radius: var(--oc-radius-md); }
    .oc-icon-tile--md { width: 40px; height: 40px; }
    .oc-icon-tile--lg { width: 44px; height: 44px; }
    .oc-icon-tile--neutral { --oc-tile-bg: var(--oc-color-surface-subtle); --oc-tile-fg: var(--oc-color-text-muted); }
    .oc-icon-tile--positive { --oc-tile-bg: var(--oc-tone-positive-tint); --oc-tile-fg: var(--oc-tone-positive-text); }
    .oc-icon-tile--attention { --oc-tile-bg: var(--oc-tone-attention-tint); --oc-tile-fg: var(--oc-tone-attention-text); }
    .oc-icon-tile--danger { --oc-tile-bg: var(--oc-tone-danger-tint); --oc-tile-fg: var(--oc-tone-danger-text); }
    .oc-icon-tile--live { --oc-tile-bg: var(--oc-tone-live-tint); --oc-tile-fg: var(--oc-tone-live-text); }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class OcIconTile {
  readonly tone = input<OcTone>('positive');
  readonly size = input<OcIconTileSize>('md');
}
