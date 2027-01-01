import { DEFAULT_GAME_MODE, DRAWS_PER_PLAYER, MIN_TEAM_PLAYERS } from './constants';
import {
  doesTurnConsumeDraw,
  getPlayerDrawCount,
  normalizeDrawsPerPlayer,
} from './rounds';
import type {
  DrawCounts,
  GameMode,
  TeamAssignments,
  TeamDrawers,
  TeamId,
  TeamScores,
  TurnEndReason,
} from '../types/room';

export interface TeamVisualMeta {
  id: TeamId;
  name: string;
  shortName: string;
  bgClass: string;
  softBgClass: string;
}

export const TEAM_IDS: readonly TeamId[] = ['blue', 'pink'];

export const TEAM_META: Record<TeamId, TeamVisualMeta> = {
  blue: {
    id: 'blue',
    name: 'Equipo Azul',
    shortName: 'Azul',
    bgClass: 'bg-sky',
    softBgClass: 'bg-sky-soft',
  },
  pink: {
    id: 'pink',
    name: 'Equipo Rosa',
    shortName: 'Rosa',
    bgClass: 'bg-pink',
    softBgClass: 'bg-pink-soft',
  },
};

export interface NextTeamTurnSelection {
  teamDrawers: TeamDrawers;
  round: number;
}

export interface SelectNextTeamTurnParams {
  teams: TeamAssignments;
  turnOrder: readonly string[];
  activePlayerIds: readonly string[];
  drawCounts: DrawCounts;
  lastTeamDrawers: TeamDrawers | null;
  currentRound: number;
  seed: number;
  drawsPerPlayer?: number;
}

export function isGameMode(raw: unknown): raw is GameMode {
  return raw === 'classic' || raw === 'teams';
}

export function normalizeGameMode(raw?: unknown): GameMode {
  return isGameMode(raw) ? raw : DEFAULT_GAME_MODE;
}

export function isTeamId(raw: unknown): raw is TeamId {
  return raw === 'blue' || raw === 'pink';
}

export function canUseTeamMode(playerCount: number): boolean {
  return Number.isInteger(playerCount) && playerCount >= MIN_TEAM_PLAYERS;
}

export function getOpposingTeam(teamId: TeamId): TeamId {
  return teamId === 'blue' ? 'pink' : 'blue';
}

/**
 * Reparte aleatoriamente (Fisher-Yates) a los jugadores en dos equipos equilibrados
 * (`blue` y `pink`), con diferencia máxima de 1 integrante cuando el total es impar.
 */
export function assignRandomTeams(playerIds: readonly string[]): TeamAssignments {
  const unique = Array.from(new Set(playerIds));
  for (let i = unique.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [unique[i], unique[j]] = [unique[j], unique[i]];
  }

  const lowerHalf = Math.floor(unique.length / 2);
  const blueCount =
    unique.length % 2 === 1 && Math.random() < 0.5 ? lowerHalf + 1 : lowerHalf;
  const assignments: TeamAssignments = {};
  for (let i = 0; i < unique.length; i++) {
    assignments[unique[i]] = i < blueCount ? 'blue' : 'pink';
  }
  return assignments;
}

export function createInitialTeamScores(): TeamScores {
  return { blue: 0, pink: 0 };
}

export function getTeamMemberIds(
  teams: TeamAssignments,
  orderedPlayerIds: readonly string[],
  teamId: TeamId,
): string[] {
  const members: string[] = [];
  const seen = new Set<string>();
  for (const id of orderedPlayerIds) {
    if (seen.has(id)) continue;
    seen.add(id);
    if (teams[id] === teamId) {
      members.push(id);
    }
  }
  return members;
}

/**
 * Incrementa en `+1` el contador de dibujos de ambos dibujantes al cerrar un turno
 * válido (`word_guessed` o `time_up`); no consume dibujo de ninguno en `drawer_left`.
 */
export function applyTeamTurnDrawCounts(
  drawCounts: DrawCounts,
  teamDrawers: TeamDrawers,
  reason: TurnEndReason,
  _drawsPerPlayer: number = DRAWS_PER_PLAYER,
): DrawCounts {
  if (!doesTurnConsumeDraw(reason)) {
    return { ...drawCounts };
  }

  const next: DrawCounts = { ...drawCounts };
  const seen = new Set<string>();
  for (const teamId of TEAM_IDS) {
    const drawerId = teamDrawers[teamId];
    if (!drawerId || seen.has(drawerId)) continue;
    seen.add(drawerId);
    next[drawerId] = getPlayerDrawCount(next, drawerId) + 1;
  }
  return next;
}

/** Mulberry32 PRNG para orden determinista por ronda y equipo en todos los clientes. */
function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function getTeamRoundOrder(
  baseTeamOrder: readonly string[],
  drawNumber: number,
  seed: number,
  teamSalt: number,
): string[] {
  const copy = [...baseTeamOrder];
  if (drawNumber <= 1 || copy.length <= 1) return copy;

  const mixedSeed =
    ((seed >>> 0) ^ Math.imul(drawNumber, 0x9e3779b1) ^ Math.imul(teamSalt, 0x85ebca6b)) >>> 0;
  const random = mulberry32(mixedSeed);
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

function buildEffectiveActivePlayers(
  turnOrder: readonly string[],
  activePlayerIds: readonly string[],
): string[] {
  const activeSet = new Set(activePlayerIds);
  const ordered: string[] = [];
  const seen = new Set<string>();

  for (const id of turnOrder) {
    if (activeSet.has(id) && !seen.has(id)) {
      ordered.push(id);
      seen.add(id);
    }
  }
  for (const id of activePlayerIds) {
    if (!seen.has(id)) {
      ordered.push(id);
      seen.add(id);
    }
  }
  return ordered;
}

function selectDrawerForTeam(params: {
  teamActive: readonly string[];
  fullTeamOrder: readonly string[];
  drawCounts: DrawCounts;
  lastDrawerId: string | null;
  target: number;
  seed: number;
  teamSalt: number;
}): { drawerId: string; drawNumber: number } {
  const { teamActive, fullTeamOrder, drawCounts, lastDrawerId, target, seed, teamSalt } = params;
  const eligible = teamActive.filter((id) => getPlayerDrawCount(drawCounts, id) < target);

  let candidates: string[];
  if (eligible.length > 0) {
    const minDraws = Math.min(...eligible.map((id) => getPlayerDrawCount(drawCounts, id)));
    const lowestTier = eligible.filter((id) => getPlayerDrawCount(drawCounts, id) === minDraws);

    if (lowestTier.length > 1 && lastDrawerId !== null) {
      candidates = lowestTier.filter((id) => id !== lastDrawerId);
    } else if (lowestTier.length === 1 && lowestTier[0] === lastDrawerId) {
      const otherEligible = eligible.filter((id) => id !== lastDrawerId);
      if (otherEligible.length > 0) {
        const minOther = Math.min(...otherEligible.map((id) => getPlayerDrawCount(drawCounts, id)));
        candidates = otherEligible.filter((id) => getPlayerDrawCount(drawCounts, id) === minOther);
      } else {
        candidates = lowestTier;
      }
    } else {
      candidates = lowestTier;
    }
  } else {
    // Este equipo ya completó sus `target` dibujos pero el rival tiene más activos:
    // cicla entre integrantes con menos dibujos evitando repetir al dibujante anterior.
    const pool =
      lastDrawerId !== null && teamActive.length > 1
        ? teamActive.filter((id) => id !== lastDrawerId)
        : [...teamActive];
    const minDraws = Math.min(...pool.map((id) => getPlayerDrawCount(drawCounts, id)));
    candidates = pool.filter((id) => getPlayerDrawCount(drawCounts, id) === minDraws);
  }

  const candidateSet = new Set(candidates);
  const candidateDrawCount = getPlayerDrawCount(drawCounts, candidates[0]);
  const rawDrawNumber = candidateDrawCount + 1;
  const roundOrder = getTeamRoundOrder(fullTeamOrder, rawDrawNumber, seed, teamSalt);
  const drawerId = roundOrder.find((id) => candidateSet.has(id)) ?? candidates[0];

  return {
    drawerId,
    drawNumber: Math.min(target, rawDrawNumber),
  };
}

/**
 * Selecciona en paralelo un dibujante para `blue` y otro para `pink`:
 * - Devuelve `null` si algún equipo quedó con menos de 2 jugadores conectados.
 * - Devuelve `null` si todos los jugadores conectados de ambos equipos completaron `drawsPerPlayer`.
 * - Evita repetir dibujante consecutivo en cada equipo siempre que haya otra persona elegible.
 * - Si un equipo tiene menos integrantes activos (por cantidad impar o desconexión), cicla
 *   a sus integrantes con menos dibujos hasta que el equipo más grande complete sus `drawsPerPlayer` dibujos.
 */
export function selectNextTeamTurn({
  teams,
  turnOrder,
  activePlayerIds,
  drawCounts,
  lastTeamDrawers,
  currentRound,
  seed,
  drawsPerPlayer = DRAWS_PER_PLAYER,
}: SelectNextTeamTurnParams): NextTeamTurnSelection | null {
  const target = normalizeDrawsPerPlayer(drawsPerPlayer);
  const effectiveActive = buildEffectiveActivePlayers(turnOrder, activePlayerIds);
  const blueActive = effectiveActive.filter((id) => teams[id] === 'blue');
  const pinkActive = effectiveActive.filter((id) => teams[id] === 'pink');

  if (blueActive.length < 2 || pinkActive.length < 2) {
    return null;
  }

  const hasRemaining =
    blueActive.some((id) => getPlayerDrawCount(drawCounts, id) < target) ||
    pinkActive.some((id) => getPlayerDrawCount(drawCounts, id) < target);
  if (!hasRemaining) {
    return null;
  }

  const fullRoster = Array.from(new Set([...turnOrder, ...effectiveActive]));
  const fullBlueOrder = fullRoster.filter((id) => teams[id] === 'blue');
  const fullPinkOrder = fullRoster.filter((id) => teams[id] === 'pink');

  const blueSelection = selectDrawerForTeam({
    teamActive: blueActive,
    fullTeamOrder: fullBlueOrder,
    drawCounts,
    lastDrawerId: lastTeamDrawers?.blue ?? null,
    target,
    seed,
    teamSalt: 1,
  });

  const pinkSelection = selectDrawerForTeam({
    teamActive: pinkActive,
    fullTeamOrder: fullPinkOrder,
    drawCounts,
    lastDrawerId: lastTeamDrawers?.pink ?? null,
    target,
    seed,
    teamSalt: 2,
  });

  const round = Math.min(
    target,
    Math.max(1, currentRound, Math.min(blueSelection.drawNumber, pinkSelection.drawNumber)),
  );

  return {
    teamDrawers: {
      blue: blueSelection.drawerId,
      pink: pinkSelection.drawerId,
    },
    round,
  };
}
