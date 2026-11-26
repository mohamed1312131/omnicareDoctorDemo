import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { provideNzIcons } from 'ng-zorro-antd/icon';
import { Subject, of } from 'rxjs';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { OMNICARE_ICONS } from '../../app.icons';
import { AuthService } from '../../core/auth/auth.service';
import { AuthTokenStore } from '../../core/auth/auth-token.store';
import { RealtimeService } from '../../core/realtime/realtime.service';
import { ActiveConsultationStore } from './active-consultation.store';
import type { NotificationItemDto } from './appointment-api.models';
import { DoctorNotificationApiService } from './doctor-notification-api.service';
import { DoctorShell } from './doctor-shell';
import { PracticePatientApiService } from './practice-patient-api.service';
import { ProfessionalProfileApiService } from './settings/professional-profile-api.service';
import { UrgentAcceptedStore } from './urgent-accepted.store';

const HTML_TITLE = '<b>Alerte</b> <img src=x onerror=alert(1)>';

function notification(overrides: Partial<NotificationItemDto> = {}): NotificationItemDto {
  return {
    id: 'n-1',
    type: 'SOMETHING_NEW',
    priority: 'MEDIUM',
    category: 'APPOINTMENT',
    titleFr: HTML_TITLE,
    bodyFr: 'Corps <i>en italique</i>',
    titleAr: '',
    bodyAr: '',
    deepLinkPayload: null,
    read: false,
    createdAt: '2026-11-17T08:30:00.123456Z',
    ...overrides,
  };
}

async function render(items: readonly NotificationItemDto[]): Promise<{
  fixture: ComponentFixture<DoctorShell>;
  panel: () => HTMLElement;
}> {
  const api = {
    list: vi.fn(() =>
      of({ items, page: 0, pageSize: 20, totalElements: items.length, unreadCount: 1 }),
    ),
    unreadCount: vi.fn(() => of({ unreadCount: 1 })),
    markRead: vi.fn(() => of(undefined)),
    markAllRead: vi.fn(() => of({ updated: 1 })),
  };
  TestBed.configureTestingModule({
    imports: [DoctorShell],
    providers: [
      provideRouter([]),
      provideNzIcons(OMNICARE_ICONS),
      { provide: DoctorNotificationApiService, useValue: api },
      {
        provide: RealtimeService,
        useValue: {
          health: () => signal('live'),
          notificationEvents$: new Subject(),
          connectionEpoch: signal(0),
        },
      },
      { provide: AuthService, useValue: { logout: vi.fn() } },
      { provide: AuthTokenStore, useValue: { user: signal({ id: 'd-1', role: 'DOCTOR' }) } },
      { provide: ProfessionalProfileApiService, useValue: { getProfile: () => of(null) } },
      {
        provide: ActiveConsultationStore,
        useValue: { consultationId: signal(null), refresh: vi.fn(), detach: vi.fn() },
      },
      { provide: UrgentAcceptedStore, useValue: { purgeLegacyCache: vi.fn() } },
      { provide: PracticePatientApiService, useValue: {} },
    ],
  });
  const fixture = TestBed.createComponent(DoctorShell);
  fixture.detectChanges();
  fixture.componentInstance.setNotificationPanelOpen(true);
  fixture.detectChanges();
  await fixture.whenStable();
  fixture.detectChanges();
  const panel = () => document.body.querySelector('.notification-panel') as HTMLElement;
  return { fixture, panel };
}

describe('DoctorShell notification panel', () => {
  afterEach(() => TestBed.resetTestingModule());

  it('shows titleFr / bodyFr as plain text: a title containing <b> shows as text', async () => {
    const { panel } = await render([notification()]);
    const item = panel().querySelector('.notification-item') as HTMLElement;

    expect(item.querySelector('strong')?.textContent).toBe(HTML_TITLE);
    expect(item.textContent).toContain('Corps <i>en italique</i>');
    expect(item.querySelector('b, i, img')).toBeNull();
  });

  it('never shows the push texts', async () => {
    const withPush = {
      ...notification({ titleFr: 'Titre inbox', bodyFr: 'Texte inbox' }),
      pushTitleFr: 'Titre téléphone',
      pushBodyFr: 'Texte téléphone',
    } as NotificationItemDto;
    const { panel } = await render([withPush]);

    expect(panel().textContent).toContain('Titre inbox');
    expect(panel().textContent).not.toContain('téléphone');
  });

  it('a click with no page keeps the list open with the French message', async () => {
    const { fixture, panel } = await render([notification()]);
    (panel().querySelector('.notification-item') as HTMLButtonElement).click();
    fixture.detectChanges();
    await fixture.whenStable();

    const message = panel().querySelector('[role="alert"]');
    expect(message?.textContent?.trim()).toBe('Cette destination n’est pas disponible.');
    expect(panel().querySelector('.notification-item--unread')).toBeNull();
  });
});
