import { ChangeDetectionStrategy, Component, inject, input, output, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { NzInputModule } from 'ng-zorro-antd/input';
import { NzModalModule } from 'ng-zorro-antd/modal';

import { OcButton } from '../../../../shared/ui';
import { PracticeLocationApiService } from '../../settings/practice-location-api.service';
import {
  defaultSecretaryPermissions,
  DoctorStaffItem,
  PracticeRef,
  SecretaryPermission,
} from '../secretary-api.models';
import { SecretaryApiService } from '../secretary-api.service';
import { permissionSaveErrorMessage, secretaryErrorCode, secretaryErrorMessage } from '../secretary-page-utils';
import { CabinetChoice, SecretaryCabinetPicker, SecretaryPermissionPicker, isCabinetChoiceValid } from '../secretary-pickers';

/**
 * « Inviter une secrétaire ». The dialog calls the API itself and stays open until the server answers; every
 * error code is shown inside the dialog in French (the e-mail one under the e-mail field).
 */
@Component({
  selector: 'app-invite-dialog',
  imports: [ReactiveFormsModule, NzInputModule, NzModalModule, OcButton, SecretaryPermissionPicker, SecretaryCabinetPicker],
  template: `
    <nz-modal
      [nzVisible]="open()"
      nzTitle="Inviter une secrétaire"
      [nzFooter]="null"
      [nzClosable]="!inviting()"
      [nzMaskClosable]="!inviting()"
      [nzKeyboard]="!inviting()"
      nzWidth="560px"
      (nzOnCancel)="cancel()"
    >
      <ng-template nzModalContent>
        <form class="dialog-form" [formGroup]="form" (ngSubmit)="submit()" novalidate>
          <div class="dialog-form__row">
            <label class="dialog-form__field" for="invite-first-name">
              <span>Prénom <span class="dialog-form__optional">(facultatif)</span></span>
              <input id="invite-first-name" nz-input type="text" formControlName="firstName" autocomplete="off" />
              @if (showError('firstName')) { <small class="dialog-form__error">Le prénom est trop long (80 caractères maximum).</small> }
            </label>
            <label class="dialog-form__field" for="invite-last-name">
              <span>Nom <span class="dialog-form__optional">(facultatif)</span></span>
              <input id="invite-last-name" nz-input type="text" formControlName="lastName" autocomplete="off" />
              @if (showError('lastName')) { <small class="dialog-form__error">Le nom est trop long (80 caractères maximum).</small> }
            </label>
          </div>

          <label class="dialog-form__field" for="invite-email">
            <span>Adresse e-mail <abbr title="obligatoire">*</abbr></span>
            <input id="invite-email" nz-input type="email" formControlName="email" autocomplete="off" placeholder="assistante@cabinet.tn"
              [nzStatus]="emailError() || showError('email') ? 'error' : ''" />
            @if (emailError(); as message) {
              <small class="dialog-form__error" role="alert">{{ message }}</small>
            } @else if (showError('email')) {
              <small class="dialog-form__error">Saisissez une adresse e-mail valide.</small>
            }
          </label>

          <app-secretary-permission-picker [grouped]="grouped()" [selected]="permissions()" [disabled]="inviting()" (selectedChange)="permissions.set($event)" />
          @if (submitted() && permissions().length === 0) {
            <p class="dialog-form__error">Accordez au moins une permission.</p>
          }

          <app-secretary-cabinet-picker [practices]="practices()" [choice]="choice()" [disabled]="inviting()" (choiceChange)="choice.set($event)" />
          @if (practicesError(); as message) {
            <p class="dialog-form__error" role="alert">{{ message }}</p>
          }

          <p class="dialog-form__hint">
            Elle recevra un lien pour choisir son mot de passe. L’accès aux dossiers médicaux, aux consultations, aux ordonnances et aux documents n’est jamais délégué.
          </p>

          @if (formError(); as message) {
            <p class="dialog-form__banner" role="alert">{{ message }}</p>
          }

          <div class="dialog-form__actions">
            <oc-button variant="secondary" [disabled]="inviting()" (click)="cancel()">Annuler</oc-button>
            <oc-button variant="primary" type="submit" [loading]="inviting()" [disabled]="inviting()">Envoyer l’invitation</oc-button>
          </div>
        </form>
      </ng-template>
    </nz-modal>
  `,
  styleUrl: './team-dialogs.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class InviteDialog {
  private readonly api = inject(SecretaryApiService);
  private readonly locations = inject(PracticeLocationApiService);
  private readonly formBuilder = inject(FormBuilder);

  readonly open = input.required<boolean>();
  /** Paramètres V2: permissions in readable blocks. */
  readonly grouped = input(false);
  readonly invited = output<DoctorStaffItem>();
  readonly closed = output<void>();

  readonly form = this.formBuilder.nonNullable.group({
    firstName: ['', [Validators.maxLength(80)]],
    lastName: ['', [Validators.maxLength(80)]],
    email: ['', [Validators.required, Validators.email]],
  });
  readonly permissions = signal<readonly SecretaryPermission[]>([...defaultSecretaryPermissions()]);
  readonly choice = signal<CabinetChoice>({ allPracticeLocations: true, practiceLocationIds: [] });
  readonly practices = signal<readonly PracticeRef[]>([]);
  readonly practicesError = signal<string | null>(null);
  readonly inviting = signal(false);
  readonly submitted = signal(false);
  readonly formError = signal<string | null>(null);
  readonly emailError = signal<string | null>(null);

  constructor() {
    this.locations.list().subscribe({
      next: (list) => this.practices.set(list.filter((location) => location.active).map((location) => ({ id: location.id, name: location.name }))),
      error: () => this.practicesError.set('Vos cabinets n’ont pas pu être chargés. Vous pouvez inviter pour « Tous les cabinets ».'),
    });
  }

  protected showError(name: 'firstName' | 'lastName' | 'email'): boolean {
    const control = this.form.controls[name];
    return control.invalid && (control.touched || this.submitted());
  }

  submit(): void {
    if (this.inviting()) return;
    this.submitted.set(true);
    this.form.markAllAsTouched();
    this.formError.set(null);
    this.emailError.set(null);
    if (this.form.invalid || this.permissions().length === 0 || !isCabinetChoiceValid(this.choice())) return;

    const { firstName, lastName, email } = this.form.getRawValue();
    const choice = this.choice();
    this.inviting.set(true);
    this.api
      .invite({
        email: email.trim(),
        firstName: firstName.trim() || null,
        lastName: lastName.trim() || null,
        permissions: this.permissions(),
        allPracticeLocations: choice.allPracticeLocations,
        practiceLocationIds: choice.allPracticeLocations ? [] : choice.practiceLocationIds,
      })
      .subscribe({
        next: (item) => {
          this.inviting.set(false);
          this.invited.emit(item);
        },
        error: (error: unknown) => {
          this.inviting.set(false);
          if (secretaryErrorCode(error) === 'SECRETARY_EMAIL_ALREADY_REGISTERED') {
            this.emailError.set(secretaryErrorMessage(error));
          } else {
            this.formError.set(permissionSaveErrorMessage(error));
          }
        },
      });
  }

  cancel(): void {
    if (!this.inviting()) this.closed.emit();
  }
}
