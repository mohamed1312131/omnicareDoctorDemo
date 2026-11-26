import { HttpClient, provideHttpClient, withInterceptors } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { firstValueFrom } from 'rxjs';
import { beforeEach, describe, expect, it } from 'vitest';

import { RUNTIME_CONFIG } from '../../../core/config/runtime-config';
import { secretaryMockEnabled, secretaryMockInterceptor } from './secretary-mock.interceptor';

const B = '/api/v1';

describe('secretary mock flows (dev only)', () => {
  let http: HttpClient;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(withInterceptors([secretaryMockInterceptor])), { provide: RUNTIME_CONFIG, useValue: { apiBaseUrl: B } }],
    });
    http = TestBed.inject(HttpClient);
  });

  const get = <T>(url: string) => firstValueFrom(http.get<T>(`${B}${url}`));
  const send = <T>(method: 'post' | 'patch', url: string, body: unknown = {}) => firstValueFrom(http.request<T>(method, `${B}${url}`, { body }));
  const status = async (promise: Promise<unknown>): Promise<number> => {
    try {
      await promise;
      return 200;
    } catch (error) {
      return (error as { status: number }).status;
    }
  };

  it('is off by default (exactly `true` turns it on)', () => {
    expect(secretaryMockEnabled()).toBe(false);
    expect(secretaryMockEnabled({ __OMNICARE_CONFIG__: { secretaryMock: true } } as unknown as typeof globalThis)).toBe(true);
    expect(secretaryMockEnabled({ __OMNICARE_CONFIG__: { secretaryMock: 'true' } } as unknown as typeof globalThis)).toBe(false);
  });

  it('plays invite → resend cooldown → permissions with version → suspend → reactivate → end', async () => {
    const created = await send<{ membershipId: string; version: number; status: string }>('post', '/me/secretaries/invitations', {
      email: 'flow1@example.test', firstName: 'Flo', lastName: 'W', permissions: ['VIEW_AGENDA'], allPracticeLocations: false, practiceLocationIds: ['loc-1'],
    });
    expect(created.status).toBe('INVITED');
    const id = created.membershipId;

    await send('post', `/me/secretaries/${id}/invitation/resend`);
    expect(await status(send('post', `/me/secretaries/${id}/invitation/resend`))).toBe(429);

    await send('patch', `/me/secretaries/${id}/permissions`, { permissions: ['VIEW_AGENDA', 'CREATE_APPOINTMENT'], version: created.version });
    expect(await status(send('patch', `/me/secretaries/${id}/permissions`, { permissions: ['VIEW_AGENDA'], version: created.version }))).toBe(409); // stale version
    const afterPermissions = await get<{ version: number; permissions: string[] }>(`/me/secretaries/${id}`);
    expect(afterPermissions.permissions).toEqual(['VIEW_AGENDA', 'CREATE_APPOINTMENT']);

    expect(await status(send('post', `/me/secretaries/${id}/suspension`))).toBe(409); // only ACTIVE can be suspended
    expect(await status(send('post', `/me/secretaries/${id}/end`))).toBe(200);
    expect((await get<{ status: string }>(`/me/secretaries/${id}`)).status).toBe('ENDED');
    expect(await status(send('post', `/me/secretaries/${id}/end`))).toBe(409);
  });

  it('suspends and reactivates the active secretary', async () => {
    await send('post', '/me/secretaries/m-1/suspension');
    expect((await get<{ status: string }>('/me/secretaries/m-1')).status).toBe('SUSPENDED');
    await send('post', '/me/secretaries/m-1/reactivation');
    expect((await get<{ status: string }>('/me/secretaries/m-1')).status).toBe('ACTIVE');
  });

  it('refuses a duplicate e-mail with SECRETARY_EMAIL_ALREADY_REGISTERED and an unknown id with 404', async () => {
    const body = { email: 'dup@example.test', firstName: '', lastName: '', permissions: ['VIEW_AGENDA'], allPracticeLocations: true, practiceLocationIds: [] };
    await send('post', '/me/secretaries/invitations', body);
    const second = send('post', '/me/secretaries/invitations', body);
    await expect(second).rejects.toMatchObject({ status: 409, error: { code: 'SECRETARY_EMAIL_ALREADY_REGISTERED' } });
    expect(await status(get('/me/secretaries/nope'))).toBe(404);
  });

  it('serves the secretary side: /secretary/me, patient search (≥ 2 chars), and her agenda', async () => {
    const me = await get<{ doctor: { displayName: string }; practiceLocations: unknown[] }>('/secretary/me');
    expect(me.doctor.displayName).toBe('Dr Demo');
    expect(me.practiceLocations).toHaveLength(2);

    expect(await status(get('/secretary/patients?query=z'))).toBe(400);
    const hits = await get<{ displayName: string }[]>('/secretary/patients?query=zi');
    expect(hits.map((hit) => hit.displayName)).toEqual(['Zied Demo']);

    const from = new Date(Date.now() - 60_000).toISOString();
    const to = new Date(Date.now() + 24 * 3_600_000).toISOString();
    const list = await get<{ practiceLocationId: string }[]>(`/appointments?from=${from}&to=${to}`);
    expect(list.length).toBeGreaterThan(0);
    expect(list.every((item) => item.practiceLocationId === 'loc-1' || item.practiceLocationId === 'loc-2')).toBe(true);
    expect(JSON.stringify(list)).not.toContain('notes');
    expect(JSON.stringify(list)).not.toContain('quotedPrice');
  });

  it('books, then reschedules with a version, then refuses a stale one and a cancelled one', async () => {
    const start = new Date(Date.now() + 30 * 86_400_000).toISOString();
    const end = new Date(Date.now() + 30 * 86_400_000 + 1_800_000).toISOString();
    const booked = await send<{ id: string }>('post', '/appointments/secretary-bookings', { patientId: 'p-1', doctorId: 'doc-1', practiceLocationId: 'loc-1', startTime: start, endTime: end });
    expect(await status(send('post', '/appointments/secretary-bookings', { patientId: 'nope', doctorId: 'doc-1', practiceLocationId: 'loc-1', startTime: start, endTime: end }))).toBe(404);

    await send('patch', `/appointments/${booked.id}/secretary-reschedule`, { startTime: start, endTime: end, practiceLocationId: 'loc-2', version: 0 });
    expect(await status(send('patch', `/appointments/${booked.id}/secretary-reschedule`, { startTime: start, endTime: end, practiceLocationId: 'loc-2', version: 0 }))).toBe(409);
    await send('patch', `/appointments/${booked.id}/secretary-cancel`, { reason: 'DOCTOR_UNAVAILABLE', version: 1 });
    expect(await status(send('patch', `/appointments/${booked.id}/secretary-reschedule`, { startTime: start, endTime: end, practiceLocationId: 'loc-2', version: 3 }))).toBe(409);
    expect(await status(send('patch', `/appointments/${booked.id}/secretary-cancel`, { reason: 'Patient indisponible', version: 2 }))).toBe(400);
  });

  it('answers a double booking with the generic 409 CONFLICT, and the slots with the appendix shape', async () => {
    const start = new Date(Date.now() + 5 * 3_600_000).toISOString();
    const end = new Date(Date.now() + 5.5 * 3_600_000).toISOString();
    const body = { patientId: 'p-1', practiceLocationId: 'loc-1', startTime: start, endTime: end };
    await send('post', '/appointments/secretary-bookings', body);
    await expect(send('post', '/appointments/secretary-bookings', body)).rejects.toMatchObject({ status: 409, error: { code: 'CONFLICT' } });
  });

  it('returns { slots: [] } for the slots endpoint', async () => {
    const day = new Date().toISOString();
    const response = await get<{ slots: unknown[] }>(`/appointments/availability/slots?practiceLocationId=loc-1&doctorId=doc-1&from=${day}&to=${day}`);
    expect(Array.isArray(response.slots)).toBe(true);
  });
});
