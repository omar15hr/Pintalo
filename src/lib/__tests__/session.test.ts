import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { SESSION_STORAGE_KEY } from '../constants';
import {
  answerTabProbes,
  clearSession,
  isPlayerIdUsedByAnotherTab,
  loadSession,
  saveSession,
} from '../session';

describe('session persistence & cross-tab BroadcastChannel probing', () => {
  const store = new Map<string, string>();
  const originalSessionStorage = globalThis.sessionStorage;
  const originalBroadcastChannel = globalThis.BroadcastChannel;

  beforeEach(() => {
    store.clear();
    Object.defineProperty(globalThis, 'sessionStorage', {
      configurable: true,
      value: {
        getItem: (key: string) => store.get(key) ?? null,
        setItem: (key: string, value: string) => {
          store.set(key, value);
        },
        removeItem: (key: string) => {
          store.delete(key);
        },
      },
    });
  });

  afterEach(() => {
    Object.defineProperty(globalThis, 'sessionStorage', {
      configurable: true,
      value: originalSessionStorage,
    });
    Object.defineProperty(globalThis, 'BroadcastChannel', {
      configurable: true,
      value: originalBroadcastChannel,
    });
  });

  it('saves, loads, and clears valid sessions cleanly', () => {
    expect(loadSession()).toBeNull();
    saveSession({ code: 'KPLM', playerId: 'p1', nickname: 'Sofía' });
    expect(loadSession()).toEqual({ code: 'KPLM', playerId: 'p1', nickname: 'Sofía' });

    clearSession();
    expect(loadSession()).toBeNull();
  });

  it('returns null on malformed JSON or wrong payload shapes and ignores storage errors', () => {
    store.set(SESSION_STORAGE_KEY, '{broken-json');
    expect(loadSession()).toBeNull();

    store.set(SESSION_STORAGE_KEY, JSON.stringify({ code: 123, playerId: 'p1', nickname: 'Ana' }));
    expect(loadSession()).toBeNull();

    store.set(SESSION_STORAGE_KEY, JSON.stringify({ code: 'KPLM' }));
    expect(loadSession()).toBeNull();

    Object.defineProperty(globalThis, 'sessionStorage', {
      configurable: true,
      value: {
        getItem: () => {
          throw new Error('SecurityError');
        },
        setItem: () => {
          throw new Error('QuotaExceededError');
        },
        removeItem: () => {
          throw new Error('SecurityError');
        },
      },
    });

    expect(() => saveSession({ code: 'KPLM', playerId: 'p1', nickname: 'Ana' })).not.toThrow();
    expect(loadSession()).toBeNull();
    expect(() => clearSession()).not.toThrow();
  });

  it('detects duplicate active tabs via BroadcastChannel and closes every channel', async () => {
    const channels: MockBroadcastChannel[] = [];

    class MockBroadcastChannel {
      name: string;
      closed = false;
      onmessage: ((event: MessageEvent) => void) | null = null;

      constructor(name: string) {
        this.name = name;
        channels.push(this);
      }

      postMessage(data: unknown): void {
        for (const peer of channels) {
          if (peer !== this && !peer.closed && peer.name === this.name) {
            peer.onmessage?.({ data } as MessageEvent);
          }
        }
      }

      close(): void {
        this.closed = true;
      }
    }

    Object.defineProperty(globalThis, 'BroadcastChannel', {
      configurable: true,
      value: MockBroadcastChannel,
    });

    let active = true;
    const stop = answerTabProbes(
      () => 'p-123',
      () => active,
    );

    expect(await isPlayerIdUsedByAnotherTab('p-123', 40)).toBe(true);
    expect(await isPlayerIdUsedByAnotherTab('p-other', 25)).toBe(false);

    active = false;
    expect(await isPlayerIdUsedByAnotherTab('p-123', 25)).toBe(false);

    stop();
    expect(channels.length).toBeGreaterThan(0);
    expect(channels.every((ch) => ch.closed)).toBe(true);
  });

  it('fails gracefully when BroadcastChannel is missing or throws SecurityError', async () => {
    Object.defineProperty(globalThis, 'BroadcastChannel', {
      configurable: true,
      value: undefined,
    });

    const noopStop = answerTabProbes(
      () => 'p-1',
      () => true,
    );
    expect(() => noopStop()).not.toThrow();
    expect(await isPlayerIdUsedByAnotherTab('p-1', 20)).toBe(false);

    class ThrowingBroadcastChannel {
      constructor() {
        throw new Error('SecurityError');
      }
    }
    Object.defineProperty(globalThis, 'BroadcastChannel', {
      configurable: true,
      value: ThrowingBroadcastChannel,
    });

    const throwingStop = answerTabProbes(
      () => 'p-1',
      () => true,
    );
    expect(() => throwingStop()).not.toThrow();
    expect(await isPlayerIdUsedByAnotherTab('p-1', 20)).toBe(false);

    class PostThrowsChannel {
      onmessage: ((event: MessageEvent) => void) | null = null;
      postMessage(): void {
        throw new Error('InvalidStateError');
      }
      close(): void {
        throw new Error('InvalidStateError');
      }
    }
    Object.defineProperty(globalThis, 'BroadcastChannel', {
      configurable: true,
      value: PostThrowsChannel,
    });

    const closeThrowsStop = answerTabProbes(
      () => 'p-1',
      () => true,
    );
    expect(() => closeThrowsStop()).not.toThrow();
    expect(await isPlayerIdUsedByAnotherTab('p-1', 20)).toBe(false);
  });
});
