import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';

import { SidebarNavigationItem } from '../../shared/ui';
import { DoctorSidebar } from './doctor-sidebar';

describe('DoctorSidebar', () => {
  const navigation: readonly SidebarNavigationItem[] = [
    {
      id: 'daily-work',
      label: 'Activité clinique',
      icon: 'workspace',
      children: [
        { id: 'command', label: 'Accueil', icon: 'workspace', route: '/doctor/command' },
        // The unread-notifications badge lives on the « requests » entry.
        { id: 'requests', label: 'Demandes', route: '/doctor/requests' },
      ],
    },
    {
      id: 'management',
      label: 'Pilotage',
      icon: 'settings',
      children: [
        { id: 'settings', label: 'Paramètres', icon: 'settings', route: '/doctor/settings' },
      ],
    },
  ];

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideRouter([])] });
  });

  it('renders the approved hierarchy, active state, production badge and profile', () => {
    const fixture = TestBed.createComponent(DoctorSidebar);
    fixture.componentRef.setInput('items', navigation);
    fixture.componentRef.setInput('activeId', 'command');
    // Only the active group opens on its own; open both so the whole approved hierarchy is rendered.
    fixture.componentRef.setInput('expandedGroups', new Set(['daily-work', 'management']));
    fixture.componentRef.setInput('notificationBadge', 2);
    fixture.componentRef.setInput('profile', {
      initials: 'AG',
      name: 'Dr Amina Gharbi',
      context: 'Cardiologie',
    });
    fixture.detectChanges();

    expect(fixture.nativeElement.querySelectorAll('.doctor-sidebar__item-icon')).toHaveLength(2);
    expect(fixture.nativeElement.querySelector('[aria-current="page"]')?.textContent).toContain(
      'Accueil',
    );
    expect(fixture.nativeElement.querySelector('.doctor-sidebar__badge')?.textContent.trim()).toBe(
      '2',
    );
    expect(fixture.nativeElement.querySelector('.doctor-sidebar__profile')?.textContent).toContain(
      'Dr Amina Gharbi',
    );
  });

  it('speaks a custom badge label (waiting room: « en attente »), and « non lues » by default', () => {
    const fixture = TestBed.createComponent(DoctorSidebar);
    fixture.componentRef.setInput('items', [
      {
        id: 'daily-work',
        label: 'Activité clinique',
        children: [
          { id: 'waiting-room', label: 'Salle d’attente', route: '/doctor/waiting-room', badge: 3, badgeLabel: 'en attente' },
          { id: 'other', label: 'Autre', route: '/doctor/other', badge: 5 },
        ],
      },
    ]);
    fixture.componentRef.setInput('activeId', 'waiting-room');
    fixture.detectChanges();

    const labels = [...fixture.nativeElement.querySelectorAll('.doctor-sidebar__badge')].map((badge) =>
      (badge as HTMLElement).getAttribute('aria-label'),
    );
    expect(labels).toEqual(['3 en attente', '5 non lues']);
  });

  it('preserves accessible group, collapse, mobile-close and logout interactions', () => {
    const fixture = TestBed.createComponent(DoctorSidebar);
    fixture.componentRef.setInput('items', navigation);
    fixture.componentRef.setInput('activeId', 'command');
    fixture.componentRef.setInput('mobileOpen', true);
    fixture.componentRef.setInput('profile', {
      initials: 'AG',
      name: 'Dr Amina Gharbi',
      context: 'Cardiologie',
    });
    fixture.detectChanges();

    const group = fixture.nativeElement.querySelector(
      '.doctor-sidebar__group-button',
    ) as HTMLButtonElement;
    expect(group.getAttribute('aria-expanded')).toBe('true');
    group.click();
    fixture.detectChanges();
    expect(group.getAttribute('aria-expanded')).toBe('false');

    group.click();
    fixture.detectChanges();
    fixture.componentInstance.activateLink(navigation[0]?.children?.[0]!, new Event('click'));
    expect(fixture.componentInstance.mobileOpen()).toBe(false);

    const collapse = fixture.nativeElement.querySelector(
      '[aria-label="Collapse navigation"]',
    ) as HTMLButtonElement;
    collapse.click();
    fixture.detectChanges();
    expect(fixture.componentInstance.collapsed()).toBe(true);
    expect(fixture.nativeElement.querySelector('[aria-label="Sign out"]')).toBeTruthy();
  });
});
