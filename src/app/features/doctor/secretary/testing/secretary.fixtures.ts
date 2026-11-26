import type { DoctorStaffItem, SecretaryAppointment, SecretaryMe, SecretaryPatientHit } from '../secretary-api.models';

/** Contract fixtures (invented people). */
export function staffItem(overrides: Partial<DoctorStaffItem> = {}): DoctorStaffItem {
  return {
    membershipId: 'm-1',
    version: 3,
    email: 'amel.demo@example.test',
    firstName: 'Amel',
    lastName: 'Demo',
    status: 'ACTIVE',
    permissions: ['VIEW_AGENDA', 'CREATE_APPOINTMENT', 'VIEW_PATIENT_CONTACT', 'MANAGE_CHECK_IN'],
    allPracticeLocations: true,
    practiceLocations: [],
    invitedAt: '2031-04-01T08:00:00.000Z',
    invitationExpiresAt: null,
    invitationExpired: false,
    activatedAt: '2031-04-02T09:00:00.000Z',
    suspendedAt: null,
    endedAt: null,
    ...overrides,
  };
}

export function secretaryMe(overrides: Partial<SecretaryMe> = {}): SecretaryMe {
  return {
    membershipId: 'm-1',
    secretary: { firstName: 'Amel', lastName: 'Demo', email: 'amel.demo@example.test' },
    doctor: { id: 'doc-1', displayName: 'Dr Demo' },
    permissions: ['VIEW_AGENDA', 'CREATE_APPOINTMENT', 'RESCHEDULE_APPOINTMENT', 'CANCEL_APPOINTMENT', 'VIEW_PATIENT_CONTACT'],
    allPracticeLocations: false,
    practiceLocations: [
      { id: 'loc-1', name: 'Cabinet principal' },
      { id: 'loc-2', name: 'Cabinet annexe' },
    ],
    ...overrides,
  };
}

export function patientHit(overrides: Partial<SecretaryPatientHit> = {}): SecretaryPatientHit {
  return { patientId: 'p-1', displayName: 'Zied Demo', initials: 'ZD', phone: '+216 21 000 056', ...overrides };
}

/** A secretary agenda item (backend Appendix A.2): NO notes, price or motif; phone only with VIEW_PATIENT_CONTACT. */
export function secretaryAppointment(overrides: Partial<SecretaryAppointment> = {}): SecretaryAppointment {
  return {
    id: 'ap-1',
    practiceLocationId: 'loc-1',
    patientId: 'p-1',
    patientName: 'Zied Demo',
    patientPhone: '+216 21 000 056',
    startTime: '2031-04-08T08:00:00.000Z',
    endTime: '2031-04-08T08:30:00.000Z',
    status: 'CONFIRMED',
    source: 'SECRETARY_BOOKED',
    version: 4,
    ...overrides,
  };
}
