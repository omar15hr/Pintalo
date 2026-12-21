import { HINT_THRESHOLDS, MAX_HINTS } from './constants';
import { normalizeWord } from './text';

/** Número de pistas que admite la palabra: min(2, floor(letras / 3)). */
export function getHintCount(word: string): number {
  const letters = word.trim().replace(/\s+/g, '').length;
  return Math.min(MAX_HINTS, Math.floor(letters / 3));
}

/** FNV-1a de 32 bits: hash sencillo y estable entre navegadores. */
function hashString(str: string): number {
  let hash = 0x811c9dc5;
  for (let i = 0; i < str.length; i++) {
    hash ^= str.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0;
}

/** Generador pseudoaleatorio mulberry32: devuelve números en [0, 1). */
function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Posiciones (índices sobre word.trim().split('')) de las letras que se
 * revelan, en orden de revelado. Determinista para (word, turnIndex).
 * Solo se eligen caracteres cuya forma normalizada es una letra a-z, así que
 * nunca se revela un espacio, un guion ni un número.
 */
export function getHintPositions(word: string, turnIndex: number): number[] {
  const hintCount = getHintCount(word);
  if (hintCount === 0) return [];

  const chars = word.trim().split('');
  const candidates: number[] = [];
  chars.forEach((ch, idx) => {
    if (/^[a-z]$/.test(normalizeWord(ch))) candidates.push(idx);
  });

  const random = mulberry32(hashString(`${normalizeWord(word)}#${turnIndex}`));
  for (let i = candidates.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [candidates[i], candidates[j]] = [candidates[j], candidates[i]];
  }
  return candidates.slice(0, hintCount);
}

/** Cuántas pistas están visibles con el tiempo restante: 0, 1 o 2. */
export function getVisibleHintCount(
  hintCount: number,
  secondsLeft: number,
  totalSeconds: number,
): number {
  if (hintCount <= 0 || totalSeconds <= 0) return 0;
  const elapsed = (totalSeconds - secondsLeft) / totalSeconds;
  const reached = HINT_THRESHOLDS.filter((threshold) => elapsed >= threshold).length;
  return Math.min(hintCount, reached);
}
