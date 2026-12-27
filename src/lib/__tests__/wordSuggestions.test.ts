import { describe, expect, it } from 'vitest';
import { toWordKey } from '../text';
import {
  WORD_CATEGORY_OPTIONS,
  drawTeamWord,
  drawWordSuggestions,
  getWordCategoryLabel,
  isWordCategory,
  normalizeWordCategory,
} from '../wordSuggestions';

describe('wordSuggestions (SPEC 25 & SPEC 29)', () => {
  it('validates and labels categories with variado default', () => {
    expect(WORD_CATEGORY_OPTIONS).toHaveLength(6);
    expect(isWordCategory('variado')).toBe(true);
    expect(isWordCategory('animales')).toBe(true);
    expect(isWordCategory('desconocida')).toBe(false);
    expect(normalizeWordCategory('invalida')).toBe('variado');
    expect(getWordCategoryLabel('variado')).toBe('Variado');
  });

  it('contains 280 unique valid words across variado without toWordKey duplicates', () => {
    const all = drawWordSuggestions({ category: 'variado', count: 300 });
    const keys = all.map(toWordKey);

    expect(all).toHaveLength(280);
    expect(new Set(keys).size).toBe(280);

    for (const word of all) {
      const words = word.trim().split(/\s+/);
      expect(words.length).toBeLessThanOrEqual(2);
      const compactLen = toWordKey(word).length;
      expect(compactLen).toBeGreaterThanOrEqual(3);
      expect(compactLen).toBeLessThanOrEqual(20);
    }
  });

  it('respects excludeWords and avoidWords when drawing suggestions', () => {
    const excluded = ['elefante', 'pizza', 'suegra'];
    const avoided = ['chancla', 'pirata'];
    const picked = drawWordSuggestions({
      category: 'variado',
      count: 3,
      excludeWords: excluded,
      avoidWords: avoided,
    });

    expect(picked).toHaveLength(3);
    const pickedKeys = picked.map(toWordKey);
    expect(new Set(pickedKeys).size).toBe(3);
    for (const key of pickedKeys) {
      expect(excluded.map(toWordKey)).not.toContain(key);
      expect(avoided.map(toWordKey)).not.toContain(key);
    }
  });

  it('drawTeamWord avoids already played words and recycles gracefully if exhausted', () => {
    const all = drawWordSuggestions({ category: 'variado', count: 280 });
    const withoutLast = all.slice(0, 279);
    const remainingWord = drawTeamWord(withoutLast, 'variado');
    expect(toWordKey(remainingWord)).toBe(toWordKey(all[279]));

    // Exhausted pool still returns a valid word
    const recycled = drawTeamWord(all, 'variado');
    expect(recycled.length).toBeGreaterThan(0);
  });
});
