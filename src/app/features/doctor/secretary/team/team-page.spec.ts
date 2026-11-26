import { HttpErrorResponse } from '@angular/common/http';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { en_GB, provideNzI18n } from 'ng-zorro-antd/i18n';
import { provideNzIcons } from 'ng-zorro-antd/icon';
import { of, throwError } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { OMNICARE_ICONS } from '../../../../app.icons';
import { PracticeLocationApiService } from '../../settings/practice-location-api.service';
import { SecretaryApiService } from '../secretary-api.service';
import { staffItem } from '../testing/secretary.fixtures';
import { TeamPage } from './team-page';

describe('TeamPage', () => {
  let fixture: ComponentFixture<TeamPage>;
  let api: { list: ReturnType<typeof vi.fn>; invite: ReturnType<typeof vi.fn> };

  beforeEach(() => {
    api = { list: vi.fn(() => of([])), invite: vi.fn() };
    TestBed.configureTestingModule({
      imports: [TeamPage],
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

  async function render(): Promise<void> {
    fixture = TestBed.createComponent(TeamPage);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
  }
  const text = (): string => ((fixture.nativeElement as HTMLElement).textContent ?? '').replace(/\s+/g, ' ');

  it('shows the empty state when there is no secretary (hasMembers() is called, not read)', async () => {
    await render();

    expect(text()).toContain('Aucune secrétaire pour l’instant');
    expect(fixture.nativeElement.querySelector('.team-list')).toBeNull();
  });

  it('shows the list with names (e-mail underneath), cabinets and permissions', async () => {
    api.list.mockReturnValue(of([staffItem(), staffItem({ membershipId: 'm-2', firstName: null, lastName: null, email: 'noname@example.test', allPracticeLocations: false, practiceLocations: [{ id: 'loc-1', name: 'Cabinet principal' }] })]));
    await render();
    const cards = [...fixture.nativeElement.querySelectorAll('.team-member')] as HTMLElement[];

    expect(cards).toHaveLength(2);
    expect(cards[0].querySelector('.team-member__name')?.textContent).toContain('Amel Demo');
    expect(cards[0].textContent).toContain('amel.demo@example.test');
    expect(cards[0].textContent).toContain('Tous les cabinets');
    expect(cards[0].textContent).toContain('Voir l’agenda');
    expect(cards[1].querySelector('.team-member__name')?.textContent).toContain('noname@example.test');
    expect(cards[1].textContent).toContain('Cabinet principal');
    expect(text()).not.toContain('Aucune secrétaire pour l’instant');
  });

  it('shows the status chips: Invitée, Invitation expirée, Active, Suspendue, Terminée', async () => {
    api.list.mockReturnValue(of([
      staffItem({ membershipId: 'a', status: 'INVITED' }),
      staffItem({ membershipId: 'b', status: 'INVITED', invitationExpired: true, invitationExpiresAt: '2031-04-03T08:00:00.000Z' }),
      staffItem({ membershipId: 'c', status: 'ACTIVE' }),
      staffItem({ membershipId: 'd', status: 'SUSPENDED', suspendedAt: '2031-04-05T08:00:00.000Z' }),
      staffItem({ membershipId: 'e', status: 'ENDED', endedAt: '2031-04-06T08:00:00.000Z' }),
    ]));
    await render();
    const chips = [...fixture.nativeElement.querySelectorAll('.team-member oc-status-badge')].map((chip) => (chip.textContent ?? '').trim());

    expect(chips).toEqual(['Invitée', 'Invitation expirée', 'Active', 'Suspendue', 'Terminée']);
  });

  it('puts the chip, the permissions and the date each on their own line (no overlap)', async () => {
    api.list.mockReturnValue(of([staffItem({ status: 'INVITED', invitationExpired: false })]));
    await render();
    const card = fixture.nativeElement.querySelector('.team-member') as HTMLElement;
    const body = card.querySelector('.team-member__body') as HTMLElement;

    // The status chip sits with the name in the title row; permissions, cabinets and the date are separate block lines.
    expect(body.querySelector('.team-member__title oc-status-badge')).toBeTruthy();
    const lines = [...body.querySelectorAll(':scope > .team-member__line')].map((line) => (line.textContent ?? '').replace(/\s+/g, ' ').trim());
    expect(lines.some((line) => line.startsWith('Cabinets :'))).toBe(true);
    expect(lines.some((line) => line.startsWith('Permissions :'))).toBe(true);
    expect(lines.some((line) => line.startsWith('Invitation envoyée le'))).toBe(true);
    expect(body.querySelector('.team-member__title')?.textContent).not.toContain('Permissions');
    // The old five-column grid (permissions + date squeezed on one row) is gone.
    expect(card.querySelector('.team-member__date, .team-member__permissions')).toBeNull();
  });

  it('shows a load error with « Réessayer »', async () => {
    api.list.mockReturnValueOnce(throwError(() => new HttpErrorResponse({ status: 500 })));
    await render();

    expect(text()).toContain('Veuillez réessayer.');
    (fixture.nativeElement as HTMLElement).querySelectorAll('oc-button').forEach((button) => {
      if ((button.textContent ?? '').trim() === 'Réessayer') (button.querySelector('button') as HTMLButtonElement).click();
    });
    fixture.detectChanges();
    expect(api.list).toHaveBeenCalledTimes(2);
  });

  it('opens the invite dialog and, once invited, refreshes the list and thanks with a toast', async () => {
    api.invite.mockReturnValue(of(staffItem({ status: 'INVITED', email: 'new@example.test' })));
    await render();
    fixture.componentInstance.openInvite();
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    expect(document.body.textContent).toContain('Inviter une secrétaire');

    fixture.componentInstance.onInvited(staffItem({ email: 'new@example.test' }));
    fixture.detectChanges();

    expect(fixture.componentInstance.inviteOpen()).toBe(false);
    expect(text()).toContain('Invitation envoyée à new@example.test.');
    expect(api.list).toHaveBeenCalledTimes(2);
  });
});
