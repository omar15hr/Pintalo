import { DEFAULT_TOTAL_ROUNDS, DRAWS_PER_PLAYER } from './constants';
import type { DrawCounts, TotalRounds, TurnEndReason } from '../types/room';

export interface NextTurnSelection {
  drawerId: string;
  /** Monotonic round number displayed to the group (1..drawsPerPlayer). */
  round: number;
  /** Which draw this is for the chosen drawer (1..drawsPerPlayer). */
  drawerDrawNumber: number;
}

export interface SelectNextTurnParams {
  /** Base player order from `game:start` (unique player IDs). */
  turnOrder: readonly string[];
  /** Currently connected player IDs from Presence. */
  activePlayerIds: readonly string[];
  /** Completed draw turns per player. */
  drawCounts: DrawCounts;
  /** Drawer of the turn that just ended (avoided for back-to-back turns when possible). */
  lastDrawerId: string | null;
  /** Current monotonic round number (1..drawsPerPlayer). */
  currentRound: number;
  /** Seed for deterministic per-round ordering across all clients (`gameStartConfig.startedAt`). */
  seed: number;
  /** Target number of draws per player before the game ends (defaults to 3). */
  drawsPerPlayer?: number;
}

/** Type guard for configurable lobby round counts (`1 | 2 | 3`). */
export function isTotalRounds(raw: unknown): raw is TotalRounds {
  return raw === 1 || raw === 2 || raw === 3;
}

/** Ensures a lobby round setting is always a valid `TotalRounds` (default: 3). */
export function normalizeTotalRounds(raw?: unknown): TotalRounds {
  return isTotalRounds(raw) ? raw : DEFAULT_TOTAL_ROUNDS;
}

/** Ensures target draws per player is always a valid positive integer (default: 3). */
export function normalizeDrawsPerPlayer(raw?: number): number {
  if (typeof raw === 'number' && Number.isInteger(raw) && raw >= 1) {
    return raw;
  }
  return DRAWS_PER_PLAYER;
}

/** Deduplicates `turnOrder` while preserving order, falling back to current player IDs. */
export function normalizeTurnOrder(
  turnOrder: readonly string[] | undefined,
  fallbackPlayerIds: readonly string[],
): string[] {
  const source = turnOrder && turnOrder.length > 0 ? turnOrder : fallbackPlayerIds;
  return Array.from(new Set(source));
}

/** Initializes the per-player draw counter to 0 for everyone in the match. */
export function createInitialDrawCounts(playerIds: readonly string[]): DrawCounts {
  const counts: DrawCounts = {};
  for (const id of playerIds) {
    counts[id] = 0;
  }
  return counts;
}

/** Returns a player's completed draw count (clamped to >= 0). */
export function getPlayerDrawCount(drawCounts: DrawCounts, playerId: string): number {
  const value = drawCounts[playerId];
  return typeof value === 'number' && Number.isFinite(value) && value > 0 ? Math.floor(value) : 0;
}

/**
 * Calcula los dibujos ya completados con los que arranca un jugador que entra a
 * mitad de partida: moda de los jugadores conectados ya registrados en `drawCounts`.
 * En empate elige el mayor; respeta `drawsPerPlayer` sin topar por debajo.
 */
export function computeLateJoinDrawCount(
  drawCounts: DrawCounts,
  activePlayerIds: readonly string[],
  excludePlayerId?: string,
  drawsPerPlayer?: number,
): number {
  const target = normalizeDrawsPerPlayer(drawsPerPlayer);
  const frequencies = new Map<number, number>();
  const seen = new Set<string>();

  for (const id of activePlayerIds) {
    if (id === excludePlayerId || seen.has(id)) continue;
    seen.add(id);
    if (!Object.prototype.hasOwnProperty.call(drawCounts, id)) continue;
    const raw = drawCounts[id];
    if (typeof raw !== 'number' || !Number.isFinite(raw)) continue;

    const count = Math.min(target, getPlayerDrawCount(drawCounts, id));
    frequencies.set(count, (frequencies.get(count) ?? 0) + 1);
  }

  if (frequencies.size === 0) return 0;

  let bestCount = 0;
  let bestFrequency = 0;
  for (const [count, frequency] of frequencies.entries()) {
    if (frequency > bestFrequency || (frequency === bestFrequency && count > bestCount)) {
      bestCount = count;
      bestFrequency = frequency;
    }
  }
  return bestCount;
}

/**
 * Whether ending a turn with `reason` consumes one of the drawer's configured draws:
 * - `word_guessed` / `time_up`: the player drew their turn -> counts.
 * - `word_timeout`: the player was connected and let the word timer expire -> counts
 *   (prevents an AFK connected player from soft-locking the game).
 * - `drawer_left`: the player disconnected mid-turn -> does NOT count, so if they
 *   reconnect they still get all their draws, and if they leave permanently they don't block.
 */
export function doesTurnConsumeDraw(reason: TurnEndReason): boolean {
  return reason !== 'drawer_left';
}

/** Returns the updated `DrawCounts` after a turn finishes. */
export function applyTurnDrawCount(
  drawCounts: DrawCounts,
  drawerId: string,
  reason: TurnEndReason,
  drawsPerPlayer: number = DRAWS_PER_PLAYER,
): DrawCounts {
  if (!doesTurnConsumeDraw(reason)) {
    return { ...drawCounts };
  }
  const target = normalizeDrawsPerPlayer(drawsPerPlayer);
  const current = getPlayerDrawCount(drawCounts, drawerId);
  return {
    ...drawCounts,
    [drawerId]: Math.min(target, current + 1),
  };
}

/**
 * Simulates the current turn completing so UI screens (`WaitingForWordScreen`) can
 * preview who will draw next before `turn:end` arrives.
 */
export function projectDrawCountsAfterCurrentTurn(
  drawCounts: DrawCounts,
  drawerId: string,
  drawsPerPlayer: number = DRAWS_PER_PLAYER,
): DrawCounts {
  return applyTurnDrawCount(drawCounts, drawerId, 'time_up', drawsPerPlayer);
}

/** Mulberry32 PRNG for deterministic per-round ordering across all clients. */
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

/**
 * Produces a deterministic player order for a given round number.
 * Round 1 keeps `baseOrder` (already freshly shuffled on `game:start`);
 * later rounds shuffle deterministically so turn order varies across rounds.
 */
function getRoundOrder(
  baseOrder: readonly string[],
  roundNumber: number,
  seed: number,
): string[] {
  const copy = [...baseOrder];
  if (roundNumber <= 1 || copy.length <= 1) return copy;

  const mixedSeed = ((seed >>> 0) ^ Math.imul(roundNumber, 0x9e3779b1)) >>> 0;
  const random = mulberry32(mixedSeed);
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

/** Builds the effective roster: `turnOrder` plus any active player who slipped in at start. */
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

/**
 * Selects the next drawer so that:
 * 1. Every active player draws exactly `drawsPerPlayer` times.
 * 2. Players with fewer completed draws go first (round-balanced).
 * 3. Nobody draws twice in a row as long as another eligible player exists.
 * 4. When every active player has drawn `drawsPerPlayer` times (or fewer than 2
 *    active players remain), returns `null` to finish the game.
 */
export function selectNextTurn({
  turnOrder,
  activePlayerIds,
  drawCounts,
  lastDrawerId,
  currentRound,
  seed,
  drawsPerPlayer = DRAWS_PER_PLAYER,
}: SelectNextTurnParams): NextTurnSelection | null {
  const target = normalizeDrawsPerPlayer(drawsPerPlayer);
  const activeRoster = buildEffectiveActivePlayers(turnOrder, activePlayerIds);

  // Need at least 2 players (1 drawer + 1 guesser) to continue a game.
  if (activeRoster.length < 2) {
    return null;
  }

  const eligible = activeRoster.filter((id) => getPlayerDrawCount(drawCounts, id) < target);
  if (eligible.length === 0) {
    return null;
  }

  const minDraws = Math.min(...eligible.map((id) => getPlayerDrawCount(drawCounts, id)));
  const lowestTier = eligible.filter((id) => getPlayerDrawCount(drawCounts, id) === minDraws);

  let candidates: string[];
  if (lowestTier.length > 1 && lastDrawerId !== null) {
    candidates = lowestTier.filter((id) => id !== lastDrawerId);
  } else if (lowestTier.length === 1 && lowestTier[0] === lastDrawerId) {
    // Avoid back-to-back draws if another player still has draws remaining.
    const otherEligible = eligible.filter((id) => id !== lastDrawerId);
    if (otherEligible.length > 0) {
      const minOtherDraws = Math.min(
        ...otherEligible.map((id) => getPlayerDrawCount(drawCounts, id)),
      );
      candidates = otherEligible.filter(
        (id) => getPlayerDrawCount(drawCounts, id) === minOtherDraws,
      );
    } else {
      candidates = lowestTier;
    }
  } else {
    candidates = lowestTier;
  }

  const candidateSet = new Set(candidates);
  const candidateDrawCount = getPlayerDrawCount(drawCounts, candidates[0]);
  const drawerDrawNumber = Math.min(target, candidateDrawCount + 1);

  const fullRoster = Array.from(new Set([...turnOrder, ...activeRoster]));
  const roundOrder = getRoundOrder(fullRoster, drawerDrawNumber, seed);
  const drawerId = roundOrder.find((id) => candidateSet.has(id)) ?? candidates[0];

  const round = Math.min(target, Math.max(1, currentRound, drawerDrawNumber));

  return {
    drawerId,
    round,
    drawerDrawNumber,
  };
}
