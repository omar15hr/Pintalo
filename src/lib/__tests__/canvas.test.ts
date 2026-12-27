import { describe, expect, it } from 'vitest';
import type { DrawStroke } from '../../types/room';
import {
  disposeCanvasElement,
  disposeCanvasLayerCache,
  drawStroke,
  normalizePointerPoint,
  renderCanvasFrame,
  roundCoord,
  roundSizeRatio,
  shouldAppendPoint,
  syncCanvasBaseLayer,
  type CanvasLayerCache,
} from '../canvas';
import { getTimeColor } from '../timeColor';

function createMockCanvas() {
  const ops: string[] = [];
  const ctx = {
    lineCap: '',
    lineJoin: '',
    strokeStyle: '',
    fillStyle: '',
    lineWidth: 0,
    save: () => ops.push('save'),
    restore: () => ops.push('restore'),
    setTransform: (...args: number[]) => ops.push(`setTransform(${args.join(',')})`),
    fillRect: () => ops.push('fillRect'),
    beginPath: () => ops.push('beginPath'),
    arc: () => ops.push('arc'),
    fill: () => ops.push('fill'),
    moveTo: () => ops.push('moveTo'),
    lineTo: () => ops.push('lineTo'),
    quadraticCurveTo: () => ops.push('quadraticCurveTo'),
    stroke: () => ops.push('stroke'),
    drawImage: () => ops.push('drawImage'),
  };
  const canvas = {
    width: 0,
    height: 0,
    getContext: () => ctx,
  } as unknown as HTMLCanvasElement;
  return { canvas, ctx: ctx as unknown as CanvasRenderingContext2D, ops };
}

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

  it('releases offscreen cache and visible canvas backing stores on dispose', () => {
    const offscreen = { width: 680, height: 640 } as HTMLCanvasElement;
    const cache: CanvasLayerCache = {
      canvas: offscreen,
      width: 340,
      height: 320,
      dpr: 2,
      renderedMeta: [{ id: 's1', pointCount: 5 }],
    };

    disposeCanvasLayerCache(cache);
    expect(offscreen.width).toBe(0);
    expect(offscreen.height).toBe(0);
    expect(cache.width).toBe(0);
    expect(cache.height).toBe(0);
    expect(cache.dpr).toBe(1);
    expect(cache.renderedMeta).toEqual([]);
    expect(() => disposeCanvasLayerCache(null)).not.toThrow();

    const visible = { width: 400, height: 380 } as HTMLCanvasElement;
    disposeCanvasElement(visible);
    expect(visible.width).toBe(0);
    expect(visible.height).toBe(0);
    expect(() => disposeCanvasElement(null)).not.toThrow();
  });

  it('draws 0-, 1-, 2-, and 3+-point strokes with appropriate canvas primitives', () => {
    const { ctx, ops } = createMockCanvas();
    drawStroke(ctx, { id: 's0', color: '#000', sizeRatio: 0.02, points: [] }, 300, 300);
    expect(ops).toHaveLength(0);

    drawStroke(ctx, { id: 's1', color: '#000', sizeRatio: 0.02, points: [{ x: 0.5, y: 0.5 }] }, 300, 300);
    expect(ops).toContain('arc');
    expect(ops).toContain('fill');

    ops.length = 0;
    drawStroke(
      ctx,
      { id: 's2', color: '#000', sizeRatio: 0.02, points: [{ x: 0.1, y: 0.1 }, { x: 0.9, y: 0.9 }] },
      300,
      300,
    );
    expect(ops).toContain('lineTo');
    expect(ops).not.toContain('quadraticCurveTo');

    ops.length = 0;
    drawStroke(
      ctx,
      {
        id: 's3',
        color: '#000',
        sizeRatio: 0.02,
        points: [{ x: 0.1, y: 0.1 }, { x: 0.5, y: 0.2 }, { x: 0.9, y: 0.9 }],
      },
      300,
      300,
    );
    expect(ops).toContain('quadraticCurveTo');
    expect(ops).toContain('stroke');
  });

  it('caches base layer incrementally on append and rebuilds on late-point mutation, undo, or resize', () => {
    const cacheMock = createMockCanvas();
    const targetMock = createMockCanvas();
    targetMock.canvas.width = 600;
    targetMock.canvas.height = 600;

    const cache: CanvasLayerCache = {
      canvas: cacheMock.canvas,
      width: 0,
      height: 0,
      dpr: 1,
      renderedMeta: [],
    };

    const s1: DrawStroke = { id: 's1', color: '#111', sizeRatio: 0.02, points: [{ x: 0.1, y: 0.1 }] };
    const s2: DrawStroke = { id: 's2', color: '#222', sizeRatio: 0.02, points: [{ x: 0.2, y: 0.2 }] };

    // Initial build: fills white + draws s1
    syncCanvasBaseLayer(cache, [s1], 300, 300, 2);
    expect(cacheMock.ops.filter((o) => o === 'fillRect')).toHaveLength(1);
    expect(cacheMock.ops.filter((o) => o === 'arc')).toHaveLength(1);

    // Identical call: cache hit (zero ops)
    cacheMock.ops.length = 0;
    syncCanvasBaseLayer(cache, [s1], 300, 300, 2);
    expect(cacheMock.ops).toHaveLength(0);

    // Append s2: incremental draw only (no fillRect)
    cacheMock.ops.length = 0;
    syncCanvasBaseLayer(cache, [s1, s2], 300, 300, 2);
    expect(cacheMock.ops.filter((o) => o === 'fillRect')).toHaveLength(0);
    expect(cacheMock.ops.filter((o) => o === 'arc')).toHaveLength(1);

    // Mutate pointCount of cached s2 (e.g. late point arrived): triggers full rebuild
    const s2Updated: DrawStroke = {
      ...s2,
      points: [...s2.points, { x: 0.3, y: 0.3 }],
    };
    cacheMock.ops.length = 0;
    syncCanvasBaseLayer(cache, [s1, s2Updated], 300, 300, 2);
    expect(cacheMock.ops.filter((o) => o === 'fillRect')).toHaveLength(1);
    expect(cacheMock.ops.filter((o) => o === 'lineTo')).toHaveLength(1);

    // Undo (length shrinks): triggers full rebuild
    cacheMock.ops.length = 0;
    syncCanvasBaseLayer(cache, [s1], 300, 300, 2);
    expect(cacheMock.ops.filter((o) => o === 'fillRect')).toHaveLength(1);
    expect(cacheMock.ops.filter((o) => o === 'arc')).toHaveLength(1);

    // DPR / resize change: triggers full rebuild
    cacheMock.ops.length = 0;
    syncCanvasBaseLayer(cache, [s1], 320, 300, 2);
    expect(cacheMock.ops.filter((o) => o === 'fillRect')).toHaveLength(1);

    // Render frame composites offscreen cache + draws overlay stroke
    targetMock.ops.length = 0;
    renderCanvasFrame(targetMock.canvas, cache, [s1], s2, 2);
    expect(targetMock.ops).toContain('drawImage');
    expect(targetMock.ops).toContain('arc');

    // Zero-dimension target canvas safely no-ops
    const emptyTarget = createMockCanvas();
    renderCanvasFrame(emptyTarget.canvas, cache, [s1], s2, 2);
    expect(emptyTarget.ops).toHaveLength(0);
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
