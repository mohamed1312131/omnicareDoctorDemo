import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';

import { OcAvatar, OcButton, OcCard, OcPageHeader, OcSkeleton } from '../../../shared/ui';
import { AccountSecuritySection } from '../settings/account-security-section';
import { SecretaryContextStore } from '../secretary/secretary-context.store';
import { permissionLabel } from '../secretary/secretary-page-utils';

/**
 * « Mon profil » (secretary): who she is, who she works for, her cabinets and what the doctor allows her to do,
 * all read-only, then the account-security section (password, devices). The consultation fee shows only with VIEW_PRICES.
 */
@Component({
  selector: 'app-profile-page',
  imports: [AccountSecuritySection, OcAvatar, OcButton, OcCard, OcPageHeader, OcSkeleton],
  templateUrl: './profile-page.html',
  styleUrl: './profile-page.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ProfilePage {
  protected readonly context = inject(SecretaryContextStore);

  protected readonly displayName = computed(() => this.context.secretaryName() ?? 'Secrétaire');
  protected readonly permissionLabel = permissionLabel;
  protected readonly cabinets = computed(() =>
    this.context.allPracticeLocations() ? 'Tous les cabinets' : (this.context.practices().map((practice) => practice.name).join(', ') || 'Aucun cabinet'),
  );
  protected readonly fee = computed(() => {
    const fee = this.context.consultationFee();
    return fee === null ? null : `${fee.toLocaleString('fr-FR')} TND`;
  });
}
