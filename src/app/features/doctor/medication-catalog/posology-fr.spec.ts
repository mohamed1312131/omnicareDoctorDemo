import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

import { medicationTitleFr, posologyFr, posologyLineFr, type PosologySource } from './posology-fr';

/** Specs run from the repository root. */
const COPY = 'src/app/features/doctor/medication-catalog/testing/posology-text-vectors.json';
const SIDECAR = `${COPY}.source`;
const SOURCE = '../omnicare-mrs/docs/posology-text-vectors.json';
/** The version 3 file of the G-10 C5b task (version 2 was 84eb39cb…, pinned by C6b). */
const PINNED = 'c6c81eab92b314faa8cbcc6d41a243c7350f432f564df4df599278a5710b197a';

interface SnakeMedication {
  readonly medication_code?: string;
  readonly name?: string;
  readonly strength?: string;
  readonly dose?: { amount: number; unit: string };
  readonly route?: string;
  readonly frequency?: { times_per_day?: number | null; text?: string | null };
  readonly duration?: { value: number; unit: string };
  readonly meal?: string | null;
  readonly as_needed?: boolean;
  readonly max_per_day?: number | null;
  readonly long_term?: boolean;
  readonly quantity?: number | null;
  readonly instructions?: string | null;
}

interface Vectors {
  readonly version: number;
  readonly cases: readonly { name: string; medication: SnakeMedication; title: string; posology: string; line: string }[];
}

const bytes = readFileSync(COPY);
const vectors = JSON.parse(new TextDecoder().decode(bytes)) as Vectors;
const sha256 = (value: Uint8Array): string => createHash('sha256').update(value).digest('hex');

/** The stored snake_case line → the screen's camelCase source (same values). */
function source(medication: SnakeMedication): PosologySource {
  return {
    medicationCode: medication.medication_code ?? null,
    name: medication.name ?? null,
    strength: medication.strength ?? null,
    dose: medication.dose ?? null,
    route: medication.route ?? null,
    frequency: medication.frequency
      ? { timesPerDay: medication.frequency.times_per_day ?? null, text: medication.frequency.text ?? null }
      : null,
    duration: medication.duration ?? null,
    meal: medication.meal ?? null,
    asNeeded: medication.as_needed ?? false,
    maxPerDay: medication.max_per_day ?? null,
    longTerm: medication.long_term ?? false,
    quantity: medication.quantity ?? null,
    instructions: medication.instructions ?? null,
  };
}

describe('posology sentence — shared vectors v3 (G-10 M3, C5b)', () => {
  it('the copy is the pinned version 3 file', () => {
    const recorded = /^# sha256: ([0-9a-f]{64})$/m.exec(new TextDecoder().decode(readFileSync(SIDECAR)))?.[1];
    expect(recorded).toBe(PINNED);
    expect(sha256(bytes)).toBe(PINNED);
    if (existsSync(SOURCE)) expect(sha256(readFileSync(SOURCE))).toBe(PINNED);
    expect(vectors.version).toBe(3);
    expect(vectors.cases.length).toBe(39);
  });

  it('version 3 covers every added unit and route (C5b)', () => {
    const added = vectors.cases.slice(25);
    const units = new Set(added.map((vector) => vector.medication.dose?.unit.toUpperCase()));
    const routes = new Set(added.map((vector) => vector.medication.route?.toUpperCase()));
    for (const unit of ['SUPPOSITORY', 'PESSARY', 'AMPOULE', 'SPRAY', 'PATCH', 'DOSE']) expect(units).toContain(unit);
    for (const route of ['BUCCAL', 'TRANSDERMAL']) expect(routes).toContain(route);
  });

  for (const vector of vectors.cases) {
    it(`case ${vector.name}`, () => {
      const value = source(vector.medication);
      expect(medicationTitleFr(value)).toBe(vector.title);
      expect(posologyFr(value)).toBe(vector.posology);
      expect(posologyLineFr(value)).toBe(vector.line);
    });
  }
});
