import { ChangeDetectionStrategy, Component, input, output, signal } from '@angular/core';

import { PracticeRef, SecretaryPermission, secretaryPermissions } from './secretary-api.models';
import { permissionLabel, togglePermission } from './secretary-page-utils';

/** « Membres et accès » reading blocks. Every permission code appears in exactly one block; the codes themselves never change. */
export interface PermissionGroup {
  readonly id: string;
  readonly label: string;
  readonly permissions: readonly SecretaryPermission[];
}

export const PERMISSION_GROUPS: readonly PermissionGroup[] = [
  { id: 'agenda', label: 'Agenda', permissions: ['VIEW_AGENDA', 'CREATE_APPOINTMENT', 'RESCHEDULE_APPOINTMENT', 'CANCEL_APPOINTMENT', 'MANAGE_BOOKING_REQUESTS'] },
  { id: 'waiting-room', label: 'Salle d’attente', permissions: ['MANAGE_CHECK_IN', 'MANAGE_WAITING_ROOM_SETTINGS'] },
  { id: 'patients', label: 'Patients', permissions: ['CREATE_PATIENT', 'VIEW_PATIENT_CONTACT'] },
  { id: 'schedule', label: 'Horaires', permissions: ['MANAGE_SCHEDULE'] },
  { id: 'prices', label: 'Tarifs', permissions: ['VIEW_PRICES'] },
];

/** The 11 delegable permissions as checkboxes (French labels). The parent owns the selection. */
@Component({
  selector: 'app-secretary-permission-picker',
  template: `
    <fieldset class="picker" [disabled]="disabled()">
      <legend class="picker__legend">{{ legend() }}</legend>
      @if (grouped()) {
        @for (group of groups; track group.id) {
          <div class="picker__group" role="group" [attr.aria-labelledby]="'picker-group-' + group.id">
            <p class="picker__group-title" [id]="'picker-group-' + group.id">{{ group.label }}</p>
            @for (permission of group.permissions; track permission) {
              <label class="picker__option">
                <input type="checkbox" [checked]="selected().includes(permission)" (change)="toggle(permission, $any($event.target).checked)" />
                <span>{{ label(permission) }}</span>
              </label>
            }
          </div>
        }
      } @else {
        @for (permission of permissions; track permission) {
          <label class="picker__option">
            <input type="checkbox" [checked]="selected().includes(permission)" (change)="toggle(permission, $any($event.target).checked)" />
            <span>{{ label(permission) }}</span>
          </label>
        }
      }
      <p class="picker__hint" role="status">{{ hint() ?? 'Toute permission nécessite « Voir l’agenda » ; régler la salle d’attente nécessite aussi de la gérer.' }}</p>
    </fieldset>
  `,
  styleUrl: './secretary-pickers.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SecretaryPermissionPicker {
  readonly selected = input<readonly SecretaryPermission[]>([]);
  readonly disabled = input(false);
  readonly legend = input('Permissions');
  /** Paramètres V2: the same checkboxes in readable blocks (Agenda, Salle d’attente, Patients, Horaires, Tarifs). */
  readonly grouped = input(false);
  readonly selectedChange = output<readonly SecretaryPermission[]>();

  protected readonly permissions = secretaryPermissions();
  protected readonly groups = PERMISSION_GROUPS;
  protected readonly label = permissionLabel;

  protected readonly hint = signal<string | null>(null);

  protected toggle(permission: SecretaryPermission, checked: boolean): void {
    // Contract order, and the dependencies applied (ticking one ticks what it needs; unticking removes what needs it).
    const result = togglePermission(this.selected(), permission, checked);
    this.hint.set(result.hint);
    this.selectedChange.emit(result.next);
  }
}

export interface CabinetChoice {
  readonly allPracticeLocations: boolean;
  /** Empty when `allPracticeLocations` is true. */
  readonly practiceLocationIds: readonly string[];
}

/** « Tous les cabinets » or specific cabinets (at least one). */
@Component({
  selector: 'app-secretary-cabinet-picker',
  template: `
    <fieldset class="picker" [disabled]="disabled()">
      <legend class="picker__legend">Cabinets</legend>
      <label class="picker__option">
        <input type="radio" name="cabinet-scope" [checked]="choice().allPracticeLocations" (change)="chooseAll()" />
        <span>Tous les cabinets</span>
      </label>
      <label class="picker__option">
        <input type="radio" name="cabinet-scope" [checked]="!choice().allPracticeLocations" (change)="chooseSpecific()" />
        <span>Cabinets précis</span>
      </label>
      @if (!choice().allPracticeLocations) {
        <div class="picker__nested">
          @for (practice of practices(); track practice.id) {
            <label class="picker__option">
              <input type="checkbox" [checked]="choice().practiceLocationIds.includes(practice.id)" (change)="toggle(practice.id, $any($event.target).checked)" />
              <span>{{ practice.name }}</span>
            </label>
          } @empty {
            <p class="picker__hint">Aucun cabinet disponible.</p>
          }
          @if (choice().practiceLocationIds.length === 0 && practices().length > 0) {
            <p class="picker__hint picker__hint--error" role="alert">Choisissez au moins un cabinet.</p>
          }
        </div>
      }
    </fieldset>
  `,
  styleUrl: './secretary-pickers.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SecretaryCabinetPicker {
  readonly practices = input<readonly PracticeRef[]>([]);
  readonly choice = input<CabinetChoice>({ allPracticeLocations: true, practiceLocationIds: [] });
  readonly disabled = input(false);
  readonly choiceChange = output<CabinetChoice>();

  protected chooseAll(): void {
    this.choiceChange.emit({ allPracticeLocations: true, practiceLocationIds: [] });
  }

  protected chooseSpecific(): void {
    this.choiceChange.emit({ allPracticeLocations: false, practiceLocationIds: [] });
  }

  protected toggle(id: string, checked: boolean): void {
    const without = this.choice().practiceLocationIds.filter((item) => item !== id);
    this.choiceChange.emit({ allPracticeLocations: false, practiceLocationIds: checked ? [...without, id] : without });
  }
}

/** True when the cabinet choice satisfies the contract (all ⇒ no ids; specific ⇒ at least one). */
export function isCabinetChoiceValid(choice: CabinetChoice): boolean {
  return choice.allPracticeLocations ? choice.practiceLocationIds.length === 0 : choice.practiceLocationIds.length > 0;
}
