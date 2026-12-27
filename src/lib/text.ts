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

/**
 * Clave canónica compacta: sin tildes, minúsculas, solo alfanuméricos y sin espacios
 * ("Camión" == "camion", "Pez espada" == "pezespada").
 */
export function toWordKey(str: string): string {
  return normalizeWord(str).replace(/\s+/g, '');
}

const LEADING_ARTICLES: ReadonlySet<string> = new Set([
  'el',
  'la',
  'los',
  'las',
  'un',
  'una',
  'unos',
  'unas',
]);

/**
 * Normalizes and splits into tokens, stripping a single common Spanish leading
 * article only when there are 2+ tokens (so single-word secrets like "uña" ->
 * "una" are never emptied).
 */
function tokenizeWithoutLeadingArticle(str: string): string[] {
  const normalized = normalizeWord(str);
  if (!normalized) return [];
  const tokens = normalized.split(' ');
  if (tokens.length >= 2 && LEADING_ARTICLES.has(tokens[0])) {
    return tokens.slice(1);
  }
  return tokens;
}

/** Regular Spanish plural forms for a normalized token of 3+ characters. */
function expandPluralForms(token: string): string[] {
  if (token.length < 3) return [];
  const last = token[token.length - 1];
  if (last === 'z') return [`${token.slice(0, -1)}ces`];
  if (last === 'a' || last === 'e' || last === 'o') return [`${token}s`];
  if (last === 'i' || last === 'u') return [`${token}s`, `${token}es`];
  if (
    last === 'd' ||
    last === 'j' ||
    last === 'l' ||
    last === 'n' ||
    last === 'r' ||
    last === 's' ||
    last === 'y'
  ) {
    return [`${token}es`];
  }
  if (last >= 'a' && last <= 'z') return [`${token}s`];
  return [];
}

/** True when two normalized tokens are equal or one is a regular plural of the other. */
function tokensMatchWithPlural(a: string, b: string): boolean {
  if (a === b) return true;
  return expandPluralForms(a).includes(b) || expandPluralForms(b).includes(a);
}

/**
 * Builds compact variants (including regular plurals) for close-guess comparison.
 * Expands plurals per token up to 2 terms (max 9 variants); for 3+ terms only
 * expands the joined compact form.
 */
function buildCompactVariants(tokens: readonly string[]): string[] {
  if (tokens.length === 0) return [];
  if (tokens.length === 1) {
    return [tokens[0], ...expandPluralForms(tokens[0])];
  }
  if (tokens.length === 2) {
    const first = [tokens[0], ...expandPluralForms(tokens[0])];
    const second = [tokens[1], ...expandPluralForms(tokens[1])];
    const variants = new Set<string>();
    for (const a of first) {
      for (const b of second) {
        variants.add(a + b);
      }
    }
    return [...variants];
  }
  const compact = tokens.join('');
  return [compact, ...expandPluralForms(compact)];
}

export function isCorrectGuess(guess: string, secret: string): boolean {
  const guessTokens = tokenizeWithoutLeadingArticle(guess);
  const secretTokens = tokenizeWithoutLeadingArticle(secret);
  if (guessTokens.length === 0 || secretTokens.length === 0) return false;

  const guessCompact = guessTokens.join('');
  const secretCompact = secretTokens.join('');
  if (tokensMatchWithPlural(guessCompact, secretCompact)) return true;

  if (guessTokens.length === secretTokens.length && secretTokens.length >= 2) {
    return guessTokens.every((token, index) => tokensMatchWithPlural(token, secretTokens[index]));
  }

  return false;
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

/**
 * True when the guess is wrong (not accepted by `isCorrectGuess`) and close to
 * the secret word after stripping leading articles and allowing regular plural
 * variants: disabled for <= 4 letters, distance 1 for 5-6 letters, <= 2 for 7+.
 */
export function isCloseGuess(guess: string, secret: string): boolean {
  const guessTokens = tokenizeWithoutLeadingArticle(guess);
  const secretTokens = tokenizeWithoutLeadingArticle(secret);
  if (guessTokens.length === 0 || secretTokens.length === 0) return false;
  if (isCorrectGuess(guess, secret)) return false;

  const secretCompact = secretTokens.join('');
  if (secretCompact.length <= 4) return false;

  const maxDist = secretCompact.length <= 6 ? 1 : 2;
  const guessVariants = buildCompactVariants(guessTokens);
  const secretVariants = buildCompactVariants(secretTokens);

  for (const g of guessVariants) {
    for (const s of secretVariants) {
      if (levenshtein(g, s) <= maxDist) return true;
    }
  }
  return false;
}
