import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';

import { OcStatusBadge } from '../../../shared/ui';
import { CabinetGallery } from './cabinet-gallery';
import { SettingRow, SettingsCard, SettingsMoreMenu, SettingsMoreMenuItem } from './ui';
import {
  PracticeLocationMediaResponse,
  PracticeLocationResponse,
} from './practice-location-api.models';

@Component({
  selector: 'app-cabinet-card',
  imports: [OcStatusBadge, CabinetGallery, SettingsCard, SettingRow, SettingsMoreMenu],
  templateUrl: './cabinet-card.html',
  styleUrl: './cabinet-card.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CabinetCard {
  protected readonly menuItems: readonly SettingsMoreMenuItem[] = [
    { id: 'edit', label: 'Modifier' },
    { id: 'delete', label: 'Supprimer', destructive: true },
  ];
  readonly location = input.required<PracticeLocationResponse>();
  readonly editRequested = output<PracticeLocationResponse>();
  readonly deleteRequested = output<PracticeLocationResponse>();
  readonly galleryChange = output<readonly PracticeLocationMediaResponse[]>();
}
