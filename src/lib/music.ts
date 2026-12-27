import { getAudioContext } from './sound';

const BPM = 114;
/** Duración de una corchea en segundos (~0.263 s a 114 BPM). */
const STEP_DURATION_S = 60 / BPM / 2;
/** 16 compases en 4/4 = 128 corcheas (~33.7 s por ciclo). */
const TOTAL_STEPS = 128;

const LOOKAHEAD_INTERVAL_MS = 50;
const SCHEDULE_AHEAD_S = 0.18;
const STALE_STEP_THRESHOLD_S = 0.1;
const RECOVERY_OFFSET_S = 0.04;

const MUSIC_BASE_GAIN = 0.12;
const MUSIC_DUCK_GAIN = 0.28;
const FADE_IN_S = 0.4;
const FADE_OUT_S = 0.18;
const IMMEDIATE_FADE_OUT_S = 0.02;
const DUCK_ATTACK_S = 0.04;
const DUCK_RELEASE_S = 0.35;

const MELODIC_LOWPASS_HZ = 2800;
const MELODIC_LOWPASS_Q = 0.7;
const SHAKER_HIGHPASS_HZ = 5800;
const SHAKER_HIGHPASS_Q = 0.7;
const RIM_BANDPASS_HZ = 1650;
const RIM_BANDPASS_Q = 1.8;

/** Frecuencias en Hz (temperamento igual A4 = 440 Hz) usadas por la composición en Do mayor. */
const NOTE = {
  G2: 98.0,
  A2: 110.0,
  B2: 123.47,
  C3: 130.81,
  D3: 146.83,
  E3: 164.81,
  F3: 174.61,
  G3: 196.0,
  B3: 246.94,
  C4: 261.63,
  D4: 293.66,
  E4: 329.63,
  F4: 349.23,
  G4: 392.0,
  A4: 440.0,
  B4: 493.88,
  C5: 523.25,
  D5: 587.33,
  E5: 659.25,
  F5: 698.46,
  G5: 783.99,
  A5: 880.0,
} as const;

interface BarHarmony {
  /** Acorde cálido tipo piano eléctrico (3–4 voces). */
  chord: readonly number[];
  /** Fundamental del bajo (rango equilibrado sin subgraves excesivos). */
  bassRoot: number;
  /** Quinta del bajo para el patrón bossa nova. */
  bassFifth: number;
  /** Nota de paso suave al cierre del compás hacia el siguiente acorde. */
  bassPickup: number;
}

interface MelodyEvent {
  freq: number;
  /** Duración expresada en pasos de corchea. */
  steps: number;
  /** Velocidad relativa (0..1). */
  velocity?: number;
}

/**
 * Progresión alegre de 16 compases en estructura A - A' - B - A'' (Do mayor):
 * - A   (0–3):  Cmaj7 → Am9  → Dm7 → G9
 * - A'  (4–7):  Cmaj7 → Em7  → Dm7 → G9
 * - B   (8–11): Fmaj7 → Em7  → Dm7 → G9
 * - A'' (12–15): Cmaj7 → Fmaj7 → Dm7 → G9
 */
const BAR_HARMONY: readonly BarHarmony[] = [
  // A
  { chord: [NOTE.C4, NOTE.E4, NOTE.G4, NOTE.B4], bassRoot: NOTE.C3, bassFifth: NOTE.G2, bassPickup: NOTE.B2 },
  { chord: [NOTE.C4, NOTE.E4, NOTE.G4, NOTE.B4], bassRoot: NOTE.A2, bassFifth: NOTE.E3, bassPickup: NOTE.C3 },
  { chord: [NOTE.C4, NOTE.D4, NOTE.F4, NOTE.A4], bassRoot: NOTE.D3, bassFifth: NOTE.A2, bassPickup: NOTE.F3 },
  { chord: [NOTE.B3, NOTE.D4, NOTE.F4, NOTE.A4], bassRoot: NOTE.G3, bassFifth: NOTE.D3, bassPickup: NOTE.B2 },
  // A'
  { chord: [NOTE.C4, NOTE.E4, NOTE.G4, NOTE.B4], bassRoot: NOTE.C3, bassFifth: NOTE.G2, bassPickup: NOTE.D3 },
  { chord: [NOTE.B3, NOTE.D4, NOTE.G4, NOTE.B4], bassRoot: NOTE.E3, bassFifth: NOTE.B2, bassPickup: NOTE.D3 },
  { chord: [NOTE.C4, NOTE.D4, NOTE.F4, NOTE.A4], bassRoot: NOTE.D3, bassFifth: NOTE.A2, bassPickup: NOTE.F3 },
  { chord: [NOTE.B3, NOTE.D4, NOTE.F4, NOTE.A4], bassRoot: NOTE.G3, bassFifth: NOTE.D3, bassPickup: NOTE.E3 },
  // B
  { chord: [NOTE.C4, NOTE.E4, NOTE.F4, NOTE.A4], bassRoot: NOTE.F3, bassFifth: NOTE.C3, bassPickup: NOTE.E3 },
  { chord: [NOTE.B3, NOTE.D4, NOTE.G4, NOTE.B4], bassRoot: NOTE.E3, bassFifth: NOTE.B2, bassPickup: NOTE.D3 },
  { chord: [NOTE.C4, NOTE.D4, NOTE.F4, NOTE.A4], bassRoot: NOTE.D3, bassFifth: NOTE.A2, bassPickup: NOTE.F3 },
  { chord: [NOTE.B3, NOTE.D4, NOTE.F4, NOTE.A4], bassRoot: NOTE.G3, bassFifth: NOTE.D3, bassPickup: NOTE.B2 },
  // A''
  { chord: [NOTE.C4, NOTE.E4, NOTE.G4, NOTE.B4], bassRoot: NOTE.C3, bassFifth: NOTE.G2, bassPickup: NOTE.E3 },
  { chord: [NOTE.C4, NOTE.E4, NOTE.F4, NOTE.A4], bassRoot: NOTE.F3, bassFifth: NOTE.C3, bassPickup: NOTE.E3 },
  { chord: [NOTE.C4, NOTE.D4, NOTE.F4, NOTE.A4], bassRoot: NOTE.D3, bassFifth: NOTE.A2, bassPickup: NOTE.F3 },
  { chord: [NOTE.B3, NOTE.D4, NOTE.F4, NOTE.A4], bassRoot: NOTE.G3, bassFifth: NOTE.D3, bassPickup: NOTE.B2 },
];

/**
 * Patrón de comping bossa nova en 2 compases (16 corcheas).
 * Valor: duración en pasos de corchea y ganancia relativa; null = silencio.
 */
const COMPING_PATTERN: readonly ({ steps: number; velocity: number } | null)[] = [
  { steps: 2.4, velocity: 1.0 },
  null,
  null,
  { steps: 2.2, velocity: 0.85 },
  null,
  null,
  { steps: 1.5, velocity: 0.78 },
  null,
  { steps: 1.6, velocity: 0.72 },
  null,
  { steps: 2.2, velocity: 0.9 },
  null,
  null,
  { steps: 1.8, velocity: 0.8 },
  null,
  null,
];

/** Acentos de escobilla/shaker en cada corchea del compás (8 pasos). */
const SHAKER_PATTERN: readonly number[] = [0.58, 0.28, 0.48, 0.3, 0.6, 0.28, 0.46, 0.32];

/** Clave bossa nova de 2 compases (16 corcheas) para el toque sutil de rim/clave. */
const RIM_PATTERN: readonly number[] = [
  0.85, 0, 0, 0.7, 0, 0, 0.75, 0,
  0, 0, 0.8, 0, 0, 0.68, 0, 0,
];

/**
 * Melodía alegre tipo marimba/vibráfono sobre 16 compases (128 corcheas)
 * con silencios de respiro para acompañar mientras se dibuja sin fatigar.
 */
const MELODY_EVENTS: Readonly<Partial<Record<number, MelodyEvent>>> = {
  // Sección A (compases 0–3)
  0: { freq: NOTE.E5, steps: 1.5, velocity: 0.92 },
  2: { freq: NOTE.G5, steps: 1.0, velocity: 0.85 },
  3: { freq: NOTE.A5, steps: 1.5, velocity: 0.95 },
  5: { freq: NOTE.G5, steps: 1.0, velocity: 0.82 },
  6: { freq: NOTE.E5, steps: 1.7, velocity: 0.88 },

  9: { freq: NOTE.D5, steps: 1.0, velocity: 0.8 },
  10: { freq: NOTE.C5, steps: 1.8, velocity: 0.9 },
  13: { freq: NOTE.E5, steps: 1.5, velocity: 0.84 },
  15: { freq: NOTE.D5, steps: 0.9, velocity: 0.78 },

  16: { freq: NOTE.F5, steps: 1.5, velocity: 0.92 },
  18: { freq: NOTE.E5, steps: 1.0, velocity: 0.84 },
  19: { freq: NOTE.D5, steps: 1.8, velocity: 0.88 },
  22: { freq: NOTE.C5, steps: 1.2, velocity: 0.8 },

  24: { freq: NOTE.D5, steps: 2.1, velocity: 0.9 },
  27: { freq: NOTE.B4, steps: 1.4, velocity: 0.78 },

  // Sección A' (compases 4–7)
  32: { freq: NOTE.E5, steps: 1.5, velocity: 0.92 },
  34: { freq: NOTE.G5, steps: 1.0, velocity: 0.86 },
  35: { freq: NOTE.A5, steps: 1.0, velocity: 0.95 },
  36: { freq: NOTE.G5, steps: 1.5, velocity: 0.88 },
  38: { freq: NOTE.E5, steps: 1.4, velocity: 0.84 },

  40: { freq: NOTE.G5, steps: 1.5, velocity: 0.9 },
  42: { freq: NOTE.E5, steps: 1.0, velocity: 0.82 },
  43: { freq: NOTE.D5, steps: 1.8, velocity: 0.86 },
  46: { freq: NOTE.B4, steps: 1.4, velocity: 0.78 },

  48: { freq: NOTE.C5, steps: 1.2, velocity: 0.84 },
  50: { freq: NOTE.D5, steps: 1.0, velocity: 0.86 },
  51: { freq: NOTE.F5, steps: 1.6, velocity: 0.94 },
  53: { freq: NOTE.E5, steps: 1.0, velocity: 0.84 },
  54: { freq: NOTE.D5, steps: 1.4, velocity: 0.82 },

  56: { freq: NOTE.B4, steps: 1.4, velocity: 0.82 },
  58: { freq: NOTE.D5, steps: 2.0, velocity: 0.88 },

  // Sección B (compases 8–11)
  64: { freq: NOTE.A5, steps: 2.0, velocity: 0.94 },
  67: { freq: NOTE.G5, steps: 1.3, velocity: 0.86 },
  69: { freq: NOTE.E5, steps: 2.0, velocity: 0.88 },

  72: { freq: NOTE.G5, steps: 1.8, velocity: 0.9 },
  75: { freq: NOTE.E5, steps: 1.3, velocity: 0.84 },
  77: { freq: NOTE.D5, steps: 2.0, velocity: 0.86 },

  80: { freq: NOTE.F5, steps: 1.5, velocity: 0.92 },
  82: { freq: NOTE.E5, steps: 1.0, velocity: 0.84 },
  83: { freq: NOTE.D5, steps: 1.2, velocity: 0.86 },
  85: { freq: NOTE.C5, steps: 1.5, velocity: 0.84 },
  87: { freq: NOTE.D5, steps: 0.9, velocity: 0.78 },

  88: { freq: NOTE.E5, steps: 1.4, velocity: 0.88 },
  90: { freq: NOTE.D5, steps: 2.2, velocity: 0.86 },

  // Sección A'' (compases 12–15)
  96: { freq: NOTE.E5, steps: 1.5, velocity: 0.92 },
  98: { freq: NOTE.G5, steps: 1.0, velocity: 0.86 },
  99: { freq: NOTE.A5, steps: 1.5, velocity: 0.95 },
  101: { freq: NOTE.G5, steps: 1.0, velocity: 0.84 },
  102: { freq: NOTE.E5, steps: 1.5, velocity: 0.88 },

  104: { freq: NOTE.A5, steps: 1.5, velocity: 0.94 },
  106: { freq: NOTE.G5, steps: 1.0, velocity: 0.86 },
  107: { freq: NOTE.F5, steps: 1.5, velocity: 0.9 },
  109: { freq: NOTE.E5, steps: 1.2, velocity: 0.84 },
  110: { freq: NOTE.C5, steps: 1.4, velocity: 0.82 },

  112: { freq: NOTE.D5, steps: 1.2, velocity: 0.84 },
  114: { freq: NOTE.E5, steps: 1.0, velocity: 0.86 },
  115: { freq: NOTE.F5, steps: 1.5, velocity: 0.92 },
  117: { freq: NOTE.D5, steps: 1.6, velocity: 0.84 },

  120: { freq: NOTE.D5, steps: 1.2, velocity: 0.84 },
  122: { freq: NOTE.B4, steps: 1.2, velocity: 0.8 },
  123: { freq: NOTE.G4, steps: 1.9, velocity: 0.84 },
};

interface MusicBus {
  ctx: AudioContext;
  melodicFilter: BiquadFilterNode;
  shakerFilter: BiquadFilterNode;
  rimFilter: BiquadFilterNode;
  musicGain: GainNode;
  duckGain: GainNode;
  noiseBuffer: AudioBuffer;
}

let bus: MusicBus | null = null;
let schedulerTimerId: number | null = null;
let isPlaying = false;
let currentStep = 0;
let nextStepTime = 0;
let duckReleaseAt = 0;

function clampGain(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.max(0, Math.min(1, value));
}

function safeDisconnect(node: AudioNode): void {
  try {
    node.disconnect();
  } catch {
    // Ignore disconnect errors if already disconnected
  }
}

function createNoiseBuffer(ctx: AudioContext): AudioBuffer {
  const length = Math.max(1, Math.floor(ctx.sampleRate * 0.12));
  const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
  const channel = buffer.getChannelData(0);
  for (let i = 0; i < length; i += 1) {
    channel[i] = Math.random() * 2 - 1;
  }
  return buffer;
}

function ensureBus(ctx: AudioContext): MusicBus {
  if (bus && bus.ctx === ctx) {
    return bus;
  }

  if (bus) {
    safeDisconnect(bus.melodicFilter);
    safeDisconnect(bus.shakerFilter);
    safeDisconnect(bus.rimFilter);
    safeDisconnect(bus.musicGain);
    safeDisconnect(bus.duckGain);
    bus = null;
    duckReleaseAt = 0;
  }

  const now = ctx.currentTime;

  const melodicFilter = ctx.createBiquadFilter();
  melodicFilter.type = 'lowpass';
  melodicFilter.frequency.setValueAtTime(MELODIC_LOWPASS_HZ, now);
  melodicFilter.Q.setValueAtTime(MELODIC_LOWPASS_Q, now);

  const shakerFilter = ctx.createBiquadFilter();
  shakerFilter.type = 'highpass';
  shakerFilter.frequency.setValueAtTime(SHAKER_HIGHPASS_HZ, now);
  shakerFilter.Q.setValueAtTime(SHAKER_HIGHPASS_Q, now);

  const rimFilter = ctx.createBiquadFilter();
  rimFilter.type = 'bandpass';
  rimFilter.frequency.setValueAtTime(RIM_BANDPASS_HZ, now);
  rimFilter.Q.setValueAtTime(RIM_BANDPASS_Q, now);

  const musicGain = ctx.createGain();
  musicGain.gain.value = 0;
  musicGain.gain.setValueAtTime(0, now);

  const duckGain = ctx.createGain();
  duckGain.gain.value = 1;
  duckGain.gain.setValueAtTime(1, now);

  melodicFilter.connect(musicGain);
  shakerFilter.connect(musicGain);
  rimFilter.connect(musicGain);
  musicGain.connect(duckGain);
  duckGain.connect(ctx.destination);

  bus = {
    ctx,
    melodicFilter,
    shakerFilter,
    rimFilter,
    musicGain,
    duckGain,
    noiseBuffer: createNoiseBuffer(ctx),
  };

  return bus;
}

function scheduleOscVoice(
  ctx: AudioContext,
  destination: AudioNode,
  opts: {
    type: OscillatorType;
    frequency: number;
    endFrequency?: number;
    startTime: number;
    duration: number;
    gain: number;
    attack: number;
  },
): void {
  const { type, frequency, endFrequency, startTime, duration, gain, attack } = opts;
  const osc = ctx.createOscillator();
  const gainNode = ctx.createGain();

  osc.type = type;
  osc.frequency.setValueAtTime(frequency, startTime);
  if (endFrequency !== undefined && endFrequency !== frequency) {
    osc.frequency.exponentialRampToValueAtTime(endFrequency, startTime + duration);
  }

  const peakTime = startTime + Math.min(attack, duration * 0.45);
  const endTime = startTime + duration;
  gainNode.gain.setValueAtTime(0.0001, startTime);
  gainNode.gain.linearRampToValueAtTime(gain, peakTime);
  gainNode.gain.exponentialRampToValueAtTime(0.0001, endTime);

  osc.connect(gainNode);
  gainNode.connect(destination);

  osc.onended = () => {
    safeDisconnect(osc);
    safeDisconnect(gainNode);
  };

  osc.start(startTime);
  osc.stop(endTime + 0.015);
}

/** 1. Acordes cálidos tipo piano eléctrico (comping bossa nova). */
function scheduleElectricPianoChord(
  activeBus: MusicBus,
  chord: readonly number[],
  startTime: number,
  duration: number,
  velocity: number,
): void {
  const perNoteGain = (0.145 * velocity) / Math.max(1, chord.length / 3);
  chord.forEach((freq, idx) => {
    const noteStart = startTime + idx * 0.007;
    scheduleOscVoice(activeBus.ctx, activeBus.melodicFilter, {
      type: 'triangle',
      frequency: freq,
      startTime: noteStart,
      duration,
      gain: perNoteGain,
      attack: 0.018,
    });
    // Armónico suave de campana tipo piano eléctrico en el ataque
    scheduleOscVoice(activeBus.ctx, activeBus.melodicFilter, {
      type: 'sine',
      frequency: freq * 2,
      startTime: noteStart,
      duration: Math.min(duration * 0.45, 0.24),
      gain: perNoteGain * 0.26,
      attack: 0.012,
    });
  });
}

/** 2. Bajo ligero bossa nova (fundamental y quinta sin subgraves excesivos). */
function scheduleBassNote(
  activeBus: MusicBus,
  frequency: number,
  startTime: number,
  duration: number,
  velocity: number,
): void {
  scheduleOscVoice(activeBus.ctx, activeBus.melodicFilter, {
    type: 'sine',
    frequency,
    startTime,
    duration,
    gain: 0.36 * velocity,
    attack: 0.014,
  });
  scheduleOscVoice(activeBus.ctx, activeBus.melodicFilter, {
    type: 'triangle',
    frequency,
    startTime,
    duration: duration * 0.78,
    gain: 0.1 * velocity,
    attack: 0.016,
  });
}

/** 3. Melodía alegre tipo marimba/vibráfono. */
function scheduleMelodyNote(
  activeBus: MusicBus,
  frequency: number,
  startTime: number,
  duration: number,
  velocity: number,
): void {
  scheduleOscVoice(activeBus.ctx, activeBus.melodicFilter, {
    type: 'sine',
    frequency,
    startTime,
    duration,
    gain: 0.28 * velocity,
    attack: 0.008,
  });
  // Ligero brillo de baqueta de madera en el ataque
  scheduleOscVoice(activeBus.ctx, activeBus.melodicFilter, {
    type: 'triangle',
    frequency: frequency * 2,
    startTime,
    duration: Math.min(duration * 0.32, 0.11),
    gain: 0.075 * velocity,
    attack: 0.005,
  });
}

/** 4a. Percusión sutil: escobilla/shaker con buffer de ruido reutilizable. */
function scheduleShaker(
  activeBus: MusicBus,
  startTime: number,
  accent: number,
): void {
  const { ctx, noiseBuffer, shakerFilter } = activeBus;
  const source = ctx.createBufferSource();
  const gainNode = ctx.createGain();
  const duration = 0.044;
  const endTime = startTime + duration;

  source.buffer = noiseBuffer;
  gainNode.gain.setValueAtTime(0.0001, startTime);
  gainNode.gain.linearRampToValueAtTime(0.115 * accent, startTime + 0.006);
  gainNode.gain.exponentialRampToValueAtTime(0.0001, endTime);

  source.connect(gainNode);
  gainNode.connect(shakerFilter);

  source.onended = () => {
    safeDisconnect(source);
    safeDisconnect(gainNode);
  };

  source.start(startTime);
  source.stop(endTime + 0.01);
}

/** 4b. Percusión sutil: toque suave de clave/rim en acentos bossa. */
function scheduleRim(
  activeBus: MusicBus,
  startTime: number,
  accent: number,
): void {
  scheduleOscVoice(activeBus.ctx, activeBus.rimFilter, {
    type: 'triangle',
    frequency: 1380,
    endFrequency: 760,
    startTime,
    duration: 0.026,
    gain: 0.15 * accent,
    attack: 0.002,
  });
}

function scheduleStep(activeBus: MusicBus, step: number, time: number): void {
  const safeTime = Math.max(time, activeBus.ctx.currentTime + 0.002);
  const barIndex = Math.floor(step / 8);
  const stepInBar = step % 8;
  const stepInPair = step % 16;
  const harmony = BAR_HARMONY[barIndex];

  // Capa 1: Comping bossa nova (acordes cálidos)
  const compingHit = COMPING_PATTERN[stepInPair];
  if (compingHit) {
    scheduleElectricPianoChord(
      activeBus,
      harmony.chord,
      safeTime,
      compingHit.steps * STEP_DURATION_S,
      compingHit.velocity,
    );
  }

  // Capa 2: Bajo ligero bossa nova (fundamental, anticipación, quinta, paso)
  if (stepInBar === 0) {
    scheduleBassNote(activeBus, harmony.bassRoot, safeTime, STEP_DURATION_S * 2.65, 1.0);
  } else if (stepInBar === 3) {
    scheduleBassNote(activeBus, harmony.bassFifth, safeTime, STEP_DURATION_S * 0.85, 0.72);
  } else if (stepInBar === 4) {
    scheduleBassNote(activeBus, harmony.bassFifth, safeTime, STEP_DURATION_S * 2.55, 0.92);
  } else if (stepInBar === 7) {
    scheduleBassNote(activeBus, harmony.bassPickup, safeTime, STEP_DURATION_S * 0.85, 0.68);
  }

  // Capa 3: Melodía alegre tipo marimba/vibráfono
  const melodyEvent = MELODY_EVENTS[step];
  if (melodyEvent) {
    scheduleMelodyNote(
      activeBus,
      melodyEvent.freq,
      safeTime,
      melodyEvent.steps * STEP_DURATION_S,
      melodyEvent.velocity ?? 0.88,
    );
  }

  // Capa 4: Percusión muy sutil (shaker + clave/rim)
  const shakerAccent = SHAKER_PATTERN[stepInBar];
  if (shakerAccent > 0) {
    scheduleShaker(activeBus, safeTime, shakerAccent);
  }

  const rimAccent = RIM_PATTERN[stepInPair];
  if (rimAccent > 0) {
    scheduleRim(activeBus, safeTime, rimAccent);
  }
}

function schedulerTick(): void {
  if (!isPlaying) return;
  const ctx = getAudioContext();
  if (!ctx || ctx.state !== 'running') {
    stopBackgroundMusic(true);
    return;
  }

  try {
    const isSameContext = bus !== null && bus.ctx === ctx;
    const activeBus = ensureBus(ctx);
    const now = ctx.currentTime;

    // Protección contra ráfagas tras throttling o vuelta desde segundo plano
    if (!isSameContext || nextStepTime < now - STALE_STEP_THRESHOLD_S) {
      nextStepTime = now + RECOVERY_OFFSET_S;
    }

    const horizon = now + SCHEDULE_AHEAD_S;
    while (nextStepTime < horizon) {
      scheduleStep(activeBus, currentStep, nextStepTime);
      currentStep = (currentStep + 1) % TOTAL_STEPS;
      nextStepTime += STEP_DURATION_S;
    }
  } catch {
    // Nunca interrumpir la partida por errores puntuales de Web Audio
  }
}

/** Arranca o reanuda el bucle de música de fondo con fade-in suave si el AudioContext está 'running'. */
export function startBackgroundMusic(): void {
  const ctx = getAudioContext();
  if (!ctx || ctx.state !== 'running') return;

  // Idempotencia: nunca lanzar dos bucles paralelos (incluido React StrictMode)
  if (isPlaying && schedulerTimerId !== null && bus?.ctx === ctx) {
    return;
  }

  try {
    const isSameContext = bus !== null && bus.ctx === ctx;
    const activeBus = ensureBus(ctx);
    const now = ctx.currentTime;

    if (schedulerTimerId !== null) {
      window.clearInterval(schedulerTimerId);
      schedulerTimerId = null;
    }

    if (
      !isSameContext ||
      nextStepTime < now + RECOVERY_OFFSET_S ||
      nextStepTime > now + SCHEDULE_AHEAD_S + STEP_DURATION_S
    ) {
      nextStepTime = now + RECOVERY_OFFSET_S;
    }

    // Asegura que duckGain recupere a 1.0 si el contexto se suspendió en mitad de un duck
    const duckParam = activeBus.duckGain.gain;
    const currentDuck = clampGain(duckParam.value);
    duckParam.cancelScheduledValues(now);
    duckParam.setValueAtTime(currentDuck, now);
    if (currentDuck < 0.999) {
      duckParam.linearRampToValueAtTime(1, now + 0.04);
    }
    duckReleaseAt = 0;

    // Fade-in suave sobre musicGain
    const musicParam = activeBus.musicGain.gain;
    const currentMusic = isSameContext ? clampGain(musicParam.value) : 0;
    musicParam.cancelScheduledValues(now);
    musicParam.setValueAtTime(currentMusic, now);
    musicParam.linearRampToValueAtTime(MUSIC_BASE_GAIN, now + FADE_IN_S);

    isPlaying = true;
    schedulerTick();
    schedulerTimerId = window.setInterval(schedulerTick, LOOKAHEAD_INTERVAL_MS);
  } catch {
    isPlaying = false;
    if (schedulerTimerId !== null) {
      window.clearInterval(schedulerTimerId);
      schedulerTimerId = null;
    }
  }
}

/** Detiene el planificador de música con fade-out suave (o corte rápido si immediate === true). */
export function stopBackgroundMusic(immediate = false): void {
  if (schedulerTimerId !== null) {
    window.clearInterval(schedulerTimerId);
    schedulerTimerId = null;
  }
  isPlaying = false;

  if (!bus || bus.ctx.state === 'closed') return;

  try {
    const now = bus.ctx.currentTime;
    const musicParam = bus.musicGain.gain;
    const currentMusic = clampGain(musicParam.value);
    musicParam.cancelScheduledValues(now);
    if (bus.ctx.state !== 'running') {
      musicParam.value = 0;
      musicParam.setValueAtTime(0, now);
      return;
    }
    const fadeDuration = immediate ? IMMEDIATE_FADE_OUT_S : FADE_OUT_S;
    musicParam.setValueAtTime(currentMusic, now);
    musicParam.linearRampToValueAtTime(0, now + fadeDuration);
  } catch {
    // Ignore Web Audio ramp errors during teardown
  }
}

/** Atenúa brevemente la música durante holdMs y la recupera suavemente. */
export function duckBackgroundMusic(holdMs: number): void {
  if (!isPlaying) return;
  const ctx = getAudioContext();
  if (!ctx || ctx.state !== 'running' || !bus || bus.ctx !== ctx) return;

  try {
    const now = ctx.currentTime;
    const safeHoldS = Math.max(0, holdMs) / 1000;
    const attackEnd = now + DUCK_ATTACK_S;
    const holdEnd = Math.max(duckReleaseAt, attackEnd + safeHoldS);
    duckReleaseAt = holdEnd;

    const duckParam = bus.duckGain.gain;
    const currentDuck = clampGain(duckParam.value);
    duckParam.cancelScheduledValues(now);
    duckParam.setValueAtTime(currentDuck, now);
    duckParam.linearRampToValueAtTime(MUSIC_DUCK_GAIN, attackEnd);
    duckParam.setValueAtTime(MUSIC_DUCK_GAIN, holdEnd);
    duckParam.linearRampToValueAtTime(1, holdEnd + DUCK_RELEASE_S);
  } catch {
    // Ignore Web Audio errors
  }
}

/** Indica si el planificador del bucle musical está activo. */
export function isBackgroundMusicPlaying(): boolean {
  return isPlaying;
}
