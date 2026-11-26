import { ChangeDetectionStrategy, Component, OnInit, computed, inject, input, signal } from '@angular/core';
import { RouterLink } from '@angular/router';

import { OcAvatar, OcButton, OcConfirmDialog, OcSkeleton, OcStatusBadge } from '../../../../shared/ui';
import { SettingsCard } from '../../settings/ui';
import { DoctorStaffItem } from '../secretary-api.models';
import { SecretaryApiService } from '../secretary-api.service';
import {
  cabinetSummary,
  canEditPermissions,
  canEnd,
  canReactivate,
  canResendInvitation,
  canSuspend,
  memberDateLine,
  memberName,
  memberStatusLabel,
  memberStatusTone,
  permissionLabel,
  secretaryErrorMessage,
} from '../secretary-page-utils';
import { PERMISSION_GROUPS } from '../secretary-pickers';
import { SecretaryToast, createToaster } from '../secretary-toast';
import { CabinetsDialog } from './cabinets-dialog';
import { PermissionsDialog } from './permissions-dialog';
import { TeamLifecycle } from './team-lifecycle';
import { VERSION_CONFLICT_TOAST } from './team-detail-page';

/** Paramètres V2 « Membres et accès » › one member, as settings cards. Same calls as the existing detail page. */
@Component({
  selector: 'app-team-member-detail-v2',
  imports: [RouterLink, OcAvatar, OcButton, OcConfirmDialog, OcSkeleton, OcStatusBadge, SettingsCard, PermissionsDialog, CabinetsDialog, SecretaryToast],
  providers: [TeamLifecycle],
  template: `
    <div class="tmd">
      <a class="tmd__back" routerLink="/doctor/settings" [queryParams]="{ tab: 'team' }">&larr; Membres et accès</a>

      @if (loading()) {
        <app-settings-card title="Chargement">
          <div class="tmd__pad" role="status" aria-label="Chargement du membre"><oc-skeleton variant="block" /><oc-skeleton variant="block" /></div>
        </app-settings-card>
      } @else if (loadError(); as message) {
        @if (member() === null) {
          <app-settings-card title="Erreur">
            <div class="tmd__error tmd__pad" role="alert">
              <span>{{ message }}</span>
              <oc-button variant="secondary" size="small" (click)="load()">Réessayer</oc-button>
            </div>
          </app-settings-card>
        }
      }

      @if (member(); as item) {
        @if (lifecycle.error(); as message) {
          <p class="tmd__banner" role="alert">{{ message }}</p>
        }

        <app-settings-card title="Secrétaire">
          <div class="tmd__header tmd__pad">
            <oc-avatar [name]="memberName(item)" size="large" />
            <div class="tmd__identity">
              <h4 class="tmd__name">{{ memberName(item) }}</h4>
              <oc-status-badge [status]="statusTone(item)" [customLabel]="statusLabel(item)" />
              @if (memberName(item) !== item.email) {
                <span class="tmd__muted">{{ item.email }}</span>
              }
              @if (dateLine(item); as line) {
                <span class="tmd__muted">{{ line }}</span>
              }
            </div>
          </div>
        </app-settings-card>

        <app-settings-card title="Cabinets">
          @if (editable(item)) {
            <oc-button settingsCardAction variant="secondary" size="small" (click)="cabinetsOpen.set(true)">Modifier</oc-button>
          }
          <p class="tmd__value tmd__pad">{{ cabinetSummary(item) }}</p>
        </app-settings-card>

        <app-settings-card title="Permissions">
          @if (editable(item)) {
            <oc-button settingsCardAction variant="secondary" size="small" (click)="permissionsOpen.set(true)">Modifier</oc-button>
          }
          <div class="tmd__groups tmd__pad">
            @for (group of groups(); track group.id) {
              <div class="tmd__group">
                <p class="tmd__group-title">{{ group.label }}</p>
                @for (permission of group.granted; track permission) {
                  <span class="tmd__perm">{{ permissionLabel(permission) }}</span>
                } @empty {
                  <span class="tmd__muted">Aucune</span>
                }
              </div>
            }
          </div>
          <p class="tmd__muted tmd__pad">L’accès aux dossiers médicaux n’est jamais délégué.</p>
        </app-settings-card>

        <app-settings-card title="Accès">
          <div class="tmd__actions tmd__pad">
            @if (canResend(item.status)) {
              <oc-button variant="secondary" [disabled]="lifecycle.busy()" (click)="lifecycle.resend(item.membershipId)">Renvoyer l’invitation</oc-button>
            }
            @if (canSuspend(item.status)) {
              <oc-button variant="secondary" [disabled]="lifecycle.busy()" (click)="lifecycle.request(item.membershipId, 'suspend')">Suspendre</oc-button>
            }
            @if (canReactivate(item.status)) {
              <oc-button variant="primary" [disabled]="lifecycle.busy()" (click)="lifecycle.request(item.membershipId, 'reactivate')">Réactiver</oc-button>
            }
            @if (!canResend(item.status) && !canSuspend(item.status) && !canReactivate(item.status)) {
              <p class="tmd__muted">Aucune action n’est disponible pour ce statut.</p>
            }
          </div>
        </app-settings-card>

        @if (canEnd(item.status)) {
          <section class="tmd__danger" aria-labelledby="tmd-danger-title">
            <div>
              <h4 id="tmd-danger-title" class="tmd__danger-title">Zone sensible</h4>
              <p class="tmd__muted">Cette action est définitive : pour redonner accès, il faudra inviter de nouveau.</p>
            </div>
            <oc-button variant="destructive" [disabled]="lifecycle.busy()" (click)="lifecycle.request(item.membershipId, 'end')">Mettre fin à l’accès</oc-button>
          </section>
        }

        @if (permissionsOpen()) {
          <app-permissions-dialog [member]="item" [grouped]="true" (saved)="onSaved('permissions')" (conflict)="onConflict()" (closed)="permissionsOpen.set(false)" />
        }
        @if (cabinetsOpen()) {
          <app-cabinets-dialog [member]="item" (saved)="onSaved('cabinets')" (conflict)="onConflict()" (closed)="cabinetsOpen.set(false)" />
        }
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

      <app-secretary-toast [message]="toaster.message()" />
    </div>
  `,
  styles: `
    :host { display: block; }
    .tmd { display: grid; gap: var(--oc-space-4, 1rem); min-width: 0; }
    .tmd__back { display: inline-flex; align-items: center; min-height: 44px; width: fit-content; color: var(--oc-primary-dark); font-weight: 600; border-radius: 8px; }
    .tmd__back:focus-visible { outline: 2px solid var(--oc-primary); outline-offset: 2px; }
    .tmd__pad { padding-block: 0.5rem 0.75rem; }
    .tmd__error { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 1rem; color: var(--oc-error-dark); }
    .tmd__banner { margin: 0; padding: 0.625rem 0.875rem; border-radius: 12px; background: var(--oc-error-tint); color: var(--oc-error-dark); font-weight: 600; }
    .tmd__header { display: flex; align-items: center; gap: 1.25rem; }
    .tmd__identity { display: grid; gap: 0.375rem; justify-items: start; min-width: 0; }
    .tmd__name { margin: 0; font-size: 18px; font-weight: 800; color: var(--oc-text-strong); overflow-wrap: anywhere; }
    .tmd__muted { margin: 0; color: var(--oc-text-muted); font-size: 13px; overflow-wrap: anywhere; }
    .tmd__value { margin: 0; color: var(--oc-text-strong); font-weight: 600; }
    .tmd__groups { display: grid; gap: 0.75rem; }
    .tmd__group { display: flex; flex-wrap: wrap; align-items: center; gap: 0.375rem 0.5rem; }
    .tmd__group-title { margin: 0; flex: 0 0 8rem; color: var(--oc-text-strong); font-size: 13px; font-weight: 700; }
    .tmd__perm { padding: 0.125rem 0.625rem; border-radius: 999px; background: var(--oc-primary-tint); color: var(--oc-primary-dark); font-size: 13px; font-weight: 500; }
    .tmd__actions { display: flex; flex-wrap: wrap; gap: 0.75rem; }
    .tmd__danger { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 1rem; padding: 1rem 1.375rem; border: 1px solid var(--oc-error); border-radius: var(--oc-radius-card); background: var(--oc-error-tint); }
    .tmd__danger-title { margin: 0 0 0.25rem; color: var(--oc-error-dark); font-size: 15px; font-weight: 800; }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class TeamMemberDetailV2 implements OnInit {
  private readonly api = inject(SecretaryApiService);
  protected readonly lifecycle = inject(TeamLifecycle);
  protected readonly toaster = createToaster();

  readonly membershipId = input.required<string>();
  readonly member = signal<DoctorStaffItem | null>(null);
  readonly loading = signal(true);
  readonly loadError = signal<string | null>(null);
  readonly permissionsOpen = signal(false);
  readonly cabinetsOpen = signal(false);

  /** Permissions grouped like the editor; read-only. */
  readonly groups = computed(() => {
    const held = new Set(this.member()?.permissions ?? []);
    return PERMISSION_GROUPS.map((group) => ({ id: group.id, label: group.label, granted: group.permissions.filter((p) => held.has(p)) }));
  });

  protected readonly memberName = memberName;
  protected readonly statusLabel = memberStatusLabel;
  protected readonly statusTone = memberStatusTone;
  protected readonly cabinetSummary = cabinetSummary;
  protected readonly permissionLabel = permissionLabel;
  protected readonly dateLine = memberDateLine;
  protected readonly canResend = canResendInvitation;
  protected readonly canSuspend = canSuspend;
  protected readonly canReactivate = canReactivate;
  protected readonly canEnd = canEnd;
  protected editable(member: DoctorStaffItem): boolean {
    return canEditPermissions(member.status);
  }

  ngOnInit(): void {
    this.lifecycle.attach({ toast: (text) => this.toaster.show(text), refresh: () => this.load(true) });
    this.load();
  }

  load(silent = false): void {
    if (!silent) this.loading.set(true);
    this.loadError.set(null);
    this.api.detail(this.membershipId()).subscribe({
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
}
