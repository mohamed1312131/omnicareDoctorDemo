import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { en_GB, provideNzI18n } from 'ng-zorro-antd/i18n';
import { provideNzIcons } from 'ng-zorro-antd/icon';
import { of } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { OMNICARE_ICONS } from '../../../../app.icons';
import { PracticeLocationApiService } from '../../settings/practice-location-api.service';
import { DoctorStaffItem } from '../secretary-api.models';
import { SecretaryApiService } from '../secretary-api.service';
import { staffItem } from '../testing/secretary.fixtures';
import { TeamMemberDetailV2 } from './team-member-detail-v2';

describe('TeamMemberDetailV2 (Paramètres V2)', () => {
  let fixture: ComponentFixture<TeamMemberDetailV2>;
  let api: Record<string, ReturnType<typeof vi.fn>>;
  let current: DoctorStaffItem;

  beforeEach(() => {
    current = staffItem({ membershipId: 'm-1' });
    api = {
      detail: vi.fn(() => of(current)),
      resendInvitation: vi.fn(() => of(undefined)),
      suspend: vi.fn(() => of(undefined)),
      reactivate: vi.fn(() => of(undefined)),
      end: vi.fn(() => of(undefined)),
      replacePermissions: vi.fn(() => of(undefined)),
    };
    TestBed.configureTestingModule({
      imports: [TeamMemberDetailV2],
      providers: [
        provideRouter([]),
        provideNzI18n(en_GB),
        provideNzIcons(OMNICARE_ICONS),
        { provide: SecretaryApiService, useValue: api },
        { provide: PracticeLocationApiService, useValue: { list: () => of([]) } },
      ],
    });
  });

  afterEach(() => {
    fixture?.destroy();
    TestBed.resetTestingModule();
    document.querySelectorAll('.cdk-overlay-container').forEach((container) => container.replaceChildren());
  });

  async function render(): Promise<void> {
    fixture = TestBed.createComponent(TeamMemberDetailV2);
    fixture.componentRef.setInput('membershipId', 'm-1');
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
  }
  const el = (): HTMLElement => fixture.nativeElement as HTMLElement;
  const text = (): string => (el().textContent ?? '').replace(/\s+/g, ' ');
  const button = (label: string): HTMLButtonElement | undefined =>
    [...el().querySelectorAll('oc-button')].find((b) => (b.textContent ?? '').trim() === label)?.querySelector('button') ?? undefined;

  it('shows the back link, the identity, the cabinets and the grouped permissions', async () => {
    await render();

    expect(el().querySelector('.tmd__back')?.textContent).toContain('Membres et accès');
    expect(api['detail']).toHaveBeenCalledWith('m-1');
    expect(text()).toContain('Amel Demo');
    expect(text()).toContain('Active');
    expect(text()).toContain('amel.demo@example.test');
    expect(text()).toContain('Active depuis le');
    expect(text()).toContain('Tous les cabinets');
    const titles = [...el().querySelectorAll('.tmd__group-title')].map((t) => (t.textContent ?? '').trim());
    expect(titles).toEqual(['Agenda', 'Salle d’attente', 'Patients', 'Horaires', 'Tarifs']);
    expect(text()).toContain('Voir l’agenda');
  });

  it('shows the lifecycle buttons of the status, and « Mettre fin à l’accès » in its own danger block', async () => {
    await render();

    expect(button('Suspendre')).toBeTruthy();
    expect(button('Renvoyer l’invitation')).toBeUndefined();
    const danger = el().querySelector('.tmd__danger')!;
    expect(danger.textContent).toContain('Mettre fin à l’accès');
  });

  it('shows « Renvoyer l’invitation » for an invitation and « Réactiver » for a suspended member', async () => {
    current = staffItem({ status: 'INVITED' });
    await render();
    expect(button('Renvoyer l’invitation')).toBeTruthy();
    button('Renvoyer l’invitation')!.click();
    expect(api['resendInvitation']).toHaveBeenCalledWith('m-1');
    fixture.destroy();

    current = staffItem({ status: 'SUSPENDED' });
    await render();
    expect(button('Réactiver')).toBeTruthy();
  });

  it('suspends only after the confirmation, with the existing call', async () => {
    await render();

    button('Suspendre')!.click();
    fixture.detectChanges();
    expect(api['suspend']).not.toHaveBeenCalled();
    expect(document.body.textContent).toContain('Suspendre cette secrétaire ?');

    (fixture.componentInstance as unknown as { lifecycle: { confirm(): void } }).lifecycle.confirm();
    expect(api['suspend']).toHaveBeenCalledWith('m-1');
  });

  it('ends the access through its confirmation', async () => {
    await render();

    button('Mettre fin à l’accès')!.click();
    fixture.detectChanges();
    expect(api['end']).not.toHaveBeenCalled();
    expect(document.body.textContent).toContain('Mettre fin à son accès ?');
    (fixture.componentInstance as unknown as { lifecycle: { confirm(): void } }).lifecycle.confirm();
    expect(api['end']).toHaveBeenCalledWith('m-1');
  });

  it('opens the existing permissions dialog from « Modifier »', async () => {
    await render();

    const modifier = [...el().querySelectorAll('oc-button')].filter((b) => (b.textContent ?? '').trim() === 'Modifier');
    expect(modifier).toHaveLength(2);
    (modifier[1].querySelector('button') as HTMLButtonElement).click();
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    expect(document.body.textContent).toContain('Permissions de la secrétaire');
  });

  it('offers no edit nor lifecycle button once the access has ended', async () => {
    current = staffItem({ status: 'ENDED', endedAt: '2031-05-01T08:00:00.000Z' });
    await render();

    expect(button('Modifier')).toBeUndefined();
    expect(button('Mettre fin à l’accès')).toBeUndefined();
    expect(text()).toContain('Accès retiré le');
  });
});
