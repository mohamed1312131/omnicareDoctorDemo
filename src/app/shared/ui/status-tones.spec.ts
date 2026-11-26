import { describe, expect, it } from 'vitest';

import { APPOINTMENT_STATUS, appointmentStatusLabel } from './appointment-status';
import { formatCount } from './count/oc-count';
import {
  APPOINTMENT_STATUS_TONES,
  GENERIC_STATUS_TONES,
  MRS_READINESS_TONES,
  NOMENCLATURE_RELEASE_STATUS_TONES,
  PATIENT_DUPLICATE_TONE,
  PATIENT_LINK_STATUS_TONES,
  StatusTone,
} from './status-tones';
import { OC_TONES, toneColors } from './tone';

// ADR-014: one colour = one meaning, a single status map, French labels only.
const ALL: [string, StatusTone][] = [
  ...Object.entries(APPOINTMENT_STATUS_TONES),
  ...Object.entries(GENERIC_STATUS_TONES),
  ...Object.entries(PATIENT_LINK_STATUS_TONES),
  ['duplicate', PATIENT_DUPLICATE_TONE],
  ...Object.entries(MRS_READINESS_TONES),
  ...Object.entries(NOMENCLATURE_RELEASE_STATUS_TONES),
];

describe('status tones (ADR-014)', () => {
  it('gives every status a known colour role and a non-empty label', () => {
    for (const [key, value] of ALL) {
      expect(OC_TONES, key).toContain(value.tone);
      expect(value.label.trim(), key).not.toBe('');
    }
  });

  it('uses French labels only (no English defaults)', () => {
    const english = /^(draft|pending|in progress|confirmed|completed|cancelled|blocked|requires attention|critical|expired)$/i;
    for (const [key, value] of ALL) expect(value.label, key).not.toMatch(english);
  });

  it('keeps violet (live) for « En cours » only', () => {
    const live = ALL.filter(([, value]) => value.tone === 'live').map(([key]) => key);
    expect(live.sort()).toEqual(['IN_PROGRESS', 'in-progress']);
  });

  it('maps appointment statuses to the agreed roles', () => {
    const roles = Object.fromEntries(
      Object.entries(APPOINTMENT_STATUS_TONES).map(([key, value]) => [key, value.tone]),
    );
    expect(roles).toEqual({
      PENDING: 'attention',
      PROPOSED: 'attention',
      CONFIRMED: 'positive',
      IN_PROGRESS: 'live',
      COMPLETED: 'neutral',
      CANCELLED: 'neutral',
      NO_SHOW: 'danger',
    });
    expect(APPOINTMENT_STATUS_TONES.CANCELLED.struck).toBe(true);
  });

  it('shows only the normal states quietly (no badge), and only in neutral', () => {
    const quiet = ALL.filter(([, value]) => value.quiet).map(([key]) => key);
    expect(quiet.sort()).toEqual(['ready', 'unlinked']);
    for (const [, value] of ALL.filter(([, v]) => v.quiet)) expect(value.tone).toBe('neutral');
  });

  it('flags patient link and record problems with attention or danger, never blue', () => {
    expect(PATIENT_LINK_STATUS_TONES.linked.tone).toBe('positive');
    expect(PATIENT_LINK_STATUS_TONES.possible.tone).toBe('attention');
    expect(PATIENT_LINK_STATUS_TONES.claim_pending.tone).toBe('attention');
    expect(PATIENT_DUPLICATE_TONE.tone).toBe('attention');
    expect(MRS_READINESS_TONES.preparing.tone).toBe('attention');
    expect(MRS_READINESS_TONES.action_required.tone).toBe('danger');
  });

  it('builds the appointment presentation from the tone tokens, never blue', () => {
    for (const presentation of Object.values(APPOINTMENT_STATUS)) {
      const colors = toneColors(presentation.tone);
      expect(presentation.tint).toBe(colors.tint);
      expect(presentation.text).toBe(colors.text);
      expect(presentation.color).toBe(colors.strong);
      expect(`${presentation.tint}${presentation.text}${presentation.color}`).not.toMatch(/information|blue/);
    }
  });

  it('outlines only the neutral role', () => {
    expect(toneColors('neutral').line).toBe('var(--oc-tone-neutral-line)');
    for (const tone of OC_TONES.filter((t) => t !== 'neutral')) {
      expect(toneColors(tone).line).toBe('transparent');
    }
  });

  it('never shows a raw code for an unknown appointment status', () => {
    expect(appointmentStatusLabel('SOMETHING_NEW')).toBe('Statut inconnu');
    expect(appointmentStatusLabel('PENDING_DOCTOR')).toBe('En attente');
  });
});

describe('formatCount', () => {
  it.each([
    [0, '0'],
    [-2, '0'],
    [7, '7'],
    [99, '99'],
    [100, '99+'],
    [Number.NaN, '0'],
  ])('formats %s as %s', (value, expected) => {
    expect(formatCount(value)).toBe(expected);
  });
});
