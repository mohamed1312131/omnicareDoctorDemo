import { ChangeDetectionStrategy, Component, Input, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';

import { OcAvatar, OcButton, OcCard, OcEmptyState, OcPageHeader, OcSkeleton, OcStatusBadge } from '../../../../shared/ui';
import { DoctorStaffItem } from '../secretary-api.models';
import { SecretaryApiService } from '../secretary-api.service';
import {
  cabinetSummary,
  formatDateTimeFr,
  memberName,
  memberStatusLabel,
  memberStatusTone,
  permissionLabel,
  secretaryErrorMessage,
} from '../secretary-page-utils';
import { SecretaryToast, createToaster } from '../secretary-toast';
import { InviteDialog } from './invite-dialog';

/** « Mon équipe »: the doctor's secretaries (names, status chips, permissions, cabinets). */
@Component({
  selector: 'app-team-page',
  imports: [RouterLink, OcAvatar, OcButton, OcCard, OcEmptyState, OcPageHeader, OcSkeleton, OcStatusBadge, InviteDialog, SecretaryToast],
  templateUrl: './team-page.html',
  styleUrl: './team-page.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class TeamPage {
  private readonly api = inject(SecretaryApiService);
  protected readonly toaster = createToaster();

  @Input() embedded = false;

  readonly members = signal<readonly DoctorStaffItem[]>([]);
  readonly loading = signal(true);
  readonly loadError = signal<string | null>(null);
  readonly inviteOpen = signal(false);

  readonly hasMembers = computed(() => this.members().length > 0);

  protected readonly memberName = memberName;
  protected readonly statusLabel = memberStatusLabel;
  protected readonly statusTone = memberStatusTone;
  protected readonly cabinetSummary = cabinetSummary;
  protected readonly permissionLabel = permissionLabel;
  protected readonly formatDateTime = formatDateTimeFr;

  constructor() {
    this.load();
  }

  load(): void {
    this.loading.set(true);
    this.loadError.set(null);
    this.api.list().subscribe({
      next: (members) => {
        this.members.set(members);
        this.loading.set(false);
      },
      error: (error: unknown) => {
        this.loadError.set(secretaryErrorMessage(error));
        this.loading.set(false);
      },
    });
  }

  openInvite(): void {
    this.inviteOpen.set(true);
  }

  closeInvite(): void {
    this.inviteOpen.set(false);
  }

  onInvited(item: DoctorStaffItem): void {
    this.inviteOpen.set(false);
    this.toaster.show(`Invitation envoyée à ${item.email}.`);
    this.load();
  }

  /** Date line of a card: what matters for its status. */
  protected dateLine(member: DoctorStaffItem): string {
    switch (member.status) {
      case 'INVITED':
        return member.invitationExpired
          ? `Invitation expirée${member.invitationExpiresAt ? ` le ${formatDateTimeFr(member.invitationExpiresAt)}` : ''}`
          : `Invitation envoyée le ${formatDateTimeFr(member.invitedAt)}`;
      case 'ACTIVE':
        return member.activatedAt ? `Active depuis le ${formatDateTimeFr(member.activatedAt)}` : '';
      case 'SUSPENDED':
        return member.suspendedAt ? `Suspendue le ${formatDateTimeFr(member.suspendedAt)}` : '';
      default:
        return member.endedAt ? `Accès retiré le ${formatDateTimeFr(member.endedAt)}` : '';
    }
  }
}
