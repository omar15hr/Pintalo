import type { RealtimeChannel, RealtimeClient } from '@supabase/realtime-js';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { PRESENCE_SYNC_TIMEOUT_MS } from '../../../lib/constants';
import {
  BROADCAST_EVENT,
  GAME_BROADCAST_EVENT,
  canStartRoomGame,
  parsePresenceState,
  resolveRejoinMode,
  sanitizeNickname,
  shouldRevertLobbyTeamMode,
  shuffleIds,
  subscribeAndWaitForSync,
  toPlayers,
} from '../roomChannel';

interface MockChannelHarness {
  client: Pick<RealtimeClient, 'channel' | 'removeChannel'>;
  channel: RealtimeChannel;
  channelArgs: Array<{ name: string; opts: unknown }>;
  removeChannel: ReturnType<typeof vi.fn>;
  emitPresenceSync: () => void;
  emitBroadcast: (event: string, payload: unknown) => void;
  emitStatus: (status: string) => void;
}

function createMockChannelHarness(
  presenceData: Record<string, unknown[]> = {
    p1: [{ id: 'p1', nickname: 'Sofía', joinedAt: 100, roomStatus: 'lobby' }],
  },
): MockChannelHarness {
  const listeners = new Map<string, (arg?: unknown) => void>();
  let subscribeCallback: ((status: string) => void) | null = null;
  const channelArgs: Array<{ name: string; opts: unknown }> = [];
  const removeChannel = vi.fn().mockResolvedValue('ok');

  const channel = {
    on: (type: string, filter: { event: string }, cb: (arg?: unknown) => void) => {
      listeners.set(`${type}:${filter.event}`, cb);
      return channel;
    },
    subscribe: (cb: (status: string) => void) => {
      subscribeCallback = cb;
      return channel;
    },
    presenceState: () => presenceData,
  } as unknown as RealtimeChannel;

  const client = {
    channel: (name: string, opts?: unknown) => {
      channelArgs.push({ name, opts });
      return channel;
    },
    removeChannel,
  } as unknown as Pick<RealtimeClient, 'channel' | 'removeChannel'>;

  return {
    client,
    channel,
    channelArgs,
    removeChannel,
    emitPresenceSync: () => listeners.get('presence:sync')?.(),
    emitBroadcast: (event: string, payload: unknown) =>
      listeners.get(`broadcast:${event}`)?.({ payload }),
    emitStatus: (status: string) => subscribeCallback?.(status),
  };
}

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

  it('enforces start rules and lobby auto-revert for team mode (allowing odd counts >= 4)', () => {
    expect(canStartRoomGame('classic', 1)).toBe(false);
    expect(canStartRoomGame('classic', 2)).toBe(true);
    expect(canStartRoomGame('classic', 3)).toBe(true);
    expect(canStartRoomGame('teams', 2)).toBe(false);
    expect(canStartRoomGame('teams', 3)).toBe(false);
    expect(canStartRoomGame('teams', 4)).toBe(true);
    expect(canStartRoomGame('teams', 5)).toBe(true);
    expect(canStartRoomGame('teams', 7)).toBe(true);

    expect(shouldRevertLobbyTeamMode('lobby', 'teams', 2)).toBe(true);
    expect(shouldRevertLobbyTeamMode('lobby', 'teams', 3)).toBe(true);
    expect(shouldRevertLobbyTeamMode('lobby', 'teams', 4)).toBe(false);
    expect(shouldRevertLobbyTeamMode('lobby', 'teams', 5)).toBe(false);
    expect(shouldRevertLobbyTeamMode('playing', 'teams', 3)).toBe(false);
  });

  it('distinguishes returning players from mid-game late joiners', () => {
    expect(resolveRejoinMode(['p1', 'p2'], 'p1')).toBe('rejoin');
    expect(resolveRejoinMode(['p1', 'p2'], 'p3')).toBe('join');
    expect(shuffleIds(['a', 'b', 'c']).sort()).toEqual(['a', 'b', 'c']);
    expect(toPlayers(parsePresenceState({}))).toEqual([]);
  });
});

describe('subscribeAndWaitForSync lifecycle', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('configures broadcast.self=true, resolves when sync follows SUBSCRIBED, and routes later events', async () => {
    const harness = createMockChannelHarness();
    const onSync = vi.fn();
    const onBroadcast = vi.fn();
    const onGameBroadcast = vi.fn();
    const onLaterStatus = vi.fn();

    const promise = subscribeAndWaitForSync(
      harness.client,
      'KPLM',
      'p2',
      onSync,
      onBroadcast,
      onGameBroadcast,
      onLaterStatus,
    );

    expect(harness.channelArgs).toEqual([
      {
        name: 'room:KPLM',
        opts: {
          config: {
            broadcast: { self: true },
            presence: { key: 'p2' },
          },
        },
      },
    ]);

    harness.emitStatus('SUBSCRIBED');
    harness.emitPresenceSync();

    const result = await promise;
    expect(result.channel).toBe(harness.channel);
    expect(result.initialEntries).toHaveLength(1);
    expect(result.initialEntries[0].id).toBe('p1');
    // Initial sync settles the promise instead of firing onSync
    expect(onSync).not.toHaveBeenCalled();

    // Subsequent syncs, valid broadcasts, and statuses are forwarded
    harness.emitPresenceSync();
    expect(onSync).toHaveBeenCalledTimes(1);
    expect(onSync).toHaveBeenCalledWith(harness.channel);

    harness.emitBroadcast(BROADCAST_EVENT, { type: 'room:settings', totalRounds: 2 });
    harness.emitBroadcast(BROADCAST_EVENT, 'malformed-payload');
    expect(onBroadcast).toHaveBeenCalledTimes(1);
    expect(onBroadcast).toHaveBeenCalledWith({ type: 'room:settings', totalRounds: 2 });

    harness.emitBroadcast(GAME_BROADCAST_EVENT, { type: 'draw:clear', turnIndex: 0, senderId: 'p1' });
    harness.emitBroadcast(GAME_BROADCAST_EVENT, null);
    expect(onGameBroadcast).toHaveBeenCalledTimes(1);

    harness.emitStatus('CHANNEL_ERROR');
    harness.emitStatus('CLOSED');
    expect(onLaterStatus).toHaveBeenNthCalledWith(1, harness.channel, 'CHANNEL_ERROR');
    expect(onLaterStatus).toHaveBeenNthCalledWith(2, harness.channel, 'CLOSED');
  });

  it('resolves immediately when presence:sync arrives before SUBSCRIBED', async () => {
    const harness = createMockChannelHarness();
    const onSync = vi.fn();

    const promise = subscribeAndWaitForSync(
      harness.client,
      'KPLM',
      'p2',
      onSync,
      vi.fn(),
      vi.fn(),
      vi.fn(),
    );

    harness.emitPresenceSync();
    harness.emitStatus('SUBSCRIBED');

    const result = await promise;
    expect(result.initialEntries).toHaveLength(1);
    expect(onSync).not.toHaveBeenCalled();
  });

  it('resolves via PRESENCE_SYNC_TIMEOUT_MS fallback if sync never arrives after SUBSCRIBED', async () => {
    vi.useFakeTimers();
    const harness = createMockChannelHarness({});

    const promise = subscribeAndWaitForSync(
      harness.client,
      'KPLM',
      'p2',
      vi.fn(),
      vi.fn(),
      vi.fn(),
      vi.fn(),
    );

    harness.emitStatus('SUBSCRIBED');
    vi.advanceTimersByTime(PRESENCE_SYNC_TIMEOUT_MS);

    const result = await promise;
    expect(result.initialEntries).toEqual([]);
  });

  it('rejects with CONNECTION_ERROR and calls removeChannel on pre-settlement errors', async () => {
    for (const errStatus of ['CHANNEL_ERROR', 'TIMED_OUT'] as const) {
      const harness = createMockChannelHarness();
      const promise = subscribeAndWaitForSync(
        harness.client,
        'KPLM',
        'p2',
        vi.fn(),
        vi.fn(),
        vi.fn(),
        vi.fn(),
      );

      harness.emitStatus(errStatus);
      await expect(promise).rejects.toBe('CONNECTION_ERROR');
      expect(harness.removeChannel).toHaveBeenCalledTimes(1);
      expect(harness.removeChannel).toHaveBeenCalledWith(harness.channel);
    }
  });
});
