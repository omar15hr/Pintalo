import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { SoundEffect } from '../sound';

interface TrackedNode {
  kind: 'oscillator' | 'gain' | 'bufferSource';
  disconnected: boolean;
}

interface MockAudioEnv {
  instances: MockAudioContextInstance[];
  createdNodes: TrackedNode[];
  storage: Map<string, string>;
}

interface MockAudioContextInstance {
  state: AudioContextState;
  currentTime: number;
  resume: ReturnType<typeof vi.fn>;
}

function createMockAudioEnv(): {
  AudioContextCtor: new () => MockAudioContextInstance;
  env: MockAudioEnv;
} {
  const env: MockAudioEnv = {
    instances: [],
    createdNodes: [],
    storage: new Map<string, string>(),
  };

  const makeParam = (initial = 1) => ({
    value: initial,
    setValueAtTime: vi.fn(),
    linearRampToValueAtTime: vi.fn(),
    exponentialRampToValueAtTime: vi.fn(),
    cancelScheduledValues: vi.fn(),
  });

  class MockAudioContext implements MockAudioContextInstance {
    state: AudioContextState = 'suspended';
    currentTime = 1.0;
    sampleRate = 44100;
    destination = {};

    resume = vi.fn(async () => {
      this.state = 'running';
    });

    constructor() {
      env.instances.push(this);
    }

    createOscillator() {
      const tracked: TrackedNode = { kind: 'oscillator', disconnected: false };
      env.createdNodes.push(tracked);
      const node = {
        type: 'sine' as OscillatorType,
        frequency: makeParam(440),
        onended: null as (() => void) | null,
        connect: vi.fn(),
        disconnect: vi.fn(() => {
          tracked.disconnected = true;
        }),
        start: vi.fn(),
        stop: vi.fn(() => {
          node.onended?.();
        }),
      };
      return node;
    }

    createGain() {
      const tracked: TrackedNode = { kind: 'gain', disconnected: false };
      env.createdNodes.push(tracked);
      return {
        gain: makeParam(1),
        connect: vi.fn(),
        disconnect: vi.fn(() => {
          tracked.disconnected = true;
        }),
      };
    }

    createBiquadFilter() {
      return {
        type: 'lowpass' as BiquadFilterType,
        frequency: makeParam(1000),
        Q: makeParam(1),
        connect: vi.fn(),
        disconnect: vi.fn(),
      };
    }

    createBuffer(_channels: number, length: number) {
      const data = new Float32Array(length);
      return { getChannelData: () => data };
    }

    createBufferSource() {
      const tracked: TrackedNode = { kind: 'bufferSource', disconnected: false };
      env.createdNodes.push(tracked);
      const node = {
        buffer: null as unknown,
        onended: null as (() => void) | null,
        connect: vi.fn(),
        disconnect: vi.fn(() => {
          tracked.disconnected = true;
        }),
        start: vi.fn(),
        stop: vi.fn(() => {
          node.onended?.();
        }),
      };
      return node;
    }
  }

  return { AudioContextCtor: MockAudioContext, env };
}

describe('sound & background music Web Audio engine', () => {
  const originalWindow = globalThis.window;

  beforeEach(() => {
    vi.resetModules();
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
    Object.defineProperty(globalThis, 'window', {
      configurable: true,
      value: originalWindow,
    });
  });

  it('detects support via AudioContext or webkitAudioContext and degrades safely when absent', async () => {
    const { AudioContextCtor } = createMockAudioEnv();

    Object.defineProperty(globalThis, 'window', {
      configurable: true,
      value: { webkitAudioContext: AudioContextCtor },
    });
    const soundWebkit = await import('../sound');
    expect(soundWebkit.isSoundSupported()).toBe(true);

    vi.resetModules();
    Object.defineProperty(globalThis, 'window', {
      configurable: true,
      value: {},
    });
    const soundUnsupported = await import('../sound');
    expect(soundUnsupported.isSoundSupported()).toBe(false);
    expect(await soundUnsupported.unlockSound()).toBe(false);
    expect(soundUnsupported.playSound('your_turn')).toBe(false);
  });

  it('persists muted preference and handles blocked localStorage gracefully', async () => {
    const storage = new Map<string, string>();
    Object.defineProperty(globalThis, 'window', {
      configurable: true,
      value: {
        localStorage: {
          getItem: (k: string) => storage.get(k) ?? null,
          setItem: (k: string, v: string) => {
            storage.set(k, v);
          },
        },
      },
    });

    const sound = await import('../sound');
    expect(sound.loadSoundMuted()).toBe(false);
    sound.saveSoundMuted(true);
    expect(sound.loadSoundMuted()).toBe(true);
    sound.saveSoundMuted(false);
    expect(sound.loadSoundMuted()).toBe(false);

    Object.defineProperty(globalThis, 'window', {
      configurable: true,
      value: {
        localStorage: {
          getItem: () => {
            throw new Error('blocked');
          },
          setItem: () => {
            throw new Error('blocked');
          },
        },
      },
    });
    expect(sound.loadSoundMuted()).toBe(false);
    expect(() => sound.saveSoundMuted(true)).not.toThrow();
  });

  it('synthesizes all 9 sound effects after unlock, enforces cooldown, and disconnects all nodes', async () => {
    const { AudioContextCtor, env } = createMockAudioEnv();
    Object.defineProperty(globalThis, 'window', {
      configurable: true,
      value: {
        AudioContext: AudioContextCtor,
        setInterval: globalThis.setInterval.bind(globalThis),
        clearInterval: globalThis.clearInterval.bind(globalThis),
        localStorage: {
          getItem: (k: string) => env.storage.get(k) ?? null,
          setItem: (k: string, v: string) => env.storage.set(k, v),
        },
      },
    });

    const sound = await import('../sound');
    expect(sound.isSoundUnlocked()).toBe(false);
    expect(sound.playSound('your_turn')).toBe(false);

    expect(await sound.unlockSound()).toBe(true);
    expect(sound.isSoundUnlocked()).toBe(true);
    expect(env.instances).toHaveLength(1);

    // Calling unlockSound again reuses the same singleton AudioContext
    expect(await sound.unlockSound()).toBe(true);
    expect(env.instances).toHaveLength(1);

    const allEffects: readonly SoundEffect[] = [
      'your_turn',
      'hint_revealed',
      'close_guess',
      'countdown_tick',
      'word_guessed_own',
      'word_guessed_other',
      'time_up',
      'game_finish',
      'unmute_test',
    ];

    for (const effect of allEffects) {
      expect(sound.playSound(effect)).toBe(true);
      // Immediate duplicate suppressed by 80ms cooldown
      expect(sound.playSound(effect)).toBe(false);
    }

    // After cooldown expires, same effect can play again
    vi.advanceTimersByTime(100);
    expect(sound.playSound('countdown_tick')).toBe(true);

    expect(env.createdNodes.length).toBeGreaterThan(20);
    expect(env.createdNodes.every((n) => n.disconnected)).toBe(true);
  });

  it('runs background music idempotently, ducks cleanly, recovers from tab throttling, and disconnects voice nodes', async () => {
    const { AudioContextCtor, env } = createMockAudioEnv();
    const setIntervalSpy = vi.spyOn(globalThis, 'setInterval');
    const clearIntervalSpy = vi.spyOn(globalThis, 'clearInterval');

    Object.defineProperty(globalThis, 'window', {
      configurable: true,
      value: {
        AudioContext: AudioContextCtor,
        setInterval: globalThis.setInterval.bind(globalThis),
        clearInterval: globalThis.clearInterval.bind(globalThis),
        localStorage: {
          getItem: () => null,
          setItem: () => {},
        },
      },
    });

    try {
      const sound = await import('../sound');
      const music = await import('../music');

      // Cannot start before AudioContext is unlocked
      music.startBackgroundMusic();
      expect(music.isBackgroundMusicPlaying()).toBe(false);

      await sound.unlockSound();
      const ctx = env.instances[0];

      // Idempotent double-start (StrictMode protection): creates only 1 scheduler interval
      const intervalsBefore = setIntervalSpy.mock.calls.length;
      music.startBackgroundMusic();
      music.startBackgroundMusic();
      expect(music.isBackgroundMusicPlaying()).toBe(true);
      expect(setIntervalSpy.mock.calls.length - intervalsBefore).toBe(1);

      // Ducking and advancing audio clock schedules musical steps cleanly
      music.duckBackgroundMusic(350);
      ctx.currentTime += 0.5;
      vi.advanceTimersByTime(100);

      // Simulate returning from a long background pause (stale step recovery: must not burst-schedule 100s of steps)
      const nodesBeforeJump = env.createdNodes.length;
      ctx.currentTime += 60;
      vi.advanceTimersByTime(50);
      const nodesAddedAfterJump = env.createdNodes.length - nodesBeforeJump;
      expect(nodesAddedAfterJump).toBeGreaterThan(0);
      expect(nodesAddedAfterJump).toBeLessThan(80);

      // Stop cleans up scheduler timer
      music.stopBackgroundMusic();
      expect(music.isBackgroundMusicPlaying()).toBe(false);
      expect(clearIntervalSpy).toHaveBeenCalled();

      // Restart and simulate OS suspending AudioContext -> scheduler self-stops on next tick
      music.startBackgroundMusic();
      expect(music.isBackgroundMusicPlaying()).toBe(true);
      ctx.state = 'suspended';
      vi.advanceTimersByTime(60);
      expect(music.isBackgroundMusicPlaying()).toBe(false);

      // All ephemeral voice nodes (everything after the 2 persistent bus gains: musicGain & duckGain) disconnected
      const voiceNodes = env.createdNodes.slice(2);
      expect(voiceNodes.length).toBeGreaterThan(10);
      expect(voiceNodes.every((n) => n.disconnected)).toBe(true);
    } finally {
      setIntervalSpy.mockRestore();
      clearIntervalSpy.mockRestore();
    }
  });
});
