import { describe, expect, it } from 'vitest';
import {
  applyTurnDrawCount,
  computeLateJoinDrawCount,
  createInitialDrawCounts,
  doesTurnConsumeDraw,
  isTotalRounds,
  normalizeTotalRounds,
  normalizeTurnOrder,
  selectNextTurn,
} from '../rounds';

describe('round settings & helpers', () => {
  it('validates and normalizes totalRounds (1 | 2 | 3)', () => {
    expect(isTotalRounds(1)).toBe(true);
    expect(isTotalRounds(2)).toBe(true);
    expect(isTotalRounds(3)).toBe(true);
    expect(isTotalRounds(4)).toBe(false);
    expect(isTotalRounds('2')).toBe(false);
    expect(normalizeTotalRounds(2)).toBe(2);
    expect(normalizeTotalRounds(99)).toBe(3);
  });

  it('deduplicates turnOrder preserving order and falling back when empty', () => {
    expect(normalizeTurnOrder(['a', 'b', 'a'], ['c'])).toEqual(['a', 'b']);
    expect(normalizeTurnOrder([], ['c', 'd', 'c'])).toEqual(['c', 'd']);
  });

  it('consumes draws on word_guessed, time_up and word_timeout, but not drawer_left', () => {
    expect(doesTurnConsumeDraw('word_guessed')).toBe(true);
    expect(doesTurnConsumeDraw('time_up')).toBe(true);
    expect(doesTurnConsumeDraw('word_timeout')).toBe(true);
    expect(doesTurnConsumeDraw('drawer_left')).toBe(false);

    const base = { a: 1, b: 0 };
    expect(applyTurnDrawCount(base, 'a', 'drawer_left', 3)).toEqual({ a: 1, b: 0 });
    expect(applyTurnDrawCount(base, 'a', 'word_guessed', 3)).toEqual({ a: 2, b: 0 });
    expect(applyTurnDrawCount({ a: 3 }, 'a', 'time_up', 3)).toEqual({ a: 3 });
  });
});

describe('computeLateJoinDrawCount', () => {
  it('returns the mode of connected registered players, breaking ties toward the highest value', () => {
    expect(
      computeLateJoinDrawCount({ a: 1, b: 1, c: 2 }, ['a', 'b', 'c', 'new'], 'new', 3),
    ).toBe(1);
    expect(
      computeLateJoinDrawCount({ a: 1, b: 2 }, ['a', 'b', 'new'], 'new', 3),
    ).toBe(2);
  });

  it('ignores disconnected players, unregistered players and returns 0 if none qualify', () => {
    expect(
      computeLateJoinDrawCount({ a: 3, b: 3, c: 1 }, ['c', 'new'], 'new', 3),
    ).toBe(1);
    expect(computeLateJoinDrawCount({}, ['new'], 'new', 3)).toBe(0);
  });
});

describe('selectNextTurn', () => {
  it('returns null when fewer than 2 active players remain', () => {
    expect(
      selectNextTurn({
        turnOrder: ['a', 'b', 'c'],
        activePlayerIds: ['a'],
        drawCounts: { a: 0, b: 0, c: 0 },
        lastDrawerId: null,
        currentRound: 1,
        seed: 42,
        drawsPerPlayer: 2,
      }),
    ).toBeNull();
  });

  it('gives every active player exactly drawsPerPlayer turns without back-to-back draws', () => {
    const players = ['p1', 'p2', 'p3', 'p4'];
    const drawsPerPlayer = 3;
    let drawCounts = createInitialDrawCounts(players);
    let lastDrawerId: string | null = players[0];
    let currentRound = 1;
    const sequence: string[] = [players[0]];
    drawCounts = applyTurnDrawCount(drawCounts, players[0], 'word_guessed', drawsPerPlayer);

    while (true) {
      const next = selectNextTurn({
        turnOrder: players,
        activePlayerIds: players,
        drawCounts,
        lastDrawerId,
        currentRound,
        seed: 123456,
        drawsPerPlayer,
      });
      if (!next) break;
      expect(next.drawerId).not.toBe(lastDrawerId);
      expect(next.round).toBeGreaterThanOrEqual(currentRound);
      sequence.push(next.drawerId);
      lastDrawerId = next.drawerId;
      currentRound = next.round;
      drawCounts = applyTurnDrawCount(drawCounts, next.drawerId, 'word_guessed', drawsPerPlayer);
    }

    expect(sequence).toHaveLength(players.length * drawsPerPlayer);
    for (const id of players) {
      expect(drawCounts[id]).toBe(drawsPerPlayer);
    }
  });

  it('alternates turns strictly in a 2-player match across all rounds', () => {
    const players = ['p1', 'p2'];
    const drawsPerPlayer = 3;
    let drawCounts = createInitialDrawCounts(players);
    let lastDrawerId: string | null = players[0];
    let currentRound = 1;
    const sequence: Array<{ drawerId: string; round: number }> = [
      { drawerId: players[0], round: 1 },
    ];
    drawCounts = applyTurnDrawCount(drawCounts, players[0], 'word_guessed', drawsPerPlayer);

    while (true) {
      const next = selectNextTurn({
        turnOrder: players,
        activePlayerIds: players,
        drawCounts,
        lastDrawerId,
        currentRound,
        seed: 777,
        drawsPerPlayer,
      });
      if (!next) break;
      sequence.push({ drawerId: next.drawerId, round: next.round });
      lastDrawerId = next.drawerId;
      currentRound = next.round;
      drawCounts = applyTurnDrawCount(drawCounts, next.drawerId, 'word_guessed', drawsPerPlayer);
    }

    expect(sequence).toEqual([
      { drawerId: 'p1', round: 1 },
      { drawerId: 'p2', round: 1 },
      { drawerId: 'p1', round: 2 },
      { drawerId: 'p2', round: 2 },
      { drawerId: 'p1', round: 3 },
      { drawerId: 'p2', round: 3 },
    ]);
  });

  it('completes fair full matches for 2..12 players across 1..3 rounds without loops', () => {
    for (const playerCount of [2, 3, 4, 5, 8, 12]) {
      for (const drawsPerPlayer of [1, 2, 3]) {
        const players = Array.from({ length: playerCount }, (_, i) => `p${i + 1}`);
        let drawCounts = createInitialDrawCounts(players);
        let lastDrawerId: string | null = players[0];
        let currentRound = 1;
        let turns = 1;
        drawCounts = applyTurnDrawCount(drawCounts, players[0], 'word_guessed', drawsPerPlayer);

        while (turns < 200) {
          const next = selectNextTurn({
            turnOrder: players,
            activePlayerIds: players,
            drawCounts,
            lastDrawerId,
            currentRound,
            seed: playerCount * 100 + drawsPerPlayer,
            drawsPerPlayer,
          });
          if (!next) break;
          expect(next.drawerId).not.toBe(lastDrawerId);
          expect(next.round).toBeGreaterThanOrEqual(currentRound);
          expect(next.round).toBeLessThanOrEqual(drawsPerPlayer);
          lastDrawerId = next.drawerId;
          currentRound = next.round;
          drawCounts = applyTurnDrawCount(drawCounts, next.drawerId, 'time_up', drawsPerPlayer);
          turns++;
        }

        expect(turns).toBe(playerCount * drawsPerPlayer);
        for (const id of players) {
          expect(drawCounts[id]).toBe(drawsPerPlayer);
        }
      }
    }
  });
});
