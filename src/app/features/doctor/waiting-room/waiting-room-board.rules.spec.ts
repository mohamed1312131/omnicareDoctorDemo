import { describe, expect, it } from 'vitest';

import { BoardCard, BoardColumnId, boardColumns, boardMove } from './waiting-room-board.rules';
import { doneEntry, expectedEntry, queueEntry } from './testing/waiting-room.fixtures';

const NOW = new Date('2031-11-14T09:00:00Z');
const IDLE = { consultationRunning: false };
const RUNNING = { consultationRunning: true };

const expected: BoardCard = { column: 'expected', id: 'e', entry: expectedEntry(NOW) };
const waiting: BoardCard = { column: 'waiting', id: 'w', entry: queueEntry(NOW) };
const called: BoardCard = { column: 'called', id: 'c', entry: queueEntry(NOW, { calledAt: NOW.toISOString() }) };
const consultation: BoardCard = { column: 'consultation', id: 'k', entry: { appointmentId: 'ap-5' } };
const completed: BoardCard = { column: 'completed', id: 'd', entry: doneEntry(NOW) };
const closed: BoardCard = { column: 'closed', id: 'x', entry: doneEntry(NOW, { outcome: 'NO_SHOW' }) };

const ALLOWED: readonly [BoardCard, BoardColumnId, string][] = [
  [expected, 'waiting', 'check-in'],
  [expected, 'closed', 'close-dialog'],
  [waiting, 'called', 'call'],
  [waiting, 'closed', 'leave'],
  [called, 'consultation', 'start'],
  [called, 'waiting', 'uncall'],
];

describe('boardMove: the allowed moves of « Tableau »', () => {
  it.each(ALLOWED)('allows %# (%s → %s) through « %s »', (card, target, action) => {
    expect(boardMove(card, target, IDLE)).toMatchObject({ allowed: true, action });
  });

  it('refuses EVERY other move, each with a French reason', () => {
    const cards = [expected, waiting, called, consultation, completed, closed];
    const allowedKeys = new Set(ALLOWED.map(([card, target]) => `${card.column}>${target}`));
    for (const card of cards) {
      for (const column of boardColumns()) {
        if (allowedKeys.has(`${card.column}>${column.id}`)) continue;
        const move = boardMove(card, column.id, IDLE);
        expect(move.allowed, `${card.column} → ${column.id}`).toBe(false);
        if (!move.allowed) expect(move.reason.length).toBeGreaterThan(5);
      }
    }
  });

  it('« Terminé » is only reached from the Consultation page', () => {
    for (const card of [expected, waiting, called, consultation]) {
      expect(boardMove(card, 'completed', IDLE)).toMatchObject({ allowed: false, reason: expect.stringContaining('page Consultation') });
    }
  });

  it('starts only ONE consultation: « Une consultation est déjà en cours »', () => {
    expect(boardMove(called, 'consultation', RUNNING)).toEqual({ allowed: false, reason: 'Une consultation est déjà en cours' });
    expect(boardMove(called, 'waiting', RUNNING)).toMatchObject({ allowed: true });
  });
});
