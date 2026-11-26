import { ChangeDetectionStrategy, Component, input, signal } from '@angular/core';

let nextCardId = 0;

/** Design spec §4.2: white card, radius 20, 1 px border, title 15 / 800, optional note right of the title. */
@Component({
  selector: 'app-settings-card',
  template: `
    <section class="sc" [attr.aria-labelledby]="titleId()">
      <header class="sc__header">
        <h3 class="sc__title" [id]="titleId()">{{ title() }}</h3>
        <span class="sc__note"><ng-content select="[settingsCardNote]" /></span>
        @if (note()) {
          <span class="sc__note">{{ note() }}</span>
        }
        <span class="sc__actions"><ng-content select="[settingsCardAction]" /></span>
      </header>
      <div class="sc__body"><ng-content /></div>
    </section>
  `,
  styleUrl: './settings-card.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SettingsCard {
  readonly title = input.required<string>();
  /** Small grey text on the right of the title (e.g. « Enregistré automatiquement »). */
  readonly note = input<string>();
  /** Unique id so the card region is named by its title. */
  protected readonly titleId = signal(`settings-card-title-${nextCardId++}`);
}
