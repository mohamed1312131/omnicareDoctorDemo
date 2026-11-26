import { TestBed } from '@angular/core/testing';
import { HttpErrorResponse } from '@angular/common/http';
import { firstValueFrom, of, throwError } from 'rxjs';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { SecretaryAgendaApiService } from './secretary-agenda-api.service';
import { SecretaryMeApiService } from './secretary-api.service';
import { SecretaryBookingGateway } from './secretary-booking.gateway';
import { SecretaryContextStore } from './secretary-context.store';
import { patientHit, secretaryMe } from './testing/secretary.fixtures';
import type { SecretaryPermission } from './secretary-api.models';

describe('SecretaryBookingGateway (the booking drawer for a secretary)', () => {
  let gateway: SecretaryBookingGateway;
  let meApi: { searchPatients: ReturnType<typeof vi.fn> };
  let agenda: { listSlotsWindow: ReturnType<typeof vi.fn>; book: ReturnType<typeof vi.fn> };
  let permissions: SecretaryPermission[];

  beforeEach(() => {
    permissions = ['VIEW_AGENDA', 'CREATE_APPOINTMENT'];
    meApi = { searchPatients: vi.fn(() => of([patientHit()])) };
    agenda = { listSlotsWindow: vi.fn(() => of({ slots: [{ start: '2031-04-08T09:00:00.000Z', end: '2031-04-08T09:30:00.000Z' }] })), book: vi.fn(() => of({ id: 'ap-9', patientId: 'p-1', patientName: 'Zied Demo', startTime: 's', endTime: 'e', status: 'CONFIRMED' })) };
    TestBed.configureTestingModule({
      providers: [
        SecretaryBookingGateway,
        { provide: SecretaryMeApiService, useValue: meApi },
        { provide: SecretaryAgendaApiService, useValue: agenda },
        { provide: SecretaryContextStore, useValue: { me: () => secretaryMe(), practices: () => secretaryMe().practiceLocations, can: (p: SecretaryPermission) => permissions.includes(p) } },
      ],
    });
    gateway = TestBed.inject(SecretaryBookingGateway);
  });

  it('searches her doctor’s patients through /secretary/patients, only from 2 characters', async () => {
    expect((await firstValueFrom(gateway.listPatients({ filter: 'ALL', limit: 8 }))).content).toEqual([]);
    expect((await firstValueFrom(gateway.listPatients({ query: 'z', filter: 'ALL' }))).content).toEqual([]);
    expect(meApi.searchPatients).not.toHaveBeenCalled();

    const page = await firstValueFrom(gateway.listPatients({ query: ' zi ', filter: 'ALL' }));

    expect(meApi.searchPatients).toHaveBeenCalledWith('zi');
    expect(page.content).toHaveLength(1);
    expect(page.content[0].id).toBe('p-1');
    expect(page.content[0].phone).toBe('+216 21 000 056');
  });

  it('keeps the phone null when the server hid it (no VIEW_PATIENT_CONTACT)', async () => {
    meApi.searchPatients.mockReturnValue(of([patientHit({ phone: null })]));

    expect((await firstValueFrom(gateway.listPatients({ query: 'zi', filter: 'ALL' }))).content[0].phone).toBeNull();
  });

  it('serves a patient it listed, and hides every medical-record concern', async () => {
    await firstValueFrom(gateway.listPatients({ query: 'zi', filter: 'ALL' }));

    expect((await firstValueFrom(gateway.getPatient('p-1'))).id).toBe('p-1');
    expect(gateway.showMedicalRecord).toBe(false);
    await expect(firstValueFrom(gateway.reconcileMrsPatient())).rejects.toBeTruthy();
  });

  it('offers only HER cabinets', async () => {
    const locations = await firstValueFrom(gateway.listLocations());

    expect(locations.map((location) => location.name)).toEqual(['Cabinet principal', 'Cabinet annexe']);
  });

  it('reads slots through the shared endpoint WITH the cabinet and her doctor, and answers the drawer’s shape', async () => {
    const availability = await firstValueFrom(gateway.getAppointmentAvailability('p-1', 'loc-2', '2031-04-07T12:00:00.000Z', '2031-04-28T12:00:00.000Z'));

    expect(agenda.listSlotsWindow).toHaveBeenCalledWith('doc-1', 'loc-2', '2031-04-07T12:00:00.000Z', '2031-04-28T12:00:00.000Z');
    expect(availability.slots[0]).toMatchObject({ start: '2031-04-08T09:00:00.000Z', durationMinutes: 30 });
    expect(availability.timezone).toBe('Africa/Tunis');
  });

  it('books through /secretary-bookings with her doctor, and maps the answer for the drawer', async () => {
    const appointment = await firstValueFrom(gateway.createAppointment('p-1', { practiceLocationId: 'loc-1', startTime: 's', endTime: 'e' }, 'key-1'));

    expect(agenda.book).toHaveBeenCalledWith({ patientId: 'p-1', doctorId: 'doc-1', practiceLocationId: 'loc-1', startTime: 's', endTime: 'e' }, 'key-1');
    expect(appointment).toMatchObject({ id: 'ap-9', practicePatientId: 'p-1', subjectType: 'PRACTICE_PATIENT', status: 'CONFIRMED' });
  });

  it('turns a generic 409 CONFLICT into the drawer’s definitive « slot taken » with a French message', async () => {
    agenda.book.mockReturnValue(throwError(() => new HttpErrorResponse({ status: 409, error: { code: 'CONFLICT', message: 'x', timestamp: 't' } })));

    await expect(firstValueFrom(gateway.createAppointment('p-1', { practiceLocationId: 'loc-1', startTime: 's', endTime: 'e' }, 'k'))).rejects.toMatchObject({ status: 409 });
    expect(gateway.slotTakenMessage).toBe('Ce créneau vient d’être pris. Choisissez-en un autre.');
  });

  it('offers « Nouveau patient » only with CREATE_PATIENT', () => {
    expect(gateway.canCreatePatient).toBe(false);
    permissions.push('CREATE_PATIENT');
    expect(gateway.canCreatePatient).toBe(true);
  });
});
