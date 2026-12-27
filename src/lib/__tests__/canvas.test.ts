import { describe, expect, it } from 'vitest';
import {
  normalizePointerPoint,
  roundCoord,
  roundSizeRatio,
  shouldAppendPoint,
} from '../canvas';
import { getTimeColor } from '../timeColor';

describe('canvas geometry helpers (SPEC 20)', () => {
  it('clamps and rounds coordinates to 3 decimals and sizeRatio to 4 decimals', () => {
    expect(roundCoord(-0.2)).toBe(0);
    expect(roundCoord(1.4)).toBe(1);
    expect(roundCoord(0.123456)).toBe(0.123);
    expect(roundCoord(Number.NaN)).toBe(0);

    expect(roundSizeRatio(0.0123456)).toBe(0.0123);
    expect(roundSizeRatio(-1)).toBe(0);
    expect(roundSizeRatio(Number.POSITIVE_INFINITY)).toBe(0);
  });

  it('normalizes pointer points against a bounding rect', () => {
    const rect = { left: 100, top: 50, width: 200, height: 100 };
    expect(normalizePointerPoint(200, 100, rect)).toEqual({ x: 0.5, y: 0.5 });
    expect(normalizePointerPoint(0, 500, rect)).toEqual({ x: 0, y: 1 });
  });

  it('filters consecutive points closer than minDistance', () => {
    expect(shouldAppendPoint({ x: 0.5, y: 0.5 }, { x: 0.501, y: 0.501 })).toBe(false);
    expect(shouldAppendPoint({ x: 0.5, y: 0.5 }, { x: 0.504, y: 0.5 })).toBe(true);
    expect(shouldAppendPoint({ x: 0.5, y: 0.5 }, { x: 0.5, y: 0.505 })).toBe(true);
  });
});

describe('getTimeColor', () => {
  it('switches from mint to tangerine at <= 50% and tomato at <= 25%', () => {
    expect(getTimeColor(0.8)).toBe('var(--color-mint)');
    expect(getTimeColor(0.5)).toBe('var(--color-tangerine)');
    expect(getTimeColor(0.26)).toBe('var(--color-tangerine)');
    expect(getTimeColor(0.25)).toBe('var(--color-tomato)');
    expect(getTimeColor(0)).toBe('var(--color-tomato)');
  });
});
