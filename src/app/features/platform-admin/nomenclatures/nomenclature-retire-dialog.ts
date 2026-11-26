import { ChangeDetectionStrategy, Component, effect, input, model, output, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormControl, ReactiveFormsModule } from '@angular/forms';
import { NzModalModule } from 'ng-zorro-antd/modal';

import { OcButton } from '../../../shared/ui';
import { NomenclatureRelease } from './nomenclature-api.models';
import { REASON_MAX, formatDay, reasonError } from './nomenclature-format';

/**
 * « Retirer » a published version (§15: wrong file). Reason required (5–300 characters). The only
 * version in force today cannot be retired: the dialog says so and points to « Remplacer la version
 * en vigueur » in the publish dialog instead of letting the admin hit the server refusal.
 */
@Component({
  selector: 'app-nomenclature-retire-dialog',
  imports: [ReactiveFormsModule, NzModalModule, OcButton],
  template: `
    <nz-modal
      [nzVisible]="open()"
      [nzTitle]="'Retirer la version ' + release().label"
      [nzClosable]="!submitting()"
      [nzMaskClosable]="false"
      [nzFooter]="footer"
      nzWidth="520px"
      (nzOnCancel)="close()"
    >
      <ng-container *nzModalContent>
        <div class="dialog-form" data-testid="retire-form">
          @if (onlyInForce()) {
            <p class="request-error" role="alert" data-testid="retire-refused">
              Cette version est la seule en vigueur : elle ne peut pas être retirée, sinon les médecins n’auraient plus de liste.
              Pour la corriger, importez la bonne liste puis publiez-la en cochant « Remplacer la version en vigueur ».
            </p>
          } @else {
            <p class="dialog-note">
              {{ release().label }} (à partir du {{ effectiveDay() }}) ne sera plus proposée aux médecins. Elle reste dans l’historique
              et les demandes déjà enregistrées gardent leur code. Sa date d’effet redevient libre.
            </p>
            <div class="field">
              <label for="retire-reason">Raison du retrait</label>
              <textarea id="retire-reason" rows="3" [formControl]="reason" [attr.maxlength]="reasonMax"
                placeholder="Ex. Date d’effet erronée"
                [attr.aria-invalid]="touched() && reasonMessage() ? true : null" data-testid="retire-reason"></textarea>
              @if (touched() && reasonMessage(); as message) { <p class="field-error" data-testid="retire-reason-error">{{ message }}</p> }
            </div>
          }
          @if (error(); as message) { <p class="request-error" role="alert" data-testid="retire-error">{{ message }}</p> }
        </div>
      </ng-container>
    </nz-modal>
    <ng-template #footer>
      <oc-button variant="ghost" [disabled]="submitting()" (click)="close()">{{ onlyInForce() ? 'Fermer' : 'Annuler' }}</oc-button>
      @if (!onlyInForce()) {
        <oc-button variant="destructive" [loading]="submitting()" [disabled]="submitting()" (click)="submit()" data-testid="retire-submit">Retirer</oc-button>
      }
    </ng-template>
  `,
  styleUrl: './nomenclatures.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class NomenclatureRetireDialog {
  readonly open = model(false);
  readonly release = input.required<NomenclatureRelease>();
  readonly onlyInForce = input(false);
  readonly submitting = input(false);
  readonly error = input<string | null>(null);
  readonly submitted = output<string>();

  readonly reasonMax = REASON_MAX;
  readonly reason = new FormControl('', { nonNullable: true });
  readonly touched = signal(false);
  private readonly revision = signal(0);

  constructor() {
    this.reason.valueChanges.pipe(takeUntilDestroyed()).subscribe(() => {
      this.touched.set(true);
      this.revision.update((value) => value + 1);
    });
    effect(() => {
      if (this.open()) {
        this.reason.reset('', { emitEvent: false });
        this.touched.set(false);
      }
    });
  }

  effectiveDay(): string {
    return formatDay(this.release().effectiveFrom);
  }

  reasonMessage(): string | null {
    this.revision();
    return reasonError(this.reason.value);
  }

  submit(): void {
    this.touched.set(true);
    if (this.onlyInForce() || this.submitting() || this.reasonMessage()) return;
    this.submitted.emit(this.reason.value.trim());
  }

  close(): void {
    if (!this.submitting()) this.open.set(false);
  }
}
