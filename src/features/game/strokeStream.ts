import type { DrawStroke, NormalizedPoint } from '../../types/room';

export type StrokeStreamListener = () => void;

/**
 * Store ligero basado en suscripción imperativa para trazos en vivo.
 * Evita provocar re-renders de React en `GameFlow` (25-50 veces/s) cuando llegan
 * paquetes `draw:stroke_points` del dibujante propio o del equipo rival:
 * los `<canvas>` suscritos leen el buffer actual y repintan en `requestAnimationFrame`.
 */
export interface StrokeStream {
  getStrokes(): readonly DrawStroke[];
  getCount(): number;
  hasStroke(strokeId: string): boolean;
  startStroke(stroke: DrawStroke): boolean;
  appendPoints(strokeId: string, points: readonly NormalizedPoint[]): boolean;
  undo(): boolean;
  clear(): void;
  replace(strokes: readonly DrawStroke[]): void;
  subscribe(listener: StrokeStreamListener): () => void;
}

export function createStrokeStream(): StrokeStream {
  let strokes: DrawStroke[] = [];
  const indexById = new Map<string, number>();
  const listeners = new Set<StrokeStreamListener>();

  const notify = () => {
    for (const listener of listeners) {
      listener();
    }
  };

  return {
    getStrokes() {
      return strokes;
    },

    getCount() {
      return strokes.length;
    },

    hasStroke(strokeId: string) {
      return indexById.has(strokeId);
    },

    startStroke(stroke: DrawStroke) {
      if (indexById.has(stroke.id)) return false;
      indexById.set(stroke.id, strokes.length);
      strokes.push({
        id: stroke.id,
        color: stroke.color,
        sizeRatio: stroke.sizeRatio,
        points: [...stroke.points],
      });
      notify();
      return true;
    },

    appendPoints(strokeId: string, points: readonly NormalizedPoint[]) {
      const idx = indexById.get(strokeId);
      if (idx === undefined) return false;
      if (points.length === 0) return true;
      strokes[idx].points.push(...points);
      notify();
      return true;
    },

    undo() {
      const removed = strokes.pop();
      if (!removed) return false;
      indexById.delete(removed.id);
      notify();
      return true;
    },

    clear() {
      if (strokes.length === 0) return;
      strokes = [];
      indexById.clear();
      notify();
    },

    replace(nextStrokes: readonly DrawStroke[]) {
      if (strokes.length === 0 && nextStrokes.length === 0) return;
      const rebuilt: DrawStroke[] = [];
      indexById.clear();
      for (const stroke of nextStrokes) {
        if (indexById.has(stroke.id)) continue;
        indexById.set(stroke.id, rebuilt.length);
        rebuilt.push({
          id: stroke.id,
          color: stroke.color,
          sizeRatio: stroke.sizeRatio,
          points: [...stroke.points],
        });
      }
      strokes = rebuilt;
      notify();
    },

    subscribe(listener: StrokeStreamListener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  };
}
