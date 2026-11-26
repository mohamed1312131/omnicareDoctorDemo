import { ChangeDetectionStrategy, Component, OnInit, inject, input, output, signal } from '@angular/core';
import { NzModalModule } from 'ng-zorro-antd/modal';

import { OcButton } from '../../../../shared/ui';
import { DoctorStaffItem, SecretaryPermission } from '../secretary-api.models';
import { SecretaryApiService } from '../secretary-api.service';
import { isVersionConflict, permissionSaveErrorMessage } from '../secretary-page-utils';
import { SecretaryPermissionPicker } from '../secretary-pickers';

/** « Gérer les permissions »: its own dialog (not the invitation one). PATCH with the item's version. */
@Component({
  selector: 'app-permissions-dialog',
  imports: [NzModalModule, OcButton, SecretaryPermissionPicker],
  template: `
    <nz-modal
      [nzVisible]="true"
      nzTitle="Permissions de la secrétaire"
      [nzFooter]="null"
      [nzClosable]="!saving()"
      [nzMaskClosable]="!saving()"
      [nzKeyboard]="!saving()"
      nzWidth="520px"
      (nzOnCancel)="cancel()"
    >
      <ng-template nzModalContent>
        <div class="dialog-form">
          <app-secretary-permission-picker [grouped]="grouped()" [selected]="selected()" [disabled]="saving()" (selectedChange)="selected.set($event)" />
          @if (selected().length === 0) {
            <p class="dialog-form__error">Accordez au moins une permission.</p>
          }
          <p class="dialog-form__hint">Le remplacement est complet : ce que vous cochez ici devient l’ensemble de ses droits.</p>
          @if (error(); as message) {
            <p class="dialog-form__banner" role="alert">{{ message }}</p>
          }
          <div class="dialog-form__actions">
            <oc-button variant="secondary" [disabled]="saving()" (click)="cancel()">Annuler</oc-button>
            <oc-button variant="primary" [loading]="saving()" [disabled]="saving() || selected().length === 0" (click)="save()">Enregistrer</oc-button>
          </div>
        </div>
      </ng-template>
    </nz-modal>
  `,
  styleUrl: './team-dialogs.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PermissionsDialog implements OnInit {
  private readonly api = inject(SecretaryApiService);

  readonly member = input.required<DoctorStaffItem>();
  /** Paramètres V2: permissions in readable blocks. */
  readonly grouped = input(false);
  /** The permissions were saved. */
  readonly saved = output<void>();
  /** 409 SECRETARY_VERSION_CONFLICT: the page refetches and says so. */
  readonly conflict = output<void>();
  readonly closed = output<void>();

  readonly selected = signal<readonly SecretaryPermission[]>([]);
  readonly saving = signal(false);
  readonly error = signal<string | null>(null);

  ngOnInit(): void {
    this.selected.set([...this.member().permissions]);
  }

  save(): void {
    if (this.saving() || this.selected().length === 0) return;
    this.saving.set(true);
    this.error.set(null);
    this.api.replacePermissions(this.member().membershipId, { permissions: this.selected(), version: this.member().version }).subscribe({
      next: () => {
        this.saving.set(false);
        this.saved.emit();
      },
      error: (error: unknown) => {
        this.saving.set(false);
        if (isVersionConflict(error)) this.conflict.emit();
        else this.error.set(permissionSaveErrorMessage(error));
      },
    });
  }

  cancel(): void {
    if (!this.saving()) this.closed.emit();
  }
}
