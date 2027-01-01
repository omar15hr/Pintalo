import type { RealtimeChannel, RealtimeClient } from '@supabase/realtime-js';
import {
  DEFAULT_GAME_MODE,
  DEFAULT_TOTAL_ROUNDS,
  MIN_PLAYERS,
  NICKNAME_MAX_LENGTH,
  PRESENCE_SYNC_TIMEOUT_MS,
} from '../../lib/constants';
import { isTotalRounds } from '../../lib/rounds';
import { isSupabaseConfigured } from '../../lib/supabase';
import { canUseTeamMode, isGameMode } from '../../lib/teams';
import type {
  GameBroadcastEvent,
  GameMode,
  Player,
  PresencePayload,
  RejoinMode,
  RoomBroadcastEvent,
  RoomErrorCode,
  RoomState,
  RoomStatus,
} from '../../types/room';

export const BROADCAST_EVENT = 'room_event';
export const GAME_BROADCAST_EVENT = 'game_event';
/** How long to wait for another tab to claim our id (duplicated tab check). */
export const TAB_PROBE_TIMEOUT_MS = 300;
/** Re-send `room:rejoin_request` this often until the host answers or REJOIN_TIMEOUT_MS. */
export const REJOIN_REQUEST_RETRY_MS = 1000;

export type ChannelStatus = 'SUBSCRIBED' | 'CHANNEL_ERROR' | 'TIMED_OUT' | 'CLOSED';

export interface SubscribeResult {
  channel: RealtimeChannel;
  initialEntries: PresencePayload[];
}

export function shuffleIds(ids: readonly string[]): string[] {
  const copy = [...ids];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

/** Pure parser for raw Supabase Presence payloads, sorted deterministically by joinedAt then id. */
export function parsePresenceState(
  rawState: Record<string, readonly Partial<PresencePayload>[]>,
): PresencePayload[] {
  const byId = new Map<string, PresencePayload>();

  for (const presences of Object.values(rawState)) {
    for (const entry of presences) {
      if (entry && typeof entry.id === 'string' && typeof entry.nickname === 'string') {
        byId.set(entry.id, {
          id: entry.id,
          nickname: entry.nickname,
          joinedAt: typeof entry.joinedAt === 'number' ? entry.joinedAt : Date.now(),
          roomStatus: entry.roomStatus === 'playing' ? 'playing' : 'lobby',
          totalRounds: isTotalRounds(entry.totalRounds) ? entry.totalRounds : undefined,
          gameMode: isGameMode(entry.gameMode) ? entry.gameMode : undefined,
        });
      }
    }
  }

  return Array.from(byId.values()).sort((a, b) =>
    a.joinedAt !== b.joinedAt ? a.joinedAt - b.joinedAt : a.id.localeCompare(b.id),
  );
}

export function extractPresenceEntries(channel: RealtimeChannel): PresencePayload[] {
  return parsePresenceState(channel.presenceState<PresencePayload>());
}

export function toPlayers(entries: readonly PresencePayload[]): Player[] {
  return entries.map(({ id, nickname, joinedAt }) => ({ id, nickname, joinedAt }));
}

export function sanitizeNickname(raw: string): string {
  return raw.trim().slice(0, NICKNAME_MAX_LENGTH);
}

export function shouldRevertLobbyTeamMode(
  status: RoomStatus,
  gameMode: GameMode,
  playerCount: number,
): boolean {
  return status === 'lobby' && gameMode === 'teams' && !canUseTeamMode(playerCount);
}

export function canStartRoomGame(gameMode: GameMode, playerCount: number): boolean {
  return gameMode === 'teams' ? canUseTeamMode(playerCount) : playerCount >= MIN_PLAYERS;
}

export function resolveRejoinMode(
  turnOrder: readonly string[],
  playerId: string,
): RejoinMode {
  return turnOrder.includes(playerId) ? 'rejoin' : 'join';
}

export function initialRoomState(playerId: string): RoomState {
  return {
    code: null,
    status: 'lobby',
    totalRounds: DEFAULT_TOTAL_ROUNDS,
    gameMode: DEFAULT_GAME_MODE,
    players: [],
    currentPlayerId: playerId,
    hostId: null,
    isConnected: false,
    isJoining: false,
    error: isSupabaseConfigured ? null : 'MISSING_ENV',
    gameStartConfig: null,
    isRejoining: false,
    resyncNonce: 0,
    isAutoRejoining: false,
    rejoinMode: 'rejoin',
    isConnectionLost: false,
  };
}

export function subscribeAndWaitForSync(
  client: Pick<RealtimeClient, 'channel' | 'removeChannel'>,
  code: string,
  playerId: string,
  onSync: (channel: RealtimeChannel) => void,
  onBroadcast: (event: RoomBroadcastEvent) => void,
  onGameBroadcast: (event: GameBroadcastEvent) => void,
  /** Status changes after the first subscription (automatic rejoin, errors, close). */
  onLaterStatus: (channel: RealtimeChannel, status: ChannelStatus) => void,
): Promise<SubscribeResult> {
  return new Promise((resolve, reject) => {
    let settled = false;
    let isSubscribed = false;
    let syncReceived = false;
    let timeoutId: ReturnType<typeof setTimeout> | null = null;

    const channel = client.channel(`room:${code}`, {
      config: {
        broadcast: { self: true },
        presence: { key: playerId },
      },
    });

    const finishSuccess = () => {
      if (settled) return;
      settled = true;
      if (timeoutId) clearTimeout(timeoutId);
      resolve({
        channel,
        initialEntries: extractPresenceEntries(channel),
      });
    };

    const finishError = (codeError: RoomErrorCode) => {
      if (settled) return;
      settled = true;
      if (timeoutId) clearTimeout(timeoutId);
      void client.removeChannel(channel);
      reject(codeError);
    };

    channel.on('presence', { event: 'sync' }, () => {
      syncReceived = true;
      if (!settled && isSubscribed) {
        finishSuccess();
      } else if (settled) {
        onSync(channel);
      }
    });

    channel.on('broadcast', { event: BROADCAST_EVENT }, ({ payload }) => {
      if (payload && typeof payload === 'object' && 'type' in payload) {
        onBroadcast(payload as RoomBroadcastEvent);
      }
    });

    channel.on('broadcast', { event: GAME_BROADCAST_EVENT }, ({ payload }) => {
      if (payload && typeof payload === 'object' && 'type' in payload) {
        onGameBroadcast(payload as GameBroadcastEvent);
      }
    });

    channel.subscribe((status) => {
      if (settled) {
        // supabase-js rejoins the channel on its own after a socket drop and calls
        // this callback again, but it does not re-send our Presence `track`.
        onLaterStatus(channel, status as ChannelStatus);
        return;
      }
      if (status === 'SUBSCRIBED') {
        isSubscribed = true;
        if (syncReceived) {
          finishSuccess();
          return;
        }
        timeoutId = setTimeout(() => {
          finishSuccess();
        }, PRESENCE_SYNC_TIMEOUT_MS);
      } else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
        finishError('CONNECTION_ERROR');
      }
    });
  });
}
