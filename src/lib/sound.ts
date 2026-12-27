import { SOUND_STORAGE_KEY } from './constants';

export type SoundEffect =
  | 'your_turn'
  | 'hint_revealed'
  | 'close_guess'
  | 'countdown_tick'
  | 'word_guessed_own'
  | 'word_guessed_other'
  | 'time_up'
  | 'game_finish'
  | 'unmute_test';

type AudioContextConstructor = typeof AudioContext;

interface WindowWithWebkitAudio {
  AudioContext?: AudioContextConstructor;
  webkitAudioContext?: AudioContextConstructor;
}

interface ToneOptions {
  type: OscillatorType;
  frequency: number;
  endFrequency?: number;
  startTime: number;
  duration: number;
  gain: number;
  attack?: number;
}

/** Enfriamiento mínimo por efecto para evitar duplicaciones en doble montaje o ráfagas. */
const EFFECT_COOLDOWN_MS = 80;

type AudioStateChangeListener = (state: AudioContextState) => void;

interface NavigatorWithAutoplay extends Navigator {
  getAutoplayPolicy?: (type: string) => 'allowed' | 'allowed-muted' | 'disallowed';
}

let audioCtx: AudioContext | null = null;
let stateChangeObservedCtx: AudioContext | null = null;
let lastObservedAudioState: AudioContextState | null = null;
const audioStateListeners = new Set<AudioStateChangeListener>();
const lastPlayedAt = new Map<SoundEffect, number>();

function getAudioContextCtor(): AudioContextConstructor | null {
  if (typeof window === 'undefined') return null;
  const win = window as unknown as WindowWithWebkitAudio;
  const ctor = win.AudioContext ?? win.webkitAudioContext;
  return typeof ctor === 'function' ? ctor : null;
}

function getAutoplayPolicy(): 'allowed' | 'allowed-muted' | 'disallowed' | null {
  if (typeof navigator === 'undefined') return null;
  const nav = navigator as NavigatorWithAutoplay;
  if (typeof nav.getAutoplayPolicy !== 'function') return null;
  try {
    return nav.getAutoplayPolicy('audiocontext');
  } catch {
    return null;
  }
}

function hasUserActivation(): boolean {
  if (typeof navigator === 'undefined') return false;
  const nav = navigator as NavigatorWithAutoplay;
  return Boolean(nav.userActivation?.isActive || nav.userActivation?.hasBeenActive);
}

function notifyAudioStateListeners(state: AudioContextState): void {
  for (const listener of audioStateListeners) {
    try {
      listener(state);
    } catch {
      // Never let a listener error break audio state propagation
    }
  }
}

function ensureAudioContext(Ctor: AudioContextConstructor): AudioContext {
  if (!audioCtx || audioCtx.state === 'closed') {
    audioCtx = new Ctor();
    stateChangeObservedCtx = null;
    lastObservedAudioState = null;
  }
  if (
    stateChangeObservedCtx !== audioCtx &&
    typeof audioCtx.addEventListener === 'function'
  ) {
    const observed = audioCtx;
    stateChangeObservedCtx = observed;
    observed.addEventListener('statechange', () => {
      if (audioCtx !== observed) return;
      if (lastObservedAudioState === observed.state) return;
      lastObservedAudioState = observed.state;
      notifyAudioStateListeners(observed.state);
    });
  }
  return audioCtx;
}

export function isSoundSupported(): boolean {
  return getAudioContextCtor() !== null;
}

export function loadSoundMuted(): boolean {
  try {
    return window.localStorage.getItem(SOUND_STORAGE_KEY) === 'muted';
  } catch {
    return false;
  }
}

export function saveSoundMuted(muted: boolean): void {
  try {
    window.localStorage.setItem(SOUND_STORAGE_KEY, muted ? 'muted' : 'on');
  } catch {
    // Ignore storage errors in private browsing mode or blocked storage
  }
}

/** Devuelve el AudioContext singleton si existe y no está cerrado. */
export function getAudioContext(): AudioContext | null {
  if (!audioCtx || audioCtx.state === 'closed') return null;
  return audioCtx;
}

export function isSoundUnlocked(): boolean {
  return audioCtx !== null && audioCtx.state === 'running';
}

/** Se suscribe a los cambios de estado del AudioContext singleton (p. ej. autoarranque o suspensión del SO). */
export function subscribeAudioStateChange(listener: AudioStateChangeListener): () => void {
  audioStateListeners.add(listener);
  return () => {
    audioStateListeners.delete(listener);
  };
}

/**
 * Intenta arrancar el AudioContext al entrar en la página cuando el navegador permite autoplay
 * (MEI alto, permiso del sitio, PWA, Firefox 'allowed' o activación de usuario previa).
 * Devuelve true si queda en estado 'running' de inmediato; si queda suspendido, no fuerza
 * una promesa colgada y deja el desbloqueo listo para el primer gesto o evento statechange.
 */
export function tryAutoUnlockSound(): boolean {
  const Ctor = getAudioContextCtor();
  if (!Ctor) return false;

  const autoplayPolicy = getAutoplayPolicy();
  if (autoplayPolicy !== null && autoplayPolicy !== 'allowed') {
    return false;
  }

  try {
    const ctx = ensureAudioContext(Ctor);
    if (ctx.state === 'running') return true;
    if (
      (autoplayPolicy === 'allowed' || hasUserActivation()) &&
      typeof ctx.resume === 'function'
    ) {
      void Promise.resolve(ctx.resume()).catch(() => {});
    }
    return isSoundUnlocked();
  } catch {
    return false;
  }
}

/**
 * Crea o reanuda el AudioContext dentro de un gesto de usuario.
 * Devuelve true si el contexto queda en estado 'running'.
 */
export async function unlockSound(): Promise<boolean> {
  const Ctor = getAudioContextCtor();
  if (!Ctor) return false;
  try {
    const wasUnlocked = isSoundUnlocked();
    const ctx = ensureAudioContext(Ctor);
    if (ctx.state !== 'running' && typeof ctx.resume === 'function') {
      await ctx.resume();
    }
    const unlockedNow = isSoundUnlocked();
    if (!wasUnlocked && unlockedNow && lastObservedAudioState !== 'running') {
      lastObservedAudioState = 'running';
      notifyAudioStateListeners('running');
    }
    return unlockedNow;
  } catch {
    return false;
  }
}

function scheduleTone(ctx: AudioContext, opts: ToneOptions): void {
  const {
    type,
    frequency,
    endFrequency,
    startTime,
    duration,
    gain,
    attack = 0.008,
  } = opts;

  const osc = ctx.createOscillator();
  const gainNode = ctx.createGain();

  osc.type = type;
  osc.frequency.setValueAtTime(frequency, startTime);
  if (endFrequency !== undefined && endFrequency !== frequency) {
    osc.frequency.exponentialRampToValueAtTime(endFrequency, startTime + duration);
  }

  const peakTime = startTime + Math.min(attack, duration * 0.4);
  const endTime = startTime + duration;
  gainNode.gain.setValueAtTime(0.0001, startTime);
  gainNode.gain.linearRampToValueAtTime(gain, peakTime);
  gainNode.gain.exponentialRampToValueAtTime(0.0001, endTime);

  osc.connect(gainNode);
  gainNode.connect(ctx.destination);

  osc.onended = () => {
    try {
      osc.disconnect();
      gainNode.disconnect();
    } catch {
      // Ignore disconnect errors if already disconnected
    }
  };

  osc.start(startTime);
  osc.stop(endTime + 0.015);
}

function synthesizeEffect(ctx: AudioContext, effect: SoundEffect): void {
  const t = ctx.currentTime + 0.005;

  switch (effect) {
    case 'your_turn': {
      // Arpegio ascendente nítido (C5 → E5 → G5 → C6) con armónico suave (~420 ms)
      const notes = [523.25, 659.25, 783.99, 1046.5];
      notes.forEach((freq, idx) => {
        const start = t + idx * 0.075;
        const isLast = idx === notes.length - 1;
        const duration = isLast ? 0.195 : 0.1;
        scheduleTone(ctx, {
          type: 'triangle',
          frequency: freq,
          startTime: start,
          duration,
          gain: isLast ? 0.24 : 0.21,
          attack: 0.008,
        });
        scheduleTone(ctx, {
          type: 'sine',
          frequency: freq * 2,
          startTime: start,
          duration: duration * 0.75,
          gain: isLast ? 0.06 : 0.04,
          attack: 0.006,
        });
      });
      break;
    }

    case 'hint_revealed': {
      // Toque suave y breve de 2 notas (~130 ms)
      scheduleTone(ctx, {
        type: 'sine',
        frequency: 659.25,
        startTime: t,
        duration: 0.06,
        gain: 0.095,
        attack: 0.006,
      });
      scheduleTone(ctx, {
        type: 'sine',
        frequency: 880,
        startTime: t + 0.05,
        duration: 0.08,
        gain: 0.1,
        attack: 0.006,
      });
      break;
    }

    case 'close_guess': {
      // Doble pulso cálido ascendente (~140 ms)
      scheduleTone(ctx, {
        type: 'triangle',
        frequency: 587.33,
        startTime: t,
        duration: 0.06,
        gain: 0.125,
        attack: 0.006,
      });
      scheduleTone(ctx, {
        type: 'triangle',
        frequency: 739.99,
        startTime: t + 0.06,
        duration: 0.08,
        gain: 0.135,
        attack: 0.006,
      });
      break;
    }

    case 'countdown_tick': {
      // Tic-tac corto tipo madera/reloj (~45 ms)
      scheduleTone(ctx, {
        type: 'triangle',
        frequency: 920,
        endFrequency: 560,
        startTime: t,
        duration: 0.045,
        gain: 0.09,
        attack: 0.003,
      });
      break;
    }

    case 'word_guessed_own': {
      // Fanfarria brillante ascendente de 4 notas (~380 ms)
      const notes = [587.33, 739.99, 880, 1174.66];
      notes.forEach((freq, idx) => {
        const start = t + idx * 0.065;
        const isLast = idx === notes.length - 1;
        const duration = isLast ? 0.185 : 0.09;
        scheduleTone(ctx, {
          type: 'triangle',
          frequency: freq,
          startTime: start,
          duration,
          gain: isLast ? 0.18 : 0.155,
          attack: 0.007,
        });
        if (isLast) {
          scheduleTone(ctx, {
            type: 'sine',
            frequency: freq * 1.5,
            startTime: start,
            duration: 0.15,
            gain: 0.045,
            attack: 0.008,
          });
        }
      });
      break;
    }

    case 'word_guessed_other': {
      // Campanilla positiva más suave de 2 notas (~240 ms)
      scheduleTone(ctx, {
        type: 'sine',
        frequency: 783.99,
        startTime: t,
        duration: 0.095,
        gain: 0.12,
        attack: 0.008,
      });
      scheduleTone(ctx, {
        type: 'sine',
        frequency: 987.77,
        startTime: t + 0.08,
        duration: 0.16,
        gain: 0.13,
        attack: 0.008,
      });
      break;
    }

    case 'time_up': {
      // Tono descendente suave de 2 notas en onda triangle (~320 ms, nunca estridente)
      scheduleTone(ctx, {
        type: 'triangle',
        frequency: 349.23,
        startTime: t,
        duration: 0.13,
        gain: 0.14,
        attack: 0.01,
      });
      scheduleTone(ctx, {
        type: 'triangle',
        frequency: 261.63,
        startTime: t + 0.125,
        duration: 0.195,
        gain: 0.135,
        attack: 0.01,
      });
      break;
    }

    case 'game_finish': {
      // Fanfarria breve de cierre de partida (~600 ms)
      const melody = [
        { freq: 523.25, offset: 0, duration: 0.11, gain: 0.16 },
        { freq: 659.25, offset: 0.09, duration: 0.11, gain: 0.165 },
        { freq: 783.99, offset: 0.18, duration: 0.11, gain: 0.17 },
        { freq: 1046.5, offset: 0.27, duration: 0.33, gain: 0.18 },
      ];
      for (const note of melody) {
        scheduleTone(ctx, {
          type: 'triangle',
          frequency: note.freq,
          startTime: t + note.offset,
          duration: note.duration,
          gain: note.gain,
          attack: 0.008,
        });
      }
      // Acorde final suave acompañando la última nota
      scheduleTone(ctx, {
        type: 'sine',
        frequency: 659.25,
        startTime: t + 0.27,
        duration: 0.31,
        gain: 0.06,
        attack: 0.012,
      });
      scheduleTone(ctx, {
        type: 'sine',
        frequency: 783.99,
        startTime: t + 0.27,
        duration: 0.31,
        gain: 0.06,
        attack: 0.012,
      });
      break;
    }

    case 'unmute_test': {
      // Tono mínimo y amable al reactivar el sonido (~90 ms)
      scheduleTone(ctx, {
        type: 'sine',
        frequency: 783.99,
        startTime: t,
        duration: 0.09,
        gain: 0.12,
        attack: 0.006,
      });
      break;
    }
  }
}

/**
 * Reproduce un efecto sintetizado si el AudioContext está en estado 'running';
 * si está suspendido o no existe, descarta en silencio para evitar ráfagas diferidas.
 * Devuelve true si el efecto se sintetizó; false si se descartó o estaba en enfriamiento.
 */
export function playSound(effect: SoundEffect): boolean {
  if (!audioCtx || audioCtx.state !== 'running') return false;
  const now = Date.now();
  const last = lastPlayedAt.get(effect);
  if (last !== undefined && now - last < EFFECT_COOLDOWN_MS) return false;
  lastPlayedAt.set(effect, now);

  try {
    synthesizeEffect(audioCtx, effect);
    return true;
  } catch {
    // Never let Web Audio failures interrupt gameplay
    return false;
  }
}
