import { HttpErrorResponse } from '@angular/common/http';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ActivatedRoute, Router, convertToParamMap, provideRouter } from '@angular/router';
import { en_GB, provideNzI18n } from 'ng-zorro-antd/i18n';
import { provideNzIcons } from 'ng-zorro-antd/icon';
import { NEVER, of, throwError } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { OMNICARE_ICONS } from '../../../../app.icons';
import { PracticeLocationApiService } from '../../settings/practice-location-api.service';
import { secretaryPermissions } from '../secretary-api.models';
import { PERMISSION_GROUPS } from '../secretary-pickers';
import { SecretaryApiService } from '../secretary-api.service';
import { staffItem } from '../testing/secretary.fixtures';
import { TeamMembersSection } from './team-members-section';

describe('TeamMembersSection (Paramètres V2)', () => {
  let fixture: ComponentFixture<TeamMembersSection>;
  let api: Record<string, ReturnType<typeof vi.fn>>;

  beforeEach(() => {
    api = {
      list: vi.fn(() => of([])),
      invite: vi.fn(),
      suspend: vi.fn(() => of(undefined)),
      reactivate: vi.fn(() => of(undefined)),
      end: vi.fn(() => of(undefined)),
      resendInvitation: vi.fn(() => of(undefined)),
    };
    TestBed.configureTestingModule({
      imports: [TeamMembersSection],
      providers: [
        provideRouter([]),
        provideNzI18n(en_GB),
        provideNzIcons(OMNICARE_ICONS),
        { provide: SecretaryApiService, useValue: api },
        { provide: PracticeLocationApiService, useValue: { list: () => of([{ id: 'loc-1', name: 'Cabinet principal', active: true }]) } },
      ],
    });
  });

  afterEach(() => {
    fixture?.destroy();
    TestBed.resetTestingModule();
    document.querySelectorAll('.cdk-overlay-container').forEach((container) => container.replaceChildren());
  });

  async function render(): Promise<TeamMembersSection> {
    fixture = TestBed.createComponent(TeamMembersSection);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    return fixture.componentInstance;
  }
  const el = (): HTMLElement => fixture.nativeElement as HTMLElement;
  const text = (): string => (el().textContent ?? '').replace(/\s+/g, ' ');
  const menuIds = (page: TeamMembersSection, member = staffItem()): string[] =>
    (page as unknown as { menuItems(m: unknown): { id: string }[] }).menuItems(member).map((item) => item.id);

  it('lists members in one settings card: name, status chip, cabinets and permission count', async () => {
    api['list'].mockReturnValue(of([staffItem(), staffItem({ membershipId: 'm-2', status: 'SUSPENDED', permissions: ['VIEW_AGENDA'], email: 'b@example.test', firstName: 'Bou', lastName: 'Z' })]));
    await render();
    const rows = [...el().querySelectorAll('.tms__member')];

    expect(el().querySelectorAll('app-settings-card')).toHaveLength(1);
    expect(rows).toHaveLength(2);
    expect(rows[0].querySelector('.tms__name')?.textContent).toContain('Amel Demo');
    expect(rows[0].querySelector('oc-status-badge')).toBeTruthy();
    expect(rows[0].textContent).toContain('Tous les cabinets');
    expect(rows[0].textContent).toMatch(/\d+ permissions?/);
    expect(rows[1].textContent).toContain('1 permission');
    expect(rows[1].querySelector('app-settings-more-menu')).toBeTruthy();
    expect(text()).toContain('2 membres');
  });

  it('offers the actions of each status in the « ⋯ » menu, destructive ones last', async () => {
    const page = await render();

    expect(menuIds(page, staffItem({ status: 'ACTIVE' }))).toEqual(['details', 'cabinets', 'suspend', 'end']);
    expect(menuIds(page, staffItem({ status: 'INVITED' }))).toContain('resend');
    expect(menuIds(page, staffItem({ status: 'SUSPENDED' }))).toContain('reactivate');
    expect(menuIds(page, staffItem({ status: 'ENDED' }))).toEqual(['details']);
  });

  it('suspends only after the confirmation, with the same call as the detail page', async () => {
    api['list'].mockReturnValue(of([staffItem({ membershipId: 'm-9', status: 'ACTIVE' })]));
    const page = await render();

    (page as unknown as { onMenu(m: unknown, id: string): void }).onMenu(page.members()[0], 'suspend');
    fixture.detectChanges();
    expect(api['suspend']).not.toHaveBeenCalled();
    expect(document.body.textContent).toContain('Suspendre cette secrétaire ?');

    page.confirmAction();
    expect(api['suspend']).toHaveBeenCalledWith('m-9');
  });

  it('opens the permissions editor in blocks, with the 11 permissions and the same dependency rules', async () => {
    api['list'].mockReturnValue(of([staffItem({ status: 'ACTIVE', permissions: ['VIEW_AGENDA'] })]));
    const page = await render();

    (page as unknown as { onMenu(m: unknown, id: string): void }).onMenu(page.members()[0], 'permissions');
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();

    const titles = [...document.body.querySelectorAll('.picker__group-title')].map((title) => (title.textContent ?? '').trim());
    expect(titles).toEqual(['Agenda', 'Salle d’attente', 'Patients', 'Horaires', 'Tarifs']);
    const boxes = [...document.body.querySelectorAll<HTMLInputElement>('app-secretary-permission-picker input[type="checkbox"]')];
    expect(boxes).toHaveLength(11);

    const wrSettings = [...document.body.querySelectorAll('.picker__option')].find((option) => (option.textContent ?? '').includes('Régler la salle d’attente'))!;
    (wrSettings.querySelector('input') as HTMLInputElement).click();
    fixture.detectChanges();
    expect([...document.body.querySelectorAll<HTMLInputElement>('app-secretary-permission-picker input:checked')]).toHaveLength(3);
    expect(document.body.querySelector('.picker__hint')?.textContent).toContain('ajouté automatiquement');
  });

  it('puts every permission code in exactly one block', () => {
    const grouped = PERMISSION_GROUPS.flatMap((group) => group.permissions);
    expect([...grouped].sort()).toEqual([...secretaryPermissions()].sort());
    expect(new Set(grouped).size).toBe(grouped.length);
  });

  it('shows « Aucun membre pour l’instant » with the invite button when the list is empty', async () => {
    await render();

    expect(text()).toContain('Aucun membre pour l’instant');
    const invites = [...el().querySelectorAll('oc-button')].filter((button) => (button.textContent ?? '').includes('Inviter une secrétaire'));
    expect(invites.length).toBeGreaterThanOrEqual(2);
    expect(el().querySelector('.tms__list')).toBeNull();
  });

  it('shows a loading state, then a load error with « Réessayer »', async () => {
    api['list'].mockReturnValueOnce(NEVER);
    fixture = TestBed.createComponent(TeamMembersSection);
    fixture.detectChanges();
    expect(el().querySelector('[role="status"]')).toBeTruthy();
    fixture.destroy();

    api['list'].mockReturnValueOnce(throwError(() => new HttpErrorResponse({ status: 500 })));
    await render();
    expect(el().querySelector('.tms__error[role="alert"]')).toBeTruthy();
    const retry = [...el().querySelectorAll('oc-button')].find((button) => (button.textContent ?? '').trim() === 'Réessayer')!;
    (retry.querySelector('button') as HTMLButtonElement).click();
    fixture.detectChanges();
    expect(api['list']).toHaveBeenCalledTimes(3);
  });
  it('makes the whole row open the detail (keyboard button), with a visible « Permissions » button and a labelled « ⋯ » menu', async () => {
    api['list'].mockReturnValue(of([staffItem({ membershipId: 'm-7' })]));
    const page = await render();
    const router = TestBed.inject(Router);
    const navigate = vi.spyOn(router, 'navigate').mockResolvedValue(true);

    const open = el().querySelector<HTMLButtonElement>('.tms__member .tms__open')!;
    expect(open.tagName).toBe('BUTTON');
    open.click();
    expect(navigate).toHaveBeenCalledWith(['/doctor/settings'], { queryParams: { tab: 'team', member: 'm-7' } });

    const labels = [...el().querySelectorAll('.tms__actions oc-button')].map((b) => (b.textContent ?? '').trim());
    expect(labels).toEqual(['Permissions']);
    const trigger = el().querySelector('app-settings-more-menu button')!;
    expect(trigger.getAttribute('aria-label')).toBe('Plus d’actions pour Amel Demo');
    expect(trigger.querySelector('svg.smm__dots')).toBeTruthy();

    (el().querySelector('.tms__actions oc-button button') as HTMLButtonElement).click();
    fixture.detectChanges();
    expect(page.permissionsFor()?.membershipId).toBe('m-7');
  });

  it('shows the detail page instead of the list when ?member= is in the URL', async () => {
    TestBed.overrideProvider(ActivatedRoute, { useValue: { snapshot: { queryParamMap: convertToParamMap({ member: 'm-1' }) }, queryParamMap: of(convertToParamMap({ member: 'm-1' })) } });
    api['detail'] = vi.fn(() => of(staffItem()));
    await render();

    expect(el().querySelector('app-team-member-detail-v2')).toBeTruthy();
    expect(el().querySelector('.tms__list')).toBeNull();
  });
});
