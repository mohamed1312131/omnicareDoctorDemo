import { ChangeDetectionStrategy, Component, DestroyRef, effect, inject, input, output, signal, untracked } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { Subject, catchError, debounceTime, distinctUntilChanged, of, switchMap, tap } from 'rxjs';

import { OcButton, OcSheet } from '../../../shared/ui';
import { PracticePatientForm } from '../patients/practice-patient-form';
import type { SecretaryPatientHit } from '../secretary/secretary-api.models';
import { SecretaryMeApiService } from '../secretary/secretary-api.service';
import { SecretaryPatientEdit } from '../secretary/secretary-patient-edit';
import type { PracticePatientDto } from '../practice-patient-api.models';
import { CalendarPreferencesStore } from '../calendar/calendar-preferences.store';
import { maskPhone, timeOf } from './waiting-room-format';
import { noScheduleMessage } from './waiting-room-errors';
import { WorkspaceCapabilities } from '../workspace-capabilities';
import { WaitingRoomStore } from './waiting-room.store';
import type { WaitingRoomPatientHit } from './waiting-room.models';

type Mode = 'search' | 'create' | 'edit' | 'extra-slot' | 'no-schedule' | 'day-closed';

/**
 * « Patient sans rendez-vous »: search a patient (GET /patients) and pick, or quick-create one
 * with the doctor's own « Nouveau patient » form (same component, same endpoint, same validation), then
 * the walk-in is sent with the returned patient id (contract v1.2). When the day is full
 * (409 WAITING_ROOM_DAY_FULL) the doctor is asked « Ouvrir un créneau à HH:mm ? » and the request is resent
 * with `allowExtraSlot: true`. With no weekly schedule (409 WAITING_ROOM_NO_SCHEDULE) a message links to the
 * schedule settings.
 */
@Component({
  selector: 'app-waiting-room-walk-in-drawer',
  imports: [FormsModule, RouterLink, OcSheet, OcButton, PracticePatientForm, SecretaryPatientEdit],
  template: `
    <oc-sheet
      [open]="open()"
      title="Patient sans rendez-vous"
      [description]="'Ajouter à la salle d’attente — ' + practiceName()"
      width="28rem"
      [hasFooter]="true"
      [submitting]="store.busy()"
      (dismissed)="close()"
    >
      @switch (mode()) {
        @case ('search') {
          <div class="wr-walk__field">
            <label for="wr-walk-search">Rechercher un patient</label>
            <input
              id="wr-walk-search"
              type="search"
              autocomplete="off"
              placeholder="Nom, prénom ou téléphone (2 caractères minimum)"
              [ngModel]="query()"
              (ngModelChange)="onQuery($event)"
            />
          </div>

          <div class="wr-walk__results" aria-live="polite">
            @if (searching()) {
              <p class="wr-walk__muted">Recherche…</p>
            } @else if (searchError()) {
              <p class="wr-walk__error" role="alert">La recherche a échoué. Réessayez.</p>
            } @else if (query().trim().length >= 2) {
              @if (hits().length === 0) {
                <p class="wr-walk__muted">Aucun patient trouvé.</p>
              } @else {
                <ul class="wr-walk__list">
                  @for (hit of hits(); track hit.patientId) {
                    <li>
                      <button
                        type="button"
                        class="wr-walk__hit"
                        [class.wr-walk__hit--picked]="picked()?.patientId === hit.patientId"
                        [attr.aria-pressed]="picked()?.patientId === hit.patientId"
                        (click)="picked.set(hit)"
                      >
                        <strong>{{ hit.displayName }}</strong>
                        @if (caps.allows('seePhone')) {
                          <span>{{ hit.phone === null ? 'Téléphone non renseigné' : (discreet() ? maskPhone(hit.phone) : hit.phone) }}</span>
                        }
                      </button>
                      @if (caps.isSecretary() && caps.allows('createPatient')) {
                        <button type="button" class="wr-walk__link" [attr.aria-label]="'Modifier ' + hit.displayName" (click)="startEdit(hit)">Modifier</button>
                      }
                    </li>
                  }
                </ul>
              }
            }
          </div>

          @if (caps.allows('createPatient')) {
            <p class="wr-walk__alt">
              Patient introuvable ?
              <button type="button" class="wr-walk__link" (click)="mode.set('create')">Créer un nouveau patient</button>
            </p>
          }
        }
        @case ('create') {
          <app-practice-patient-form
            submitLabel="Créer et ajouter à la salle d’attente"
            [prefill]="query()"
            (created)="onPatientCreated($event)"
            (useExisting)="onUseExisting($event)"
            (cancelled)="mode.set('search')"
          />
        }
        @case ('edit') {
          @if (editing(); as patient) {
            <app-secretary-patient-edit
              [patient]="patient"
              [canSeeContact]="caps.allows('seePhone')"
              (saved)="onEdited($event)"
              (stale)="refreshEditing()"
              (cancelled)="mode.set('search')"
            />
          }
        }
        @case ('extra-slot') {
          <div class="wr-walk__notice" role="alert">
            <h3>Ouvrir un créneau à {{ timeOf(extraSlotStart()) }} ?</h3>
            <p>La journée est complète : aucun créneau libre. Un créneau supplémentaire sera ouvert à {{ timeOf(extraSlotStart()) }} pour ce patient.</p>
          </div>
        }
        @case ('day-closed') {
          <div class="wr-walk__notice" role="alert">
            <p>Aucun créneau possible aujourd’hui : la journée est fermée dans vos horaires. Vous pouvez rouvrir une plage depuis le Calendrier.</p>
            @if (caps.allows('viewAgenda')) {
              <p><a class="wr-walk__settings" [routerLink]="['/doctor/calendar']">Ouvrir le Calendrier</a></p>
            }
          </div>
        }
        @case ('no-schedule') {
          <div class="wr-walk__notice" role="alert">
            <h3>{{ noScheduleText }}</h3>
            <p>Sans horaires de consultation, aucun créneau ne peut être proposé.</p>
            @if (caps.allows('editSchedule')) {
              <p><a class="wr-walk__settings" [routerLink]="['/doctor/settings']" [queryParams]="{ tab: 'schedule' }">Ouvrir les horaires de consultation</a></p>
            }
          </div>
        }
      }

      <div ocSheetFooter class="wr-walk__actions">
        @switch (mode()) {
          @case ('search') {
            <oc-button size="large" variant="primary" [disabled]="picked() === null || store.busy()" [loading]="store.busy()" (click)="submitPicked()">Ajouter à la salle d’attente</oc-button>
          }
          @case ('extra-slot') {
            <oc-button size="large" variant="primary" [disabled]="store.busy()" [loading]="store.busy()" (click)="confirmExtraSlot()">Ouvrir ce créneau</oc-button>
            <oc-button size="large" variant="secondary" [disabled]="store.busy()" (click)="mode.set(previousMode())">Retour</oc-button>
          }
        }
        <oc-button size="large" variant="quiet" [disabled]="store.busy()" (click)="close()">Fermer</oc-button>
      </div>
    </oc-sheet>
  `,
  styles: `
    .wr-walk__field { display: grid; gap: 0.375rem; margin-bottom: 1rem; }
    .wr-walk__field label { font-weight: 600; color: var(--oc-text-strong); }
    .wr-walk__field input { min-height: 44px; padding: 0 0.75rem; border: 1px solid var(--oc-border); border-radius: 10px; font: inherit; }
    .wr-walk__list { list-style: none; margin: 0; padding: 0; display: grid; gap: 0.5rem; }
    .wr-walk__list li { display: flex; gap: 0.5rem; align-items: center; }
    .wr-walk__hit { flex: 1; width: 100%; min-height: 44px; display: flex; justify-content: space-between; gap: 1rem; padding: 0.5rem 0.75rem; border: 1px solid var(--oc-border); border-radius: 10px; background: var(--oc-surface); font: inherit; text-align: left; cursor: pointer; }
    .wr-walk__hit--picked { border-color: var(--oc-primary-dark); background: var(--oc-primary-tint); }
    .wr-walk__muted { color: var(--oc-text-muted); }
    .wr-walk__error { color: var(--oc-error-dark); }
    .wr-walk__alt { margin-top: 1.25rem; color: var(--oc-text-muted); }
    .wr-walk__link { min-height: 44px; padding: 0 0.25rem; border: 0; background: none; color: var(--oc-primary-dark); font: inherit; font-weight: 600; text-decoration: underline; cursor: pointer; }
    .wr-walk__notice { padding: 1rem; border-radius: 12px; background: var(--oc-amber-tint); color: var(--oc-amber-dark); }
    .wr-walk__notice h3 { margin: 0 0 0.5rem; }
    .wr-walk__settings { color: var(--oc-primary-dark); font-weight: 600; display: inline-flex; align-items: center; min-height: 44px; }
    .wr-walk__actions { display: flex; flex-wrap: wrap; gap: 0.5rem; }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class WaitingRoomWalkInDrawer {
  protected readonly store = inject(WaitingRoomStore);
  protected readonly caps = inject(WorkspaceCapabilities);
  private readonly preferences = inject(CalendarPreferencesStore);
  private readonly destroyRef = inject(DestroyRef);

  readonly open = input(false);
  readonly practiceName = input('');
  readonly closed = output<void>();

  protected readonly discreet = this.preferences.discreet;
  protected readonly timeOf = timeOf;
  protected readonly maskPhone = maskPhone;
  protected readonly mode = signal<Mode>('search');
  protected readonly previousMode = signal<Mode>('search');
  protected readonly query = signal('');
  protected readonly hits = signal<readonly WaitingRoomPatientHit[]>([]);
  protected readonly searching = signal(false);
  protected readonly searchError = signal(false);
  protected readonly picked = signal<WaitingRoomPatientHit | null>(null);
  protected readonly extraSlotStart = signal('');
  protected readonly noScheduleText = noScheduleMessage();
  protected readonly editing = signal<SecretaryPatientHit | null>(null);
  protected readonly editMessage = signal<string | null>(null);
  private readonly secretaryApi = inject(SecretaryMeApiService);

  private readonly queries = new Subject<string>();
  private lastRequest: { readonly patientId: string } | null = null;

  constructor() {
    this.queries
      .pipe(
        debounceTime(300),
        distinctUntilChanged(),
        tap((text) => {
          this.searchError.set(false);
          this.picked.set(null);
          if (text.trim().length < 2) this.hits.set([]);
        }),
        switchMap((text) => {
          if (text.trim().length < 2) return of(null);
          this.searching.set(true);
          return this.store.searchPatients(text.trim()).pipe(
            catchError(() => {
              this.searchError.set(true);
              return of([] as readonly WaitingRoomPatientHit[]);
            }),
          );
        }),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe((result) => {
        this.searching.set(false);
        if (result !== null) this.hits.set(result);
      });

    // Every opening starts from a clean drawer.
    effect(() => {
      if (this.open()) untracked(() => this.reset());
    });
  }

  protected onQuery(value: string): void {
    this.query.set(value);
    this.queries.next(value);
  }

  /**
   * « Modifier »: her edit needs the administrative identity and `contactVersion`, which only `GET /secretary/patients`
   * (CREATE_PATIENT) carries. A patient linked to an OmniCare account is not editable by her.
   */
  protected startEdit(hit: WaitingRoomPatientHit): void {
    this.loadEditing(hit.patientId, true);
  }

  protected refreshEditing(): void {
    const current = this.editing();
    if (current !== null) this.loadEditing(current.patientId, false);
  }

  private loadEditing(patientId: string, openForm: boolean): void {
    this.secretaryApi.searchPatients(this.query()).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (found) => {
        const patient = found.find((item) => item.patientId === patientId);
        if (patient === undefined || patient.editable !== true || patient.contactVersion === undefined) {
          this.searchError.set(true);
          return;
        }
        this.editing.set(patient);
        if (openForm) this.mode.set('edit');
      },
      error: () => this.searchError.set(true),
    });
  }

  protected onEdited(patient: SecretaryPatientHit): void {
    this.editing.set(patient);
    this.hits.update((list) => list.map((hit) => (hit.patientId === patient.patientId ? { ...hit, displayName: patient.displayName, phone: patient.phone ?? hit.phone } : hit)));
    this.mode.set('search');
  }

  protected async submitPicked(): Promise<void> {
    const hit = this.picked();
    if (hit === null) return;
    this.previousMode.set('search');
    await this.send({ patientId: hit.patientId });
  }

  /**
   * The patient was created by the doctor's own form (existing endpoint). It becomes the picked patient first,
   * so if the walk-in then fails the doctor can retry without creating the patient again.
   */
  protected async onPatientCreated(patient: PracticePatientDto): Promise<void> {
    const displayName = `${patient.firstName} ${patient.lastName}`.trim();
    const hit: WaitingRoomPatientHit = {
      patientId: patient.id,
      displayName,
      initials: [patient.firstName, patient.lastName].map((part) => part.trim()[0]?.toLocaleUpperCase('fr-FR') ?? '').join(''),
      phone: patient.phone,
    };
    this.hits.set([hit]);
    this.query.set(displayName);
    this.picked.set(hit);
    this.mode.set('search');
    this.previousMode.set('search');
    await this.send({ patientId: patient.id });
  }

  /** The form found a similar existing patient and the doctor chose them. */
  protected async onUseExisting(patientId: string): Promise<void> {
    this.previousMode.set('search');
    this.mode.set('search');
    await this.send({ patientId });
  }

  protected async confirmExtraSlot(): Promise<void> {
    if (this.lastRequest === null) return;
    await this.send(this.lastRequest, true);
  }

  protected close(): void {
    if (!this.store.busy()) this.closed.emit();
  }

  private async send(request: NonNullable<WaitingRoomWalkInDrawer['lastRequest']>, allowExtraSlot = false): Promise<void> {
    this.lastRequest = request;
    const outcome = await this.store.walkIn({ ...request, allowExtraSlot });
    if (outcome === null) return;
    if (outcome.kind === 'CREATED') {
      this.closed.emit();
    } else if (outcome.kind === 'NO_SCHEDULE') {
      this.mode.set('no-schedule');
    } else if (outcome.kind === 'DAY_CLOSED') {
      this.mode.set('day-closed');
    } else {
      this.extraSlotStart.set(outcome.extraSlotStart);
      this.mode.set('extra-slot');
    }
  }

  private reset(): void {
    this.mode.set('search');
    this.query.set('');
    this.hits.set([]);
    this.picked.set(null);
    this.searching.set(false);
    this.searchError.set(false);
    this.extraSlotStart.set('');
    this.editing.set(null);
    this.lastRequest = null;
  }
}
