import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { ActivatedRoute, RouterLink } from '@angular/router';

import { OcAvatar, OcButton, OcCard, OcConfirmDialog, OcSkeleton, OcStatusBadge } from '../../../../shared/ui';
import { DoctorStaffItem } from '../secretary-api.models';
import { SecretaryApiService } from '../secretary-api.service';
import {
  cabinetSummary,
  canEditPermissions,
  canEnd,
  canReactivate,
  canResendInvitation,
  canSuspend,
  formatDateTimeFr,
  isVersionConflict,
  memberName,
  memberStatusLabel,
  memberStatusTone,
  permissionLabel,
  secretaryErrorMessage,
} from '../secretary-page-utils';
import { SecretaryToast, createToaster } from '../secretary-toast';
import { CabinetsDialog } from './cabinets-dialog';
import { PermissionsDialog } from './permissions-dialog';

export type PendingAction = 'suspend' | 'reactivate' | 'end';

export const VERSION_CONFLICT_TOAST = 'Les informations ont changé, page mise à jour.';

export const CONFIRMATIONS: Readonly<Record<PendingAction, { title: string; message: string; confirm: string; success: string; destructive: boolean }>> = {
  suspend: {
    title: 'Suspendre cette secrétaire ?',
    message: 'Ses sessions seront fermées et elle ne pourra plus se connecter tant que vous ne l’aurez pas réactivée.',
    confirm: 'Suspendre',
    success: 'Secrétaire suspendue.',
    destructive: true,
  },
  reactivate: {
    title: 'Réactiver cette secrétaire ?',
    message: 'Elle pourra de nouveau se connecter avec ses permissions actuelles.',
    confirm: 'Réactiver',
    success: 'Secrétaire réactivée.',
    destructive: false,
  },
  end: {
    title: 'Mettre fin à son accès ?',
    message: 'Ses sessions seront fermées, l’invitation éventuelle annulée et elle ne pourra plus se connecter. Cette action est définitive : pour lui redonner accès, il faudra l’inviter de nouveau.',
    confirm: 'Mettre fin à l’accès',
    success: 'Accès retiré.',
    destructive: true,
  },
};

/** One secretary: identity, permissions, cabinets, history and the lifecycle actions by status. */
@Component({
  selector: 'app-team-detail-page',
  imports: [RouterLink, OcAvatar, OcButton, OcCard, OcConfirmDialog, OcSkeleton, OcStatusBadge, PermissionsDialog, CabinetsDialog, SecretaryToast],
  templateUrl: './team-detail-page.html',
  styleUrl: './team-detail-page.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class TeamDetailPage {
  private readonly api = inject(SecretaryApiService);
  private readonly membershipId = inject(ActivatedRoute).snapshot.paramMap.get('membershipId') ?? '';
  protected readonly toaster = createToaster();

  readonly member = signal<DoctorStaffItem | null>(null);
  readonly loading = signal(true);
  readonly loadError = signal<string | null>(null);
  readonly actionError = signal<string | null>(null);
  readonly busy = signal(false);
  readonly pending = signal<PendingAction | null>(null);
  readonly permissionsOpen = signal(false);
  readonly cabinetsOpen = signal(false);

  readonly confirmation = computed(() => {
    const action = this.pending();
    return action === null ? null : CONFIRMATIONS[action];
  });

  protected readonly memberName = memberName;
  protected readonly statusLabel = memberStatusLabel;
  protected readonly statusTone = memberStatusTone;
  protected readonly cabinetSummary = cabinetSummary;
  protected readonly permissionLabel = permissionLabel;
  protected readonly formatDateTime = formatDateTimeFr;
  protected readonly canEditPermissions = canEditPermissions;
  protected readonly canResend = canResendInvitation;
  protected readonly canSuspend = canSuspend;
  protected readonly canReactivate = canReactivate;
  protected readonly canEnd = canEnd;

  constructor() {
    this.load();
  }

  load(silent = false): void {
    if (!silent) this.loading.set(true);
    this.loadError.set(null);
    this.api.detail(this.membershipId).subscribe({
      next: (member) => {
        this.member.set(member);
        this.loading.set(false);
      },
      error: (error: unknown) => {
        this.loadError.set(secretaryErrorMessage(error));
        this.loading.set(false);
      },
    });
  }

  // ---- dialogs ----
  openPermissions(): void { this.permissionsOpen.set(true); }
  openCabinets(): void { this.cabinetsOpen.set(true); }

  onSaved(kind: 'permissions' | 'cabinets'): void {
    this.permissionsOpen.set(false);
    this.cabinetsOpen.set(false);
    this.toaster.show(kind === 'permissions' ? 'Permissions enregistrées.' : 'Cabinets enregistrés.');
    this.load(true);
  }

  onConflict(): void {
    this.permissionsOpen.set(false);
    this.cabinetsOpen.set(false);
    this.toaster.show(VERSION_CONFLICT_TOAST);
    this.load(true);
  }

  // ---- lifecycle ----
  resend(): void {
    if (this.busy()) return;
    this.run(() => this.api.resendInvitation(this.membershipId), 'Invitation renvoyée.');
  }

  requestAction(action: PendingAction): void {
    this.actionError.set(null);
    this.pending.set(action);
  }

  cancelAction(): void {
    if (!this.busy()) this.pending.set(null);
  }

  confirmAction(): void {
    const action = this.pending();
    if (action === null || this.busy()) return;
    const call = action === 'suspend' ? () => this.api.suspend(this.membershipId) : action === 'reactivate' ? () => this.api.reactivate(this.membershipId) : () => this.api.end(this.membershipId);
    this.run(call, CONFIRMATIONS[action].success);
  }

  private run(call: () => ReturnType<SecretaryApiService['suspend']>, success: string): void {
    this.busy.set(true);
    this.actionError.set(null);
    call().subscribe({
      next: () => {
        this.busy.set(false);
        this.pending.set(null);
        this.toaster.show(success);
        this.load(true);
      },
      error: (error: unknown) => {
        this.busy.set(false);
        this.pending.set(null);
        if (isVersionConflict(error)) {
          this.toaster.show(VERSION_CONFLICT_TOAST);
          this.load(true);
        } else {
          this.actionError.set(secretaryErrorMessage(error));
          this.load(true);
        }
      },
    });
  }
}
