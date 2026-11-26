import { HttpErrorResponse } from '@angular/common/http';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ActivatedRoute, provideRouter } from '@angular/router';
import { en_GB, provideNzI18n } from 'ng-zorro-antd/i18n';
import { provideNzIcons } from 'ng-zorro-antd/icon';
import { of, throwError } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { OMNICARE_ICONS } from '../../../../app.icons';
import { PracticeLocationApiService } from '../../settings/practice-location-api.service';
import { DoctorStaffItem } from '../secretary-api.models';
import { SecretaryApiService } from '../secretary-api.service';
import { staffItem } from '../testing/secretary.fixtures';
import { TeamDetailPage, VERSION_CONFLICT_TOAST } from './team-detail-page';

const conflict = () => throwError(() => new HttpErrorResponse({ status: 409, error: { errorCode: 'SECRETARY_VERSION_CONFLICT' } }));

describe('TeamDetailPage', () => {
  let fixture: ComponentFixture<TeamDetailPage>;
  let api: Record<string, ReturnType<typeof vi.fn>>;
  let current: DoctorStaffItem;

  beforeEach(() => {
    current = staffItem();
    api = {
      detail: vi.fn(() => of(current)),
      replacePermissions: vi.fn(() => of(undefined)),
      replaceLocations: vi.fn(() => of(undefined)),
      resendInvitation: vi.fn(() => of(undefined)),
      suspend: vi.fn(() => of(undefined)),
      reactivate: vi.fn(() => of(undefined)),
      end: vi.fn(() => of(undefined)),
    };
    TestBed.configureTestingModule({
      imports: [TeamDetailPage],
      providers: [
        provideRouter([]),
        provideNzI18n(en_GB),
        provideNzIcons(OMNICARE_ICONS),
        { provide: ActivatedRoute, useValue: { snapshot: { paramMap: { get: () => 'm-1' } } } },
        { provide: SecretaryApiService, useValue: api },
        { provide: PracticeLocationApiService, useValue: { list: () => of([{ id: 'loc-1', name: 'Cabinet principal', active: true }, { id: 'loc-2', name: 'Cabinet annexe', active: true }]) } },
      ],
    });
  });

  afterEach(() => {
    fixture?.destroy();
    TestBed.resetTestingModule();
    document.querySelectorAll('.cdk-overlay-container').forEach((container) => container.replaceChildren());
  });

  async function render(): Promise<void> {
    fixture = TestBed.createComponent(TeamDetailPage);
    await settle();
  }
  async function settle(): Promise<void> {
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    await Promise.resolve();
    fixture.detectChanges();
  }
  const page = (): HTMLElement => fixture.nativeElement as HTMLElement;
  const text = (): string => (page().textContent ?? '').replace(/\s+/g, ' ');
  const body = (): string => (document.body.textContent ?? '').replace(/\s+/g, ' ');
  const actionLabels = (): string[] => [...page().querySelectorAll('.team-detail__actions oc-button')].map((b) => (b.textContent ?? '').trim());
  async function press(label: string, root: ParentNode = page()): Promise<void> {
    const target = [...root.querySelectorAll<HTMLElement>('oc-button')].find((b) => (b.textContent ?? '').trim() === label);
    expect(target, `bouton « ${label} »`).toBeTruthy();
    (target!.querySelector('button') as HTMLButtonElement).click();
    await settle();
  }
  const dialogReady = (selector: string) =>
    vi.waitFor(() => {
      fixture.detectChanges();
      expect(document.querySelector(selector)).toBeTruthy();
    });

  it('shows the name, status chip, permissions and cabinets', async () => {
    await render();

    expect(text()).toContain('Amel Demo');
    expect(text()).toContain('Active');
    expect(text()).toContain('Voir l’agenda');
    expect(text()).toContain('Tous les cabinets');
  });

  it.each([
    ['INVITED', ['Gérer les permissions', 'Modifier les cabinets', 'Renvoyer l’invitation', 'Mettre fin à l’accès']],
    ['ACTIVE', ['Gérer les permissions', 'Modifier les cabinets', 'Suspendre', 'Mettre fin à l’accès']],
    ['SUSPENDED', ['Gérer les permissions', 'Modifier les cabinets', 'Réactiver', 'Mettre fin à l’accès']],
    ['ENDED', []],
  ] as const)('offers the right buttons for %s', async (status, expected) => {
    current = staffItem({ status });
    await render();

    expect(actionLabels()).toEqual(expected);
  });

  it('« Gérer les permissions » opens its OWN dialog (not the invitation one) and saves with the version', async () => {
    await render();
    await press('Gérer les permissions');
    await dialogReady('app-secretary-permission-picker .picker__option');
    await settle();

    expect(body()).toContain('Permissions de la secrétaire');
    expect(body()).not.toContain('Adresse e-mail');
    document.querySelectorAll<HTMLElement>('.dialog-form__actions oc-button').forEach((b) => {
      if ((b.textContent ?? '').trim() === 'Enregistrer') (b.querySelector('button') as HTMLButtonElement).click();
    });
    await settle();

    expect(api['replacePermissions']).toHaveBeenCalledWith('m-1', { permissions: ['VIEW_AGENDA', 'CREATE_APPOINTMENT', 'VIEW_PATIENT_CONTACT', 'MANAGE_CHECK_IN'], version: 3 });
    expect(text()).toContain('Permissions enregistrées.');
    expect(api['detail']).toHaveBeenCalledTimes(2);
  });

  it('« Modifier les cabinets » PATCHes the cabinets with the version', async () => {
    await render();
    await press('Modifier les cabinets');
    await dialogReady('app-secretary-cabinet-picker input[type="radio"]');
    [...document.querySelectorAll<HTMLInputElement>('app-secretary-cabinet-picker input[type="radio"]')][1].click();
    await settle();
    document.querySelectorAll<HTMLInputElement>('app-secretary-cabinet-picker .picker__nested input')[0].click();
    await settle();
    document.querySelectorAll<HTMLElement>('.dialog-form__actions oc-button').forEach((b) => {
      if ((b.textContent ?? '').trim() === 'Enregistrer') (b.querySelector('button') as HTMLButtonElement).click();
    });
    await settle();

    expect(api['replaceLocations']).toHaveBeenCalledWith('m-1', { allPracticeLocations: false, practiceLocationIds: ['loc-1'], version: 3 });
    expect(text()).toContain('Cabinets enregistrés.');
  });

  it('on a version conflict it refetches and says « Les informations ont changé, page mise à jour »', async () => {
    api['replacePermissions'].mockReturnValue(conflict());
    await render();
    await press('Gérer les permissions');
    await dialogReady('app-secretary-permission-picker .picker__option');
    await settle();
    document.querySelectorAll<HTMLElement>('.dialog-form__actions oc-button').forEach((b) => {
      if ((b.textContent ?? '').trim() === 'Enregistrer') (b.querySelector('button') as HTMLButtonElement).click();
    });
    await settle();

    expect(text()).toContain(VERSION_CONFLICT_TOAST);
    expect(VERSION_CONFLICT_TOAST).toBe('Les informations ont changé, page mise à jour.');
    expect(api['detail']).toHaveBeenCalledTimes(2);
    expect(document.querySelector('app-permissions-dialog')).toBeNull();
  });

  it('resends the invitation, and shows the cooldown message on 429', async () => {
    current = staffItem({ status: 'INVITED' });
    await render();
    await press('Renvoyer l’invitation');
    expect(api['resendInvitation']).toHaveBeenCalledWith('m-1');
    expect(text()).toContain('Invitation renvoyée.');

    api['resendInvitation'].mockReturnValue(throwError(() => new HttpErrorResponse({ status: 429, error: { errorCode: 'SECRETARY_RESEND_TOO_SOON' } })));
    await press('Renvoyer l’invitation');
    expect(page().querySelector('.team-detail__banner')?.textContent).toContain('Patientez 5 minutes');
  });

  it.each([
    ['Suspendre', 'suspend', 'Suspendre cette secrétaire ?', 'Secrétaire suspendue.', 'ACTIVE'],
    ['Réactiver', 'reactivate', 'Réactiver cette secrétaire ?', 'Secrétaire réactivée.', 'SUSPENDED'],
    ['Mettre fin à l’accès', 'end', 'Mettre fin à son accès ?', 'Accès retiré.', 'ACTIVE'],
  ] as const)('« %s » asks for a confirmation, then calls %s and shows a toast', async (label, method, title, toast, status) => {
    current = staffItem({ status });
    await render();
    await press(label);

    expect(api[method]).not.toHaveBeenCalled();
    expect(body()).toContain(title);
    const confirm = [...document.querySelectorAll<HTMLButtonElement>('.oc-confirm-dialog__actions button, .ant-modal-footer button')].find((b) => (b.textContent ?? '').trim() === label);
    confirm!.click();
    await settle();

    expect(api[method]).toHaveBeenCalledWith('m-1');
    expect(text()).toContain(toast);
    expect(api['detail']).toHaveBeenCalledTimes(2);
  });

  it('says that ending is final and offers no action once ended', async () => {
    current = staffItem({ status: 'ENDED', endedAt: '2031-04-06T08:00:00.000Z' });
    await render();

    expect(text()).toContain('invitez-la de nouveau');
    expect(text()).toContain('ne peuvent plus être modifiées');
    expect(text()).toContain('Terminée');
  });

  it('shows a load error with « Réessayer »', async () => {
    api['detail'].mockReturnValueOnce(throwError(() => new HttpErrorResponse({ status: 404, error: { errorCode: 'SECRETARY_NOT_FOUND' } })));
    await render();

    expect(text()).toContain('Cette secrétaire est introuvable.');
    await press('Réessayer');
    expect(api['detail']).toHaveBeenCalledTimes(2);
  });
});
