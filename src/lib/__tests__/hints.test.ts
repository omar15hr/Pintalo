import { describe, expect, it } from 'vitest';
import { getHintCount, getHintPositions, getVisibleHintCount } from '../hints';

describe('hints (SPEC 08)', () => {
  it('computes min(2, floor(letters / 3)) ignoring spaces', () => {
    expect(getHintCount('té')).toBe(0);
    expect(getHintCount('sol')).toBe(1);
    expect(getHintCount('gato')).toBe(1);
    expect(getHintCount('jirafa')).toBe(2);
    expect(getHintCount('pez espada')).toBe(2);
  });

  it('returns deterministic letter positions and never reveals spaces or symbols', () => {
    const word = 'pez espada';
    const first = getHintPositions(word, 3);
    const second = getHintPositions(word, 3);
    expect(first).toEqual(second);
    expect(first).toHaveLength(2);
    for (const idx of first) {
      expect(word[idx]).not.toBe(' ');
    }
  });

  it('reveals hints at 50% and 75% of the turn duration (90s)', () => {
    expect(getVisibleHintCount(2, 90, 90)).toBe(0);
    expect(getVisibleHintCount(2, 46, 90)).toBe(0);
    expect(getVisibleHintCount(2, 45, 90)).toBe(1);
    expect(getVisibleHintCount(2, 23, 90)).toBe(1);
    expect(getVisibleHintCount(2, 22, 90)).toBe(2);
    expect(getVisibleHintCount(1, 10, 90)).toBe(1);
  });
});
