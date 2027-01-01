import { ROOM_CODE_ALPHABET, ROOM_CODE_LENGTH } from './constants';

const VALID_CODE_REGEX = new RegExp(`^[${ROOM_CODE_ALPHABET}]{${ROOM_CODE_LENGTH}}$`);

export function generateRoomCode(): string {
  const bytes = new Uint8Array(ROOM_CODE_LENGTH);
  crypto.getRandomValues(bytes);

  let code = '';
  for (let i = 0; i < ROOM_CODE_LENGTH; i++) {
    code += ROOM_CODE_ALPHABET[bytes[i] % ROOM_CODE_ALPHABET.length];
  }
  return code;
}

export function normalizeRoomCode(input: string): string {
  return input
    .trim()
    .toUpperCase()
    .replace(/[^A-Z]/g, '')
    .slice(0, ROOM_CODE_LENGTH);
}

export function isValidRoomCode(code: string): boolean {
  return VALID_CODE_REGEX.test(code);
}

export interface RoomCodeEditResult {
  slots: string[];
  focusIndex: number;
}

/**
 * Aplica un cambio en la casilla `index` del código de sala:
 * - Si la casilla ya tenía una letra y se escribe otra encima, reemplaza solo esa casilla
 *   y avanza el foco sin sobrescribir la casilla siguiente.
 * - Si se pegan o autocompletan varias letras, las reparte desde la casilla 0 (si son 4+)
 *   o desde `index`.
 */
export function applyRoomCodeInput(
  prevSlots: readonly string[],
  index: number,
  rawValue: string,
): RoomCodeEditResult {
  const next = Array.from({ length: ROOM_CODE_LENGTH }, (_, i) => prevSlots[i] ?? '');
  const safeIndex = Math.max(0, Math.min(ROOM_CODE_LENGTH - 1, index));
  const prevChar = next[safeIndex] ?? '';
  let letters = rawValue.trim().toUpperCase().replace(/[^A-Z]/g, '');

  if (letters.length === 0) {
    next[safeIndex] = '';
    return { slots: next, focusIndex: safeIndex };
  }

  if (
    prevChar.length === 1 &&
    letters.length === 2 &&
    (letters[0] === prevChar || letters[1] === prevChar)
  ) {
    const replacement = letters[0] === prevChar ? letters[1] : letters[0];
    next[safeIndex] = replacement;
    return {
      slots: next,
      focusIndex: Math.min(safeIndex + 1, ROOM_CODE_LENGTH - 1),
    };
  }

  if (letters.length === 1) {
    next[safeIndex] = letters[0];
    return {
      slots: next,
      focusIndex: Math.min(safeIndex + 1, ROOM_CODE_LENGTH - 1),
    };
  }

  if (prevChar.length === 1 && letters.length > ROOM_CODE_LENGTH) {
    if (letters.startsWith(prevChar)) {
      letters = letters.slice(1);
    } else if (letters.endsWith(prevChar)) {
      letters = letters.slice(0, -1);
    }
  }

  const startIndex = letters.length >= ROOM_CODE_LENGTH ? 0 : safeIndex;
  let lastWritten = startIndex;
  for (
    let offset = 0;
    offset < letters.length && startIndex + offset < ROOM_CODE_LENGTH;
    offset++
  ) {
    next[startIndex + offset] = letters[offset];
    lastWritten = startIndex + offset;
  }

  const focusIndex = Math.min(
    lastWritten + 1 < ROOM_CODE_LENGTH && !next[lastWritten + 1]
      ? lastWritten + 1
      : lastWritten,
    ROOM_CODE_LENGTH - 1,
  );
  return { slots: next, focusIndex };
}
