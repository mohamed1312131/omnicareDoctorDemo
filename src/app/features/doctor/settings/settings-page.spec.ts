import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, Router } from '@angular/router';
import { BehaviorSubject, Subject, of, throwError } from 'rxjs';
import { afterEach, describe, expect, it, vi } from 'vitest';

import type { AvailabilityRuleDto } from '../appointment-api.models';
import { AppointmentApiService } from '../appointment-api.service';
import { SettingsPage } from './settings-page';
import { SETTINGS_V2 } from './settings-menu';

const MONDAY: AvailabilityRuleDto = {
  id: 'monday',
  doctorId: 'doctor-1',
  dayOfWeek: 'MONDAY',
  active: true,
  startTime: '08:00',
  endTime: '12:00',
  pauseStart: null,
  pauseEnd: null,
  slotDurationMinutes: 30,
};

const TUESDAY: AvailabilityRuleDto = {
  ...MONDAY,
  id: 'tuesday',
  dayOfWeek: 'TUESDAY',
};

describe('SettingsPage production state', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    TestBed.resetTestingModule();
  });

  it('exposes the nine current tabs in order', () => {
    const current = createPage();
    expect(current.page.tabs().map(({ id }) => id)).toEqual([
      'profile',
      'cabinets',
      'schedule',
      'services',
      'documents',
      'account',
      'notifications',
      'waiting-room',
      'team',
    ]);
    expect(current.page.activeTab()).toBe('profile');
  });

  it.each([
    ['profile', 'profile'],
    ['cabinets', 'cabinets'],
    ['schedule', 'schedule'],
    ['services', 'services'],
    ['documents', 'documents'],
    ['account', 'account'],
    ['notifications', 'notifications'],
    ['waiting-room', 'waiting-room'],
    ['team', 'team'],
    ['preferences', 'notifications'],
    ['overview', 'profile'],
    ['templates', 'profile'],
    ['unknown', 'profile'],
  ])('deep link ?tab=%s opens %s', (tab, expected) => {
    const { page } = createPage({ tab });
    expect(page.activeTab()).toBe(expected);
  });

  it.each([
    ['profile', 'profile'],
    ['cabinets', 'cabinets'],
    ['schedule', 'schedule'],
    ['services', 'services'],
    ['documents', 'documents'],
    ['account', 'account'],
    ['notifications', 'notifications'],
    ['waiting-room', 'waiting-room'],
    ['team', 'team'],
    ['preferences', 'notifications'],
    ['overview', 'profile'],
    ['locations', 'profile'],
    ['security', 'profile'],
  ])('settingsV2 off: ?tab=%s opens %s exactly as before', (tab, expected) => {
    expect(createPage({ tab }, {}, false).page.activeTab()).toBe(expected);
  });

  it.each([
    ['locations', 'cabinets'],
    ['security', 'account'],
    ['cabinets', 'cabinets'],
    ['account', 'account'],
    ['schedule', 'schedule'],
    ['services', 'services'],
    ['team', 'team'],
    ['waiting-room', 'waiting-room'],
    ['documents', 'documents'],
    ['notifications', 'notifications'],
    ['preferences', 'notifications'],
  ])('settingsV2 on: ?tab=%s opens %s', (tab, expected) => {
    expect(createPage({ tab }).page.activeTab()).toBe(expected);
  });

  it('settingsV2 on: menu entries write the new route keys and keep the profile URL clean', () => {
    const { page, router } = createPage();
    const entries = page.menuGroups().flatMap((group) => group.entries);
    const pick = (key: string) => entries.find((entry) => entry.key === key)!;

    page.selectEntry(pick('locations'));
    expect(page.activeTab()).toBe('cabinets');
    expect(router.navigate).toHaveBeenLastCalledWith(
      [],
      expect.objectContaining({ queryParams: { tab: 'locations' } }),
    );
    page.selectEntry(pick('security'));
    expect(page.activeTab()).toBe('account');
    expect(router.navigate).toHaveBeenLastCalledWith(
      [],
      expect.objectContaining({ queryParams: { tab: 'security' } }),
    );
    page.selectEntry(pick('profile'));
    expect(router.navigate).toHaveBeenLastCalledWith(
      [],
      expect.objectContaining({ queryParams: { tab: null } }),
    );
  });

  it('settingsV2 on: the menu offers the nine sections in four groups', () => {
    const { page } = createPage();
    expect(page.menuGroups().map((group) => group.label)).toEqual([
      'Mon profil',
      'Mon cabinet',
      'Équipe',
      'Compte',
    ]);
    expect(page.menuGroups().flatMap((group) => group.entries.map((entry) => entry.key))).toEqual([
      'profile',
      'services',
      'locations',
      'schedule',
      'waiting-room',
      'documents',
      'team',
      'notifications',
      'security',
    ]);
  });

  it('settingsV2 on: the services dirty guard also protects menu navigation', () => {
    const { page } = createPage({ tab: 'services' });
    page.urgentConfigurationDirty.set(true);
    vi.spyOn(window, 'confirm').mockReturnValue(false);
    const team = page.menuGroups().flatMap((group) => group.entries).find((e) => e.key === 'team')!;

    page.selectEntry(team);

    expect(page.activeTab()).toBe('services');
  });

  it('opens the profile when ?tab is absent', () => {
    expect(createPage().page.activeTab()).toBe('profile');
  });

  it('writes ?tab=<id> on tab change and drops it for the profile', () => {
    const { page, router } = createPage();
    page.onTabChange('schedule');
    expect(router.navigate).toHaveBeenLastCalledWith(
      [],
      expect.objectContaining({ queryParams: { tab: 'schedule' }, replaceUrl: true }),
    );
    page.onTabChange('profile');
    expect(router.navigate).toHaveBeenLastCalledWith(
      [],
      expect.objectContaining({ queryParams: { tab: null } }),
    );
  });

  it('protects dirty urgent configuration from tab, route, and unload navigation', () => {
    const { page } = createPage({ tab: 'services' });
    page.urgentConfigurationDirty.set(true);
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false);

    page.onTabChange('schedule');
    const unload = new Event('beforeunload', { cancelable: true }) as BeforeUnloadEvent;
    page.onBeforeUnload(unload);

    expect(page.activeTab()).toBe('services');
    expect(page.canDeactivate()).toBe(false);
    expect(unload.defaultPrevented).toBe(true);
    expect(confirm).toHaveBeenCalled();
  });

  it('keeps schedule load failure distinct from an authoritative empty schedule', () => {
    const { page } = createPage({}, { listRules: vi.fn(() => throwError(() => new Error())) });

    expect(page.scheduleLoading()).toBe(false);
    expect(page.scheduleLoadError()).toBe('Impossible de charger les horaires habituels.');
    expect(page.availabilityRules()).toEqual([]);
    expect(page.scheduleMutationBlocked()).toBe(true);
  });

  it('removes a rule only after the authoritative whole-list response', () => {
    const saved = new Subject<readonly AvailabilityRuleDto[]>();
    const { page, api } = createPage(
      {},
      {
        listRules: vi.fn(() => of([MONDAY, TUESDAY])),
        saveRules: vi.fn(() => saved),
      },
    );

    page.markDayClosed(MONDAY);
    page.confirmDeleteRule();
    expect(api.saveRules).not.toHaveBeenCalled(); // was: saved at once
    page.saveSchedule();
    expect(api.saveRules).toHaveBeenCalledWith([TUESDAY]);
    expect(page.availabilityRules()).toEqual([MONDAY, TUESDAY]);

    saved.next([TUESDAY]);
    saved.complete();
    expect(page.availabilityRules()).toEqual([TUESDAY]);
  });

  it('blocks duplicate schedule mutations while the first request is pending', () => {
    const saved = new Subject<readonly AvailabilityRuleDto[]>();
    const { page, api } = createPage({}, { saveRules: vi.fn(() => saved) });
    const changed = { ...MONDAY, startTime: '09:00' };

    page.onRuleSaved(changed);
    page.saveSchedule();
    page.saveSchedule();

    expect(api.saveRules).toHaveBeenCalledTimes(1);
    expect(page.ruleSaving()).toBe(true);
  });

  it('uses the server response as the new schedule authority', () => {
    const certified = { ...MONDAY, startTime: '09:00:00', endTime: '15:00:00' };
    const { page } = createPage({}, { saveRules: vi.fn(() => of([certified])) });

    page.onRuleSaved({ ...MONDAY, startTime: '09:00', endTime: '15:00' });
    page.saveSchedule();

    expect(page.availabilityRules()).toEqual([certified]);
    expect(page.draftRules()).toEqual([certified]);
  });

  it('saves a single-day edit as the full merged list, sorted by weekday', () => {
    const { page, api } = createPage({}, { listRules: vi.fn(() => of([TUESDAY, MONDAY])) });
    const edited = { ...MONDAY, startTime: '09:00', pauseStart: '12:00', pauseEnd: '13:00' };

    page.onRuleSaved(edited);
    page.saveSchedule();

    expect(api.saveRules).toHaveBeenCalledWith([edited, TUESDAY]);
  });

  it('applies a bulk template to the selected days in one full-list save', () => {
    const { page, api } = createPage({}, { listRules: vi.fn(() => of([MONDAY])) });
    const template = { ...MONDAY, id: undefined, startTime: '10:00', endTime: '16:00', slotDurationMinutes: 20 };

    page.onBulkScheduleSaved({ days: ['MONDAY', 'WEDNESDAY'], rule: template as never });
    page.saveSchedule();

    const sent = api.saveRules.mock.calls[0][0] as readonly AvailabilityRuleDto[];
    expect(sent.map((rule) => rule.dayOfWeek)).toEqual(['MONDAY', 'WEDNESDAY']);
    expect(sent.every((rule) => rule.startTime === '10:00' && rule.endTime === '16:00')).toBe(true);
    expect(sent.every((rule) => rule.slotDurationMinutes === 20)).toBe(true);
  });

  it('keeps availability exceptions owned by Calendar', () => {
    const { page, router } = createPage();

    page.openCalendar();

    expect(router.navigate).toHaveBeenCalledWith(['/doctor/calendar']);
  });
});

function createPage(
  initialQuery: Record<string, string> = {},
  overrides: Partial<{
    listRules: ReturnType<typeof vi.fn>;
    saveRules: ReturnType<typeof vi.fn>;
  }> = {},
  settingsV2 = true,
) {
  const query = new BehaviorSubject<Record<string, string>>(initialQuery);
  const api = {
    listRules: vi.fn(() => of([])),
    saveRules: vi.fn((rules: readonly AvailabilityRuleDto[]) => of(rules)),
    ...overrides,
  };
  const router = { navigate: vi.fn().mockResolvedValue(true) };
  TestBed.configureTestingModule({
    providers: [
      { provide: AppointmentApiService, useValue: api },
      { provide: ActivatedRoute, useValue: { queryParams: query.asObservable() } },
      { provide: Router, useValue: router },
      { provide: SETTINGS_V2, useValue: settingsV2 },
    ],
  });
  const page = TestBed.runInInjectionContext(() => new SettingsPage());
  return { page, api, query, router };
}
