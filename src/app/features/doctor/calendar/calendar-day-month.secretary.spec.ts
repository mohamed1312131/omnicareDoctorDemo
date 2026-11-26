import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { en_GB, provideNzI18n } from 'ng-zorro-antd/i18n';
import { provideNzIcons } from 'ng-zorro-antd/icon';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { OMNICARE_ICONS } from '../../../app.icons';
import type { DoctorScheduledCareItem } from '../scheduled-care/scheduled-care.models';
import type { SecretaryPermission } from '../secretary/secretary-api.models';
import { doctorProviders, secretaryProviders } from '../testing/secretary-session.testing';
import { CalendarDay } from './calendar-day';
import { CalendarMonth } from './calendar-month';
import type { CalendarState } from './calendar-presentation';
import { addDaysToKey } from './calendar-time';
import { at } from './calendar-time.testing';
import { CalendarToolbar } from './calendar-toolbar';
import type { CalendarDayInput, CalendarMonthInput, CalendarViewAction, CalendarViewModel } from './calendar-view.models';
import { backendClosedExceptionDay, summaryFixture } from './testing/calendar-summary.testing';
import { daySlotsFixture } from './testing/day-slots.testing';
import { fixtureDay } from './testing/calendar-summary.testing';

const DAY = '2026-11-16';
const NOW = at(DAY, '10:20').getTime();

function care(id: string, time: string, overrides: Partial<DoctorScheduledCareItem> = {}): DoctorScheduledCareItem {
  const start = at(DAY, time);
  return {
    resourceType: 'APPOINTMENT', requestId: null, appointmentId: id, sourceBookingRequestId: null, version: 3, status: 'CONFIRMED',
    doctor: { displayName: 'Dr Test', specialty: null },
    subject: { subjectType: 'PRACTICE_PATIENT', displayName: 'Leila Gharbi', relationship: null },
    cabinet: { name: 'Cabinet Lac', address: '', city: '', governorate: '', timezone: 'Africa/Tunis' },
    start: start.toISOString(), end: new Date(start.getTime() + 30 * 60_000).toISOString(), timezone: 'Africa/Tunis',
    responseDeadline: null, cancellation: null, intakeStatus: null, availableActions: [], sortAt: start.toISOString(), updatedAt: start.toISOString(),
    ...overrides,
  } as DoctorScheduledCareItem;
}
const pending = care('unused', '15:00', {
  resourceType: 'BOOKING_REQUEST', requestId: 'r1', appointmentId: null, status: 'PENDING_DOCTOR', availableActions: ['ACCEPT_REQUEST', 'DECLINE_REQUEST'],
});

const model = (overrides: Partial<CalendarViewModel> = {}): CalendarViewModel =>
  ({ viewMode: 'day', discreet: false, shortcutsEnabled: true, selectedAppointmentId: null, quickBookingEnabled: true, ...overrides }) as CalendarViewModel;

type Session = ReturnType<typeof secretaryProviders>;
const as = (permissions: readonly SecretaryPermission[]): Session => secretaryProviders(permissions);
const doctor = (): Session => doctorProviders() as Session;

describe('CalendarDay as a secretary (G-7 phase 2)', () => {
  let fixture: ComponentFixture<CalendarDay>;

  const dayInput = (overrides: Partial<CalendarDayInput> = {}): CalendarDayInput => ({
    dayKey: DAY, nowMs: NOW,
    items: { status: 'ready', error: null, list: [care('a3', '10:30'), pending] },
    summary: { status: 'ready', error: null, day: fixtureDay(DAY) },
    slots: { status: 'ready', error: null, list: daySlotsFixture().slots },
    hiddenStates: new Set<CalendarState>(),
    canStart: true, startingId: null, acceptingId: null, commandBusy: false, commandError: null,
    blockExceptions: [{ id: 'block-1', start: '16:00', end: '17:00' }],
    ...overrides,
  });

  function mount(session: Session, input: CalendarDayInput = dayInput()): void {
    TestBed.configureTestingModule({
      imports: [CalendarDay],
      providers: [provideNzI18n(en_GB), provideNzIcons(OMNICARE_ICONS), ...session],
    });
    fixture = TestBed.createComponent(CalendarDay);
    fixture.componentRef.setInput('model', model());
    fixture.componentRef.setInput('data', input);
    fixture.detectChanges();
  }

  afterEach(() => {
    fixture?.destroy();
    TestBed.resetTestingModule();
  });

  const buttons = (): string[] => [...(fixture.nativeElement as HTMLElement).querySelectorAll('button')].map((b) => (b.textContent ?? '').trim());
  const q = (selector: string): HTMLElement | null => (fixture.nativeElement as HTMLElement).querySelector(selector);

  it('never shows « Démarrer » or « Voir le dossier », with every permission', () => {
    mount(as(['VIEW_AGENDA', 'CREATE_APPOINTMENT', 'MANAGE_CHECK_IN', 'MANAGE_BOOKING_REQUESTS', 'MANAGE_SCHEDULE', 'CANCEL_APPOINTMENT', 'VIEW_PATIENT_CONTACT']));

    expect(buttons()).not.toContain('Démarrer');
    expect(buttons()).not.toContain('Voir le dossier');
  });

  it('the doctor keeps « Démarrer » and « Voir le dossier » (baseline)', () => {
    mount(doctor());

    expect(buttons()).toContain('Démarrer');
    expect(buttons()).toContain('Voir le dossier');
  });

  it('« Accepter » / « Refuser » only with MANAGE_BOOKING_REQUESTS', () => {
    mount(as(['VIEW_AGENDA']));
    expect(buttons()).not.toContain('Accepter');
    expect(buttons()).not.toContain('Refuser');
    fixture.destroy();
    TestBed.resetTestingModule();

    mount(as(['VIEW_AGENDA', 'MANAGE_BOOKING_REQUESTS']));
    expect(buttons()).toContain('Accepter');
    expect(buttons()).toContain('Refuser');
  });

  it('« + Ajouter » and the « Nouveau rendez-vous » card only with CREATE_APPOINTMENT', () => {
    mount(as(['VIEW_AGENDA']));
    expect(buttons().filter((label) => label === '+ Ajouter')).toHaveLength(0);
    expect(q('.cal-day__new')).toBeNull();
    fixture.destroy();
    TestBed.resetTestingModule();

    mount(as(['VIEW_AGENDA', 'CREATE_APPOINTMENT']));
    expect(buttons()).toContain('+ Ajouter');
    expect(q('.cal-day__new')).not.toBeNull();
  });

  it('« Modifier » (break), « Rouvrir » and « Prolonger la journée » only with MANAGE_SCHEDULE', () => {
    mount(as(['VIEW_AGENDA']));
    expect(buttons()).not.toContain('Modifier');
    expect(buttons()).not.toContain('Rouvrir');
    fixture.destroy();
    TestBed.resetTestingModule();

    mount(as(['VIEW_AGENDA', 'MANAGE_SCHEDULE']));
    expect(buttons()).toContain('Modifier');
    expect(buttons()).toContain('Rouvrir');
    fixture.destroy();
    TestBed.resetTestingModule();

    const closed = dayInput({ summary: { status: 'ready', error: null, day: backendClosedExceptionDay(DAY) }, slots: { status: 'ready', error: null, list: [] }, items: { status: 'ready', error: null, list: [] } });
    mount(as(['VIEW_AGENDA']), closed);
    expect(q('.cal-day__closed-day strong')?.textContent).toBe('Journée fermée');
    expect(buttons()).not.toContain('Prolonger la journée');
  });
});

describe('CalendarMonth as a secretary (G-7 phase 2)', () => {
  let fixture: ComponentFixture<CalendarMonth>;
  let http: HttpTestingController;
  let actions: CalendarViewAction[];

  const gridKeys = (): string[] => Array.from({ length: 42 }, (_, index) => addDaysToKey('2026-10-26', index));
  const input = (): CalendarMonthInput => ({
    status: 'ready', error: null, gridKeys: gridKeys(), referenceMonth: '2026-11', summary: summaryFixture(), hiddenStates: new Set<CalendarState>(), appointments: [], requests: [],
  });

  function mount(session: Session): void {
    vi.useFakeTimers({ toFake: ['Date', 'setTimeout', 'clearTimeout'] });
    vi.setSystemTime(at('2026-11-18', '10:00'));
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting(), ...session] });
    http = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(CalendarMonth);
    actions = [];
    fixture.componentInstance.action.subscribe((action) => actions.push(action));
    fixture.componentRef.setInput('model', model({ viewMode: 'month' }));
    fixture.componentRef.setInput('data', input());
    fixture.detectChanges();
  }

  afterEach(() => {
    http?.match(() => true);
    fixture?.destroy();
    vi.useRealTimers();
    TestBed.resetTestingModule();
  });

  const menus = (): number => (fixture.nativeElement as HTMLElement).querySelectorAll('.cal-month__menu-btn').length;

  it('has no day « ⋯ » menu without MANAGE_SCHEDULE, one per day with it, and the doctor keeps it', () => {
    mount(as(['VIEW_AGENDA']));
    expect(menus()).toBe(0);
    fixture.destroy();
    TestBed.resetTestingModule();

    mount(as(['VIEW_AGENDA', 'MANAGE_SCHEDULE']));
    expect(menus()).toBe(42);
    fixture.destroy();
    TestBed.resetTestingModule();

    mount(doctor());
    expect(menus()).toBe(42);
  });

  it('the day menu cannot be opened from the keyboard either', () => {
    mount(as(['VIEW_AGENDA']));

    fixture.componentInstance.toggleMenu('2026-11-16', new Event('click'));

    expect((fixture.nativeElement as HTMLElement).querySelector('.cal-month__menu')).toBeNull();
  });
});

describe('CalendarToolbar as a secretary (G-7 phase 2)', () => {
  let fixture: ComponentFixture<CalendarToolbar>;

  function mount(session: Session): void {
    TestBed.configureTestingModule({
      imports: [CalendarToolbar],
      providers: [provideNzI18n(en_GB), provideNzIcons(OMNICARE_ICONS), ...session],
    });
    fixture = TestBed.createComponent(CalendarToolbar);
    fixture.componentRef.setInput('model', model({ viewMode: 'week' }));
    fixture.detectChanges();
  }

  afterEach(() => {
    fixture?.destroy();
    TestBed.resetTestingModule();
  });

  const has = (label: string): boolean => ((fixture.nativeElement as HTMLElement).textContent ?? '').includes(label);

  it('shows « Nouveau rendez-vous » and lists the N shortcut only with CREATE_APPOINTMENT', () => {
    mount(as(['VIEW_AGENDA']));
    expect(has('Nouveau rendez-vous')).toBe(false);
    expect(fixture.componentInstance.rows.some((row) => row.label === 'Nouveau rendez-vous')).toBe(false);
    fixture.destroy();
    TestBed.resetTestingModule();

    mount(as(['VIEW_AGENDA', 'CREATE_APPOINTMENT']));
    expect(has('Nouveau rendez-vous')).toBe(true);
    expect(fixture.componentInstance.rows.some((row) => row.label === 'Nouveau rendez-vous')).toBe(true);
  });

  it('keeps Mode discret for her (a local choice, no permission)', () => {
    mount(as(['VIEW_AGENDA']));
    expect(has('Mode discret')).toBe(true);
  });
});
