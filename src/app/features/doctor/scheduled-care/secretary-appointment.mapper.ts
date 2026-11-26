import type { SecretaryAppointment } from '../secretary/secretary-api.models';
import type { Appointment, AppointmentStatus, DoctorScheduledCareItem, ScheduledCareAction } from './scheduled-care.models';

/**
 * A secretary never reads the doctor's appointment detail. Her `secretary-detail` / `secretary-cancel`
 * answers (no motif, no notes; phone only with VIEW_PATIENT_CONTACT; price only with VIEW_PRICES) are turned
 * into the same `Appointment` the panel already shows, completed from the agenda item she clicked.
 */
export function appointmentFromSecretaryItem(
  item: SecretaryAppointment,
  overview: DoctorScheduledCareItem | null,
): Appointment {
  const matching = overview?.appointmentId === item.id ? overview : null;
  const durationMinutes = Math.max(0, Math.round((Date.parse(item.endTime) - Date.parse(item.startTime)) / 60_000));
  const status = item.status as AppointmentStatus;
  // The server stays authoritative: it refuses a cancel it does not allow. Here only the shape of the offer.
  const actions: readonly ScheduledCareAction[] =
    matching !== null && matching.status === status ? matching.availableActions : status === 'CONFIRMED' ? ['CANCEL_APPOINTMENT'] : [];
  return {
    appointmentId: item.id,
    sourceBookingRequestId: matching?.sourceBookingRequestId ?? null,
    version: item.version,
    status,
    doctor: {
      doctorId: matching?.doctor.doctorId ?? '',
      displayName: matching?.doctor.displayName ?? 'Médecin',
      specialty: matching?.doctor.specialty ?? null,
    },
    subject: {
      subjectType: matching?.subject.subjectType ?? 'SELF',
      familyMemberId: null,
      displayName: matching?.subject.displayName ?? item.patientName,
      relationship: matching?.subject.relationship ?? null,
    },
    cabinet: {
      practiceLocationId: item.practiceLocationId,
      name: matching?.cabinet.name ?? 'Cabinet',
      address: matching?.cabinet.address ?? '',
      city: matching?.cabinet.city ?? '',
      governorate: matching?.cabinet.governorate ?? '',
      timezone: matching?.timezone ?? 'Africa/Tunis',
    },
    slot: {
      start: item.startTime,
      end: item.endTime,
      timezone: matching?.timezone ?? 'Africa/Tunis',
      durationMinutes,
    },
    quotedPrice:
      typeof item.price === 'number'
        ? { amount: item.price, currency: 'TND', quotedAt: item.startTime }
        : null,
    confirmedAt: matching?.updatedAt ?? item.startTime,
    createdAt: matching?.updatedAt ?? item.startTime,
    updatedAt: matching?.updatedAt ?? item.startTime,
    cancellation: matching?.cancellation ?? null,
    intakeStatus: matching?.intakeStatus ?? null,
    availableActions: actions,
    practicePatient: item.patientPhone
      ? { practicePatientId: item.patientId, dateOfBirth: null, sex: null, phone: item.patientPhone, email: null, address: null }
      : null,
    // Never a motif for a secretary.
    consultationReason: null,
  };
}
