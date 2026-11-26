import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  computed,
  effect,
  inject,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { NavigationEnd, Router, RouterOutlet } from '@angular/router';
import { NzIconModule } from 'ng-zorro-antd/icon';
import { filter } from 'rxjs/operators';

import { AuthTokenStore } from '../../core/auth/auth-token.store';
import { NAVIGATION_FEATURE, isDoctorFeatureEnabled } from './doctor-features';
import { SecretaryContextStore } from './secretary/secretary-context.store';
import { WorkspaceCapabilities } from './workspace-capabilities';
import { WaitingRoomBadgeStore } from './waiting-room/waiting-room-badge.store';
import { RealtimeService } from '../../core/realtime/realtime.service';
import { AuthService } from '../../core/auth/auth.service';
import {
  OcIcon,
  OcPopover,
  OcSheet,
  SidebarLabels,
  SidebarNavigationItem,
  SidebarUserProfile,
} from '../../shared/ui';
import { DoctorNotificationCenter } from './doctor-notification-center';
import { PatientLookupDialog } from './patient-lookup-dialog';
import { NotificationItemDto } from './appointment-api.models';
import type { PracticePatientDto } from './practice-patient-api.models';

import { UrgentAcceptedStore } from './urgent-accepted.store';
import { ActiveConsultationStore } from './active-consultation.store';
import { DoctorSidebar } from './doctor-sidebar';
import { MeProfessionalProfileResponse } from './settings/professional-profile-api.models';
import { ProfessionalProfileApiService } from './settings/professional-profile-api.service';

const DOCTOR_SIDEBAR_LABELS: Partial<SidebarLabels> = {
  landmark: 'Navigation principale du médecin',
  workspace: 'Espace médecin',
  navigation: 'Espace médecin',
  noResults: 'Aucune navigation ne correspond à',
  signOut: 'Se déconnecter',
  expand: 'Développer la navigation',
  collapse: 'Réduire la navigation',
};

@Component({
  selector: 'app-doctor-shell',
  imports: [
    RouterOutlet,
    NzIconModule,
    OcIcon,
    OcPopover,
    OcSheet,
    DoctorSidebar,
    PatientLookupDialog,
  ],
  templateUrl: './doctor-shell.html',
  styleUrl: './doctor-shell.scss',
  providers: [DoctorNotificationCenter],
  host: {
    '(document:visibilitychange)': 'onVisibilityChange()',
  },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DoctorShell {
  private readonly router = inject(Router);
  protected readonly wideWorkspace = signal(false);
  private readonly notificationCenter = inject(DoctorNotificationCenter);
  private readonly acceptedStore = inject(UrgentAcceptedStore);
  private readonly realtime = inject(RealtimeService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly auth = inject(AuthService);
  private readonly tokens = inject(AuthTokenStore);
  private readonly profileApi = inject(ProfessionalProfileApiService);
  readonly activeConsultation = inject(ActiveConsultationStore);
  private readonly waitingRoomBadge = inject(WaitingRoomBadgeStore);
  private readonly secretaryContext = inject(SecretaryContextStore);
  private readonly capabilities = inject(WorkspaceCapabilities);

  readonly sidebarCollapsed = signal(false);
  readonly mobileNavigationOpen = signal(false);
  readonly lookupOpen = signal(false);
  readonly lookupTrigger = viewChild<ElementRef<HTMLButtonElement>>('lookupTrigger');

  readonly notificationUnread = this.notificationCenter.unread.asReadonly();
  readonly notifications = this.notificationCenter.items.asReadonly();
  readonly notificationPanelOpen = this.notificationCenter.panelOpen.asReadonly();
  readonly notificationLoading = this.notificationCenter.loading.asReadonly();
  readonly notificationError = this.notificationCenter.error.asReadonly();
  readonly notificationUpdating = this.notificationCenter.updating.asReadonly();
  readonly notificationTotal = this.notificationCenter.total.asReadonly();
  readonly notificationLoadingMore = this.notificationCenter.loadingMore.asReadonly();
  readonly notificationDestinationMessage = this.notificationCenter.destinationMessage.asReadonly();
  readonly notificationTriggerLabel = this.notificationCenter.triggerLabel;

  readonly activeNav = signal('command');
  readonly professionalProfile = signal<MeProfessionalProfileResponse | null>(null);

  /** Live connection health, shown as a chip in the topbar. */
  readonly expectsRealtimeActivity = signal(false);
  readonly realtimeHealth = this.realtime.health(this.expectsRealtimeActivity);
  readonly realtimeLabel = computed(() => {
    switch (this.realtimeHealth()) {
      case 'live':
        return 'Connexion temps réel active';
      case 'stale':
        return 'Connexion temps réel en cours de rétablissement';
      default:
        return 'Connexion temps réel indisponible';
    }
  });

  readonly isSecretary = computed(() => this.tokens.user()?.role === 'SECRETARY');

  /** Navigation without entries whose feature flag is off (see doctor-features.ts). */
  readonly navigation = computed<readonly SidebarNavigationItem[]>(() =>
    filterUnavailableFeatures(this.fullNavigation()),
  );

  private readonly fullNavigation = computed<readonly SidebarNavigationItem[]>(() => {
    if (this.isSecretary()) {
      // Only what her permissions allow; « Mon profil » is always there. Nothing clinical, no team, no analytics.
      const items: SidebarNavigationItem[] = [];
      if (this.capabilities.viewAgenda()) {
        items.push({ id: 'calendar', label: 'Calendrier', icon: 'calendar', route: '/doctor/calendar' });
      }
      if (this.capabilities.checkIn()) {
        items.push({
          id: 'waiting-room',
          label: 'Salle d’attente',
          icon: 'waiting',
          route: '/doctor/waiting-room',
          ...(this.waitingRoomBadge.waitingCount() > 0
            ? { badge: this.waitingRoomBadge.waitingCount(), badgeLabel: 'en attente' }
            : {}),
        });
      }
      if (this.capabilities.anySettings()) {
        items.push({ id: 'settings', label: 'Paramètres', icon: 'settings', route: '/doctor/settings' });
      }
      items.push({ id: 'profile', label: 'Mon profil', icon: 'user', route: '/doctor/profile' });
      return items;
    }

    return [
      {
        id: 'daily-work',
        label: 'Activité clinique',
        icon: 'workspace',
        children: [
          { id: 'command', label: 'Accueil', icon: 'workspace', route: '/doctor/command' },
          { id: 'patients', label: 'Mes patients', icon: 'staff', route: '/doctor/patients' },
          { id: 'calendar', label: 'Calendrier', icon: 'calendar', route: '/doctor/calendar' },
          {
            id: 'waiting-room',
            label: 'Salle d’attente',
            icon: 'waiting',
            route: '/doctor/waiting-room',
            ...(this.waitingRoomBadge.waitingCount() > 0
              ? { badge: this.waitingRoomBadge.waitingCount(), badgeLabel: 'en attente' }
              : {}),
          },
          {
            id: 'consultation',
            label: 'Consultation',
            icon: 'clinical',
            route: this.activeConsultation.consultationId()
              ? `/doctor/consultation/${this.activeConsultation.consultationId()}`
              : '/doctor/command',
          },
        ],
      },
      {
        id: 'urgent-readiness',
        label: 'Préparation urgences',
        icon: 'emergency',
        route: '/doctor/urgent-readiness',
      },
      {
        id: 'management',
        label: 'Pilotage',
        icon: 'settings',
        children: [
          { id: 'analytics', label: 'Analyses', icon: 'analytics', route: '/doctor/analytics' },
          { id: 'settings', label: 'Paramètres', icon: 'settings', route: '/doctor/settings' },
        ],
      },
    ];
  });
  readonly sidebarLabels = DOCTOR_SIDEBAR_LABELS;
  readonly expandedNavigationGroups = computed(
    () =>
      new Set(
        this.navigation()
          .filter((item) => item.children?.some((child) => child.id === this.activeNav()))
          .map((item) => item.id),
      ),
  );

  readonly sidebarProfile = computed<SidebarUserProfile>(() => {
    if (this.isSecretary()) {
      return { initials: this.secretaryContext.secretaryInitials() ?? 'SC', name: this.secretaryContext.secretaryName() ?? 'Secrétaire', context: this.secretaryContext.doctorName() ?? 'Espace secrétaire' };
    }
    const profile = this.professionalProfile();
    const name = professionalDisplayName(profile);
    return {
      initials: professionalInitials(profile, name),
      name,
      context: profile?.specialty?.trim() || 'Espace médecin',
    };
  });
  readonly topbarInitials = computed(() => initialsFromDisplayName(this.sidebarProfile().name));

  constructor() {
    this.syncActiveNavigation(this.router.url);
    this.router.events
      .pipe(
        filter((event): event is NavigationEnd => event instanceof NavigationEnd),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe((event) => this.syncActiveNavigation(event.urlAfterRedirects));
    // Her waiting-room badge starts once /secretary/me says she may manage check-in (fail closed until then).
    effect(() => {
      if (this.isSecretary() && this.capabilities.checkIn() && isDoctorFeatureEnabled('waitingRoom')) {
        untracked(() => this.waitingRoomBadge.start());
      }
    });
    if (!this.isSecretary()) {
      // G-8: the menu badge follows the waiting count (only when the feature is on).
      if (isDoctorFeatureEnabled('waitingRoom')) this.waitingRoomBadge.start();
      this.loadProfessionalProfile();
      this.acceptedStore.purgeLegacyCache();
      this.notificationCenter.refreshUnreadCount();
      this.realtime.notificationEvents$
        .pipe(takeUntilDestroyed(this.destroyRef))
        .subscribe(() => this.notificationCenter.onRealtimeChange());
      let observedConnectionEpoch = this.realtime.connectionEpoch();
      effect(() => {
        const epoch = this.realtime.connectionEpoch();
        if (epoch === observedConnectionEpoch) return;
        observedConnectionEpoch = epoch;
        untracked(() => this.notificationCenter.onRealtimeChange());
      });
    }
  }

  private loadProfessionalProfile(): void {
    this.profileApi
      .getProfile()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (profile) => this.professionalProfile.set(profile),
        error: () => this.professionalProfile.set(null),
      });
  }

  private syncActiveNavigation(url: string): void {
    const path = url.split(/[?#]/, 1)[0];
    // The waiting room uses the whole content area (its three views are wide).
    this.wideWorkspace.set(path.startsWith('/doctor/waiting-room'));
    const segment = path.split('/').filter(Boolean)[1] ?? 'command';
    const id = segment === 'patient' ? 'patients' : segment;
    const matchesNavigation = this.navigation().some(
      (item) => item.id === id || item.children?.some((child) => child.id === id),
    );
    this.activeNav.set(matchesNavigation ? id : '');
  }

  onVisibilityChange(): void {
    if (document.visibilityState !== 'visible' || this.isSecretary()) return;
    this.notificationCenter.onVisible();
    void this.activeConsultation.refresh();
  }

  logout(): void {
    this.activeConsultation.detach();
    this.auth.logout();
  }

  openLookup(): void {
    if (this.isSecretary()) return;
    this.lookupOpen.set(true);
  }

  closeLookup(): void {
    this.lookupOpen.set(false);
    globalThis.queueMicrotask(() => this.lookupTrigger()?.nativeElement.focus());
  }

  lookupSelected(match: PracticePatientDto): void {
    this.lookupOpen.set(false);
    void this.router.navigate(['/doctor', 'patient', match.id]);
  }

  refreshUnreadCount(): void {
    this.notificationCenter.refreshUnreadCount();
  }

  setNotificationPanelOpen(open: boolean): void {
    this.notificationCenter.setPanelOpen(open);
  }

  closeNotificationPanel(): void {
    this.notificationCenter.closePanel();
  }

  loadMoreNotifications(): void {
    this.notificationCenter.loadMore();
  }

  openNotification(item: NotificationItemDto): void {
    this.notificationCenter.open(item);
  }

  markAllNotificationsRead(): void {
    this.notificationCenter.markAllRead();
  }

  formatNotificationTime(createdAt: string): string {
    const when = new Date(createdAt);
    if (Number.isNaN(when.getTime())) return '';
    const elapsed = Math.max(0, Date.now() - when.getTime());
    const minutes = Math.floor(elapsed / 60_000);
    if (minutes < 1) return "À l'instant";
    if (minutes < 60) return `Il y a ${minutes} min`;
    const hours = Math.floor(minutes / 60);
    if (hours < 24) return `Il y a ${hours} h`;
    const days = Math.floor(hours / 24);
    if (days < 7) return `Il y a ${days} j`;
    return when.toLocaleDateString('fr-FR');
  }
}

function professionalDisplayName(profile: MeProfessionalProfileResponse | null): string {
  if (profile === null) return 'Médecin';
  const displayName = profile.displayName?.trim();
  if (displayName) return displayName;
  const legalName = [profile.firstName, profile.lastName]
    .filter((value): value is string => typeof value === 'string' && value.trim().length > 0)
    .map((value) => value.trim())
    .join(' ');
  return legalName || 'Médecin';
}

function professionalInitials(
  profile: MeProfessionalProfileResponse | null,
  displayName: string,
): string {
  const legalParts = [profile?.firstName, profile?.lastName].filter(
    (value): value is string => typeof value === 'string' && value.trim().length > 0,
  );
  const parts =
    legalParts.length > 0 ? legalParts : displayName.replace(/^dr\.?\s+/iu, '').split(/\s+/u);
  const initials = parts
    .slice(0, 2)
    .map((part) => part[0] ?? '')
    .join('')
    .toLocaleUpperCase('fr-FR');
  return initials || 'DR';
}

function initialsFromDisplayName(displayName: string): string {
  const parts = displayName.trim().split(/\s+/u);
  const initials =
    parts.length >= 2
      ? `${parts[0]?.[0] ?? ''}${parts.at(-1)?.[0] ?? ''}`
      : (parts[0]?.slice(0, 2) ?? '');
  return initials.toLocaleUpperCase('fr-FR') || 'DR';
}

function filterUnavailableFeatures(
  items: readonly SidebarNavigationItem[],
): readonly SidebarNavigationItem[] {
  return items.flatMap((item) => {
    const feature = NAVIGATION_FEATURE[item.id];
    if (feature !== undefined && !isDoctorFeatureEnabled(feature)) return [];
    if (!item.children) return [item];
    const children = filterUnavailableFeatures(item.children);
    return children.length === 0 ? [] : [{ ...item, children }];
  });
}
