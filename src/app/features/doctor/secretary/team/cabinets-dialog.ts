import { ChangeDetectionStrategy, Component, OnInit, inject, input, output, signal } from '@angular/core';
import { NzModalModule } from 'ng-zorro-antd/modal';

import { OcButton } from '../../../../shared/ui';
import { PracticeLocationApiService } from '../../settings/practice-location-api.service';
import { DoctorStaffItem, PracticeRef } from '../secretary-api.models';
import { SecretaryApiService } from '../secretary-api.service';
import { isVersionConflict, secretaryErrorMessage } from '../secretary-page-utils';
import { CabinetChoice, SecretaryCabinetPicker, isCabinetChoiceValid } from '../secretary-pickers';

/** « Modifier les cabinets »: `PATCH /{id}/practice-locations` with the item's version. */
@Component({
  selector: 'app-cabinets-dialog',
  imports: [NzModalModule, OcButton, SecretaryCabinetPicker],
  template: `
    <nz-modal
      [nzVisible]="true"
      nzTitle="Cabinets de la secrétaire"
      [nzFooter]="null"
      [nzClosable]="!saving()"
      [nzMaskClosable]="!saving()"
      [nzKeyboard]="!saving()"
      nzWidth="520px"
      (nzOnCancel)="cancel()"
    >
      <ng-template nzModalContent>
        <div class="dialog-form">
          <app-secretary-cabinet-picker [practices]="practices()" [choice]="choice()" [disabled]="saving()" (choiceChange)="choice.set($event)" />
          <p class="dialog-form__hint">Elle ne verra et ne fera rien en dehors de ces cabinets.</p>
          @if (error(); as message) {
            <p class="dialog-form__banner" role="alert">{{ message }}</p>
          }
          <div class="dialog-form__actions">
            <oc-button variant="secondary" [disabled]="saving()" (click)="cancel()">Annuler</oc-button>
            <oc-button variant="primary" [loading]="saving()" [disabled]="saving() || !valid()" (click)="save()">Enregistrer</oc-button>
          </div>
        </div>
      </ng-template>
    </nz-modal>
  `,
  styleUrl: './team-dialogs.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CabinetsDialog implements OnInit {
  private readonly api = inject(SecretaryApiService);
  private readonly locations = inject(PracticeLocationApiService);

  readonly member = input.required<DoctorStaffItem>();
  readonly saved = output<void>();
  readonly conflict = output<void>();
  readonly closed = output<void>();

  readonly choice = signal<CabinetChoice>({ allPracticeLocations: true, practiceLocationIds: [] });
  readonly practices = signal<readonly PracticeRef[]>([]);
  readonly saving = signal(false);
  readonly error = signal<string | null>(null);

  ngOnInit(): void {
    const member = this.member();
    this.choice.set({ allPracticeLocations: member.allPracticeLocations, practiceLocationIds: member.allPracticeLocations ? [] : member.practiceLocations.map((p) => p.id) });
    this.locations.list().subscribe({
      next: (list) => this.practices.set(list.filter((location) => location.active).map((location) => ({ id: location.id, name: location.name }))),
      error: () => this.error.set('Vos cabinets n’ont pas pu être chargés.'),
    });
  }

  protected valid(): boolean {
    return isCabinetChoiceValid(this.choice());
  }

  save(): void {
    if (this.saving() || !this.valid()) return;
    const choice = this.choice();
    this.saving.set(true);
    this.error.set(null);
    this.api
      .replaceLocations(this.member().membershipId, {
        allPracticeLocations: choice.allPracticeLocations,
        practiceLocationIds: choice.allPracticeLocations ? [] : choice.practiceLocationIds,
        version: this.member().version,
      })
      .subscribe({
        next: () => {
          this.saving.set(false);
          this.saved.emit();
        },
        error: (error: unknown) => {
          this.saving.set(false);
          if (isVersionConflict(error)) this.conflict.emit();
          else this.error.set(secretaryErrorMessage(error));
        },
      });
  }

  cancel(): void {
    if (!this.saving()) this.closed.emit();
  }
}
