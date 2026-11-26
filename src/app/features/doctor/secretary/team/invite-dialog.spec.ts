import { HttpErrorResponse } from '@angular/common/http';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { en_GB, provideNzI18n } from 'ng-zorro-antd/i18n';
import { provideNzIcons } from 'ng-zorro-antd/icon';
import { Subject, of } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { OMNICARE_ICONS } from '../../../../app.icons';
import { PracticeLocationApiService } from '../../settings/practice-location-api.service';
import { DoctorStaffItem } from '../secretary-api.models';
import { SecretaryApiService } from '../secretary-api.service';
import { staffItem } from '../testing/secretary.fixtures';
import { InviteDialog } from './invite-dialog';

const LOCATIONS = [
  { id: 'loc-1', name: 'Cabinet principal', active: true },
  { id: 'loc-2', name: 'Cabinet annexe', active: true },
  { id: 'loc-3', name: 'Cabinet fermé', active: false },
];

describe('InviteDialog', () => {
  let fixture: ComponentFixture<InviteDialog>;
  let api: { invite: ReturnType<typeof vi.fn> };
  let invited: DoctorStaffItem[];
  let closed: number;

  beforeEach(async () => {
    api = { invite: vi.fn() };
    invited = [];
    closed = 0;
    await TestBed.configureTestingModule({
      imports: [InviteDialog],
      providers: [
        provideNzI18n(en_GB),
        provideNzIcons(OMNICARE_ICONS),
        { provide: SecretaryApiService, useValue: api },
        { provide: PracticeLocationApiService, useValue: { list: () => of(LOCATIONS) } },
      ],
    }).compileComponents();
    fixture = TestBed.createComponent(InviteDialog);
    fixture.componentRef.setInput('open', true);
    fixture.componentInstance.invited.subscribe((item) => invited.push(item));
    fixture.componentInstance.closed.subscribe(() => closed++);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    // The modal renders its content asynchronously: wait for it like a user would.
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(document.body.querySelector('app-secretary-permission-picker .picker__option')).toBeTruthy();
    });
  });

  afterEach(() => {
    fixture.destroy();
    TestBed.resetTestingModule();
    document.querySelectorAll('.cdk-overlay-container').forEach((container) => container.replaceChildren());
  });

  const body = (): string => (document.body.textContent ?? '').replace(/\s+/g, ' ');
  const input = (id: string): HTMLInputElement => document.body.querySelector<HTMLInputElement>(`#${id}`)!;
  const type = (id: string, value: string): void => {
    const element = input(id);
    element.value = value;
    element.dispatchEvent(new Event('input'));
  };
  const submit = async (): Promise<void> => {
    document.body.querySelector<HTMLFormElement>('form.dialog-form')!.dispatchEvent(new Event('submit'));
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
  };
  const checked = (): string[] =>
    [...document.body.querySelectorAll<HTMLInputElement>('app-secretary-permission-picker input[type="checkbox"]')]
      .filter((box) => box.checked)
      .map((box) => (box.nextElementSibling?.textContent ?? '').trim());

  it('uses standard labelled fields (label above), e-mail required, first and last name optional', () => {
    const labels = [...document.body.querySelectorAll('label.dialog-form__field')].map((label) => (label.textContent ?? '').replace(/\s+/g, ' ').trim());

    expect(labels[0]).toContain('Prénom (facultatif)');
    expect(labels[1]).toContain('Nom (facultatif)');
    expect(labels[2]).toContain('Adresse e-mail');
    expect(document.body.querySelector('#invite-email')?.classList.contains('ant-input')).toBe(true);
    expect(body()).not.toContain('Laissez vide pour accorder');
  });

  it('shows the 11 permissions with the 8 defaults preselected', () => {
    const all = [...document.body.querySelectorAll('app-secretary-permission-picker .picker__option span')].map((s) => (s.textContent ?? '').trim());

    expect(all).toEqual([
      'Voir l’agenda', 'Créer des rendez-vous', 'Déplacer des rendez-vous', 'Annuler des rendez-vous',
      'Voir les coordonnées des patients', 'Gérer la salle d’attente', 'Gérer les patients (administratif)', 'Gérer les demandes de rendez-vous',
      'Gérer les horaires et fermetures', 'Régler la salle d’attente', 'Voir les tarifs',
    ]);
    expect(checked()).toEqual([
      'Voir l’agenda', 'Créer des rendez-vous', 'Déplacer des rendez-vous', 'Annuler des rendez-vous',
      'Voir les coordonnées des patients', 'Gérer la salle d’attente', 'Gérer les patients (administratif)', 'Gérer les demandes de rendez-vous',
    ]);
  });

  it('offers « Tous les cabinets » by default, and specific cabinets (active ones only)', async () => {
    expect(body()).toContain('Tous les cabinets');
    const specific = [...document.body.querySelectorAll<HTMLInputElement>('app-secretary-cabinet-picker input[type="radio"]')][1];
    specific.click();
    fixture.detectChanges();

    const names = [...document.body.querySelectorAll('app-secretary-cabinet-picker .picker__nested .picker__option span')].map((s) => s.textContent?.trim());
    expect(names).toEqual(['Cabinet principal', 'Cabinet annexe']);
  });

  it('refuses an invalid e-mail and calls nothing', async () => {
    type('invite-email', 'not-an-email');
    await submit();

    expect(body()).toContain('Saisissez une adresse e-mail valide.');
    expect(api.invite).not.toHaveBeenCalled();
  });

  it('sends the contract body with the default permissions and all cabinets; names stay optional', async () => {
    api.invite.mockReturnValue(of(staffItem({ status: 'INVITED' })));
    type('invite-email', ' amel@cabinet.tn ');
    await submit();

    expect(api.invite).toHaveBeenCalledWith({
      email: 'amel@cabinet.tn',
      firstName: null,
      lastName: null,
      permissions: [
        'VIEW_AGENDA', 'CREATE_APPOINTMENT', 'RESCHEDULE_APPOINTMENT', 'CANCEL_APPOINTMENT',
        'VIEW_PATIENT_CONTACT', 'MANAGE_CHECK_IN', 'CREATE_PATIENT', 'MANAGE_BOOKING_REQUESTS',
      ],
      allPracticeLocations: true,
      practiceLocationIds: [],
    });
    expect(invited).toHaveLength(1);
  });

  it('requires at least one permission', async () => {
    type('invite-email', 'a@b.tn');
    for (const box of [...document.body.querySelectorAll<HTMLInputElement>('app-secretary-permission-picker input[type="checkbox"]')].filter((b) => b.checked).slice(0, 1)) {
      box.click(); // « Voir l’agenda » is first: unticking it unticks everything that needs it
      fixture.detectChanges(); // like a real user: the page re-renders between clicks
    }
    await submit();

    expect(body()).toContain('Accordez au moins une permission.');
    expect(api.invite).not.toHaveBeenCalled();
  });

  it('requires at least one cabinet when « Cabinets précis » is chosen, then sends the ids', async () => {
    api.invite.mockReturnValue(of(staffItem()));
    type('invite-email', 'a@b.tn');
    [...document.body.querySelectorAll<HTMLInputElement>('app-secretary-cabinet-picker input[type="radio"]')][1].click();
    fixture.detectChanges();
    await submit();
    expect(body()).toContain('Choisissez au moins un cabinet.');
    expect(api.invite).not.toHaveBeenCalled();

    document.body.querySelectorAll<HTMLInputElement>('app-secretary-cabinet-picker .picker__nested input')[1].click();
    fixture.detectChanges();
    await submit();

    expect(api.invite.mock.calls[0][0]).toMatchObject({ allPracticeLocations: false, practiceLocationIds: ['loc-2'] });
  });

  it('stays open until the server answers (no close, no « invited » while it is pending)', async () => {
    const pending = new Subject<DoctorStaffItem>();
    api.invite.mockReturnValue(pending);
    type('invite-email', 'a@b.tn');
    await submit();

    expect(fixture.componentInstance.inviting()).toBe(true);
    expect(invited).toHaveLength(0);
    expect(closed).toBe(0);
    fixture.componentInstance.cancel(); // cancelling while pending does nothing
    expect(closed).toBe(0);
    expect(document.body.querySelector('form.dialog-form')).toBeTruthy();

    pending.next(staffItem());
    pending.complete();
    fixture.detectChanges();
    expect(invited).toHaveLength(1);
  });

  it('shows the e-mail error under the e-mail field and stays open', async () => {
    api.invite.mockImplementation(() => {
      const subject = new Subject<DoctorStaffItem>();
      queueMicrotask(() => subject.error(new HttpErrorResponse({ status: 409, error: { errorCode: 'SECRETARY_EMAIL_ALREADY_REGISTERED' } })));
      return subject;
    });
    type('invite-email', 'a@b.tn');
    await submit();
    await Promise.resolve();
    fixture.detectChanges();

    const field = document.body.querySelector('label[for="invite-email"]')!;
    expect(field.textContent).toContain('Cette adresse e-mail est déjà utilisée par un autre compte.');
    expect(document.body.querySelector('.dialog-form__banner')).toBeNull();
    expect(closed).toBe(0);
    expect(fixture.componentInstance.inviting()).toBe(false);
  });

  it.each([
    [400, 'SECRETARY_REQUEST_INVALID', 'ne sont pas valides'],
    [404, 'SECRETARY_NOT_FOUND', 'introuvable'],
    [409, 'SECRETARY_STATE_CONFLICT', 'pas possible'],
    [500, undefined, 'Veuillez réessayer'],
  ])('shows %s %s in French inside the dialog', async (status, code, text) => {
    api.invite.mockImplementation(() => {
      const subject = new Subject<DoctorStaffItem>();
      queueMicrotask(() => subject.error(new HttpErrorResponse({ status, error: code ? { errorCode: code } : null })));
      return subject;
    });
    type('invite-email', 'a@b.tn');
    await submit();
    await Promise.resolve();
    fixture.detectChanges();

    expect(document.body.querySelector('.dialog-form__banner')?.textContent).toContain(text);
    expect(closed).toBe(0);
  });

  it('has « Annuler » and « Envoyer l’invitation » in the footer, aligned right, in that order', () => {
    const actions = document.body.querySelector('.dialog-form__actions')!;

    expect([...actions.querySelectorAll('oc-button')].map((b) => (b.textContent ?? '').trim())).toEqual(['Annuler', 'Envoyer l’invitation']);
  });
});
