import { memo, useCallback, useEffect, useRef, useState } from 'react';
import type { StrokeStream } from '../../features/game/strokeStream';
import {
  createCanvasLayerCache,
  disposeCanvasElement,
  disposeCanvasLayerCache,
  renderCanvasFrame,
  type CanvasLayerCache,
} from '../../lib/canvas';
import { TEAM_META } from '../../lib/teams';
import type { DrawStroke, TeamId } from '../../types/room';

const EMPTY_STROKES: readonly DrawStroke[] = [];

export interface RivalBoardPipProps {
  /** Equipo contrario que se muestra en la miniatura (`blue` o `pink`). */
  teamId: TeamId;
  /** Trazos estáticos del equipo contrario (modo vista previa). */
  strokes?: readonly DrawStroke[];
  /** Stream imperativo de trazos del equipo contrario (sin re-renders por punto). */
  strokeStream?: StrokeStream;
  /** True cuando el usuario minimizó la miniatura a su píldora compacta. */
  collapsed: boolean;
  /** Alterna entre vista desplegada y píldora compacta. */
  onToggleCollapsed: () => void;
  /** Modo compacto para GuesserScreen con el teclado móvil abierto (SPEC 13). */
  compact?: boolean;
  /** Modo translúcido no bloqueante mientras el dibujante mantiene un trazo activo. */
  dimmed?: boolean;
  /** Fase `reveal`: congela la miniatura y deshabilita el botón de plegado. */
  locked?: boolean;
}

/**
 * Miniatura plegable en vivo de la pizarra del equipo contrario (SPEC 27).
 * Vive en `absolute bottom-2 right-2 z-10` dentro del marco blanco de la pizarra,
 * por debajo de `TurnAnnouncement` (`z-20`).
 */
export const RivalBoardPip = memo(function RivalBoardPip({
  teamId,
  strokes = EMPTY_STROKES,
  strokeStream,
  collapsed,
  onToggleCollapsed,
  compact = false,
  dimmed = false,
  locked = false,
}: RivalBoardPipProps) {
  const teamMeta = TEAM_META[teamId];
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const canvasContainerRef = useRef<HTMLSpanElement | null>(null);
  const baseCacheRef = useRef<CanvasLayerCache | null>(null);
  const rafIdRef = useRef<number | null>(null);
  const strokesRef = useRef<readonly DrawStroke[]>(strokes);
  strokesRef.current = strokes;
  const [streamHasStrokes, setStreamHasStrokes] = useState<boolean>(
    () => (strokeStream?.getCount() ?? 0) > 0,
  );

  const getBaseCache = useCallback(() => {
    if (!baseCacheRef.current) {
      baseCacheRef.current = createCanvasLayerCache();
    }
    return baseCacheRef.current;
  }, []);

  const renderFrame = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const currentStrokes = strokeStream ? strokeStream.getStrokes() : strokesRef.current;
    const committedStrokes = currentStrokes.length > 1 ? currentStrokes.slice(0, -1) : [];
    const overlayStroke =
      currentStrokes.length > 0 ? currentStrokes[currentStrokes.length - 1] : null;
    const dpr = window.devicePixelRatio || 1;
    renderCanvasFrame(canvas, getBaseCache(), committedStrokes, overlayStroke, dpr);
  }, [getBaseCache, strokeStream]);

  const flushRender = useCallback(() => {
    if (rafIdRef.current !== null) {
      window.cancelAnimationFrame(rafIdRef.current);
      rafIdRef.current = null;
    }
    renderFrame();
  }, [renderFrame]);

  const scheduleRender = useCallback(() => {
    if (rafIdRef.current !== null) return;
    rafIdRef.current = window.requestAnimationFrame(() => {
      rafIdRef.current = null;
      renderFrame();
    });
  }, [renderFrame]);

  useEffect(() => {
    return () => {
      if (rafIdRef.current !== null) {
        window.cancelAnimationFrame(rafIdRef.current);
        rafIdRef.current = null;
      }
      disposeCanvasLayerCache(baseCacheRef.current);
      baseCacheRef.current = null;
    };
  }, []);

  useEffect(() => {
    if (collapsed) {
      if (rafIdRef.current !== null) {
        window.cancelAnimationFrame(rafIdRef.current);
        rafIdRef.current = null;
      }
      disposeCanvasLayerCache(baseCacheRef.current);
      baseCacheRef.current = null;
      return;
    }

    const canvas = canvasRef.current;
    return () => {
      disposeCanvasElement(canvas);
    };
  }, [collapsed]);

  useEffect(() => {
    if (collapsed) return;

    const resize = () => {
      const canvas = canvasRef.current;
      const container = canvasContainerRef.current;
      if (!canvas || !container) return;
      const rect = container.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;
      const dpr = window.devicePixelRatio || 1;
      const nextWidth = Math.max(1, Math.floor(rect.width * dpr));
      const nextHeight = Math.max(1, Math.floor(rect.height * dpr));
      if (canvas.width !== nextWidth || canvas.height !== nextHeight) {
        canvas.width = nextWidth;
        canvas.height = nextHeight;
        flushRender();
      } else if (!baseCacheRef.current || baseCacheRef.current.width === 0) {
        flushRender();
      }
    };

    resize();
    const container = canvasContainerRef.current;
    if (typeof ResizeObserver !== 'undefined' && container) {
      const observer = new ResizeObserver(resize);
      observer.observe(container);
      return () => observer.disconnect();
    }
    window.addEventListener('resize', resize);
    return () => window.removeEventListener('resize', resize);
  }, [collapsed, compact, flushRender]);

  useEffect(() => {
    if (collapsed) return;
    if (strokeStream) {
      const sync = () => {
        setStreamHasStrokes(strokeStream.getCount() > 0);
        scheduleRender();
      };
      sync();
      return strokeStream.subscribe(sync);
    }
    scheduleRender();
  }, [collapsed, strokeStream, strokes, scheduleRender]);

  const hasStrokes = strokeStream ? streamHasStrokes : strokes.length > 0;

  const interactiveClasses = dimmed
    ? 'pointer-events-none opacity-35'
    : 'opacity-100';

  const pressClasses = locked
    ? 'cursor-default'
    : 'cursor-pointer active:translate-x-px active:translate-y-[1.5px] active:shadow-[1px_1.5px_0_var(--color-ink)]';

  const ariaLabel = collapsed
    ? `Mostrar pizarra del ${teamMeta.name}`
    : `Ocultar pizarra del ${teamMeta.name}`;

  if (collapsed) {
    return (
      <button
        type="button"
        disabled={locked}
        aria-expanded={false}
        aria-label={ariaLabel}
        onPointerDown={(e) => e.stopPropagation()}
        onMouseDown={(e) => e.preventDefault()}
        onClick={onToggleCollapsed}
        className={`absolute bottom-2 right-2 z-10 inline-flex touch-manipulation select-none items-center gap-1 rounded-full border-2 border-ink font-sans font-bold text-ink shadow-[2px_3px_0_var(--color-ink)] transition-opacity duration-150 ${teamMeta.bgClass} ${
          compact ? 'px-2 py-0.5 text-[10.5px] leading-tight' : 'px-2.5 py-1 text-[11px] leading-tight'
        } ${interactiveClasses} ${pressClasses}`}
      >
        <svg
          width={compact ? 12 : 13}
          height={compact ? 12 : 13}
          viewBox="0 0 24 24"
          fill="none"
          aria-hidden="true"
          className="shrink-0"
        >
          <path
            d="M2.5 12C4.6 7.8 8 5.5 12 5.5C16 5.5 19.4 7.8 21.5 12C19.4 16.2 16 18.5 12 18.5C8 18.5 4.6 16.2 2.5 12Z"
            stroke="currentColor"
            strokeWidth="2.3"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <circle cx="12" cy="12" r="3" stroke="currentColor" strokeWidth="2.3" />
        </svg>
        <span>{teamMeta.shortName}</span>
      </button>
    );
  }

  return (
    <button
      type="button"
      disabled={locked}
      aria-expanded={true}
      aria-label={ariaLabel}
      onPointerDown={(e) => e.stopPropagation()}
      onMouseDown={(e) => e.preventDefault()}
      onClick={onToggleCollapsed}
      className={`absolute bottom-2 right-2 z-10 flex touch-manipulation select-none flex-col border-2 border-ink text-left text-ink shadow-[2px_3px_0_var(--color-ink)] transition-opacity duration-150 ${teamMeta.bgClass} ${
        compact
          ? 'w-[clamp(64px,min(21cqw,calc((100cqh-34px)*1.06)),88px)] rounded-[10px] p-1'
          : 'w-[clamp(86px,27cqw,112px)] rounded-[12px] p-1.5'
      } ${interactiveClasses} ${pressClasses}`}
    >
      <span
        className={`flex w-full items-center justify-between gap-1 px-0.5 font-sans font-bold leading-none text-ink ${
          compact ? 'mb-0.5 text-[9.5px]' : 'mb-1 text-[10.5px]'
        }`}
      >
        <span className="truncate">{teamMeta.shortName}</span>
        <svg
          width={compact ? 10 : 11}
          height={compact ? 10 : 11}
          viewBox="0 0 16 16"
          fill="none"
          aria-hidden="true"
          className="shrink-0"
        >
          <path
            d="M3.5 8H12.5"
            stroke="currentColor"
            strokeWidth="2.4"
            strokeLinecap="round"
          />
        </svg>
      </span>

      <span
        ref={canvasContainerRef}
        className={`relative block aspect-[1.06/1] w-full overflow-hidden border border-ink bg-paper ${
          compact ? 'rounded-[6px]' : 'rounded-[7px]'
        }`}
      >
        <canvas ref={canvasRef} className="block h-full w-full" />
        {!hasStrokes && (
          <span
            className={`pointer-events-none absolute inset-0 flex items-center justify-center px-1 text-center font-medium text-muted ${
              compact ? 'text-[9px] leading-tight' : 'text-[10px] leading-tight'
            }`}
          >
            Esperando…
          </span>
        )}
      </span>
    </button>
  );
});
