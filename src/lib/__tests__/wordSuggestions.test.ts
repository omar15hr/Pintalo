import { describe, expect, it } from 'vitest';
import type { WordCategory } from '../../types/room';
import { toWordKey } from '../text';
import {
  WORD_CATEGORY_OPTIONS,
  drawTeamWord,
  drawWordSuggestions,
  getWordCategoryLabel,
  isWordCategory,
  normalizeWordCategory,
} from '../wordSuggestions';

const SECRET_WORD_REGEX = /^[A-Za-zÁÉÍÓÚÜÑáéíóúüñ]+(?:\s[A-Za-zÁÉÍÓÚÜÑáéíóúüñ]+)?$/;

describe('wordSuggestions (SPEC 25 & SPEC 29)', () => {
  it('validates and labels categories with variado default', () => {
    expect(WORD_CATEGORY_OPTIONS).toHaveLength(6);
    expect(isWordCategory('variado')).toBe(true);
    expect(isWordCategory('animales')).toBe(true);
    expect(isWordCategory('desconocida')).toBe(false);
    expect(normalizeWordCategory('invalida')).toBe('variado');
    expect(getWordCategoryLabel('variado')).toBe('Variado');
  });

  it('contains 280 unique valid words compatible with SecretWordScreen regex and maxLength=21', () => {
    const all = drawWordSuggestions({ category: 'variado', count: 300 });
    const keys = all.map(toWordKey);

    expect(all).toHaveLength(280);
    expect(new Set(keys).size).toBe(280);

    for (const word of all) {
      expect(word.length, `Word "${word}" exceeds SecretWordScreen maxLength 21`).toBeLessThanOrEqual(21);
      expect(SECRET_WORD_REGEX.test(word), `Word "${word}" fails SecretWordScreen regex`).toBe(true);
      const words = word.trim().split(/\s+/);
      expect(words.length).toBeLessThanOrEqual(2);
      const compactLen = toWordKey(word).length;
      expect(compactLen).toBeGreaterThanOrEqual(3);
      expect(compactLen).toBeLessThanOrEqual(20);
    }
  });

  it('keeps all 5 concrete categories non-empty, disjoint, and summing to 280', () => {
    const categories: WordCategory[] = ['divertidas', 'animales', 'comida', 'objetos', 'personajes'];
    const seenKeys = new Set<string>();
    let total = 0;

    for (const category of categories) {
      const words = drawWordSuggestions({ category, count: 200 });
      expect(words.length).toBeGreaterThanOrEqual(55);
      total += words.length;
      for (const word of words) {
        const key = toWordKey(word);
        expect(seenKeys.has(key), `Duplicate word key "${key}" across categories`).toBe(false);
        seenKeys.add(key);
      }
    }

    expect(total).toBe(280);
    expect(drawWordSuggestions({ count: 0 })).toEqual([]);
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

  it('drawTeamWord avoids already played words and avoids back-to-back repeats when recycling', () => {
    const all = drawWordSuggestions({ category: 'variado', count: 280 });
    const withoutLast = all.slice(0, 279);
    const remainingWord = drawTeamWord(withoutLast, 'variado');
    expect(toWordKey(remainingWord)).toBe(toWordKey(all[279]));

    // Exhausted pool still returns a valid word and avoids repeating the immediately last word
    const lastWord = all[all.length - 1];
    for (let i = 0; i < 10; i++) {
      const recycled = drawTeamWord(all, 'variado');
      expect(recycled.length).toBeGreaterThan(0);
      expect(toWordKey(recycled)).not.toBe(toWordKey(lastWord));
    }
  });
});
