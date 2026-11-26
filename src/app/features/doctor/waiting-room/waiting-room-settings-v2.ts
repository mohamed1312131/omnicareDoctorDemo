import { ChangeDetectionStrategy, Component } from '@angular/core';
import { FormsModule } from '@angular/forms';

import { OcButton, OcSkeleton } from '../../../shared/ui';
import { SettingRow, SettingsCard } from '../settings/ui';
import { WaitingRoomSettingsSection } from './waiting-room-settings-section';

/**
 * Paramètres V2 « Salle d'attente »: the same load, validation and save as `WaitingRoomSettingsSection` (inherited:
 * GET/PUT /settings, same payload), laid out like « Horaires »: setting cards, one row per setting with its help text.
 */
@Component({
  selector: 'app-waiting-room-settings-v2',
  imports: [FormsModule, OcButton, OcSkeleton, SettingsCard, SettingRow],
  template: `
    <div class="wrv">
      @if (loading()) {
        <app-settings-card title="Salle d’attente">
          <div class="wrv__loading" role="status" aria-busy="true">
            <span class="oc-sr-only">Chargement des paramètres</span>
            <oc-skeleton variant="block" />
            <oc-skeleton variant="block" />
          </div>
        </app-settings-card>
      } @else if (loadError() !== null) {
        <app-settings-card title="Salle d’attente">
          <div class="wrv__state" role="alert">
            <p>{{ loadError() }}</p>
            <oc-button variant="secondary" size="small" (click)="load()">Réessayer</oc-button>
          </div>
        </app-settings-card>
      } @else {
        <form class="wrv" (ngSubmit)="save()" id="wrs-form" novalidate>
          <app-settings-card title="Ordre de la file">
            <app-setting-row
              label="Ordre de passage"
              help="Choisissez comment les patients présents passent en consultation."
              labelId="wrv-order-label"
              [wide]="true"
            >
              <fieldset class="wrv__choices" aria-labelledby="wrv-order-label">
                <label class="wrv__choice" [class.wrv__choice--selected]="queueOrder === 'APPOINTMENT_TIME'">
                  <input type="radio" name="queueOrder" value="APPOINTMENT_TIME" [(ngModel)]="queueOrder" />
                  <span><strong>Ordre des rendez-vous</strong><small>Les patients passent selon l’heure de leur rendez-vous.</small></span>
                </label>
                <label class="wrv__choice" [class.wrv__choice--selected]="queueOrder === 'ARRIVAL'">
                  <input type="radio" name="queueOrder" value="ARRIVAL" [(ngModel)]="queueOrder" />
                  <span><strong>Premier arrivé, premier servi</strong><small>Les patients passent selon leur heure d’arrivée.</small></span>
                </label>
              </fieldset>
            </app-setting-row>
          </app-settings-card>

          <app-settings-card title="Seuils d’attente">
            <app-setting-row
              label="Attente à surveiller à partir de"
              help="Au-delà de cette durée, l’attente du patient est signalée à surveiller. Entre 5 et 120 minutes."
              labelFor="wrs-warning"
            >
              <div class="wrv__field">
                <span class="wrv__input">
                  <input id="wrs-warning" name="warning" type="number" inputmode="numeric" step="1" min="5" max="120"
                    [attr.aria-invalid]="warningError() !== null" [attr.aria-describedby]="warningError() !== null ? 'wrs-warning-error' : null" [(ngModel)]="warning" />
                  <span class="wrv__suffix" aria-hidden="true">min</span>
                </span>
                @if (warningError(); as message) { <small class="wrv__error" id="wrs-warning-error" role="alert">{{ message }}</small> }
              </div>
            </app-setting-row>
            <app-setting-row
              label="Attente trop longue à partir de"
              help="Au-delà de cette durée, l’attente est signalée comme trop longue. Supérieure au premier seuil, 240 minutes au maximum."
              labelFor="wrs-alert"
            >
              <div class="wrv__field">
                <span class="wrv__input">
                  <input id="wrs-alert" name="alert" type="number" inputmode="numeric" step="1" min="6" max="240"
                    [attr.aria-invalid]="alertError() !== null" [attr.aria-describedby]="alertError() !== null ? 'wrs-alert-error' : null" [(ngModel)]="alertAfter" />
                  <span class="wrv__suffix" aria-hidden="true">min</span>
                </span>
                @if (alertError(); as message) { <small class="wrv__error" id="wrs-alert-error" role="alert">{{ message }}</small> }
              </div>
            </app-setting-row>
          </app-settings-card>

          <div class="wrv__actions">
            @if (message() !== null) {
              <p class="wrv__feedback" role="alert">{{ message() }}</p>
            }
            <oc-button variant="primary" type="submit" form="wrs-form" [loading]="saving()" [disabled]="saving() || validation() !== null">
              Enregistrer
            </oc-button>
          </div>
        </form>
      }

      <div class="wrv__toast-region" role="status" aria-live="polite">
        @if (toast() !== null) {
          <p class="wrv__toast">{{ toast() }}</p>
        }
      </div>
    </div>
  `,
  styles: `
    :host { display: block; }
    .wrv { display: grid; min-width: 0; gap: var(--oc-space-4, 1rem); }
    .wrv__loading { display: grid; gap: 0.75rem; padding: 0.75rem 0; }
    .wrv__state { display: grid; justify-items: start; gap: 0.75rem; padding: 0.75rem 0; color: var(--oc-color-critical, #b42318); }
    .wrv__state p { margin: 0; }
    .wrv__choices { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 0.75rem; min-width: 0; margin: 0; padding: 0; border: 0; }
    .wrv__choice { display: flex; align-items: flex-start; gap: 0.75rem; min-height: 44px; padding: 0.75rem 1rem; border: 1px solid var(--oc-color-border-default, #d0d5dd); border-radius: 12px; cursor: pointer; }
    .wrv__choice--selected { border-color: var(--oc-color-brand-primary, #0f826d); background: var(--oc-color-surface-subtle, #edfbf6); }
    .wrv__choice span { display: grid; gap: 2px; }
    .wrv__choice small { color: var(--oc-color-text-muted, #667085); font-size: 12.5px; font-weight: 600; }
    .wrv__field { display: grid; justify-items: end; gap: 0.25rem; }
    .wrv__input { display: inline-flex; align-items: center; gap: 0.5rem; }
    .wrv__input input { width: 6.5rem; min-height: 42px; padding: 0 0.75rem; border: 1px solid var(--oc-color-border-default, #d0d5dd); border-radius: 12px; font: inherit; text-align: right; }
    .wrv__suffix { color: var(--oc-color-text-muted, #667085); font-size: 14px; font-weight: 600; }
    .wrv__error { color: var(--oc-color-critical, #d92d20); font-size: 12.5px; font-weight: 600; text-align: right; }
    .wrv__actions { display: flex; flex-wrap: wrap; align-items: center; justify-content: flex-end; gap: 0.75rem 1rem; }
    .wrv__feedback { margin: 0; padding: 0.5rem 0.75rem; border-radius: 12px; background: var(--oc-color-critical-surface, #fef3f2); color: var(--oc-color-critical, #b42318); font-size: 13px; font-weight: 600; }
    .wrv__toast-region { position: fixed; right: 1rem; bottom: 1rem; z-index: 1000; }
    .wrv__toast { margin: 0; padding: 0.75rem 1rem; border-radius: 12px; background: var(--oc-color-text-primary, #1d2939); color: #fff; box-shadow: 0 8px 24px rgb(16 32 42 / 20%); }
    @media (max-width: 720px) { .wrv__choices { grid-template-columns: minmax(0, 1fr); } .wrv__field { justify-items: start; } .wrv__error { text-align: left; } }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class WaitingRoomSettingsV2 extends WaitingRoomSettingsSection {}
