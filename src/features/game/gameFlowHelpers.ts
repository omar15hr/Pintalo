import { roundCoord, roundSizeRatio } from '../../lib/canvas';
import { MIN_PLAYERS, NEAR_MISS_POINTS } from '../../lib/constants';
import { TEAM_IDS, canUseTeamMode, getTeamMemberIds } from '../../lib/teams';
import { toWordKey } from '../../lib/text';
import type { PlayAgainMode, PlayerScore, TeamResultEntry } from '../../screens/game/ResultsScreen';
import type { TeamIntroMember } from '../../screens/game/TeamIntroScreen';
import type {
  DrawCounts,
  DrawStroke,
  Player,
  ScoreBoard,
  TeamAssignments,
  TeamDrawers,
  TeamId,
  TeamScores,
  TurnWinner,
} from '../../types/room';
import type { PlayerMeta } from './types';

/**
 * Scoreboard after a turn: the winner's and drawer's points, plus the
 * near-miss prize (SPEC 09), which applies with or without a winner.
 */
export function applyTurnPoints(
  scores: ScoreBoard,
  winner: TurnWinner | undefined,
  drawerId: string,
  nearMissIds: readonly string[],
): ScoreBoard {
  const next: ScoreBoard = { ...scores };
  if (winner) {
    next[winner.playerId] = (next[winner.playerId] ?? 0) + winner.points;
    next[drawerId] = (next[drawerId] ?? 0) + winner.drawerPoints;
  }
  for (const id of nearMissIds) {
    next[id] = (next[id] ?? 0) + NEAR_MISS_POINTS;
  }
  return next;
}

/** Produces a rounded, detached stroke snapshot for `turn:sync` broadcasts. */
export function snapshotStrokes(strokes: readonly DrawStroke[]): DrawStroke[] {
  return strokes.map((s) => ({
    id: s.id,
    color: s.color,
    sizeRatio: roundSizeRatio(s.sizeRatio),
    points: s.points.map((p) => ({ x: roundCoord(p.x), y: roundCoord(p.y) })),
  }));
}

/**
 * Appends canonical (`toWordKey`) keys for newly played words.
 * Returns `null` when nothing new was added so callers can skip state updates.
 */
export function mergeUsedWords(
  currentList: readonly string[],
  incomingWords: readonly (string | null | undefined)[],
): string[] | null {
  let next: string[] | null = null;
  for (const raw of incomingWords) {
    if (!raw) continue;
    const key = toWordKey(raw);
    if (!key) continue;
    const list = next ?? currentList;
    if (list.includes(key)) continue;
    if (!next) next = [...currentList];
    next.push(key);
  }
  return next;
}

/**
 * Adopts late-joiner keys reported by a `game:state` broadcast targeted at another player
 * so every client stays aligned for UI previews and host takeovers.
 */
export function mergeExternalLateJoiners(
  currentDrawCounts: DrawCounts,
  currentScores: ScoreBoard,
  eventDrawCounts: DrawCounts,
  eventScores: ScoreBoard,
): { drawCounts: DrawCounts | null; scores: ScoreBoard | null } {
  let nextDrawCounts: DrawCounts | null = null;
  let nextScores: ScoreBoard | null = null;

  for (const [id, count] of Object.entries(eventDrawCounts)) {
    if (Object.prototype.hasOwnProperty.call(currentDrawCounts, id)) continue;
    if (!nextDrawCounts) nextDrawCounts = { ...currentDrawCounts };
    nextDrawCounts[id] = count;
    if (!Object.prototype.hasOwnProperty.call(currentScores, id)) {
      if (!nextScores) nextScores = { ...currentScores };
      nextScores[id] = eventScores[id] ?? 0;
    }
  }

  return { drawCounts: nextDrawCounts, scores: nextScores };
}

export function clampRejoinSeconds(
  raw: number | undefined,
  fallback: number,
  min: number,
  max: number,
): number {
  if (typeof raw !== 'number' || !Number.isFinite(raw)) return fallback;
  return Math.max(min, Math.min(max, Math.round(raw)));
}

export function findMissingTeamDrawerId(
  teamDrawers: TeamDrawers,
  presentIds: ReadonlySet<string>,
): string | null {
  if (!presentIds.has(teamDrawers.blue)) return teamDrawers.blue;
  if (!presentIds.has(teamDrawers.pink)) return teamDrawers.pink;
  return null;
}

export function computePlayAgainMode(
  isHost: boolean,
  isTeamMode: boolean,
  playerCount: number,
): PlayAgainMode {
  if (!isHost) return 'waiting';
  const canRestart = isTeamMode ? canUseTeamMode(playerCount) : playerCount >= MIN_PLAYERS;
  return canRestart ? 'restart' : 'lobby';
}

export function mergeKnownPlayers(
  current: ReadonlyMap<string, PlayerMeta>,
  players: readonly Player[],
): ReadonlyMap<string, PlayerMeta> {
  let next: Map<string, PlayerMeta> | null = null;
  for (const player of players) {
    const existing = (next ?? current).get(player.id);
    if (!existing) {
      if (!next) next = new Map(current);
      next.set(player.id, {
        nickname: player.nickname,
        colorIndex: next.size,
      });
    } else if (existing.nickname !== player.nickname) {
      if (!next) next = new Map(current);
      next.set(player.id, { ...existing, nickname: player.nickname });
    }
  }
  return next ?? current;
}

export function resolvePlayerMeta(
  playerId: string,
  players: readonly Player[],
  knownPlayers: ReadonlyMap<string, PlayerMeta>,
): PlayerMeta {
  const liveIdx = players.findIndex((p) => p.id === playerId);
  if (liveIdx !== -1) {
    const known = knownPlayers.get(playerId);
    return {
      nickname: players[liveIdx].nickname,
      colorIndex: known ? known.colorIndex : liveIdx,
    };
  }
  return knownPlayers.get(playerId) ?? { nickname: 'Jugador', colorIndex: 0 };
}

export function buildStandings(
  initialOrder: readonly string[],
  players: readonly Player[],
  scores: ScoreBoard,
  getPlayerMeta: (playerId: string) => PlayerMeta,
): PlayerScore[] {
  const connectedIds = new Set(players.map((p) => p.id));
  const ids = Array.from(
    new Set([...initialOrder, ...players.map((p) => p.id), ...Object.keys(scores)]),
  );
  return ids.map((id) => {
    const meta = getPlayerMeta(id);
    return {
      id,
      nickname: meta.nickname,
      score: scores[id] ?? 0,
      colorIndex: meta.colorIndex,
      isDisconnected: !connectedIds.has(id),
    };
  });
}

export function buildTeamIntroMembers(
  teamAssignments: TeamAssignments | null,
  initialOrder: readonly string[],
  teamDrawers: TeamDrawers | null,
  getPlayerMeta: (playerId: string) => PlayerMeta,
): { blue: TeamIntroMember[]; pink: TeamIntroMember[] } {
  if (!teamAssignments) return { blue: [], pink: [] };
  const buildList = (teamId: TeamId): TeamIntroMember[] =>
    getTeamMemberIds(teamAssignments, initialOrder, teamId).map((id) => {
      const meta = getPlayerMeta(id);
      return {
        id,
        nickname: meta.nickname,
        colorIndex: meta.colorIndex,
        isDrawer: teamDrawers?.[teamId] === id,
      };
    });
  return {
    blue: buildList('blue'),
    pink: buildList('pink'),
  };
}

export function buildTeamResults(
  teamAssignments: TeamAssignments | null,
  initialOrder: readonly string[],
  standings: readonly PlayerScore[],
  teamScores: TeamScores,
): TeamResultEntry[] | undefined {
  if (!teamAssignments) return undefined;
  const byId = new Map(standings.map((player) => [player.id, player]));
  return TEAM_IDS.map((teamId) => ({
    teamId,
    score: teamScores[teamId] ?? 0,
    members: getTeamMemberIds(teamAssignments, initialOrder, teamId)
      .map((id) => byId.get(id))
      .filter((player): player is PlayerScore => player !== undefined),
  }));
}

export function blurActiveEditableElement(): void {
  const active = document.activeElement;
  if (
    active instanceof HTMLElement &&
    (active.tagName === 'INPUT' ||
      active.tagName === 'TEXTAREA' ||
      active.isContentEditable)
  ) {
    active.blur();
  }
}
