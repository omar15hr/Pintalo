export const MIN_PLAYERS = 3;
export const MAX_PLAYERS = 12;
export const NICKNAME_MAX_LENGTH = 20;
export const NICKNAME_STORAGE_KEY = 'pintalo:nickname:v1';
export const SESSION_STORAGE_KEY = 'pintalo:session:v1';

export const ROOM_CODE_LENGTH = 4;
export const ROOM_CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ';

export const PRESENCE_SYNC_TIMEOUT_MS = 3000;
export const MAX_CREATE_RETRIES = 3;
/** How long a returning player waits for the host to answer `room:rejoin_request`. */
export const REJOIN_TIMEOUT_MS = 4000;

export const TURN_DURATION_OPTIONS = [60, 75, 90] as const;
export const DEFAULT_TURN_DURATION = 75;
export const DEFAULT_TOTAL_ROUNDS = 3;
export const CHOOSE_WORD_SECONDS = 20;
export const TURN_SUMMARY_SECONDS = 4;
/** Pausa con el lienzo congelado tras un acierto o al acabarse el tiempo. */
export const GUESS_REVEAL_MS = 2500;
/** Premio por quedarse cerca sin ganar el turno (SPEC 09). */
export const NEAR_MISS_POINTS = 10;

/** Pistas de letras (SPEC 08): máximo por turno y fracción del turno transcurrida en que sale cada una. */
export const MAX_HINTS = 2;
export const HINT_THRESHOLDS = [0.5, 0.75] as const;

/** Reacciones con emoji (SPEC 10). */
export const REACTION_DURATION_MS = 1800;
export const REACTION_COOLDOWN_MS = 1000;
export const MAX_VISIBLE_REACTIONS = 12;

export const AVATAR_COLORS = [
  '#FFE600',
  '#00E5D0',
  '#FF7A5C',
  '#A98BFF',
  '#8CF03C',
  '#FFA826',
  '#4DB8FF',
  '#FF6EC7',
] as const;

export const DRAWING_COLORS = [
  { id: 'ink', hex: '#1D1B2E', label: 'Negro' },
  { id: 'coral', hex: '#F0003C', label: 'Rojo' },
  { id: 'sun', hex: '#FFD500', label: 'Amarillo' },
  { id: 'green', hex: '#00C853', label: 'Verde' },
  { id: 'blue', hex: '#0066FF', label: 'Azul' },
  { id: 'ochre', hex: '#C9862B', label: 'Marrón' },
] as const;

export const BRUSH_SIZES = [
  { id: 'sm', size: 3, dotPx: 5, label: 'Fino' },
  { id: 'md', size: 7, dotPx: 10, label: 'Medio' },
  { id: 'lg', size: 14, dotPx: 16, label: 'Grueso' },
] as const;

export function getAvatarColor(index: number): string {
  return AVATAR_COLORS[index % AVATAR_COLORS.length];
}
