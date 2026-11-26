import { HttpErrorResponse } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, DestroyRef, OnInit, computed, inject, input, output, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';

import { OcButton, OcDateField } from '../../../shared/ui';
import {
  type ContactField,
  type ContactForm,
  contactChanges,
  contactFormFrom,
  validateContact,
} from '../patient-chart/chart-contact-card';
import { PatientChartApiService, newChartIdempotencyKey } from '../patient-chart/patient-chart-api.service';
import type { SecretaryPatientHit } from './secretary-api.models';
import { secretaryErrorCode } from './secretary-page-utils';

function todayInTunis(now = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Tunis', year: 'numeric', month: '2-digit', day: '2-digit' }).format(now);
}

/**
 * Administrative edit of one of her doctor's patients (`PATCH /patients/{id}/contact`, CREATE_PATIENT). It starts from
 * the hit of `GET /secretary/patients`: `contactVersion` is the `expectedVersion`. Phone, e-mail and address exist only with
 * VIEW_PATIENT_CONTACT (the server never sends them otherwise, and they are neither shown nor sent). No clinical field.
 */
@Component({
  selector: 'app-secretary-patient-edit',
  imports: [FormsModule, OcButton, OcDateField],
  template: `
    <form class="spe" (ngSubmit)="save()" novalidate aria-label="Modifier les informations du patient">
      <h3 class="spe__title">{{ patient().displayName }}</h3>
      @if (showContact()) {
        <label class="spe__field">Téléphone
          <input id="spe-phone" name="phone" type="tel" autocomplete="off" [ngModel]="form().phone" (ngModelChange)="patch({ phone: $event })" />
          @if (error('phone'); as message) { <small class="spe__error" role="alert">{{ message }}</small> }
        </label>
        <label class="spe__field">E-mail
          <input id="spe-email" name="email" type="email" autocomplete="off" [ngModel]="form().email" (ngModelChange)="patch({ email: $event })" />
          @if (error('email'); as message) { <small class="spe__error" role="alert">{{ message }}</small> }
        </label>
        <label class="spe__field">Adresse
          <textarea id="spe-address" name="address" rows="2" [ngModel]="form().address" (ngModelChange)="patch({ address: $event })"></textarea>
          @if (error('address'); as message) { <small class="spe__error" role="alert">{{ message }}</small> }
        </label>
      }
      <label class="spe__field">Identifiant de pratique
        <input id="spe-identifier" name="practiceIdentifier" autocomplete="off" [ngModel]="form().practiceIdentifier" (ngModelChange)="patch({ practiceIdentifier: $event })" />
        @if (error('practiceIdentifier'); as message) { <small class="spe__error" role="alert">{{ message }}</small> }
      </label>
      <div class="spe__field">
        @if (form().approximate) {
          <label for="spe-age">Âge approximatif (ans)</label>
          <input id="spe-age" name="approximateAgeYears" type="number" min="0" max="130" inputmode="numeric" [ngModel]="form().approximateAgeYears" (ngModelChange)="patch({ approximateAgeYears: ageText($event) })" />
          @if (error('approximateAgeYears'); as message) { <small class="spe__error" role="alert">{{ message }}</small> }
        } @else {
          <label for="spe-dob">Date de naissance</label>
          <oc-date-field controlId="spe-dob" ariaLabel="Date de naissance" [value]="form().dateOfBirth" [max]="today" [invalid]="!!error('dateOfBirth')" (valueChange)="patch({ dateOfBirth: $event })" />
          @if (error('dateOfBirth'); as message) { <small class="spe__error" role="alert">{{ message }}</small> }
        }
        <label class="spe__check"><input type="checkbox" name="approximate" [ngModel]="form().approximate" (ngModelChange)="patch({ approximate: $event })" /> Âge approximatif</label>
      </div>
      @if (message(); as text) { <p class="spe__error" role="alert">{{ text }}</p> }
      <div class="spe__actions">
        <oc-button variant="secondary" [disabled]="saving()" (click)="cancelled.emit()">Annuler</oc-button>
        <oc-button variant="primary" type="submit" [loading]="saving()">Enregistrer</oc-button>
      </div>
    </form>
  `,
  styles: `
    .spe { display: grid; gap: 0.75rem; }
    .spe__title { margin: 0; font-size: 1.125rem; color: var(--oc-text-strong); }
    .spe__field { display: grid; gap: 0.25rem; font-weight: 600; color: var(--oc-text-strong); }
    .spe__field input:not([type='checkbox']), .spe__field textarea { min-height: 44px; padding: 0 0.75rem; border: 1px solid var(--oc-border); border-radius: 10px; font: inherit; font-weight: 400; }
    .spe__field textarea { padding: 0.5rem 0.75rem; }
    .spe__check { display: inline-flex; align-items: center; gap: 0.5rem; font-weight: 400; min-height: 44px; }
    .spe__error { margin: 0; color: var(--oc-error-dark); font-weight: 600; }
    .spe__actions { display: flex; flex-wrap: wrap; gap: 0.5rem; justify-content: flex-end; }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SecretaryPatientEdit implements OnInit {
  private readonly api = inject(PatientChartApiService);
  private readonly destroyRef = inject(DestroyRef);
  private key: { readonly signature: string; readonly value: string } | null = null;

  readonly patient = input.required<SecretaryPatientHit>();
  /** VIEW_PATIENT_CONTACT: phone, e-mail and address are shown and editable only then. */
  readonly canSeeContact = input(false);
  /** The patient as the server now has it (same shape as the search hit, new `contactVersion`). */
  readonly saved = output<SecretaryPatientHit>();
  readonly cancelled = output<void>();
  /** 409 PATIENT_CONTACT_VERSION_CONFLICT: the caller searches again to get the fresh `contactVersion`. */
  readonly stale = output<void>();

  protected readonly today = todayInTunis();
  protected readonly showContact = computed(() => this.canSeeContact());
  protected readonly saving = signal(false);
  protected readonly message = signal<string | null>(null);
  private readonly submitted = signal(false);
  protected readonly form = signal<ContactForm>(contactFormFrom({
    firstName: '', lastName: '', fullName: '', ageYears: null, ageApproximate: false, sex: null, dateOfBirth: null,
    phone: null, email: null, address: null, practiceIdentifier: null,
  }));
  private initial: ContactForm | null = null;
  private readonly errors = computed(() => validateContact(this.form(), this.today));

  ngOnInit(): void {
    const hit = this.patient();
    const identity = {
      firstName: hit.firstName ?? '', lastName: hit.lastName ?? '', fullName: hit.displayName, sex: null,
      dateOfBirth: hit.dateOfBirth ?? null, ageYears: hit.approximateAgeYears ?? null, ageApproximate: hit.dateOfBirth == null && hit.approximateAgeYears != null,
      // Contact fields are blank without VIEW_PATIENT_CONTACT and then stay out of the change set.
      phone: this.canSeeContact() ? (hit.phone ?? null) : null,
      email: this.canSeeContact() ? (hit.email ?? null) : null,
      address: this.canSeeContact() ? (hit.address ?? null) : null,
      practiceIdentifier: hit.practiceIdentifier ?? null,
    };
    this.initial = contactFormFrom(identity);
    this.form.set(this.initial);
  }

  protected error(field: ContactField): string | null {
    if (!this.submitted()) return null;
    if (!this.canSeeContact() && (field === 'phone' || field === 'email' || field === 'address')) return null;
    return this.errors()[field] ?? null;
  }

  protected patch(change: Partial<ContactForm>): void {
    this.form.update((form) => ({ ...form, ...change }));
  }

  protected ageText(value: unknown): string {
    return value === null || value === undefined ? '' : String(value);
  }

  protected save(): void {
    if (this.saving() || this.initial === null) return;
    this.submitted.set(true);
    const blocking = Object.entries(this.errors()).some(([field]) => this.canSeeContact() || !['phone', 'email', 'address'].includes(field));
    if (blocking) return;
    const request = contactChanges(this.initial, this.form(), this.patient().contactVersion ?? 0);
    if (request === null) {
      this.cancelled.emit();
      return;
    }
    const signature = JSON.stringify(request);
    if (this.key?.signature !== signature) this.key = { signature, value: newChartIdempotencyKey('secretary-contact') };
    this.saving.set(true);
    this.message.set(null);
    this.api.updateContact(this.patient().patientId, request, this.key.value).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (response) => {
        this.saving.set(false);
        this.key = null;
        const identity = response.identity;
        this.saved.emit({
          ...this.patient(),
          firstName: identity.firstName,
          lastName: identity.lastName,
          displayName: identity.fullName || this.patient().displayName,
          dateOfBirth: identity.dateOfBirth,
          approximateAgeYears: identity.dateOfBirth === null ? identity.ageYears : null,
          practiceIdentifier: identity.practiceIdentifier,
          contactVersion: response.contactVersion,
          // Phone, e-mail and address come back null without VIEW_PATIENT_CONTACT: keep them absent, never « effacé ».
          ...(this.canSeeContact() ? { phone: identity.phone, email: identity.email, address: identity.address } : {}),
        });
      },
      error: (raw: unknown) => {
        this.saving.set(false);
        if (!(raw instanceof HttpErrorResponse && (raw.status === 0 || raw.status >= 500))) this.key = null;
        if (raw instanceof HttpErrorResponse && secretaryErrorCode(raw) === 'PATIENT_CONTACT_VERSION_CONFLICT') {
          this.message.set('Ce patient a été modifié ailleurs. Fiche mise à jour, vérifiez puis réessayez.');
          this.stale.emit();
          return;
        }
        this.message.set(
          raw instanceof HttpErrorResponse && raw.status === 403
            ? 'Vous ne pouvez pas modifier ce patient.'
            : raw instanceof HttpErrorResponse && raw.status === 404
              ? 'Patient introuvable ou hors de votre périmètre.'
              : 'Les informations n’ont pas pu être enregistrées. Réessayez.',
        );
      },
    });
  }
}
