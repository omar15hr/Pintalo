import { roundCoord, roundSizeRatio } from '../../lib/canvas';
import { DEFAULT_TURN_DURATION, MIN_PLAYERS, NEAR_MISS_POINTS } from '../../lib/constants';
import {
  computeElapsedSeconds,
  computeGuesserPoints,
  computeTurnScores,
} from '../../lib/scoring';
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
import type { GamePhase, PlayerMeta } from './types';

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

export function buildTurnWinnerFromGuess(params: {
  isTeamMode: boolean;
  teamAssignments: TeamAssignments | null;
  teamDrawers: TeamDrawers | null;
  drawerId: string;
  drawingSecondsLeft: number;
  playerId: string;
  playerName: string;
  eventTeamId?: TeamId;
}): TurnWinner | null {
  const {
    isTeamMode,
    teamAssignments,
    teamDrawers,
    drawerId,
    drawingSecondsLeft,
    playerId,
    playerName,
    eventTeamId,
  } = params;

  if (isTeamMode) {
    if (teamDrawers && (playerId === teamDrawers.blue || playerId === teamDrawers.pink)) {
      return null;
    }
    const winnerTeam = teamAssignments?.[playerId] ?? eventTeamId;
    if (!winnerTeam) return null;
    const points = computeGuesserPoints(drawingSecondsLeft, DEFAULT_TURN_DURATION);
    const elapsedSeconds = computeElapsedSeconds(drawingSecondsLeft, DEFAULT_TURN_DURATION);
    return {
      playerId,
      playerName,
      points,
      drawerPoints: 0,
      elapsedSeconds,
      teamId: winnerTeam,
    };
  }

  if (playerId === drawerId) return null;
  const { guesserPoints, drawerPoints, elapsedSeconds } = computeTurnScores(
    drawingSecondsLeft,
    DEFAULT_TURN_DURATION,
  );
  return {
    playerId,
    playerName,
    points: guesserPoints,
    drawerPoints,
    elapsedSeconds,
  };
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

export interface TurnPlayerLossCheckParams {
  isTeamMode: boolean;
  phase: GamePhase;
  presentIds: ReadonlySet<string>;
  drawerId: string;
  teamDrawers: TeamDrawers | null;
  teamAssignments: TeamAssignments | null;
}

/**
 * Determina si el turno activo debe finalizar con `drawer_left` porque salió el dibujante
 * o porque ya no queda ningún adivinador activo (sala con < 2 jugadores en individual,
 * o algún equipo con < 2 integrantes conectados en modo equipos).
 */
export function shouldAbortTurnForPlayerLoss({
  isTeamMode,
  phase,
  presentIds,
  drawerId,
  teamDrawers,
  teamAssignments,
}: TurnPlayerLossCheckParams): boolean {
  if (isTeamMode) {
    if ((phase !== 'drawing' && phase !== 'team-intro') || !teamDrawers) return false;
    if (!presentIds.has(teamDrawers.blue) || !presentIds.has(teamDrawers.pink)) {
      return true;
    }
    if (!teamAssignments) return false;
    let bluePresent = 0;
    let pinkPresent = 0;
    for (const id of presentIds) {
      const team = teamAssignments[id];
      if (team === 'blue') bluePresent++;
      else if (team === 'pink') pinkPresent++;
    }
    return bluePresent < 2 || pinkPresent < 2;
  }

  if (phase !== 'choosing' && phase !== 'drawing') return false;
  if (!presentIds.has(drawerId)) return true;
  return presentIds.size < MIN_PLAYERS;
}

export function findMissingTurnPlayerId(params: {
  isTeamMode: boolean;
  drawerId: string;
  teamDrawers: TeamDrawers | null;
  teamAssignments: TeamAssignments | null;
  knownPlayerIds: readonly string[];
  presentIds: ReadonlySet<string>;
}): string | null {
  const { isTeamMode, drawerId, teamDrawers, teamAssignments, knownPlayerIds, presentIds } = params;
  if (isTeamMode) {
    if (teamDrawers) {
      const missingDrawer = findMissingTeamDrawerId(teamDrawers, presentIds);
      if (missingDrawer) return missingDrawer;
    }
    if (teamAssignments) {
      for (const id of Object.keys(teamAssignments)) {
        if (!presentIds.has(id)) return id;
      }
    }
    return null;
  }
  if (!presentIds.has(drawerId)) return drawerId;
  for (const id of knownPlayerIds) {
    if (!presentIds.has(id)) return id;
  }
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
