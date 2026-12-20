/**
 * Normalizes a guess / secret word so typing differences don't matter:
 * - case-insensitive ("Jirafa" == "jirafa")
 * - accent-insensitive ("camión" == "camion", "pingüino" == "pinguino", "ñandú" == "nandu")
 * - ignores punctuation and repeated / surrounding spaces
 */
export function normalizeWord(str: string): string {
  return str
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Compact form used for equality: also ignores spaces ("pez espada" == "pezespada"). */
function compactWord(str: string): string {
  return normalizeWord(str).replace(/\s+/g, '');
}

export function isCorrectGuess(guess: string, secret: string): boolean {
  const s = compactWord(secret);
  return s.length > 0 && compactWord(guess) === s;
}

function levenshtein(a: string, b: string): number {
  if (a === b) return 0;
  if (a.length === 0) return b.length;
  if (b.length === 0) return a.length;

  const prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  const curr = new Array<number>(b.length + 1);

  for (let i = 1; i <= a.length; i++) {
    curr[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      curr[j] = Math.min(prev[j] + 1, curr[j - 1] + 1, prev[j - 1] + cost);
    }
    for (let j = 0; j <= b.length; j++) prev[j] = curr[j];
  }
  return prev[b.length];
}

/** True when the guess is wrong but only by a small typo. */
export function isCloseGuess(guess: string, secret: string): boolean {
  const g = compactWord(guess);
  const s = compactWord(secret);
  if (!g || !s || g === s) return false;
  const dist = levenshtein(g, s);
  return s.length <= 4 ? dist === 1 : dist <= 2;
}
