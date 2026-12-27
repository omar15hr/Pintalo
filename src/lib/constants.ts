export const MIN_PLAYERS = 3;
export const MIN_TEAM_PLAYERS = 4;
export const MAX_PLAYERS = 12;
export const NICKNAME_MAX_LENGTH = 20;
export const NICKNAME_STORAGE_KEY = 'pintalo:nickname:v1';
export const SESSION_STORAGE_KEY = 'pintalo:session:v1';
export const SOUND_STORAGE_KEY = 'pintalo:sound:v1';

export const ROOM_CODE_LENGTH = 4;
export const ROOM_CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ';

export const PRESENCE_SYNC_TIMEOUT_MS = 3000;
export const MAX_CREATE_RETRIES = 3;
/** How long a returning player waits for the host to answer `room:rejoin_request`. */
export const REJOIN_TIMEOUT_MS = 4000;
/** Cadencia e intentos automáticos de `game:state_request` al entrar o volver a una partida. */
export const STATE_REQUEST_RETRY_MS = 2000;
export const STATE_REQUEST_MAX_ATTEMPTS = 3;
/** Margen máximo esperando `turn:sync` o `turn:next` tras recibir `game:state` antes de ofrecer reintento. */
export const REJOIN_STUCK_FALLBACK_MS = 10000;

/** Duración fija de cada turno de dibujo en segundos. */
export const DEFAULT_TURN_DURATION = 90;
export const TOTAL_ROUNDS_OPTIONS = [1, 2, 3] as const;
/** Valor por defecto de veces que dibuja cada jugador al crear una sala. */
export const DRAWS_PER_PLAYER = 3;
export const DEFAULT_TOTAL_ROUNDS = DRAWS_PER_PLAYER;
/** Temática fija para sugerencias y palabras automáticas. */
export const DEFAULT_WORD_CATEGORY = 'variado' as const;
export const DEFAULT_GAME_MODE = 'classic' as const;
/** Duración de la pantalla de presentación de equipos antes del turno 0. */
export const TEAM_INTRO_SECONDS = 4;
export const CHOOSE_WORD_SECONDS = 30;
export const TURN_SUMMARY_SECONDS = 6;
/** Pausa con el lienzo congelado tras un acierto o al acabarse el tiempo. */
export const GUESS_REVEAL_MS = 2500;
/** Puntuación del acertante según rapidez: 100..220 (SPEC 22). */
export const GUESSER_BASE_POINTS = 100;
export const GUESSER_SPEED_BONUS = 120;
/** Puntuación del dibujante según rapidez del acierto: 80..180 (SPEC 22). */
export const DRAWER_BASE_POINTS = 80;
export const DRAWER_SPEED_BONUS = 100;
/** Premio por quedarse cerca sin ganar el turno (SPEC 09). */
export const NEAR_MISS_POINTS = 10;

/** Pistas de letras (SPEC 08): máximo por turno y fracción del turno transcurrida en que sale cada una. */
export const MAX_HINTS = 2;
export const HINT_THRESHOLDS = [0.5, 0.75] as const;

/**
 * Teclado del móvil (SPEC 13): se da por abierto si, con el campo enfocado, la
 * altura visible baja al menos esto respecto a la de referencia.
 */
export const KEYBOARD_MIN_DROP_PX = 120;
/** Duración de la etiqueta `¡casi!` junto al campo con el teclado abierto. */
export const CLOSE_HINT_MS = 3000;
/** Tiempo mínimo entre dos intentos enviados por el mismo jugador (SPEC 21). */
export const GUESS_COOLDOWN_MS = 1200;
/**
 * Intervalo mínimo aceptado en recepción entre dos intentos incorrectos del
 * mismo jugador (menor que GUESS_COOLDOWN_MS para absorber latencia de red).
 */
export const GUESS_RECEIVE_MIN_INTERVAL_MS = 800;

/** Máximo de entradas centinela con gesto real para absorber «Atrás» seguidos (SPEC 15). */
export const BACK_GUARD_MAX_DEPTH = 3;
/** Margen para detectar que history.back() no pudo cerrar una pestaña sin historial previo. */
export const EXIT_FALLBACK_DELAY_MS = 300;

/** Fracción del tiempo restante a partir de la cual el reloj pasa a naranja y a rojo. */
export const TIME_WARNING_RATIO = 0.5;
export const TIME_URGENT_RATIO = 0.25;
/** Últimos segundos con tic-tac sonoro en dibujo y elección de palabra (SPEC 24). */
export const COUNTDOWN_TICK_SECONDS = 5;

/** Cadencia de envío por lotes de puntos en vivo durante un trazo. */
export const STROKE_STREAM_FLUSH_MS = 40;
/** Distancia euclidiana mínima normalizada (0..1) para conservar un punto consecutivo. */
export const STROKE_MIN_POINT_DISTANCE = 0.004;
/** Ventana de confirmación en dos toques del botón «Limpiar lienzo». */
export const CLEAR_CONFIRM_TIMEOUT_MS = 3000;

/**
 * Un color por jugador, sin repetir hasta los 12. Los primeros (las partidas más
 * comunes) son los que mejor se distinguen entre sí, también con daltonismo.
 */
export const AVATAR_COLORS = [
  '#FED838',
  '#5E9EFD',
  '#F76CC2',
  '#5BF3F8',
  '#56B926',
  '#FFB3A3',
  '#C9BBFF',
  '#FF8516',
  '#7DFBA0',
  '#2EB88F',
  '#FE6175',
  '#B9D06B',
] as const;

/** Cada letra del código tiene su pintura, igual en el lobby que al escribirlo. */
export const ROOM_CODE_COLORS = [
  'var(--color-sun)',
  'var(--color-pink)',
  'var(--color-mint)',
  'var(--color-tangerine)',
] as const;

export const DRAWING_COLORS = [
  { id: 'ink', hex: '#1D1B2E', label: 'Negro' },
  { id: 'red', hex: '#F0263C', label: 'Rojo' },
  { id: 'yellow', hex: '#FFC400', label: 'Amarillo' },
  { id: 'green', hex: '#12B552', label: 'Verde' },
  { id: 'blue', hex: '#1F6BFF', label: 'Azul' },
  { id: 'brown', hex: '#9A5526', label: 'Marrón' },
] as const;

export const BRUSH_SIZES = [
  { id: 'sm', size: 3, dotPx: 5, label: 'Fino' },
  { id: 'md', size: 7, dotPx: 10, label: 'Medio' },
  { id: 'lg', size: 14, dotPx: 16, label: 'Grueso' },
] as const;

export function getAvatarColor(index: number): string {
  return AVATAR_COLORS[index % AVATAR_COLORS.length];
}
