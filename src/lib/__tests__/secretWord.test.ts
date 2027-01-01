import { describe, expect, it } from 'vitest';
import {
  countSecretWordLetters,
  normalizeSecretWord,
  validateSecretWord,
} from '../secretWord';

describe('secretWord normalization & validation', () => {
  it('normalizes NFD decomposed accents, mobile double-space periods, and hyphens', () => {
    // Decomposed NFD "Camio\u0301n" -> precomposed NFC "Camión"
    const nfd = 'Camio\u0301n';
    expect(normalizeSecretWord(nfd)).toBe('Camión');
    expect(countSecretWordLetters(normalizeSecretWord(nfd))).toBe(6);
    expect(validateSecretWord(nfd).isValid).toBe(true);

    // Mobile double-space trailing period & mid-phrase period
    expect(normalizeSecretWord('Jirafa. ')).toBe('Jirafa');
    expect(validateSecretWord('Jirafa. ').isValid).toBe(true);
    expect(normalizeSecretWord('Oso. polar.')).toBe('Oso polar');
    expect(validateSecretWord('Oso. polar.').isValid).toBe(true);

    // Hyphenated compound words
    expect(normalizeSecretWord('Ping-pong')).toBe('Ping pong');
    expect(validateSecretWord('Ping-pong').isValid).toBe(true);
  });

  it('accepts 1, 2, and 3-word Spanish terms up to 20 letters', () => {
    expect(validateSecretWord('Sol').isValid).toBe(true);
    expect(validateSecretWord('Pez espada').isValid).toBe(true);
    expect(validateSecretWord('Estrella de mar').isValid).toBe(true);
    expect(validateSecretWord('Cepillo de dientes').isValid).toBe(true);
    expect(validateSecretWord('Gafas de sol').isValid).toBe(true);
  });

  it('provides clear liveError and submitError for invalid or already-used words', () => {
    const used = new Set(['jirafa', 'estrellademar']);

    const repeated = validateSecretWord('Jirafa.', used);
    expect(repeated.isValid).toBe(false);
    expect(repeated.isAlreadyUsed).toBe(true);
    expect(repeated.liveError).toContain('ya se jugó');

    const tooShort = validateSecretWord('Fe');
    expect(tooShort.isValid).toBe(false);
    expect(tooShort.liveError).toBeNull();
    expect(tooShort.submitError).toContain('al menos 3 letras');

    const withDigits = validateSecretWord('Casa 2');
    expect(withDigits.isValid).toBe(false);
    expect(withDigits.liveError).toContain('sin números ni símbolos');

    const tooManyWords = validateSecretWord('Uno dos tres cuatro');
    expect(tooManyWords.isValid).toBe(false);
    expect(tooManyWords.liveError).toContain('Máximo 3 palabras');

    const tooLong = validateSecretWord('Electroencefalografista');
    expect(tooLong.isValid).toBe(false);
    expect(tooLong.liveError).toContain('Máximo 20 letras');
  });
});
