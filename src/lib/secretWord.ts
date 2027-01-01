import { toWordKey } from './text';

export const MIN_SECRET_WORD_LETTERS = 3;
export const MAX_SECRET_WORD_LETTERS = 20;
export const MAX_SECRET_WORDS = 3;
export const SECRET_WORD_INPUT_MAX_LENGTH = 26;

const LETTERS_ONLY_TOKEN_REGEX = /^[A-Za-zÁÉÍÓÚÜÑáéíóúüñ]+$/;

export interface SecretWordValidation {
  normalized: string;
  letterCount: number;
  wordCount: number;
  isValid: boolean;
  isAlreadyUsed: boolean;
  /** Error inmediato mientras se escribe (repetida, símbolos/números, exceso de letras o palabras). */
  liveError: string | null;
  /** Error al intentar confirmar la palabra (incluye longitud mínima). */
  submitError: string | null;
}

/**
 * Normaliza la palabra escrita por el dibujante:
 * - Unifica acentos Unicode en NFC (evita rechazos por tildes descompuestas en iOS/macOS/Android).
 * - Limpia caracteres invisibles, convierte guiones en espacios y absorbe el punto automático
 *   que los teclados móviles insertan al pulsar doble espacio ("Jirafa. " -> "Jirafa").
 */
export function normalizeSecretWord(raw: string): string {
  return raw
    .normalize('NFC')
    .replace(/[\u200B-\u200D\uFEFF\u00AD]/g, '')
    .replace(/[\u2010-\u2015-]+/g, ' ')
    .replace(/\.\s+/g, ' ')
    .replace(/^[.,;:!¡?¿"'«»]+|[.,;:!¡?¿"'«»]+$/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

export function countSecretWordLetters(normalizedWord: string): number {
  return normalizedWord.replace(/\s+/g, '').length;
}

export function validateSecretWord(
  raw: string,
  usedWordKeys?: ReadonlySet<string>,
): SecretWordValidation {
  const normalized = normalizeSecretWord(raw);
  if (!normalized) {
    return {
      normalized: '',
      letterCount: 0,
      wordCount: 0,
      isValid: false,
      isAlreadyUsed: false,
      liveError: null,
      submitError: 'Escribe una palabra de 3 a 20 letras.',
    };
  }

  const tokens = normalized.split(' ');
  const wordCount = tokens.length;
  const letterCount = countSecretWordLetters(normalized);
  const hasOnlyValidLetters = tokens.every((token) => LETTERS_ONLY_TOKEN_REGEX.test(token));
  const normalizedKey = toWordKey(normalized);
  const isAlreadyUsed =
    normalizedKey.length > 0 && Boolean(usedWordKeys && usedWordKeys.has(normalizedKey));

  if (isAlreadyUsed) {
    const msg = 'Esa palabra ya se jugó en esta partida. Elige otra.';
    return {
      normalized,
      letterCount,
      wordCount,
      isValid: false,
      isAlreadyUsed: true,
      liveError: msg,
      submitError: msg,
    };
  }

  if (!hasOnlyValidLetters) {
    const msg = 'Usa solo letras, sin números ni símbolos.';
    return {
      normalized,
      letterCount,
      wordCount,
      isValid: false,
      isAlreadyUsed: false,
      liveError: msg,
      submitError: msg,
    };
  }

  if (wordCount > MAX_SECRET_WORDS) {
    const msg = `Máximo ${MAX_SECRET_WORDS} palabras.`;
    return {
      normalized,
      letterCount,
      wordCount,
      isValid: false,
      isAlreadyUsed: false,
      liveError: msg,
      submitError: msg,
    };
  }

  if (letterCount > MAX_SECRET_WORD_LETTERS) {
    const msg = `Máximo ${MAX_SECRET_WORD_LETTERS} letras en total.`;
    return {
      normalized,
      letterCount,
      wordCount,
      isValid: false,
      isAlreadyUsed: false,
      liveError: msg,
      submitError: msg,
    };
  }

  if (letterCount < MIN_SECRET_WORD_LETTERS) {
    return {
      normalized,
      letterCount,
      wordCount,
      isValid: false,
      isAlreadyUsed: false,
      liveError: null,
      submitError: `Escribe al menos ${MIN_SECRET_WORD_LETTERS} letras.`,
    };
  }

  return {
    normalized,
    letterCount,
    wordCount,
    isValid: true,
    isAlreadyUsed: false,
    liveError: null,
    submitError: null,
  };
}
