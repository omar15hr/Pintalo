import { describe, expect, it } from 'vitest';
import {
  canStartRoomGame,
  parsePresenceState,
  resolveRejoinMode,
  sanitizeNickname,
  shouldRevertLobbyTeamMode,
} from '../roomChannel';

describe('roomChannel helpers', () => {
  it('parses Presence payloads sorted by joinedAt ascending then id, sanitizing settings', () => {
    const entries = parsePresenceState({
      a: [{ id: 'p2', nickname: 'Martina', joinedAt: 20, roomStatus: 'lobby', totalRounds: 2 }],
      b: [
        { id: 'p3', nickname: 'Diego', joinedAt: 10, roomStatus: 'playing', gameMode: 'teams' },
        { id: 'p1', nickname: 'Sofía', joinedAt: 10, roomStatus: 'lobby', totalRounds: 99 as never },
      ],
      bad: [{ id: 123 as never, nickname: 'Broken' }],
    });

    expect(entries.map((e) => e.id)).toEqual(['p1', 'p3', 'p2']);
    expect(entries[0].totalRounds).toBeUndefined();
    expect(entries[1].roomStatus).toBe('playing');
    expect(entries[1].gameMode).toBe('teams');
    expect(entries[2].totalRounds).toBe(2);
  });

  it('sanitizes nicknames to max length and trimmed', () => {
    expect(sanitizeNickname('   Sofía   ')).toBe('Sofía');
    expect(sanitizeNickname('a'.repeat(40))).toHaveLength(20);
  });

  it('enforces start rules and lobby auto-revert for team mode', () => {
    expect(canStartRoomGame('classic', 2)).toBe(false);
    expect(canStartRoomGame('classic', 3)).toBe(true);
    expect(canStartRoomGame('teams', 3)).toBe(false);
    expect(canStartRoomGame('teams', 4)).toBe(true);
    expect(canStartRoomGame('teams', 5)).toBe(false);

    expect(shouldRevertLobbyTeamMode('lobby', 'teams', 3)).toBe(true);
    expect(shouldRevertLobbyTeamMode('lobby', 'teams', 4)).toBe(false);
    expect(shouldRevertLobbyTeamMode('playing', 'teams', 3)).toBe(false);
  });

  it('distinguishes returning players from mid-game late joiners', () => {
    expect(resolveRejoinMode(['p1', 'p2'], 'p1')).toBe('rejoin');
    expect(resolveRejoinMode(['p1', 'p2'], 'p3')).toBe('join');
  });
});
