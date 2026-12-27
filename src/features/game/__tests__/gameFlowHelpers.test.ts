import { describe, expect, it } from 'vitest';
import {
  applyTurnPoints,
  buildStandings,
  clampRejoinSeconds,
  computePlayAgainMode,
  findMissingTeamDrawerId,
  mergeExternalLateJoiners,
  mergeUsedWords,
  snapshotStrokes,
} from '../gameFlowHelpers';

describe('gameFlowHelpers', () => {
  it('applyTurnPoints adds winner, drawer and near-miss points without mutating input', () => {
    const base = { p1: 100, p2: 50, p3: 0 };
    const next = applyTurnPoints(
      base,
      { playerId: 'p1', playerName: 'Sofía', points: 180, drawerPoints: 140, elapsedSeconds: 30 },
      'p2',
      ['p3'],
    );

    expect(next).toEqual({ p1: 280, p2: 190, p3: 10 });
    expect(base).toEqual({ p1: 100, p2: 50, p3: 0 });
  });

  it('snapshotStrokes rounds coordinates and size ratios cleanly', () => {
    const snap = snapshotStrokes([
      {
        id: 's1',
        color: '#1D1B2E',
        sizeRatio: 0.012345,
        points: [{ x: 0.12345, y: 1.5 }],
      },
    ]);

    expect(snap).toEqual([
      {
        id: 's1',
        color: '#1D1B2E',
        sizeRatio: 0.0123,
        points: [{ x: 0.123, y: 1 }],
      },
    ]);
  });

  it('mergeUsedWords normalizes via toWordKey and returns null when unchanged', () => {
    expect(mergeUsedWords(['jirafa'], ['Jirafa', null, ''])).toBeNull();
    expect(mergeUsedWords(['jirafa'], ['Camión', 'camion', 'Pez espada'])).toEqual([
      'jirafa',
      'camion',
      'pezespada',
    ]);
  });

  it('mergeExternalLateJoiners adopts only missing player keys', () => {
    const res = mergeExternalLateJoiners(
      { p1: 1 },
      { p1: 200 },
      { p1: 2, p2: 1 },
      { p1: 999, p2: 0 },
    );
    expect(res.drawCounts).toEqual({ p1: 1, p2: 1 });
    expect(res.scores).toEqual({ p1: 200, p2: 0 });

    const noop = mergeExternalLateJoiners({ p1: 1 }, { p1: 200 }, { p1: 2 }, { p1: 300 });
    expect(noop).toEqual({ drawCounts: null, scores: null });
  });

  it('clamps rejoin seconds and identifies missing team drawers', () => {
    expect(clampRejoinSeconds(45.4, 90, 0, 90)).toBe(45);
    expect(clampRejoinSeconds(undefined, 90, 0, 90)).toBe(90);
    expect(clampRejoinSeconds(-3, 90, 0, 90)).toBe(0);

    expect(findMissingTeamDrawerId({ blue: 'b1', pink: 'p1' }, new Set(['b1', 'p1']))).toBeNull();
    expect(findMissingTeamDrawerId({ blue: 'b1', pink: 'p1' }, new Set(['b1']))).toBe('p1');
  });

  it('computes playAgainMode for host/guest in classic and team modes', () => {
    expect(computePlayAgainMode(false, false, 4)).toBe('waiting');
    expect(computePlayAgainMode(true, false, 3)).toBe('restart');
    expect(computePlayAgainMode(true, false, 2)).toBe('lobby');
    expect(computePlayAgainMode(true, true, 4)).toBe('restart');
    expect(computePlayAgainMode(true, true, 3)).toBe('lobby');
    expect(computePlayAgainMode(true, true, 5)).toBe('lobby');
  });

  it('buildStandings marks players missing from live Presence as disconnected', () => {
    const standings = buildStandings(
      ['p1', 'p2'],
      [{ id: 'p1', nickname: 'Sofía', joinedAt: 1 }],
      { p1: 300, p2: 150 },
      (id) => ({ nickname: id === 'p1' ? 'Sofía' : 'Martina', colorIndex: id === 'p1' ? 0 : 1 }),
    );

    expect(standings).toEqual([
      { id: 'p1', nickname: 'Sofía', score: 300, colorIndex: 0, isDisconnected: false },
      { id: 'p2', nickname: 'Martina', score: 150, colorIndex: 1, isDisconnected: true },
    ]);
  });
});
