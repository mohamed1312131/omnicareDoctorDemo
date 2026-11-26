import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, Router } from '@angular/router';
import { BehaviorSubject, of } from 'rxjs';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { AppointmentApiService } from '../appointment-api.service';
import type { SecretaryPermission } from '../secretary/secretary-api.models';
import { secretaryProviders } from '../testing/secretary-session.testing';
import { SettingsPage } from './settings-page';
import { SETTINGS_V2 } from './settings-menu';

function createPage(permissions: readonly SecretaryPermission[], query: Record<string, string> = {}) {
  const api = { listRules: vi.fn(() => of([])), saveRules: vi.fn((rules: unknown) => of(rules)) };
  TestBed.configureTestingModule({
    providers: [
      ...secretaryProviders(permissions),
      { provide: AppointmentApiService, useValue: api },
      { provide: ActivatedRoute, useValue: { queryParams: new BehaviorSubject(query).asObservable() } },
      { provide: Router, useValue: { navigate: vi.fn().mockResolvedValue(true) } },
      { provide: SETTINGS_V2, useValue: true },
    ],
  });
  return { page: TestBed.runInInjectionContext(() => new SettingsPage()), api };
}

/** G-7 phase 2: Paramètres for a secretary shows ONLY the sections she may use. */
describe('SettingsPage as a secretary', () => {
  afterEach(() => TestBed.resetTestingModule());

  const ids = (page: SettingsPage): string[] => page.tabs().map((tab) => tab.id);

  it('offers « Horaires » with MANAGE_SCHEDULE and « Salle d’attente » with MANAGE_WAITING_ROOM_SETTINGS, nothing else', () => {
    expect(ids(createPage(['MANAGE_SCHEDULE']).page)).toEqual(['schedule']);
    TestBed.resetTestingModule();
    expect(ids(createPage(['MANAGE_WAITING_ROOM_SETTINGS']).page)).toEqual(['waiting-room']);
    TestBed.resetTestingModule();
    expect(ids(createPage(['MANAGE_SCHEDULE', 'MANAGE_WAITING_ROOM_SETTINGS']).page)).toEqual(['schedule', 'waiting-room']);
  });

  it('never offers profile, cabinets, services, documents, security, notifications or team', () => {
    const { page } = createPage(['MANAGE_SCHEDULE', 'MANAGE_WAITING_ROOM_SETTINGS', 'VIEW_AGENDA', 'CREATE_PATIENT']);

    for (const forbidden of ['profile', 'cabinets', 'services', 'documents', 'account', 'notifications', 'team']) {
      expect(ids(page)).not.toContain(forbidden);
    }
  });

  it('opens on her first allowed section, and a forbidden ?tab= falls back to it', () => {
    expect(createPage(['MANAGE_WAITING_ROOM_SETTINGS']).page.activeTab()).toBe('waiting-room');
    TestBed.resetTestingModule();
    expect(createPage(['MANAGE_SCHEDULE'], { tab: 'team' }).page.activeTab()).toBe('schedule');
    TestBed.resetTestingModule();
    expect(createPage(['MANAGE_SCHEDULE'], { tab: 'account' }).page.activeTab()).toBe('schedule');
  });

  it('loads the weekly hours only with MANAGE_SCHEDULE (no needless call)', () => {
    expect(createPage(['MANAGE_SCHEDULE']).api.listRules).toHaveBeenCalled();
    TestBed.resetTestingModule();
    expect(createPage(['MANAGE_WAITING_ROOM_SETTINGS']).api.listRules).not.toHaveBeenCalled();
  });

  it('with MANAGE_SCHEDULE, edits stay local until saveSchedule() sends the full list', () => {
    const { page, api } = createPage(['MANAGE_SCHEDULE']);
    page.onRuleSaved({
      dayOfWeek: 'MONDAY',
      active: true,
      startTime: '09:00',
      endTime: '17:00',
      pauseStart: null,
      pauseEnd: null,
      slotDurationMinutes: 30,
    } as never);

    expect(api.saveRules).not.toHaveBeenCalled();
    expect(page.scheduleDirty()).toBe(true);
    page.saveSchedule();
    expect(api.saveRules).toHaveBeenCalledTimes(1);
    expect((api.saveRules.mock.calls[0] as unknown as unknown[][])[0]).toHaveLength(1);
    expect(page.scheduleDirty()).toBe(false);
  });
});
