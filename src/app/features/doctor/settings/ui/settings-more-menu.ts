import { CdkMenuModule } from '@angular/cdk/menu';
import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { NzIconModule } from 'ng-zorro-antd/icon';

export interface SettingsMoreMenuItem {
  readonly id: string;
  readonly label: string;
  /** Design spec §4.6: destructive actions are red and live in this menu. */
  readonly destructive?: boolean;
  readonly disabled?: boolean;
}

/** « ⋯ » menu (design spec §4.6). Emits the chosen item id; the host keeps its own confirmation dialogs. */
@Component({
  selector: 'app-settings-more-menu',
  imports: [CdkMenuModule, NzIconModule],
  template: `
    <button
      type="button"
      class="smm__trigger"
      [cdkMenuTriggerFor]="menu"
      [attr.aria-label]="label()"
      [title]="label()"
      [disabled]="disabled()"
    >
      @if (vertical()) {
        <svg class="smm__dots" viewBox="0 0 16 16" width="16" height="16" fill="currentColor" aria-hidden="true" focusable="false">
          <circle cx="8" cy="3" r="1.5" /><circle cx="8" cy="8" r="1.5" /><circle cx="8" cy="13" r="1.5" />
        </svg>
      } @else {
        <nz-icon nzType="more" aria-hidden="true" />
      }
    </button>

    <ng-template #menu>
      <div class="smm__content" cdkMenu>
        @for (item of items(); track item.id) {
          <button
            type="button"
            class="smm__item"
            [class.smm__item--destructive]="item.destructive"
            cdkMenuItem
            [cdkMenuItemDisabled]="item.disabled ?? false"
            (cdkMenuItemTriggered)="chosen.emit(item.id)"
          >
            {{ item.label }}
          </button>
        }
      </div>
    </ng-template>
  `,
  styleUrl: './settings-more-menu.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SettingsMoreMenu {
  readonly label = input('Plus d’actions');
  readonly items = input.required<readonly SettingsMoreMenuItem[]>();
  readonly disabled = input(false);
  /** Three dots stacked vertically (« more-vertical »), for row menus. */
  readonly vertical = input(false);
  readonly chosen = output<string>();
}
