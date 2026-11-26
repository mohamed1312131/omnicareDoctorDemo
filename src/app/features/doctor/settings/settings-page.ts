import { DOCUMENT, NgTemplateOutlet } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  computed,
  inject,
  signal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router } from '@angular/router';
import { finalize } from 'rxjs/operators';

import {
  OcButton,
  OcConfirmDialog,
  OcIcon,
  OcPageHeader,
  OcTabs,
} from '../../../shared/ui';
import { AppointmentApiService } from '../appointment-api.service';
import { AvailabilityRuleDto, DayOfWeekDto } from '../appointment-api.models';
import { wallClockMinute } from '../availability-exception.adapter';
import { ScheduleWeekCard } from './schedule/schedule-week-card';
import { SettingRow } from './ui';
import { UnsavedChangesAware } from '../unsaved-changes.guard';
import { WorkspaceCapabilities } from '../workspace-capabilities';
import { SecretaryToast, createToaster } from '../secretary/secretary-toast';
import { AccountSecuritySection } from './account-security-section';
import { AvailabilityRuleDialog } from './availability-rule-dialog';
import {
  BulkScheduleChange,
  BulkScheduleEditor,
  BulkScheduleMode,
  WEEKDAYS,
  WEEKDAY_LABELS,
  mergeScheduleRules,
  removeScheduleDay,
} from './bulk-schedule-editor';
import { DocumentTemplatesSection } from '../documents/document-templates-section';
import { CabinetSettingsSection } from './cabinet-settings-section';
import { NotificationSettingsSection } from './notification-settings-section';
import { ProfessionalProfileSection } from './professional-profile-section';
import { ServicesSettingsSection } from './services-settings-section';
import {
  SETTINGS_MENU,
  SETTINGS_V2,
  SettingsMenuEntry,
  filterMenu,
  legacyIdForKey,
} from './settings-menu';
import { TeamMembersSection } from '../secretary/team/team-members-section';
import { TeamPage } from '../secretary/team/team-page';
import { isDoctorFeatureEnabled } from '../doctor-features';
import { WaitingRoomSettingsSection } from '../waiting-room/waiting-room-settings-section';
import { WaitingRoomSettingsV2 } from '../waiting-room/waiting-room-settings-v2';

@Component({
  selector: 'app-settings-page',
  imports: [
    NgTemplateOutlet,
    OcIcon,
    OcButton,
    OcConfirmDialog,
    OcPageHeader,
    OcTabs,
    AvailabilityRuleDialog,
    BulkScheduleEditor,
    ScheduleWeekCard,
    SettingRow,
    CabinetSettingsSection,
    ProfessionalProfileSection,
    ServicesSettingsSection,
    AccountSecuritySection,
    NotificationSettingsSection,
    WaitingRoomSettingsSection,
    WaitingRoomSettingsV2,
    DocumentTemplatesSection,
    TeamMembersSection,
    TeamPage,
    SecretaryToast,
  ],
  templateUrl: './settings-page.html',
  styleUrl: './settings-page.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { '(window:beforeunload)': 'onBeforeUnload($event)' },
})
export class SettingsPage implements UnsavedChangesAware {
  private readonly appointmentApi = inject(AppointmentApiService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly document = inject(DOCUMENT);
  protected readonly toaster = createToaster();

  /** Front flag: true = new frame, false = previous page. */
  readonly settingsV2 = inject(SETTINGS_V2);
  readonly activeTab = signal('profile');
  readonly urgentConfigurationDirty = signal(false);
  protected readonly capabilities = inject(WorkspaceCapabilities);
  /**
   * The doctor sees every section. A secretary sees only what her permissions allow: « Horaires » with
   * MANAGE_SCHEDULE, « Salle d'attente » with MANAGE_WAITING_ROOM_SETTINGS (and the feature on).
   */
  readonly tabs = computed(() => {
    const waitingRoom = isDoctorFeatureEnabled('waitingRoom');
    if (this.capabilities.isSecretary()) {
      return [
        ...(this.capabilities.editSchedule()
          ? [{ id: 'schedule', label: 'Horaires et disponibilités', icon: 'calendar' }]
          : []),
        ...(this.capabilities.configureWaitingRoom() && waitingRoom
          ? [{ id: 'waiting-room', label: 'Salle d’attente', icon: 'waiting' }]
          : []),
      ];
    }
    return [
      { id: 'profile', label: 'Profil', icon: 'user' },
      { id: 'cabinets', label: 'Cabinets', icon: 'environment' },
      { id: 'schedule', label: 'Horaires et disponibilités', icon: 'calendar' },
      { id: 'services', label: 'Services', icon: 'medicine-box' },
      { id: 'documents', label: 'Documents', icon: 'file-text' },
      { id: 'account', label: 'Sécurité', icon: 'audit' },
      { id: 'notifications', label: 'Notifications', icon: 'notification' },
      ...(waitingRoom ? [{ id: 'waiting-room', label: 'Salle d’attente', icon: 'waiting' }] : []),
      { id: 'team', label: 'Équipe', icon: 'user' },
    ];
  });

  readonly searchQuery = signal('');
  readonly menuOpen = signal(false);
  /** Menu groups limited to the sections this page really offers (the waiting room can be flagged off). */
  private readonly availableMenu = computed(() => {
    const ids = new Set(this.tabs().map((tab) => tab.id));
    return SETTINGS_MENU.map((group) => ({
      ...group,
      entries: group.entries.filter((entry) => ids.has(entry.legacyId)),
    })).filter((group) => group.entries.length > 0);
  });
  readonly menuGroups = computed(() => filterMenu(this.availableMenu(), this.searchQuery()));
  readonly activeEntry = computed<SettingsMenuEntry | null>(
    () =>
      this.availableMenu()
        .flatMap((group) => group.entries)
        .find((entry) => entry.legacyId === this.activeTab()) ?? null,
  );

  /** Last saved rules (what the server holds). */
  readonly availabilityRules = signal<readonly AvailabilityRuleDto[]>([]);
  /** V2: local edits, kept until « Enregistrer ». */
  readonly draftRules = signal<readonly AvailabilityRuleDto[]>([]);
  /** What the week card shows: the draft in V2, the saved rules otherwise (auto-save). */
  readonly displayRules = computed(() => (this.settingsV2 ? this.draftRules() : this.availabilityRules()));
  readonly scheduleDirty = computed(
    () =>
      this.settingsV2 &&
      scheduleSignature(this.draftRules()) !== scheduleSignature(this.availabilityRules()),
  );
  readonly scheduleLoading = signal(false);
  readonly scheduleLoadError = signal<string | null>(null);
  readonly scheduleError = signal<string | null>(null);
  readonly scheduleSuccess = signal<string | null>(null);
  readonly dayKeys = WEEKDAYS.map((day) => day.value);
  readonly selectedScheduleDays = signal<ReadonlySet<DayOfWeekDto>>(new Set());
  readonly bulkEditorOpen = signal(false);
  readonly bulkEditorMode = signal<BulkScheduleMode>('setup');
  readonly bulkEditorDays = signal<readonly DayOfWeekDto[]>([]);
  readonly copySourceRule = signal<AvailabilityRuleDto | null>(null);
  readonly ruleDialogOpen = signal(false);
  readonly editingRule = signal<AvailabilityRuleDto | null>(null);
  readonly editingDay = signal<DayOfWeekDto>('MONDAY');
  readonly ruleSaving = signal(false);
  readonly deleteRuleConfirmOpen = signal(false);
  readonly ruleToDelete = signal<AvailabilityRuleDto | null>(null);

  constructor() {
    this.route.queryParams.pipe(takeUntilDestroyed(this.destroyRef)).subscribe((params) => {
      const tab = this.normalizeTab(params['tab']);
      if (
        this.activeTab() === 'services' &&
        tab !== 'services' &&
        !this.confirmDiscardUrgentChanges()
      ) {
        void this.router.navigate([], {
          relativeTo: this.route,
          queryParams: { tab: 'services' },
          queryParamsHandling: 'merge',
          replaceUrl: true,
        });
        return;
      }
      if (this.activeTab() === 'schedule' && tab !== 'schedule' && !this.confirmDiscardScheduleChanges()) {
        void this.router.navigate([], {
          relativeTo: this.route,
          queryParams: { tab: 'schedule' },
          queryParamsHandling: 'merge',
          replaceUrl: true,
        });
        return;
      }
      this.activeTab.set(tab);
    });
    if (this.capabilities.allows('editSchedule')) this.loadSchedule();
  }

  onTabChange(id: string): void {
    if (
      this.activeTab() === 'services' &&
      id !== 'services' &&
      !this.confirmDiscardUrgentChanges()
    ) {
      return;
    }
    if (this.activeTab() === 'schedule' && id !== 'schedule' && !this.confirmDiscardScheduleChanges()) return;
    this.activeTab.set(id);
    void this.router.navigate([], {
      relativeTo: this.route,
      queryParams: { tab: id === 'profile' ? null : id, ...this.clearMemberParam() },
      queryParamsHandling: 'merge',
      replaceUrl: true,
    });
  }

  selectEntry(entry: SettingsMenuEntry): void {
    this.menuOpen.set(false);
    if (entry.legacyId === this.activeTab()) return;
    if (
      this.activeTab() === 'services' &&
      entry.legacyId !== 'services' &&
      !this.confirmDiscardUrgentChanges()
    ) {
      return;
    }
    if (
      this.activeTab() === 'schedule' &&
      entry.legacyId !== 'schedule' &&
      !this.confirmDiscardScheduleChanges()
    ) {
      return;
    }
    this.activeTab.set(entry.legacyId);
    void this.router.navigate([], {
      relativeTo: this.route,
      queryParams: { tab: entry.legacyId === 'profile' ? null : entry.key, ...this.clearMemberParam() },
      queryParamsHandling: 'merge',
      replaceUrl: true,
    });
  }

  /** Leaving « Membres et accès » closes an open member detail (`?member=`); nothing is added otherwise. */
  private clearMemberParam(): { member?: null } {
    return this.route.snapshot?.queryParamMap?.has('member') ? { member: null } : {};
  }

  onSearchInput(event: Event): void {
    this.searchQuery.set((event.target as HTMLInputElement).value);
  }

  toggleMenu(): void {
    this.menuOpen.update((open) => !open);
  }

  canDeactivate(): boolean {
    return this.confirmDiscardUrgentChanges() && this.confirmDiscardScheduleChanges();
  }

  onBeforeUnload(event: BeforeUnloadEvent): void {
    if (!this.urgentConfigurationDirty() && !this.scheduleDirty()) return;
    event.preventDefault();
    event.returnValue = '';
  }

  getDayLabel(day: DayOfWeekDto): string {
    return WEEKDAY_LABELS[day];
  }

  getDayRule(day: DayOfWeekDto): AvailabilityRuleDto | null {
    return this.displayRules().find((rule) => rule.dayOfWeek === day) ?? null;
  }

  formatTime(time: string): string {
    return wallClockMinute(time);
  }

  scheduleMutationBlocked(): boolean {
    return this.ruleSaving() || this.scheduleLoading() || Boolean(this.scheduleLoadError());
  }

  openInitialSetup(): void {
    if (this.scheduleMutationBlocked()) return;
    this.scheduleError.set(null);
    this.scheduleSuccess.set(null);
    this.bulkEditorMode.set('setup');
    this.bulkEditorDays.set(['MONDAY', 'TUESDAY', 'WEDNESDAY', 'THURSDAY', 'FRIDAY']);
    this.copySourceRule.set(null);
    this.bulkEditorOpen.set(true);
  }

  toggleScheduleDay(day: DayOfWeekDto, selected: boolean): void {
    if (this.scheduleMutationBlocked()) return;
    this.selectedScheduleDays.update((current) => {
      const next = new Set(current);
      if (selected) next.add(day);
      else next.delete(day);
      return next;
    });
  }

  openBulkEdit(): void {
    const days = WEEKDAYS.map((day) => day.value).filter((day) =>
      this.selectedScheduleDays().has(day),
    );
    if (days.length === 0 || this.scheduleMutationBlocked()) return;
    this.scheduleError.set(null);
    this.scheduleSuccess.set(null);
    this.bulkEditorMode.set('edit');
    this.bulkEditorDays.set(days);
    this.copySourceRule.set(this.getDayRule(days[0]));
    this.bulkEditorOpen.set(true);
  }

  openCopyRule(rule: AvailabilityRuleDto): void {
    if (this.scheduleMutationBlocked()) return;
    this.scheduleError.set(null);
    this.scheduleSuccess.set(null);
    this.bulkEditorMode.set('copy');
    this.bulkEditorDays.set([]);
    this.copySourceRule.set(rule);
    this.bulkEditorOpen.set(true);
  }

  closeBulkEditor(): void {
    if (this.ruleSaving()) return;
    this.bulkEditorOpen.set(false);
    this.copySourceRule.set(null);
  }

  onBulkScheduleSaved(change: BulkScheduleChange): void {
    const updated = mergeScheduleRules(this.displayRules(), change.days, change.rule);
    this.applyRules(updated, () => {
      this.bulkEditorOpen.set(false);
      this.copySourceRule.set(null);
      this.selectedScheduleDays.set(new Set());
    });
  }

  openEditDay(day: DayOfWeekDto): void {
    if (this.scheduleMutationBlocked()) return;
    this.scheduleError.set(null);
    this.scheduleSuccess.set(null);
    this.editingDay.set(day);
    this.editingRule.set(this.getDayRule(day));
    this.ruleDialogOpen.set(true);
  }

  openEditRule(rule: AvailabilityRuleDto): void {
    this.openEditDay(rule.dayOfWeek);
  }

  onRuleDialogClose(): void {
    this.ruleDialogOpen.set(false);
    this.editingRule.set(null);
  }

  onRuleSaved(rule: AvailabilityRuleDto): void {
    const updated = mergeScheduleRules(this.displayRules(), [rule.dayOfWeek], rule);
    this.applyRules(updated, () => this.onRuleDialogClose());
  }

  deleteRule(rule: AvailabilityRuleDto): void {
    this.markDayClosed(rule);
  }

  markDayClosed(rule: AvailabilityRuleDto): void {
    if (this.scheduleMutationBlocked()) return;
    this.ruleToDelete.set(rule);
    this.deleteRuleConfirmOpen.set(true);
  }

  confirmDeleteRule(): void {
    const rule = this.ruleToDelete();
    if (!rule) return;
    this.deleteRuleConfirmOpen.set(false);
    this.ruleToDelete.set(null);
    const updated = removeScheduleDay(this.displayRules(), rule.dayOfWeek);
    this.applyRules(updated, undefined, "Le jour n'a pas pu être marqué comme fermé.");
  }

  cancelDeleteRule(): void {
    this.deleteRuleConfirmOpen.set(false);
    this.ruleToDelete.set(null);
  }

  openCalendar(): void {
    void this.router.navigate(['/doctor/calendar']);
  }

  private loadSchedule(): void {
    this.scheduleLoading.set(true);
    this.scheduleLoadError.set(null);
    this.appointmentApi
      .listRules()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (rules) => {
          this.availabilityRules.set(rules);
          this.draftRules.set(rules);
          this.scheduleLoading.set(false);
        },
        error: () => {
          this.scheduleLoadError.set('Impossible de charger les horaires habituels.');
          this.scheduleLoading.set(false);
        },
      });
  }

  /** V2: edits only change the local draft. Legacy page: same immediate save as before. */
  private applyRules(
    updated: readonly AvailabilityRuleDto[],
    afterSuccess?: () => void,
    errorMessage?: string,
  ): void {
    if (!this.settingsV2) {
      this.saveFullSchedule(updated, afterSuccess, errorMessage);
      return;
    }
    this.scheduleError.set(null);
    this.scheduleSuccess.set(null);
    this.draftRules.set(updated);
    afterSuccess?.();
  }

  /** « Enregistrer »: the same full-list save as before, with the draft. */
  saveSchedule(): void {
    if (!this.scheduleDirty() || this.ruleSaving()) return;
    this.saveFullSchedule(this.draftRules());
  }

  /** « Annuler les modifications ». */
  discardScheduleChanges(): void {
    if (this.ruleSaving()) return;
    this.draftRules.set(this.availabilityRules());
    this.scheduleError.set(null);
    this.selectedScheduleDays.set(new Set());
  }

  private saveFullSchedule(
    updated: readonly AvailabilityRuleDto[],
    afterSuccess?: () => void,
    errorMessage = "Les horaires n'ont pas pu être enregistrés.",
  ): void {
    if (this.ruleSaving()) return;
    this.ruleSaving.set(true);
    this.scheduleError.set(null);
    this.scheduleSuccess.set(null);
    this.appointmentApi
      .saveRules(updated)
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => this.ruleSaving.set(false)),
      )
      .subscribe({
        next: (saved) => {
          this.availabilityRules.set(saved);
          this.draftRules.set(saved);
          if (this.settingsV2) this.toaster.show('Horaires enregistrés.');
          else this.scheduleSuccess.set('Horaires enregistrés.');
          afterSuccess?.();
        },
        error: () => this.scheduleError.set(errorMessage),
      });
  }

  private normalizeTab(raw: unknown): string {
    // New route keys (« locations », « security ») are only understood by the new frame.
    const value = this.settingsV2 ? legacyIdForKey(raw) : raw;
    if (value === 'preferences') return 'notifications';
    if (value === 'overview') return this.tabs()[0]?.id ?? 'profile';
    const tabs = this.tabs();
    return tabs.some((tab) => tab.id === value) ? String(value) : (tabs[0]?.id ?? 'profile');
  }

  private confirmDiscardScheduleChanges(): boolean {
    if (!this.scheduleDirty()) return true;
    return this.document.defaultView?.confirm('Quitter sans enregistrer ?') ?? false;
  }

  private confirmDiscardUrgentChanges(): boolean {
    if (!this.urgentConfigurationDirty()) return true;
    return (
      this.document.defaultView?.confirm(
        'Des modifications de configuration urgente ne sont pas enregistrées. Voulez-vous les abandonner ?',
      ) ?? false
    );
  }
}

/** Comparable form of a rule list (times to the minute, id ignored, ordered by day). */
function scheduleSignature(rules: readonly AvailabilityRuleDto[]): string {
  const minute = (time: string | null | undefined): string | null => (time ? wallClockMinute(time) : null);
  return JSON.stringify(
    [...rules]
      .sort((a, b) => a.dayOfWeek.localeCompare(b.dayOfWeek))
      .map((rule) => [
        rule.dayOfWeek,
        Boolean(rule.active),
        minute(rule.startTime),
        minute(rule.endTime),
        minute(rule.pauseStart),
        minute(rule.pauseEnd),
        rule.slotDurationMinutes,
      ]),
  );
}
