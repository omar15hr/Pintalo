import { describe, expect, it } from 'vitest';
import { isCloseGuess, isCorrectGuess, normalizeWord, toWordKey } from '../text';

describe('normalizeWord & toWordKey', () => {
  it('normalizes case, diacritics, punctuation and extra spaces', () => {
    expect(normalizeWord('  ¡Camión   de  Bomberos! ')).toBe('camion de bomberos');
    expect(normalizeWord('Pingüino / Ñandú')).toBe('pinguino nandu');
  });

  it('produces compact canonical word keys without spaces', () => {
    expect(toWordKey('Pez espada')).toBe('pezespada');
    expect(toWordKey('  Camión ')).toBe('camion');
  });
});

describe('isCorrectGuess', () => {
  it('matches case, accents, spaces and leading Spanish articles symmetrically', () => {
    expect(isCorrectGuess('Jirafa', 'jirafa')).toBe(true);
    expect(isCorrectGuess('el camion', 'Camión')).toBe(true);
    expect(isCorrectGuess('la montaña rusa', 'montaña rusa')).toBe(true);
    expect(isCorrectGuess('pez espada', 'un pez espada')).toBe(true);
    expect(isCorrectGuess('pezespada', 'pez espada')).toBe(true);
  });

  it('does not strip single-word secrets that normalize to an article (e.g. uña -> una)', () => {
    expect(isCorrectGuess('uña', 'uña')).toBe(true);
    expect(isCorrectGuess('una', 'uña')).toBe(true);
    expect(isCorrectGuess('', 'uña')).toBe(false);
  });

  it('matches regular Spanish plurals bidirectionally', () => {
    expect(isCorrectGuess('peces', 'pez')).toBe(true);
    expect(isCorrectGuess('lapiz', 'lápices')).toBe(true);
    expect(isCorrectGuess('jirafas', 'jirafa')).toBe(true);
    expect(isCorrectGuess('camiones', 'camión')).toBe(true);
    expect(isCorrectGuess('reyes', 'rey')).toBe(true);
    expect(isCorrectGuess('perros calientes', 'perro caliente')).toBe(true);
  });

  it('avoids false positives like sal vs sale or unrelated short words', () => {
    expect(isCorrectGuess('sal', 'sale')).toBe(false);
    expect(isCorrectGuess('sale', 'sal')).toBe(false);
    expect(isCorrectGuess('pato', 'gato')).toBe(false);
  });
});

describe('isCloseGuess', () => {
  it('is always false for correct guesses and short words (<= 4 letters)', () => {
    expect(isCloseGuess('jirafas', 'jirafa')).toBe(false);
    expect(isCloseGuess('pato', 'gato')).toBe(false);
    expect(isCloseGuess('luna', 'lupa')).toBe(false);
  });

  it('requires Levenshtein distance 1 for 5-6 letter secrets', () => {
    expect(isCloseGuess('jirafe', 'jirafa')).toBe(true);
    expect(isCloseGuess('jirxxx', 'jirafa')).toBe(false);
    expect(isCloseGuess('la jirafe', 'jirafa')).toBe(true);
  });

  it('allows Levenshtein distance up to 2 for 7+ letter secrets including plurals', () => {
    expect(isCloseGuess('elefnte', 'elefante')).toBe(true);
    expect(isCloseGuess('elefntes', 'elefante')).toBe(true);
    expect(isCloseGuess('dinosaurios', 'dinosaurio')).toBe(false); // exact plural -> correct
    expect(isCloseGuess('perrito', 'elefante')).toBe(false);
  });
});
