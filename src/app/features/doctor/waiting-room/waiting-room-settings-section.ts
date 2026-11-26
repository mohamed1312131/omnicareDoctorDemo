import { DOCUMENT } from '@angular/common';
import { ChangeDetectionStrategy, Component, DestroyRef, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { firstValueFrom } from 'rxjs';

import { OcButton, OcCard, OcField } from '../../../shared/ui';
import { WAITING_ROOM_API } from './waiting-room-api.token';
import { waitingRoomErrorMessage } from './waiting-room-errors';
import { WAIT_ALERT_MAX, WAIT_WARNING_MAX, WAIT_WARNING_MIN, type WaitingRoomQueueOrder } from './waiting-room.models';

const TOAST_MS = 4_000;

/**
 * Settings tab « Salle d'attente » (GET/PUT /settings, doctor only). Same pattern as the « Horaires et
 * disponibilités » tab: a column of `oc-card` sections (title + subtitle), the primary action in the toolbar
 * row at the top right of the first card, inline error feedback; no extra heading above the sections.
 */
@Component({
  selector: 'app-waiting-room-settings-section',
  imports: [FormsModule, OcButton, OcCard, OcField],
  template: `
    <div class="wrs">
      @if (loading()) {
        <div class="wrs__loading" role="status">
          <span class="wrs__spinner" aria-hidden="true"></span>
          <span>Chargement des paramètres…</span>
        </div>
      } @else if (loadError() !== null) {
        <p class="wrs__feedback wrs__feedback--error" role="alert">{{ loadError() }}</p>
        <div><oc-button variant="secondary" size="small" (click)="load()">Réessayer</oc-button></div>
      } @else {
        <form class="wrs" (ngSubmit)="save()" id="wrs-form" novalidate>
          <oc-card title="Ordre de la file" subtitle="Choisissez comment les patients présents passent en consultation.">
            <div class="wrs__toolbar">
              <oc-button variant="primary" size="small" type="submit" form="wrs-form" [loading]="saving()" [disabled]="saving() || validation() !== null">
                Enregistrer
              </oc-button>
            </div>

            @if (message() !== null) {
              <p class="wrs__feedback wrs__feedback--error" role="alert">{{ message() }}</p>
            }

            <fieldset class="wrs__cards">
              <legend class="oc-sr-only">Ordre de la file</legend>
              <label class="wrs__radio" [class.wrs__radio--selected]="queueOrder === 'APPOINTMENT_TIME'">
                <input type="radio" name="queueOrder" value="APPOINTMENT_TIME" [(ngModel)]="queueOrder" />
                <span><strong>Ordre des rendez-vous</strong><small>Les patients passent selon l’heure de leur rendez-vous.</small></span>
              </label>
              <label class="wrs__radio" [class.wrs__radio--selected]="queueOrder === 'ARRIVAL'">
                <input type="radio" name="queueOrder" value="ARRIVAL" [(ngModel)]="queueOrder" />
                <span><strong>Premier arrivé, premier servi</strong><small>Les patients passent selon leur heure d’arrivée.</small></span>
              </label>
            </fieldset>
          </oc-card>

          <oc-card title="Seuils d’attente" subtitle="Définissez quand une attente devient à surveiller, puis trop longue.">
            <div class="wrs__fields">
              <oc-field controlId="wrs-warning" label="Attente à surveiller à partir de" hint="Entre 5 et 120 minutes" [error]="warningError()">
                <span class="wrs__input">
                  <input id="wrs-warning" name="warning" type="number" inputmode="numeric" step="1" min="5" max="120"
                    [attr.aria-invalid]="warningError() !== null" [attr.aria-describedby]="'wrs-warning-hint'" [(ngModel)]="warning" />
                  <span class="wrs__suffix" aria-hidden="true">min</span>
                </span>
              </oc-field>
              <oc-field controlId="wrs-alert" label="Attente trop longue à partir de" hint="Supérieur au premier seuil, 240 minutes maximum" [error]="alertError()">
                <span class="wrs__input">
                  <input id="wrs-alert" name="alert" type="number" inputmode="numeric" step="1" min="6" max="240"
                    [attr.aria-invalid]="alertError() !== null" [attr.aria-describedby]="'wrs-alert-hint'" [(ngModel)]="alertAfter" />
                  <span class="wrs__suffix" aria-hidden="true">min</span>
                </span>
              </oc-field>
            </div>
          </oc-card>
        </form>
      }

      <div class="wrs__toast-region" role="status" aria-live="polite">
        @if (toast() !== null) {
          <p class="wrs__toast">{{ toast() }}</p>
        }
      </div>
    </div>
  `,
  styles: `
    :host { display: block; }
    .wrs { display: grid; min-width: 0; gap: var(--oc-space-5); }
    .wrs__toolbar { display: flex; align-items: center; justify-content: flex-end; gap: var(--oc-space-4); margin-bottom: var(--oc-space-3); }
    .wrs__loading { display: flex; align-items: center; justify-content: center; gap: var(--oc-space-3); min-height: 180px; color: var(--oc-color-text-muted); font-size: 13px; }
    .wrs__spinner { width: 24px; height: 24px; border: 2px solid var(--oc-color-border-default); border-top-color: var(--oc-color-brand-primary); border-radius: 50%; animation: wrs-spin 0.8s linear infinite; }
    @keyframes wrs-spin { to { transform: rotate(360deg); } }
    .wrs__feedback { margin: 0 0 var(--oc-space-3); padding: var(--oc-space-2) var(--oc-space-3); border-radius: var(--oc-radius-md); font-size: 13px; }
    .wrs__feedback--error { background: var(--oc-color-critical-surface); color: var(--oc-color-critical); }
    .wrs__cards { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: var(--oc-space-3); border: 0; margin: 0; padding: 0; min-width: 0; }
    .wrs__radio { display: flex; gap: var(--oc-space-3); align-items: flex-start; min-height: 44px; padding: var(--oc-space-3) var(--oc-space-4); border: 1px solid var(--oc-color-border-default); border-radius: var(--oc-radius-md); cursor: pointer; }
    .wrs__radio--selected { border-color: var(--oc-color-brand-primary); background: var(--oc-color-surface-default); }
    .wrs__radio span { display: grid; gap: 2px; }
    .wrs__radio small { color: var(--oc-color-text-muted); font-size: 13px; }
    .wrs__fields { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: var(--oc-space-4); }
    .wrs__input { display: flex; align-items: center; gap: var(--oc-space-2); max-width: 12rem; }
    .wrs__input input { min-height: 44px; width: 100%; padding: 0 var(--oc-space-3); border: 1px solid var(--oc-color-border-default); border-radius: var(--oc-radius-md); font: inherit; }
    .wrs__suffix { color: var(--oc-color-text-muted); font-size: 14px; }
    .wrs__toast-region { position: fixed; right: 1rem; bottom: 1rem; z-index: 1000; }
    .wrs__toast { margin: 0; padding: 0.75rem 1rem; border-radius: 12px; background: var(--oc-color-text-primary); color: #fff; box-shadow: 0 8px 24px rgb(16 32 42 / 20%); }
    @media (max-width: 720px) { .wrs__cards, .wrs__fields { grid-template-columns: minmax(0, 1fr); } }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class WaitingRoomSettingsSection {
  private readonly api = inject(WAITING_ROOM_API);
  private readonly document = inject(DOCUMENT);
  private toastTimer: ReturnType<typeof setTimeout> | number | null = null;

  protected readonly loading = signal(true);
  protected readonly loadError = signal<string | null>(null);
  protected readonly saving = signal(false);
  protected readonly message = signal<string | null>(null);
  protected readonly toast = signal<string | null>(null);
  protected queueOrder: WaitingRoomQueueOrder = 'APPOINTMENT_TIME';
  protected warning = 15;
  protected alertAfter = 30;

  constructor() {
    inject(DestroyRef).onDestroy(() => {
      if (this.toastTimer !== null) clearTimeout(this.toastTimer as ReturnType<typeof setTimeout>);
    });
    void this.load();
  }

  protected async load(): Promise<void> {
    this.loading.set(true);
    this.loadError.set(null);
    try {
      const settings = await firstValueFrom(this.api.getSettings());
      this.queueOrder = settings.queueOrder;
      this.warning = settings.waitWarningMinutes;
      this.alertAfter = settings.waitAlertMinutes;
    } catch (failure) {
      this.loadError.set(waitingRoomErrorMessage(failure));
    } finally {
      this.loading.set(false);
    }
  }

  protected warningError(): string | null {
    const warning = Number(this.warning);
    if (!Number.isInteger(warning)) return 'Saisissez un nombre entier de minutes.';
    return warning < WAIT_WARNING_MIN || warning > WAIT_WARNING_MAX
      ? `Le seuil doit être compris entre ${WAIT_WARNING_MIN} et ${WAIT_WARNING_MAX} minutes.`
      : null;
  }

  protected alertError(): string | null {
    const alert = Number(this.alertAfter);
    if (!Number.isInteger(alert)) return 'Saisissez un nombre entier de minutes.';
    if (alert <= Number(this.warning)) return 'Le seuil « trop longue » doit être supérieur au seuil « à surveiller ».';
    return alert > WAIT_ALERT_MAX ? `Le seuil « trop longue » ne peut pas dépasser ${WAIT_ALERT_MAX} minutes.` : null;
  }

  protected validation(): string | null {
    return this.warningError() ?? this.alertError();
  }

  protected async save(): Promise<void> {
    if (this.saving() || this.validation() !== null) return;
    this.saving.set(true);
    this.message.set(null);
    try {
      await firstValueFrom(
        this.api.saveSettings({ queueOrder: this.queueOrder, waitWarningMinutes: Number(this.warning), waitAlertMinutes: Number(this.alertAfter) }),
      );
      this.showToast('Paramètres enregistrés.');
    } catch (failure) {
      this.message.set(waitingRoomErrorMessage(failure));
    } finally {
      this.saving.set(false);
    }
  }

  private showToast(text: string): void {
    this.toast.set(text);
    if (this.toastTimer !== null) clearTimeout(this.toastTimer as ReturnType<typeof setTimeout>);
    this.toastTimer = this.document.defaultView?.setTimeout(() => this.toast.set(null), TOAST_MS) ?? null;
  }
}
