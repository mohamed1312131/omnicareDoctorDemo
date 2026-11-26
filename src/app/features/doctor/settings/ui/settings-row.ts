import { ChangeDetectionStrategy, Component, input } from '@angular/core';

/**
 * Design spec §4.2 setting row: label (14 / 700) + help (12.5 / 600 grey) on the left, the control on the
 * right (max 360 px). `wide` puts long controls (textarea, tag lists, tables) under the label at full width.
 * Below 640 px the control drops under the label.
 */
@Component({
  selector: 'app-setting-row',
  template: `
    <div class="sr" [class.sr--wide]="wide()">
      <div class="sr__text">
        @if (labelFor()) {
          <label class="sr__label" [id]="labelId()" [attr.for]="labelFor()">{{ label() }}</label>
        } @else {
          <span class="sr__label" [id]="labelId()">{{ label() }}</span>
        }
        @if (help()) {
          <p class="sr__help" [id]="helpId()">{{ help() }}</p>
        }
        <ng-content select="[settingRowText]" />
      </div>
      <div class="sr__control"><ng-content /></div>
    </div>
  `,
  styleUrl: './settings-row.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SettingRow {
  readonly label = input.required<string>();
  readonly help = input<string>();
  /** Id of the form control the label points at (omit for switches: use `labelId` with aria-labelledby). */
  readonly labelFor = input<string>();
  readonly labelId = input<string | null>(null);
  readonly helpId = input<string | null>(null);
  readonly wide = input(false);
}
