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
  emitStateChange: (nextState: AudioContextState) => void;
}

function createMockAudioEnv(initialState: AudioContextState = 'suspended'): {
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
    state: AudioContextState = initialState;
    currentTime = 1.0;
    sampleRate = 44100;
    destination = {};
    private stateListeners = new Set<() => void>();

    resume = vi.fn(async () => {
      this.emitStateChange('running');
    });

    constructor() {
      env.instances.push(this);
    }

    addEventListener(type: string, listener: () => void) {
      if (type === 'statechange') {
        this.stateListeners.add(listener);
      }
    }

    emitStateChange(nextState: AudioContextState) {
      this.state = nextState;
      for (const listener of this.stateListeners) {
        listener();
      }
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

  it('auto-unlocks on entry when browser allows autoplay and propagates statechange transitions', async () => {
    const originalNavigator = globalThis.navigator;
    try {
      // 1) Browser permits immediate AudioContext startup (e.g. Chrome MEI / site permission)
      const runningEnv = createMockAudioEnv('running');
      Object.defineProperty(globalThis, 'window', {
        configurable: true,
        value: { AudioContext: runningEnv.AudioContextCtor },
      });
      Object.defineProperty(globalThis, 'navigator', {
        configurable: true,
        value: {},
      });

      const soundRunning = await import('../sound');
      const states: AudioContextState[] = [];
      const unsub = soundRunning.subscribeAudioStateChange((s) => states.push(s));

      expect(soundRunning.tryAutoUnlockSound()).toBe(true);
      expect(soundRunning.isSoundUnlocked()).toBe(true);
      expect(runningEnv.env.instances).toHaveLength(1);
      expect(runningEnv.env.instances[0].resume).not.toHaveBeenCalled();

      // OS suspends and later resumes AudioContext -> subscribers notified
      runningEnv.env.instances[0].emitStateChange('suspended');
      runningEnv.env.instances[0].emitStateChange('running');
      expect(states).toEqual(['suspended', 'running']);
      unsub();

      // 2) Firefox autoplay policy explicitly disallowed -> never creates AudioContext on load
      vi.resetModules();
      const blockedEnv = createMockAudioEnv('suspended');
      Object.defineProperty(globalThis, 'window', {
        configurable: true,
        value: { AudioContext: blockedEnv.AudioContextCtor },
      });
      Object.defineProperty(globalThis, 'navigator', {
        configurable: true,
        value: { getAutoplayPolicy: () => 'disallowed' },
      });

      const soundDisallowed = await import('../sound');
      expect(soundDisallowed.tryAutoUnlockSound()).toBe(false);
      expect(blockedEnv.env.instances).toHaveLength(0);

      // 3) Autoplay blocked without getAutoplayPolicy -> creates suspended context without hanging resume()
      vi.resetModules();
      const suspendedEnv = createMockAudioEnv('suspended');
      Object.defineProperty(globalThis, 'window', {
        configurable: true,
        value: { AudioContext: suspendedEnv.AudioContextCtor },
      });
      Object.defineProperty(globalThis, 'navigator', {
        configurable: true,
        value: { userActivation: { hasBeenActive: false, isActive: false } },
      });

      const soundSuspended = await import('../sound');
      expect(soundSuspended.tryAutoUnlockSound()).toBe(false);
      expect(suspendedEnv.env.instances).toHaveLength(1);
      expect(suspendedEnv.env.instances[0].resume).not.toHaveBeenCalled();

      // 4) Autoplay policy 'allowed' -> resumes automatically
      vi.resetModules();
      const allowedEnv = createMockAudioEnv('suspended');
      Object.defineProperty(globalThis, 'window', {
        configurable: true,
        value: { AudioContext: allowedEnv.AudioContextCtor },
      });
      Object.defineProperty(globalThis, 'navigator', {
        configurable: true,
        value: { getAutoplayPolicy: () => 'allowed' },
      });

      const soundAllowed = await import('../sound');
      const allowedStates: AudioContextState[] = [];
      soundAllowed.subscribeAudioStateChange((s) => allowedStates.push(s));
      soundAllowed.tryAutoUnlockSound();
      await Promise.resolve();
      expect(allowedEnv.env.instances[0].resume).toHaveBeenCalledTimes(1);
      expect(soundAllowed.isSoundUnlocked()).toBe(true);
      expect(allowedStates).toEqual(['running']);
    } finally {
      Object.defineProperty(globalThis, 'navigator', {
        configurable: true,
        value: originalNavigator,
      });
    }
  });

  it('filters gesture unlock events properly for mobile touch, desktop mouse, keys, and SoundToggleButton', async () => {
    const { shouldUnlockOnGestureEvent } = await import('../../hooks/useSound');

    const regularTarget = { closest: () => null } as unknown as EventTarget;
    const toggleTarget = {
      closest: (selector: string) => (selector === '[data-sound-toggle="true"]' ? {} : null),
    } as unknown as EventTarget;
    const toggleChildText = {
      parentElement: toggleTarget,
    } as unknown as EventTarget;

    // Touch/pen pointerdown is ignored (not a valid user activation event); touchend/pointerup/click unlock
    expect(
      shouldUnlockOnGestureEvent({ type: 'pointerdown', pointerType: 'touch', target: regularTarget }),
    ).toBe(false);
    expect(
      shouldUnlockOnGestureEvent({ type: 'pointerdown', pointerType: 'pen', target: regularTarget }),
    ).toBe(false);
    expect(
      shouldUnlockOnGestureEvent({ type: 'pointerdown', pointerType: 'mouse', target: regularTarget }),
    ).toBe(true);
    expect(
      shouldUnlockOnGestureEvent({ type: 'pointerup', pointerType: 'touch', target: regularTarget }),
    ).toBe(true);
    expect(
      shouldUnlockOnGestureEvent({ type: 'touchend', target: regularTarget }),
    ).toBe(true);
    expect(
      shouldUnlockOnGestureEvent({ type: 'click', target: regularTarget }),
    ).toBe(true);

    // Keys: real keys unlock, modifiers/Escape ignored
    expect(shouldUnlockOnGestureEvent({ type: 'keydown', key: 'a', target: regularTarget })).toBe(true);
    expect(shouldUnlockOnGestureEvent({ type: 'keydown', key: 'Enter', target: regularTarget })).toBe(true);
    expect(shouldUnlockOnGestureEvent({ type: 'keydown', key: 'Escape', target: regularTarget })).toBe(false);
    expect(shouldUnlockOnGestureEvent({ type: 'keydown', key: 'Shift', target: regularTarget })).toBe(false);

    // Events targeting SoundToggleButton (or children) are left to toggleMuted
    expect(
      shouldUnlockOnGestureEvent({ type: 'pointerdown', pointerType: 'mouse', target: toggleTarget }),
    ).toBe(false);
    expect(
      shouldUnlockOnGestureEvent({ type: 'click', target: toggleChildText }),
    ).toBe(false);
  });

  it('unlocks audio on the first SoundToggleButton click when autoplay is blocked instead of muting', async () => {
    const { resolveSoundToggleAction } = await import('../../hooks/useSound');

    // Autoplay blocked on entry (muted=false, unlocked=false): 1st click unlocks & starts music
    expect(
      resolveSoundToggleAction({
        muted: false,
        unlocked: false,
        visible: true,
        musicPlaying: false,
      }),
    ).toBe('unlock');

    // Audio unlocked while visible, but music not running yet: click starts music instead of muting
    expect(
      resolveSoundToggleAction({
        muted: false,
        unlocked: true,
        visible: true,
        musicPlaying: false,
      }),
    ).toBe('unlock');

    // Music actively playing: click mutes
    expect(
      resolveSoundToggleAction({
        muted: false,
        unlocked: true,
        visible: true,
        musicPlaying: true,
      }),
    ).toBe('mute');

    // Explicitly muted by user: click unmutes regardless of unlock state
    expect(
      resolveSoundToggleAction({
        muted: true,
        unlocked: false,
        visible: true,
        musicPlaying: false,
      }),
    ).toBe('unmute');
    expect(
      resolveSoundToggleAction({
        muted: true,
        unlocked: true,
        visible: true,
        musicPlaying: false,
      }),
    ).toBe('unmute');
  });

  it('notifies subscribers once when unlockSound creates an already-running AudioContext and reflects locked state in SoundToggleButton', async () => {
    const { AudioContextCtor, env } = createMockAudioEnv('running');
    Object.defineProperty(globalThis, 'window', {
      configurable: true,
      value: { AudioContext: AudioContextCtor },
    });

    const sound = await import('../sound');
    const states: AudioContextState[] = [];
    sound.subscribeAudioStateChange((s) => states.push(s));

    expect(await sound.unlockSound()).toBe(true);
    expect(states).toEqual(['running']);

    // Duplicate native 'running' statechange after unlock does not double-notify
    env.instances[0].emitStateChange('running');
    expect(states).toEqual(['running']);

    const { createElement } = await import('react');
    const { renderToStaticMarkup } = await import('react-dom/server');
    const { SoundToggleButton } = await import('../../components/ui/SoundToggleButton');

    const blockedHtml = renderToStaticMarkup(
      createElement(SoundToggleButton, {
        sound: { supported: true, muted: false, unlocked: false, toggleMuted: () => {}, play: () => {} },
      }),
    );
    expect(blockedHtml).toContain('aria-pressed="true"');
    expect(blockedHtml).toContain('title="Activar audio"');
    expect(blockedHtml).toContain('bg-disabled');

    const activeHtml = renderToStaticMarkup(
      createElement(SoundToggleButton, {
        sound: { supported: true, muted: false, unlocked: true, toggleMuted: () => {}, play: () => {} },
      }),
    );
    expect(activeHtml).toContain('aria-pressed="false"');
    expect(activeHtml).toContain('title="Silenciar audio"');
    expect(activeHtml).toContain('bg-paper');

    const mutedHtml = renderToStaticMarkup(
      createElement(SoundToggleButton, {
        sound: { supported: true, muted: true, unlocked: true, toggleMuted: () => {}, play: () => {} },
      }),
    );
    expect(mutedHtml).toContain('aria-pressed="true"');
    expect(mutedHtml).toContain('title="Activar audio"');
    expect(mutedHtml).toContain('bg-disabled');
  });
});
