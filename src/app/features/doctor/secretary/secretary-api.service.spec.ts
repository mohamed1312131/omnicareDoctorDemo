import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { SecretaryApiService, SecretaryMeApiService } from './secretary-api.service';
import { defaultSecretaryPermissions } from './secretary-api.models';
import { staffItem } from './testing/secretary.fixtures';

const BASE = '/api/v1/me/secretaries';

describe('SecretaryApiService (doctor side)', () => {
  let api: SecretaryApiService;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    api = TestBed.inject(SecretaryApiService);
    http = TestBed.inject(HttpTestingController);
  });
  afterEach(() => http.verify());

  it('lists and reads memberships', () => {
    api.list().subscribe();
    http.expectOne(BASE).flush([staffItem()]);
    api.detail('m 1').subscribe();
    http.expectOne(`${BASE}/m%201`).flush(staffItem());
  });

  it('invites with names, permissions and cabinet scope (contract body)', () => {
    api.invite({ email: 'a@b.tn', firstName: 'A', lastName: 'B', permissions: defaultSecretaryPermissions(), allPracticeLocations: false, practiceLocationIds: ['loc-1'] }).subscribe();
    const request = http.expectOne(`${BASE}/invitations`);
    expect(request.request.method).toBe('POST');
    expect(request.request.body).toEqual({ email: 'a@b.tn', firstName: 'A', lastName: 'B', permissions: defaultSecretaryPermissions(), allPracticeLocations: false, practiceLocationIds: ['loc-1'] });
    request.flush(staffItem({ status: 'INVITED' }), { status: 201, statusText: 'Created' });
  });

  it('patches permissions and cabinets with the version', () => {
    api.replacePermissions('m-1', { permissions: ['VIEW_AGENDA'], version: 3 }).subscribe();
    const permissions = http.expectOne(`${BASE}/m-1/permissions`);
    expect(permissions.request.method).toBe('PATCH');
    expect(permissions.request.body).toEqual({ permissions: ['VIEW_AGENDA'], version: 3 });
    permissions.flush(staffItem());

    api.replaceLocations('m-1', { allPracticeLocations: true, practiceLocationIds: [], version: 4 }).subscribe();
    const locations = http.expectOne(`${BASE}/m-1/practice-locations`);
    expect(locations.request.method).toBe('PATCH');
    expect(locations.request.body).toEqual({ allPracticeLocations: true, practiceLocationIds: [], version: 4 });
    locations.flush(staffItem());
  });

  it.each([
    ['resendInvitation', 'invitation/resend'],
    ['suspend', 'suspension'],
    ['reactivate', 'reactivation'],
    ['end', 'end'],
  ] as const)('%s posts to /%s', (method, path) => {
    api[method]('m-1').subscribe();
    const request = http.expectOne(`${BASE}/m-1/${path}`);
    expect(request.request.method).toBe('POST');
    request.flush(null, { status: 204, statusText: 'No Content' });
  });
});

describe('SecretaryMeApiService (secretary side)', () => {
  it('reads /secretary/me and searches her doctor’s patients', () => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    const api = TestBed.inject(SecretaryMeApiService);
    const http = TestBed.inject(HttpTestingController);

    api.me().subscribe();
    http.expectOne('/api/v1/secretary/me').flush({});
    api.searchPatients('  zi ').subscribe();
    const search = http.expectOne((req) => req.url === '/api/v1/secretary/patients');
    expect(search.request.params.get('query')).toBe('zi');
    search.flush([]);
    http.verify();
  });
});
