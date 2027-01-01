import { describe, expect, it } from 'vitest';
import {
  applyTurnPoints,
  buildStandings,
  buildTeamIntroMembers,
  buildTeamResults,
  clampRejoinSeconds,
  computePlayAgainMode,
  findMissingTeamDrawerId,
  mergeExternalLateJoiners,
  mergeKnownPlayers,
  mergeUsedWords,
  resolvePlayerMeta,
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
    expect(computePlayAgainMode(true, false, 2)).toBe('restart');
    expect(computePlayAgainMode(true, false, 1)).toBe('lobby');
    expect(computePlayAgainMode(true, true, 4)).toBe('restart');
    expect(computePlayAgainMode(true, true, 5)).toBe('restart');
    expect(computePlayAgainMode(true, true, 2)).toBe('lobby');
    expect(computePlayAgainMode(true, true, 3)).toBe('lobby');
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

  it('mergeKnownPlayers & resolvePlayerMeta keep stable colorIndex without mutating across disconnects', () => {
    const initial = [
      { id: 'p1', nickname: 'Sofía', joinedAt: 1 },
      { id: 'p2', nickname: 'Martina', joinedAt: 2 },
    ];
    const map1 = mergeKnownPlayers(new Map(), initial);
    // Re-running with same players returns the exact same map reference
    expect(mergeKnownPlayers(map1, initial)).toBe(map1);

    // p2 leaves and p3 joins: p3 gets next unique colorIndex (2), p2 retains its metadata
    const afterChange = [
      { id: 'p1', nickname: 'Sofía', joinedAt: 1 },
      { id: 'p3', nickname: 'Diego', joinedAt: 3 },
    ];
    const map2 = mergeKnownPlayers(map1, afterChange);
    expect(map2).not.toBe(map1);
    expect(resolvePlayerMeta('p1', afterChange, map2)).toEqual({ nickname: 'Sofía', colorIndex: 0 });
    expect(resolvePlayerMeta('p2', afterChange, map2)).toEqual({ nickname: 'Martina', colorIndex: 1 });
    expect(resolvePlayerMeta('p3', afterChange, map2)).toEqual({ nickname: 'Diego', colorIndex: 2 });
    expect(resolvePlayerMeta('unknown', afterChange, map2)).toEqual({
      nickname: 'Jugador',
      colorIndex: 0,
    });
  });

  it('builds team intro members and team results accurately (and degrades when teams is null)', () => {
    const teams = { p1: 'blue', p2: 'blue', p3: 'pink', p4: 'pink' } as const;
    const order = ['p1', 'p3', 'p2', 'p4'];
    const meta = (id: string) => ({ nickname: id.toUpperCase(), colorIndex: Number(id[1]) });

    const intro = buildTeamIntroMembers(teams, order, { blue: 'p1', pink: 'p3' }, meta);
    expect(intro.blue).toEqual([
      { id: 'p1', nickname: 'P1', colorIndex: 1, isDrawer: true },
      { id: 'p2', nickname: 'P2', colorIndex: 2, isDrawer: false },
    ]);
    expect(intro.pink).toEqual([
      { id: 'p3', nickname: 'P3', colorIndex: 3, isDrawer: true },
      { id: 'p4', nickname: 'P4', colorIndex: 4, isDrawer: false },
    ]);
    expect(buildTeamIntroMembers(null, order, null, meta)).toEqual({ blue: [], pink: [] });

    const standings = buildStandings(
      order,
      [{ id: 'p1', nickname: 'P1', joinedAt: 1 }],
      { p1: 0, p2: 0, p3: 0, p4: 0 },
      meta,
    );
    const teamResults = buildTeamResults(teams, order, standings, { blue: 320, pink: 180 });
    expect(teamResults).toHaveLength(2);
    expect(teamResults?.[0].score).toBe(320);
    expect(teamResults?.[0].members.map((m) => m.id)).toEqual(['p1', 'p2']);
    expect(teamResults?.[1].score).toBe(180);
    expect(teamResults?.[1].members.map((m) => m.id)).toEqual(['p3', 'p4']);
    expect(buildTeamResults(null, order, standings, { blue: 0, pink: 0 })).toBeUndefined();
  });
});
