import type { DrawStroke, NormalizedPoint } from '../types/room';
import { STROKE_MIN_POINT_DISTANCE } from './constants';

export interface CanvasLayerCache {
  canvas: HTMLCanvasElement;
  width: number;
  height: number;
  dpr: number;
  renderedMeta: Array<{ id: string; pointCount: number }>;
}

/** Recorta una coordenada normalizada a [0, 1] y la redondea a 3 decimales. */
export function roundCoord(value: number): number {
  if (!Number.isFinite(value)) return 0;
  const clamped = Math.max(0, Math.min(1, value));
  return Math.round(clamped * 1000) / 1000;
}

/** Redondea la proporción del grosor del pincel a 4 decimales. */
export function roundSizeRatio(value: number): number {
  if (!Number.isFinite(value) || value <= 0) return 0;
  return Math.round(value * 10000) / 10000;
}

export function normalizePointerPoint(
  clientX: number,
  clientY: number,
  rect: Pick<DOMRect, 'left' | 'top' | 'width' | 'height'>,
): NormalizedPoint {
  const width = Math.max(1, rect.width);
  const height = Math.max(1, rect.height);
  return {
    x: roundCoord((clientX - rect.left) / width),
    y: roundCoord((clientY - rect.top) / height),
  };
}

export function shouldAppendPoint(
  lastPoint: NormalizedPoint,
  candidate: NormalizedPoint,
  minDistance = STROKE_MIN_POINT_DISTANCE,
): boolean {
  const dx = candidate.x - lastPoint.x;
  const dy = candidate.y - lastPoint.y;
  return dx * dx + dy * dy >= minDistance * minDistance;
}

export function createCanvasLayerCache(): CanvasLayerCache {
  return {
    canvas: document.createElement('canvas'),
    width: 0,
    height: 0,
    dpr: 1,
    renderedMeta: [],
  };
}

/**
 * Libera el backing store de GPU del lienzo offscreen de caché al desmontar o plegar.
 */
export function disposeCanvasLayerCache(cache: CanvasLayerCache | null): void {
  if (!cache) return;
  cache.canvas.width = 0;
  cache.canvas.height = 0;
  cache.width = 0;
  cache.height = 0;
  cache.dpr = 1;
  cache.renderedMeta = [];
}

/**
 * Libera el backing store de GPU de un `<canvas>` visible al desmontarlo.
 */
export function disposeCanvasElement(canvas: HTMLCanvasElement | null): void {
  if (!canvas) return;
  canvas.width = 0;
  canvas.height = 0;
}

export function drawStroke(
  ctx: CanvasRenderingContext2D,
  stroke: DrawStroke,
  width: number,
  height: number,
): void {
  const { points } = stroke;
  if (points.length === 0) return;

  const lineWidth = Math.max(1.5, stroke.sizeRatio * width);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.strokeStyle = stroke.color;
  ctx.fillStyle = stroke.color;
  ctx.lineWidth = lineWidth;

  const p0x = points[0].x * width;
  const p0y = points[0].y * height;

  if (points.length === 1) {
    ctx.beginPath();
    ctx.arc(p0x, p0y, lineWidth / 2, 0, Math.PI * 2);
    ctx.fill();
    return;
  }

  if (points.length === 2) {
    ctx.beginPath();
    ctx.moveTo(p0x, p0y);
    ctx.lineTo(points[1].x * width, points[1].y * height);
    ctx.stroke();
    return;
  }

  ctx.beginPath();
  ctx.moveTo(p0x, p0y);
  for (let i = 1; i < points.length - 1; i++) {
    const currX = points[i].x * width;
    const currY = points[i].y * height;
    const nextX = points[i + 1].x * width;
    const nextY = points[i + 1].y * height;
    const midX = (currX + nextX) / 2;
    const midY = (currY + nextY) / 2;
    ctx.quadraticCurveTo(currX, currY, midX, midY);
  }
  const last = points[points.length - 1];
  ctx.lineTo(last.x * width, last.y * height);
  ctx.stroke();
}

export function syncCanvasBaseLayer(
  cache: CanvasLayerCache,
  strokes: readonly DrawStroke[],
  width: number,
  height: number,
  dpr: number,
): void {
  const safeDpr = dpr > 0 && Number.isFinite(dpr) ? dpr : 1;
  const pixelWidth = Math.max(1, Math.round(width * safeDpr));
  const pixelHeight = Math.max(1, Math.round(height * safeDpr));

  const dimensionsChanged =
    cache.width !== width ||
    cache.height !== height ||
    cache.dpr !== safeDpr ||
    cache.canvas.width !== pixelWidth ||
    cache.canvas.height !== pixelHeight;

  let needsFullRebuild = dimensionsChanged || strokes.length < cache.renderedMeta.length;

  if (!needsFullRebuild) {
    for (let i = 0; i < cache.renderedMeta.length; i++) {
      const meta = cache.renderedMeta[i];
      const stroke = strokes[i];
      if (stroke.id !== meta.id || stroke.points.length !== meta.pointCount) {
        needsFullRebuild = true;
        break;
      }
    }
  }

  if (!needsFullRebuild && strokes.length === cache.renderedMeta.length) {
    return;
  }

  if (needsFullRebuild) {
    if (cache.canvas.width !== pixelWidth || cache.canvas.height !== pixelHeight) {
      cache.canvas.width = pixelWidth;
      cache.canvas.height = pixelHeight;
    }
    cache.width = width;
    cache.height = height;
    cache.dpr = safeDpr;

    const ctx = cache.canvas.getContext('2d');
    if (!ctx) return;

    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, pixelWidth, pixelHeight);
    ctx.setTransform(safeDpr, 0, 0, safeDpr, 0, 0);
    for (const stroke of strokes) {
      drawStroke(ctx, stroke, width, height);
    }
    ctx.restore();

    cache.renderedMeta = strokes.map((s) => ({
      id: s.id,
      pointCount: s.points.length,
    }));
    return;
  }

  const ctx = cache.canvas.getContext('2d');
  if (!ctx) return;

  ctx.save();
  ctx.setTransform(safeDpr, 0, 0, safeDpr, 0, 0);
  for (let i = cache.renderedMeta.length; i < strokes.length; i++) {
    const stroke = strokes[i];
    drawStroke(ctx, stroke, width, height);
    cache.renderedMeta.push({ id: stroke.id, pointCount: stroke.points.length });
  }
  ctx.restore();
}

export function renderCanvasFrame(
  targetCanvas: HTMLCanvasElement,
  cache: CanvasLayerCache,
  committedStrokes: readonly DrawStroke[],
  overlayStroke: DrawStroke | null,
  dpr: number,
): void {
  const pixelWidth = targetCanvas.width;
  const pixelHeight = targetCanvas.height;
  if (pixelWidth <= 0 || pixelHeight <= 0) return;

  const safeDpr = dpr > 0 && Number.isFinite(dpr) ? dpr : 1;
  const width = pixelWidth / safeDpr;
  const height = pixelHeight / safeDpr;

  syncCanvasBaseLayer(cache, committedStrokes, width, height, safeDpr);

  const ctx = targetCanvas.getContext('2d');
  if (!ctx) return;

  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.drawImage(cache.canvas, 0, 0, pixelWidth, pixelHeight);
  if (overlayStroke && overlayStroke.points.length > 0) {
    ctx.setTransform(safeDpr, 0, 0, safeDpr, 0, 0);
    drawStroke(ctx, overlayStroke, width, height);
  }
  ctx.restore();
}
