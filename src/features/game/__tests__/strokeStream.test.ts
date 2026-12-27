import { describe, expect, it, vi } from 'vitest';
import { createStrokeStream } from '../strokeStream';

describe('createStrokeStream', () => {
  it('starts strokes, appends points in place, deduplicates IDs, and notifies listeners', () => {
    const stream = createStrokeStream();
    const listener = vi.fn();
    const unsubscribe = stream.subscribe(listener);

    expect(stream.getCount()).toBe(0);
    expect(
      stream.startStroke({
        id: 's1',
        color: '#000000',
        sizeRatio: 0.02,
        points: [{ x: 0.1, y: 0.2 }],
      }),
    ).toBe(true);
    // Duplicate strokeId is ignored
    expect(
      stream.startStroke({
        id: 's1',
        color: '#000000',
        sizeRatio: 0.02,
        points: [{ x: 0.9, y: 0.9 }],
      }),
    ).toBe(false);

    expect(stream.getCount()).toBe(1);
    expect(stream.hasStroke('s1')).toBe(true);
    expect(listener).toHaveBeenCalledTimes(1);

    expect(
      stream.appendPoints('s1', [
        { x: 0.2, y: 0.3 },
        { x: 0.4, y: 0.5 },
      ]),
    ).toBe(true);
    expect(stream.getStrokes()[0].points).toHaveLength(3);
    expect(listener).toHaveBeenCalledTimes(2);

    // Unknown strokeId returns false without notifying
    expect(stream.appendPoints('missing', [{ x: 0.5, y: 0.5 }])).toBe(false);
    expect(listener).toHaveBeenCalledTimes(2);

    // Empty points batch returns true without unnecessary notification
    expect(stream.appendPoints('s1', [])).toBe(true);
    expect(listener).toHaveBeenCalledTimes(2);

    unsubscribe();
    stream.appendPoints('s1', [{ x: 0.6, y: 0.6 }]);
    expect(listener).toHaveBeenCalledTimes(2);
  });

  it('supports undo, clear, and deduplicated replace', () => {
    const stream = createStrokeStream();
    const listener = vi.fn();
    stream.subscribe(listener);

    // No-op clear/undo when empty should not notify
    expect(stream.undo()).toBe(false);
    stream.clear();
    expect(listener).toHaveBeenCalledTimes(0);

    stream.replace([
      { id: 'a', color: '#111', sizeRatio: 0.01, points: [{ x: 0.1, y: 0.1 }] },
      { id: 'b', color: '#222', sizeRatio: 0.02, points: [{ x: 0.2, y: 0.2 }] },
      { id: 'a', color: '#999', sizeRatio: 0.05, points: [{ x: 0.9, y: 0.9 }] },
    ]);
    expect(stream.getCount()).toBe(2);
    expect(stream.getStrokes().map((s) => s.id)).toEqual(['a', 'b']);
    expect(listener).toHaveBeenCalledTimes(1);

    expect(stream.undo()).toBe(true);
    expect(stream.hasStroke('b')).toBe(false);
    expect(stream.getCount()).toBe(1);
    expect(listener).toHaveBeenCalledTimes(2);

    stream.clear();
    expect(stream.getCount()).toBe(0);
    expect(stream.hasStroke('a')).toBe(false);
    expect(listener).toHaveBeenCalledTimes(3);
  });
});
