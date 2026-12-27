import { describe, expect, it } from 'vitest';
import {
  applyTeamTurnDrawCounts,
  assignRandomTeams,
  canUseTeamMode,
  getOpposingTeam,
  getTeamMemberIds,
  selectNextTeamTurn,
} from '../teams';
import type { DrawCounts, TeamAssignments, TeamDrawers } from '../../types/room';

describe('team mode basics', () => {
  it('enables team mode only for even player counts >= 4', () => {
    expect(canUseTeamMode(2)).toBe(false);
    expect(canUseTeamMode(3)).toBe(false);
    expect(canUseTeamMode(4)).toBe(true);
    expect(canUseTeamMode(5)).toBe(false);
    expect(canUseTeamMode(6)).toBe(true);
    expect(canUseTeamMode(12)).toBe(true);
    expect(canUseTeamMode(4.5)).toBe(false);
  });

  it('splits players into two equal teams', () => {
    const ids = ['p1', 'p2', 'p3', 'p4', 'p5', 'p6'];
    const teams = assignRandomTeams(ids);
    const blue = getTeamMemberIds(teams, ids, 'blue');
    const pink = getTeamMemberIds(teams, ids, 'pink');

    expect(blue).toHaveLength(3);
    expect(pink).toHaveLength(3);
    expect(new Set([...blue, ...pink]).size).toBe(6);
    expect(getOpposingTeam('blue')).toBe('pink');
    expect(getOpposingTeam('pink')).toBe('blue');
  });

  it('increments both drawers on valid turns and none on drawer_left', () => {
    const counts: DrawCounts = { b1: 0, b2: 0, p1: 1, p2: 0 };
    const drawers: TeamDrawers = { blue: 'b1', pink: 'p1' };

    expect(applyTeamTurnDrawCounts(counts, drawers, 'drawer_left', 2)).toEqual(counts);
    expect(applyTeamTurnDrawCounts(counts, drawers, 'word_guessed', 2)).toEqual({
      b1: 1,
      b2: 0,
      p1: 2,
      p2: 0,
    });
  });
});

describe('selectNextTeamTurn', () => {
  const teams: TeamAssignments = {
    b1: 'blue',
    b2: 'blue',
    b3: 'blue',
    p1: 'pink',
    p2: 'pink',
    p3: 'pink',
  };
  const turnOrder = ['b1', 'b2', 'b3', 'p1', 'p2', 'p3'];

  it('returns null if either team drops below 2 connected players', () => {
    expect(
      selectNextTeamTurn({
        teams,
        turnOrder,
        activePlayerIds: ['b1', 'b2', 'p1'],
        drawCounts: {},
        lastTeamDrawers: null,
        currentRound: 1,
        seed: 7,
        drawsPerPlayer: 2,
      }),
    ).toBeNull();
  });

  it('rotates both teams in parallel without consecutive draws until everyone finishes', () => {
    const drawsPerPlayer = 2;
    let drawCounts: DrawCounts = { b1: 0, b2: 0, b3: 0, p1: 0, p2: 0, p3: 0 };
    let lastDrawers: TeamDrawers = { blue: 'b1', pink: 'p1' };
    let round = 1;
    drawCounts = applyTeamTurnDrawCounts(drawCounts, lastDrawers, 'word_guessed', drawsPerPlayer);

    let turns = 1;
    while (true) {
      const next = selectNextTeamTurn({
        teams,
        turnOrder,
        activePlayerIds: turnOrder,
        drawCounts,
        lastTeamDrawers: lastDrawers,
        currentRound: round,
        seed: 999,
        drawsPerPlayer,
      });
      if (!next) break;
      expect(next.teamDrawers.blue).not.toBe(lastDrawers.blue);
      expect(next.teamDrawers.pink).not.toBe(lastDrawers.pink);
      lastDrawers = next.teamDrawers;
      round = next.round;
      drawCounts = applyTeamTurnDrawCounts(drawCounts, lastDrawers, 'time_up', drawsPerPlayer);
      turns++;
    }

    expect(turns).toBe(6);
    for (const id of turnOrder) {
      expect(drawCounts[id]).toBe(drawsPerPlayer);
    }
  });

  it('cycles a smaller team after a disconnect until the larger team completes drawsPerPlayer', () => {
    // Pink lost p3; pink players already reached 1 draw while b3 still has 0
    const next = selectNextTeamTurn({
      teams,
      turnOrder,
      activePlayerIds: ['b1', 'b2', 'b3', 'p1', 'p2'],
      drawCounts: { b1: 1, b2: 1, b3: 0, p1: 1, p2: 1 },
      lastTeamDrawers: { blue: 'b2', pink: 'p2' },
      currentRound: 1,
      seed: 12,
      drawsPerPlayer: 1,
    });

    expect(next).not.toBeNull();
    expect(next?.teamDrawers.blue).toBe('b3');
    expect(next?.teamDrawers.pink).toBe('p1');
  });

  it('completes fair team matches for 4, 6, 8, 10 and 12 players across 1..3 rounds', () => {
    for (const playerCount of [4, 6, 8, 10, 12]) {
      for (const drawsPerPlayer of [1, 2, 3]) {
        const players = Array.from({ length: playerCount }, (_, i) => `p${i + 1}`);
        const assigned = assignRandomTeams(players);
        const blue = getTeamMemberIds(assigned, players, 'blue');
        const pink = getTeamMemberIds(assigned, players, 'pink');
        expect(blue).toHaveLength(playerCount / 2);
        expect(pink).toHaveLength(playerCount / 2);

        let drawCounts: DrawCounts = Object.fromEntries(players.map((id) => [id, 0]));
        let lastTeamDrawers: TeamDrawers = { blue: blue[0], pink: pink[0] };
        let currentRound = 1;
        let turns = 1;
        drawCounts = applyTeamTurnDrawCounts(drawCounts, lastTeamDrawers, 'word_guessed', drawsPerPlayer);

        while (turns < 200) {
          const next = selectNextTeamTurn({
            teams: assigned,
            turnOrder: players,
            activePlayerIds: players,
            drawCounts,
            lastTeamDrawers,
            currentRound,
            seed: playerCount * 77 + drawsPerPlayer,
            drawsPerPlayer,
          });
          if (!next) break;
          expect(next.teamDrawers.blue).not.toBe(lastTeamDrawers.blue);
          expect(next.teamDrawers.pink).not.toBe(lastTeamDrawers.pink);
          expect(assigned[next.teamDrawers.blue]).toBe('blue');
          expect(assigned[next.teamDrawers.pink]).toBe('pink');
          lastTeamDrawers = next.teamDrawers;
          currentRound = next.round;
          drawCounts = applyTeamTurnDrawCounts(drawCounts, lastTeamDrawers, 'time_up', drawsPerPlayer);
          turns++;
        }

        expect(turns).toBe((playerCount / 2) * drawsPerPlayer);
        for (const id of players) {
          expect(drawCounts[id]).toBe(drawsPerPlayer);
        }
      }
    }
  });
});
