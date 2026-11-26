import { ChangeDetectionStrategy, Component, effect, inject, signal, untracked } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router } from '@angular/router';
import { map } from 'rxjs/operators';

import { OcAvatar, OcButton, OcConfirmDialog, OcEmptyState, OcSkeleton, OcStatusBadge } from '../../../../shared/ui';
import { SettingsCard, SettingsMoreMenu, type SettingsMoreMenuItem } from '../../settings/ui';
import { DoctorStaffItem } from '../secretary-api.models';
import { SecretaryApiService } from '../secretary-api.service';
import {
  canEditPermissions,
  canEnd,
  canReactivate,
  canResendInvitation,
  canSuspend,
  secretaryErrorMessage,
} from '../secretary-page-utils';
import { SecretaryToast } from '../secretary-toast';
import { CabinetsDialog } from './cabinets-dialog';
import { InviteDialog } from './invite-dialog';
import { PermissionsDialog } from './permissions-dialog';
import { VERSION_CONFLICT_TOAST } from './team-detail-page';
import { TeamLifecycle } from './team-lifecycle';
import { TeamMemberDetailV2 } from './team-member-detail-v2';
import { TeamPage } from './team-page';

/**
 * Paramètres V2 « Membres et accès »: the same data and calls as `TeamPage` (inherited), shown as a clean list in a
 * settings card with a « ⋯ » menu per member. The permission editor shows the same 11 permissions in readable blocks.
 * Nothing medical is ever delegated; the server stays authoritative.
 */
@Component({
  selector: 'app-team-members-section',
  imports: [
    OcAvatar,
    OcButton,
    OcConfirmDialog,
    OcEmptyState,
    OcSkeleton,
    OcStatusBadge,
    SettingsCard,
    SettingsMoreMenu,
    InviteDialog,
    PermissionsDialog,
    CabinetsDialog,
    SecretaryToast,
    TeamMemberDetailV2,
  ],
  providers: [TeamLifecycle],
  template: `
    <section class="tms">
      @if (memberId(); as detailId) {
        <app-team-member-detail-v2 [membershipId]="detailId" />
      } @else {
      <div class="tms__toolbar">
        <oc-button variant="primary" leadingIcon="plus" (click)="openInvite()" [disabled]="loading()">Inviter une secrétaire</oc-button>
      </div>

      @if (inviteOpen()) {
        <app-invite-dialog [open]="true" [grouped]="true" (invited)="onInvited($event)" (closed)="closeInvite()" />
      }

      @if (lifecycle.error() ?? actionError(); as message) {
        <p class="tms__banner" role="alert">{{ message }}</p>
      }

      @if (loading()) {
        <app-settings-card title="Membres">
          <div class="tms__loading" role="status" aria-label="Chargement de l’équipe">
            <oc-skeleton variant="block" />
            <oc-skeleton variant="block" />
          </div>
        </app-settings-card>
      } @else if (loadError(); as message) {
        <app-settings-card title="Membres">
          <div class="tms__error" role="alert">
            <span>{{ message }}</span>
            <oc-button variant="secondary" size="small" (click)="load()">Réessayer</oc-button>
          </div>
        </app-settings-card>
      } @else if (!hasMembers()) {
        <app-settings-card title="Membres">
          <oc-empty-state
            icon="staff"
            title="Aucun membre pour l’instant"
            description="Invitez une secrétaire pour partager la gestion de l’agenda. Vous pourrez modifier ses permissions ou mettre fin à son accès à tout moment."
          >
            <oc-button variant="primary" leadingIcon="plus" (click)="openInvite()">Inviter une secrétaire</oc-button>
          </oc-empty-state>
        </app-settings-card>
      } @else {
        <app-settings-card title="Membres" [note]="countLabel()">
          <ul class="tms__list">
            @for (member of members(); track member.membershipId) {
              <li class="tms__member">
                <oc-avatar [name]="memberName(member)" size="default" />
                <div class="tms__body">
                  <div class="tms__title">
                    <button type="button" class="tms__open tms__name" [attr.aria-label]="'Voir le détail de ' + memberName(member)" (click)="openDetail(member)">{{ memberName(member) }}</button>
                    <oc-status-badge [status]="statusTone(member)" [customLabel]="statusLabel(member)" />
                  </div>
                  @if (memberName(member) !== member.email) {
                    <span class="tms__line tms__line--muted">{{ member.email }}</span>
                  }
                  <span class="tms__line">{{ cabinetSummary(member) }} · {{ permissionCount(member) }}</span>
                  @if (dateLine(member); as line) {
                    <span class="tms__line tms__line--muted">{{ line }}</span>
                  }
                </div>
                <div class="tms__actions">
                  @if (canEditPermissions(member.status)) {
                    <oc-button variant="secondary" size="small" [disabled]="lifecycle.busy()" (click)="onMenu(member, 'permissions')">Permissions</oc-button>
                  }
                  <app-settings-more-menu
                    [vertical]="true"
                    [label]="'Plus d’actions pour ' + memberName(member)"
                    [items]="menuItems(member)"
                    [disabled]="lifecycle.busy()"
                    (chosen)="onMenu(member, $event)"
                  />
                </div>
              </li>
            }
          </ul>
        </app-settings-card>
      }

      @if (permissionsFor(); as member) {
        <app-permissions-dialog [member]="member" [grouped]="true" (saved)="onSaved('permissions')" (conflict)="onConflict()" (closed)="permissionsFor.set(null)" />
      }
      @if (cabinetsFor(); as member) {
        <app-cabinets-dialog [member]="member" (saved)="onSaved('cabinets')" (conflict)="onConflict()" (closed)="cabinetsFor.set(null)" />
      }

      @if (lifecycle.confirmation(); as confirm) {
        <oc-confirm-dialog
          [open]="true"
          [title]="confirm.title"
          [message]="confirm.message"
          [confirmLabel]="confirm.confirm"
          cancelLabel="Annuler"
          [destructive]="confirm.destructive"
          [loading]="lifecycle.busy()"
          (confirm)="lifecycle.confirm()"
          (cancelled)="lifecycle.cancel()"
          (openChange)="$event || lifecycle.cancel()"
        />
      }

      }

      <app-secretary-toast [message]="toaster.message()" />
    </section>
  `,
  styles: `
    :host { display: block; }
    .tms { display: grid; gap: var(--oc-space-4, 1rem); min-width: 0; }
    .tms__toolbar { display: flex; justify-content: flex-end; }
    .tms__banner { margin: 0; padding: 0.625rem 0.875rem; border-radius: 12px; background: var(--oc-color-critical-surface, #fef3f2); color: var(--oc-color-critical, #b42318); font-weight: 600; }
    .tms__loading { display: grid; gap: 0.75rem; padding: 0.75rem 0; }
    .tms__error { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 1rem; padding: 0.75rem 0; color: var(--oc-color-critical, #b42318); }
    .tms__list { list-style: none; margin: 0; padding: 0; }
    .tms__member { position: relative; display: grid; grid-template-columns: auto minmax(0, 1fr) auto; align-items: center; gap: 0.875rem; padding: 0.875rem 0.5rem; margin-inline: -0.5rem; border-bottom: 1px solid var(--oc-color-border-subtle, #f2f4f7); border-radius: 12px; }
    .tms__member:hover { background: var(--oc-color-surface-subtle, #f9fafb); }
    .tms__open { all: unset; display: inline; cursor: pointer; color: var(--oc-color-text-primary, #1d2939); font-size: 14px; font-weight: 700; overflow-wrap: anywhere; }
    .tms__open::after { content: ''; position: absolute; inset: 0; border-radius: 12px; }
    .tms__open:focus-visible::after { outline: 2px solid var(--oc-primary); outline-offset: -2px; }
    .tms__actions { position: relative; z-index: 1; display: flex; align-items: center; gap: 0.5rem; }
    .tms__member:last-child { border-bottom: 0; }
    .tms__body { display: grid; gap: 0.25rem; min-width: 0; }
    .tms__title { display: flex; flex-wrap: wrap; align-items: center; gap: 0.375rem 0.625rem; min-width: 0; }
    .tms__name { color: var(--oc-color-text-primary, #1d2939); font-size: 14px; font-weight: 700; overflow-wrap: anywhere; }
    .tms__line { display: block; color: var(--oc-color-text-primary, #344054); font-size: 13px; font-weight: 600; overflow-wrap: anywhere; }
    .tms__line--muted { color: var(--oc-color-text-muted, #667085); font-weight: 500; }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class TeamMembersSection extends TeamPage {
  private readonly router = inject(Router);
  private readonly staffApi = inject(SecretaryApiService);
  protected readonly lifecycle = inject(TeamLifecycle);
  private readonly route = inject(ActivatedRoute);

  /** `?member=<id>` of the settings URL: the detail page replaces the list (deep-linkable). */
  readonly memberId = toSignal(this.route.queryParamMap.pipe(map((params) => params.get('member'))), {
    initialValue: this.route.snapshot.queryParamMap.get('member'),
  });
  readonly actionError = signal<string | null>(null);
  readonly permissionsFor = signal<DoctorStaffItem | null>(null);
  readonly cabinetsFor = signal<DoctorStaffItem | null>(null);
  protected readonly canEditPermissions = canEditPermissions;

  constructor() {
    super();
    this.lifecycle.attach({ toast: (text) => this.toaster.show(text), refresh: () => this.refresh() });
    // Back from a detail page: the list may be stale (status, permissions).
    let wasDetail = this.memberId() !== null;
    effect(() => {
      const open = this.memberId() !== null;
      if (wasDetail && !open) untracked(() => this.refresh());
      wasDetail = open;
    });
  }

  /** Whole-row click target (keyboard: the name button). */
  protected openDetail(member: DoctorStaffItem): void {
    void this.router.navigate(['/doctor/settings'], { queryParams: { tab: 'team', member: member.membershipId } });
  }

  protected countLabel(): string {
    const count = this.members().length;
    return count === 1 ? '1 membre' : `${count} membres`;
  }

  protected permissionCount(member: DoctorStaffItem): string {
    const count = member.permissions.length;
    return count === 0 ? 'Aucune permission' : count === 1 ? '1 permission' : `${count} permissions`;
  }

  protected menuItems(member: DoctorStaffItem): readonly SettingsMoreMenuItem[] {
    const status = member.status;
    return [
      { id: 'details', label: 'Voir les détails' },
      ...(canEditPermissions(status) ? [{ id: 'cabinets', label: 'Modifier les cabinets' }] : []),
      ...(canResendInvitation(status) ? [{ id: 'resend', label: 'Renvoyer l’invitation' }] : []),
      ...(canReactivate(status) ? [{ id: 'reactivate', label: 'Réactiver' }] : []),
      ...(canSuspend(status) ? [{ id: 'suspend', label: 'Suspendre', destructive: true }] : []),
      ...(canEnd(status) ? [{ id: 'end', label: 'Mettre fin à l’accès', destructive: true }] : []),
    ];
  }

  protected onMenu(member: DoctorStaffItem, id: string): void {
    this.actionError.set(null);
    switch (id) {
      case 'details':
        this.openDetail(member);
        break;
      case 'permissions':
        this.permissionsFor.set(member);
        break;
      case 'cabinets':
        this.cabinetsFor.set(member);
        break;
      case 'resend':
        this.lifecycle.resend(member.membershipId);
        break;
      case 'suspend':
      case 'reactivate':
      case 'end':
        this.lifecycle.request(member.membershipId, id);
        break;
    }
  }

  onSaved(kind: 'permissions' | 'cabinets'): void {
    this.permissionsFor.set(null);
    this.cabinetsFor.set(null);
    this.toaster.show(kind === 'permissions' ? 'Permissions enregistrées.' : 'Cabinets enregistrés.');
    this.refresh();
  }

  onConflict(): void {
    this.permissionsFor.set(null);
    this.cabinetsFor.set(null);
    this.toaster.show(VERSION_CONFLICT_TOAST);
    this.refresh();
  }

  /** Kept for callers: the confirmation of the lifecycle helper. */
  confirmAction(): void {
    this.lifecycle.confirm();
  }

  /** Same list call as `load()`, without the skeleton (the list stays on screen while it refreshes). */
  private refresh(): void {
    this.staffApi.list().subscribe({
      next: (members) => this.members.set(members),
      error: (error: unknown) => this.actionError.set(secretaryErrorMessage(error)),
    });
  }
}
