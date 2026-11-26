import { ChangeDetectionStrategy, Component, computed, inject, input, output } from '@angular/core';
import { RouterLink } from '@angular/router';

import { OcButton, OcSheet } from '../../../shared/ui';
import { patientLabel } from '../calendar/calendar-privacy';
import { WorkspaceCapabilities } from '../workspace-capabilities';
import type { BoardColumnId } from './waiting-room-board.rules';
import { discreetMask, levelLabel, minutesLabel, telHref, timeOf } from './waiting-room-format';
import type { WaitingRoomExpectedEntry, WaitingRoomQueueEntry } from './waiting-room.models';

export type PatientPanelTarget =
  | { readonly kind: 'queue'; readonly entry: WaitingRoomQueueEntry | null }
  | { readonly kind: 'expected'; readonly entry: WaitingRoomExpectedEntry | null }
  | null;

/** Side drawer for one waiting or expected patient: details and every action the contract offers. */
@Component({
  selector: 'app-waiting-room-patient-panel',
  imports: [OcSheet, OcButton, RouterLink],
  template: `
    <oc-sheet
      [open]="queueEntry() !== null || expectedEntry() !== null"
      [title]="title()"
      width="26rem"
      [hasFooter]="true"
      (dismissed)="closed.emit()"
    >
      @if (queueEntry(); as entry) {
        <dl class="wr-panel__details">
          <dt>Rendez-vous</dt><dd>{{ timeOf(entry.appointmentStart) }}</dd>
          <dt>Arrivée</dt><dd>{{ timeOf(entry.arrivedAt) }}</dd>
          <dt>Attente</dt><dd [class]="'wr-panel__level wr-panel__level--' + entry.waitLevel.toLowerCase()">{{ minutesLabel(entry.waitMinutes) }} · {{ levelLabel(entry.waitLevel) }}</dd>
          @if (caps.allows('seeMotif')) { <dt>Motif</dt><dd>{{ motif(entry.patient.motif) }}</dd> }
          @if (caps.allows('seePhone')) { <dt>Téléphone</dt><dd>{{ phone(entry.patient.phone) }}</dd> }
          @if (entry.calledAt !== null) { <dt>Appelé</dt><dd>à {{ timeOf(entry.calledAt) }}</dd> }
        </dl>
      } @else if (expectedEntry(); as entry) {
        <dl class="wr-panel__details">
          <dt>Rendez-vous</dt><dd>{{ timeOf(entry.appointmentStart) }}</dd>
          @if (entry.lateMinutes !== null) { <dt>Retard</dt><dd>{{ minutesLabel(entry.lateMinutes) }}</dd> }
          @if (caps.allows('seeMotif')) { <dt>Motif</dt><dd>{{ motif(entry.patient.motif) }}</dd> }
          @if (caps.allows('seePhone')) { <dt>Téléphone</dt><dd>{{ phone(entry.patient.phone) }}</dd> }
        </dl>
      }

      @if (journey().length > 0) {
        <ol class="wr-panel__journey" aria-label="Parcours du patient">
          @for (step of journey(); track step.label) {
            <li [class.wr-panel__step--on]="step.reached">
              <span class="wr-panel__step-dot" aria-hidden="true"></span>
              <span class="wr-panel__step-label">{{ step.label }}</span>
              <span class="wr-panel__step-time">{{ step.time ?? '—' }}</span>
            </li>
          }
        </ol>
      }

      @if (moves().length > 0) {
        <label class="wr-panel__move">
          <span>Déplacer vers…</span>
          <select aria-label="Déplacer vers…" [disabled]="busy()" (change)="onMove($event)">
            <option value="">Déplacer vers…</option>
            @for (option of moves(); track option.id) {
              <option [value]="option.id" [disabled]="option.disabled">{{ option.text }}</option>
            }
          </select>
        </label>
      }

      <p class="wr-panel__links">
        @if (phoneNumber(); as number) {
          <a class="wr-panel__call" [href]="tel(number)">Appeler</a>
        }
        @if (caps.allows('openPatientFile') && patientId(); as id) {
          <a class="wr-panel__file" [routerLink]="['/doctor/patient', id]">Voir le dossier</a>
        }
      </p>

      <div ocSheetFooter class="wr-panel__actions">
        @if (queueEntry(); as entry) {
          @if (caps.allows('callPatient')) {
            <oc-button size="large" variant="primary" [disabled]="busy()" (click)="bringInEntry.emit(entry)">{{ entry.calledAt !== null ? 'Rappeler' : 'Faire entrer' }}</oc-button>
          }
          <oc-button size="large" variant="outline" [disabled]="busy()" (click)="deferEntry.emit(entry)">Passer en fin de file</oc-button>
          @if (entry.calledAt === null) {
            <oc-button size="large" variant="outline" [disabled]="busy()" (click)="undoEntry.emit(entry)">Annuler l’arrivée</oc-button>
          }
          <oc-button size="large" variant="destructive" [disabled]="busy()" (click)="leaveEntry.emit(entry)">Retirer de la salle d’attente</oc-button>
        } @else if (expectedEntry(); as entry) {
          <oc-button size="large" variant="primary" [disabled]="busy()" (click)="checkInEntry.emit(entry)">Marquer arrivé</oc-button>
          @if (entry.canMarkAbsent) {
            <oc-button size="large" variant="destructive" [disabled]="busy()" (click)="absentEntry.emit(entry)">Marquer absent</oc-button>
          }
        }
      </div>
    </oc-sheet>
  `,
  styles: `
    .wr-panel__details { display: grid; grid-template-columns: 9rem 1fr; gap: 0.75rem 1rem; margin: 0; }
    .wr-panel__details dt { color: var(--oc-text-muted); }
    .wr-panel__details dd { margin: 0; color: var(--oc-text-strong); font-weight: 600; }
    .wr-panel__level--warning { color: var(--oc-amber-dark); }
    .wr-panel__level--alert { color: var(--oc-error-dark); }
    .wr-panel__journey { list-style: none; display: grid; gap: 0.5rem; margin: 1.5rem 0 0; padding: 0; }
    .wr-panel__journey li { display: grid; grid-template-columns: 1rem 1fr auto; align-items: center; gap: 0.5rem; color: var(--oc-text-muted); }
    .wr-panel__step-dot { width: 0.625rem; height: 0.625rem; border-radius: 50%; border: 2px solid var(--oc-border); }
    .wr-panel__step--on { color: var(--oc-text-strong); font-weight: 600; }
    .wr-panel__step--on .wr-panel__step-dot { background: var(--oc-primary-dark); border-color: var(--oc-primary-dark); }
    .wr-panel__step-time { font-variant-numeric: tabular-nums; }
    .wr-panel__move { display: grid; gap: 0.375rem; margin-top: 1.5rem; font-weight: 600; color: var(--oc-text-strong); }
    .wr-panel__move select { min-height: 44px; padding: 0 0.75rem; border: 1px solid var(--oc-border); border-radius: 10px; background: var(--oc-surface); font: inherit; font-weight: 400; }
    .wr-panel__links { display: flex; flex-wrap: wrap; gap: 1rem; margin: 1rem 0 0; }
    .wr-panel__file, .wr-panel__call { color: var(--oc-primary-dark); font-weight: 600; display: inline-flex; align-items: center; min-height: 44px; }
    .wr-panel__actions { display: flex; flex-wrap: wrap; gap: 0.5rem; }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class WaitingRoomPatientPanel {
  readonly target = input<PatientPanelTarget>(null);
  readonly discreet = input(false);
  readonly busy = input(false);
  readonly consultationRunning = input(false);
  /** Prévu → Arrivé → Appelé → Consultation → Terminé, with the times reached. */
  readonly journey = input<readonly { readonly label: string; readonly time: string | null; readonly reached: boolean }[]>([]);
  /** « Déplacer vers… » options (same rules as the Tableau). */
  readonly moves = input<readonly { readonly id: BoardColumnId; readonly text: string; readonly disabled: boolean }[]>([]);
  readonly moveTo = output<BoardColumnId>();
  readonly closed = output<void>();
  readonly bringInEntry = output<WaitingRoomQueueEntry>();
  readonly deferEntry = output<WaitingRoomQueueEntry>();
  readonly leaveEntry = output<WaitingRoomQueueEntry>();
  readonly undoEntry = output<WaitingRoomQueueEntry>();
  readonly checkInEntry = output<WaitingRoomExpectedEntry>();
  readonly absentEntry = output<WaitingRoomExpectedEntry>();

  protected readonly timeOf = timeOf;
  protected readonly minutesLabel = minutesLabel;
  protected readonly levelLabel = levelLabel;
  protected readonly tel = telHref;
  protected readonly caps = inject(WorkspaceCapabilities);

  protected readonly queueEntry = computed(() => {
    const target = this.target();
    return target?.kind === 'queue' ? target.entry : null;
  });
  protected readonly expectedEntry = computed(() => {
    const target = this.target();
    return target?.kind === 'expected' ? target.entry : null;
  });
  protected readonly patient = computed(() => this.queueEntry()?.patient ?? this.expectedEntry()?.patient ?? null);
  protected readonly title = computed(() => {
    const patient = this.patient();
    return patient === null ? 'Patient' : patientLabel(patient.displayName, this.discreet());
  });
  /** « Appeler » (tel:) only with a phone, and never in Mode discret. */
  protected readonly phoneNumber = computed(() =>
    this.discreet() || !this.caps.allows('seePhone') ? null : (this.patient()?.phone ?? null),
  );
  protected onMove(event: Event): void {
    const select = event.target as HTMLSelectElement;
    const value = select.value as BoardColumnId | '';
    select.value = '';
    if (value !== '') this.moveTo.emit(value);
  }
  protected readonly patientId = computed(() => this.patient()?.patientId ?? null);

  protected motif(value: string | null): string {
    if (this.discreet()) return discreetMask();
    return value ?? 'Non renseigné';
  }

  protected phone(value: string | null): string {
    if (this.discreet()) return discreetMask();
    return value ?? 'Non renseigné';
  }
}
