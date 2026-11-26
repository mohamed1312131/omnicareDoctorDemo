import { describe, expect, it } from 'vitest';

import { boardMove } from './waiting-room-board.rules';
import type { BoardCard } from './waiting-room-board.rules';
import { minutesFrom, queueEntry } from './testing/waiting-room.fixtures';

const NOW = new Date('2031-11-14T09:00:00Z');
const waiting = { column: 'waiting', id: 'ci-1', entry: queueEntry(NOW, { checkInId: 'ci-1' }) } as BoardCard;
const called = { column: 'called', id: 'ci-2', entry: queueEntry(NOW, { checkInId: 'ci-2', calledAt: minutesFrom(NOW, -1) }) } as BoardCard;

describe('boardMove with the secretary capabilities (G-7 phase 2)', () => {
  const secretary = { consultationRunning: false, canCall: true, canStart: false };

  it('lets her call and un-call with MANAGE_CHECK_IN', () => {
    expect(boardMove(waiting, 'called', secretary)).toMatchObject({ allowed: true, action: 'call' });
    expect(boardMove(called, 'waiting', secretary)).toMatchObject({ allowed: true, action: 'uncall' });
  });

  it('refuses starting a consultation, always, with a reason', () => {
    const move = boardMove(called, 'consultation', secretary);
    expect(move).toEqual({ allowed: false, reason: 'Seul le médecin démarre la consultation.' });
  });

  it('refuses calling without the capability', () => {
    expect(boardMove(waiting, 'called', { consultationRunning: false, canCall: false, canStart: false })).toMatchObject({ allowed: false });
    expect(boardMove(called, 'waiting', { consultationRunning: false, canCall: false, canStart: false })).toMatchObject({ allowed: false });
  });

  it('leaves the doctor\'s outputs identical: capabilities absent or true change nothing', () => {
    for (const card of [waiting, called]) {
      for (const target of ['expected', 'waiting', 'called', 'consultation', 'completed', 'closed'] as const) {
        for (const consultationRunning of [false, true]) {
          const baseline = boardMove(card, target, { consultationRunning });
          expect(boardMove(card, target, { consultationRunning, canCall: true, canStart: true })).toEqual(baseline);
        }
      }
    }
  });
});
