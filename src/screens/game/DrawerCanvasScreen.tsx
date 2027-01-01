import { useCallback, useEffect, useRef, useState, type PointerEvent } from 'react';
import { ChatFeed, type GuessItem } from '../../components/game/ChatFeed';
import { RivalBoardPip } from '../../components/game/RivalBoardPip';
import { TurnAnnouncement, type Announcement } from '../../components/game/TurnAnnouncement';
import { CountdownRing } from '../../components/ui/CountdownRing';
import { RoomMenuButton } from '../../components/ui/RoomMenuButton';
import { SoundToggleButton } from '../../components/ui/SoundToggleButton';
import { TimeBar } from '../../components/ui/TimeBar';
import type { StrokeStream } from '../../features/game/strokeStream';
import { useCountdown } from '../../hooks/useCountdown';
import { useScreenPaint } from '../../hooks/useScreenPaint';
import type { SoundControls } from '../../hooks/useSound';
import {
  createCanvasLayerCache,
  disposeCanvasElement,
  disposeCanvasLayerCache,
  normalizePointerPoint,
  renderCanvasFrame,
  roundSizeRatio,
  shouldAppendPoint,
  type CanvasLayerCache,
} from '../../lib/canvas';
import {
  BRUSH_SIZES,
  CLEAR_CONFIRM_TIMEOUT_MS,
  DRAWING_COLORS,
  STROKE_STREAM_FLUSH_MS,
} from '../../lib/constants';
import { createId } from '../../lib/id';
import { TEAM_META } from '../../lib/teams';
import type { DrawStroke, NormalizedPoint, TeamId } from '../../types/room';

interface DrawerCanvasScreenProps {
  secretWord: string;
  round?: number;
  totalRounds?: number;
  totalSeconds: number;
  initialSeconds?: number;
  secondsLeft?: number;
  recentAttempts: string[];
  /** Live chat of guesses (when provided, replaces the "recent attempts" line). */
  chat?: GuessItem[];
  onCanvasSnapshot?: (dataUrl: string) => void;
  onViewAsGuesser?: (dataUrl: string | null, strokes: DrawStroke[]) => void;
  onStrokeStart?: (
    strokeId: string,
    color: string,
    sizeRatio: number,
    point: NormalizedPoint,
  ) => void;
  onStrokePoints?: (strokeId: string, points: NormalizedPoint[]) => void;
  onStrokeEnd?: (strokeId: string) => void;
  onUndo?: () => void;
  onClear?: () => void;
  previewIllustration?: boolean;
  /** Turn already won: drawing, undo, clear and tool changes are disabled. */
  locked?: boolean;
  /** Tarjeta sobre el lienzo al terminar el turno (solo durante `reveal`). */
  announcement?: Announcement | null;
  /** Trazos locales preservados si el dibujante retomó el turno tras un microcorte. */
  initialStrokes?: DrawStroke[];
  /** Equipo del dibujante en modo por equipos (SPEC 26). */
  teamId?: TeamId;
  /** Equipo contrario cuya pizarra se muestra en la miniatura (SPEC 27). */
  rivalTeamId?: TeamId;
  rivalLiveStrokes?: DrawStroke[];
  rivalStrokeStream?: StrokeStream;
  rivalPipCollapsed?: boolean;
  onToggleRivalPip?: () => void;
  onOpenRoomMenu?: () => void;
  isRoomMenuOpen?: boolean;
  sound?: SoundControls;
}

const EMPTY_STROKES: DrawStroke[] = [];

export function DrawerCanvasScreen({
  secretWord,
  round,
  totalRounds,
  totalSeconds,
  initialSeconds,
  secondsLeft: controlledSecondsLeft,
  recentAttempts,
  chat,
  onCanvasSnapshot,
  onViewAsGuesser,
  onStrokeStart,
  onStrokePoints,
  onStrokeEnd,
  onUndo,
  onClear,
  previewIllustration = false,
  locked = false,
  announcement = null,
  initialStrokes,
  teamId,
  rivalTeamId,
  rivalLiveStrokes = EMPTY_STROKES,
  rivalStrokeStream,
  rivalPipCollapsed = false,
  onToggleRivalPip,
  onOpenRoomMenu,
  isRoomMenuOpen = false,
  sound,
}: DrawerCanvasScreenProps) {
  useScreenPaint('pink');

  const secondsLeft = useCountdown({
    initialSeconds: initialSeconds ?? totalSeconds,
    controlledSeconds: controlledSecondsLeft,
  });
  const [selectedColor, setSelectedColor] = useState<string>(DRAWING_COLORS[0].hex);
  const [brushIndex, setBrushIndex] = useState<number>(1);
  const [isEraser, setIsEraser] = useState(false);
  const [strokes, setStrokes] = useState<DrawStroke[]>(() => initialStrokes ?? []);
  const [hasActiveStroke, setHasActiveStroke] = useState(false);
  const [clearArmed, setClearArmed] = useState(false);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const baseCacheRef = useRef<CanvasLayerCache | null>(null);
  const rafIdRef = useRef<number | null>(null);
  const activeStrokeRef = useRef<DrawStroke | null>(null);
  const frozenStrokeRef = useRef<DrawStroke | null>(null);
  const activePointerIdRef = useRef<number | null>(null);
  const activeRectRef = useRef<DOMRect | null>(null);
  const lockedRef = useRef(locked);
  lockedRef.current = locked;
  const strokesRef = useRef<DrawStroke[]>([]);
  strokesRef.current = strokes;

  const pendingPointsRef = useRef<NormalizedPoint[]>([]);
  const flushTimerRef = useRef<number | null>(null);
  const clearArmTimerRef = useRef<number | null>(null);

  const disarmClear = useCallback(() => {
    if (clearArmTimerRef.current !== null) {
      window.clearTimeout(clearArmTimerRef.current);
      clearArmTimerRef.current = null;
    }
    setClearArmed(false);
  }, []);

  const getBaseCache = useCallback(() => {
    if (!baseCacheRef.current) {
      baseCacheRef.current = createCanvasLayerCache();
    }
    return baseCacheRef.current;
  }, []);

  const releasePointer = useCallback((pointerId: number | null) => {
    const canvas = canvasRef.current;
    if (!canvas || pointerId === null) return;
    try {
      if (canvas.hasPointerCapture(pointerId)) {
        canvas.releasePointerCapture(pointerId);
      }
    } catch {
      // iOS/Safari puede lanzar si el navegador ya liberó la captura.
    }
  }, []);

  const handleToggleRivalPip = useCallback(() => {
    disarmClear();
    onToggleRivalPip?.();
  }, [disarmClear, onToggleRivalPip]);

  useEffect(() => {
    const canvas = canvasRef.current;
    return () => {
      if (flushTimerRef.current !== null) {
        window.clearTimeout(flushTimerRef.current);
        flushTimerRef.current = null;
      }
      if (rafIdRef.current !== null) {
        window.cancelAnimationFrame(rafIdRef.current);
        rafIdRef.current = null;
      }
      if (clearArmTimerRef.current !== null) {
        window.clearTimeout(clearArmTimerRef.current);
        clearArmTimerRef.current = null;
      }
      disposeCanvasLayerCache(baseCacheRef.current);
      baseCacheRef.current = null;
      disposeCanvasElement(canvas);
    };
  }, []);

  useEffect(() => {
    if (!clearArmed) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        disarmClear();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [clearArmed, disarmClear]);

  useEffect(() => {
    if (locked || strokes.length === 0) {
      disarmClear();
    }
  }, [locked, strokes.length, disarmClear]);

  const flushPendingPoints = useCallback(() => {
    if (flushTimerRef.current !== null) {
      window.clearTimeout(flushTimerRef.current);
      flushTimerRef.current = null;
    }
    if (lockedRef.current) {
      pendingPointsRef.current = [];
      return;
    }
    const active = activeStrokeRef.current;
    if (!active || pendingPointsRef.current.length === 0) return;
    const batch = pendingPointsRef.current;
    pendingPointsRef.current = [];
    onStrokePoints?.(active.id, batch);
  }, [onStrokePoints]);

  const flushRender = useCallback(() => {
    if (rafIdRef.current !== null) {
      window.cancelAnimationFrame(rafIdRef.current);
      rafIdRef.current = null;
    }
    const canvas = canvasRef.current;
    if (!canvas) return;
    const dpr = window.devicePixelRatio || 1;
    renderCanvasFrame(
      canvas,
      getBaseCache(),
      strokesRef.current,
      activeStrokeRef.current ?? frozenStrokeRef.current,
      dpr,
    );
  }, [getBaseCache]);

  const scheduleRender = useCallback(() => {
    if (rafIdRef.current !== null) return;
    rafIdRef.current = window.requestAnimationFrame(() => {
      rafIdRef.current = null;
      const canvas = canvasRef.current;
      if (!canvas) return;
      const dpr = window.devicePixelRatio || 1;
      renderCanvasFrame(
        canvas,
        getBaseCache(),
        strokesRef.current,
        activeStrokeRef.current ?? frozenStrokeRef.current,
        dpr,
      );
    });
  }, [getBaseCache]);

  useEffect(() => {
    if (locked) {
      if (flushTimerRef.current !== null) {
        window.clearTimeout(flushTimerRef.current);
        flushTimerRef.current = null;
      }
      pendingPointsRef.current = [];
      if (activeStrokeRef.current) {
        frozenStrokeRef.current = activeStrokeRef.current;
        activeStrokeRef.current = null;
        scheduleRender();
      }
      if (activePointerIdRef.current !== null) {
        releasePointer(activePointerIdRef.current);
        activePointerIdRef.current = null;
      }
      activeRectRef.current = null;
      setHasActiveStroke(false);
    } else if (frozenStrokeRef.current !== null) {
      frozenStrokeRef.current = null;
      scheduleRender();
    }
  }, [locked, releasePointer, scheduleRender]);

  useEffect(() => {
    const resize = () => {
      const canvas = canvasRef.current;
      const container = containerRef.current;
      if (!canvas || !container) return;
      activeRectRef.current = null;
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
    const container = containerRef.current;
    if (typeof ResizeObserver !== 'undefined' && container) {
      const observer = new ResizeObserver(resize);
      observer.observe(container);
      return () => observer.disconnect();
    }
    window.addEventListener('resize', resize);
    return () => window.removeEventListener('resize', resize);
  }, [flushRender]);

  useEffect(() => {
    scheduleRender();
  }, [strokes, scheduleRender]);

  const handlePointerDown = (event: PointerEvent<HTMLCanvasElement>) => {
    if (lockedRef.current) return;
    if (activePointerIdRef.current !== null) return;
    if (event.pointerType !== 'touch' && event.button !== 0) return;

    const canvas = canvasRef.current;
    if (!canvas) return;

    disarmClear();
    activePointerIdRef.current = event.pointerId;
    try {
      event.currentTarget.setPointerCapture(event.pointerId);
    } catch {
      // Algunos navegadores rechazan la captura si el puntero ya no está activo.
    }

    const rect = canvas.getBoundingClientRect();
    activeRectRef.current = rect;
    const width = Math.max(1, rect.width);
    const pt = normalizePointerPoint(event.clientX, event.clientY, rect);
    const brushPx = isEraser ? BRUSH_SIZES[brushIndex].size * 2.2 : BRUSH_SIZES[brushIndex].size;
    const sizeRatio = roundSizeRatio(brushPx / width);
    const stroke: DrawStroke = {
      id: createId(),
      color: isEraser ? '#FFFFFF' : selectedColor,
      sizeRatio,
      points: [pt],
    };
    activeStrokeRef.current = stroke;
    pendingPointsRef.current = [];
    setHasActiveStroke(true);
    scheduleRender();
    onStrokeStart?.(stroke.id, stroke.color, stroke.sizeRatio, pt);
  };

  const handlePointerMove = (event: PointerEvent<HTMLCanvasElement>) => {
    if (lockedRef.current) return;
    if (activePointerIdRef.current !== event.pointerId) return;
    const current = activeStrokeRef.current;
    const canvas = canvasRef.current;
    if (!current || !canvas) return;

    const rect = activeRectRef.current ?? (activeRectRef.current = canvas.getBoundingClientRect());
    const pt = normalizePointerPoint(event.clientX, event.clientY, rect);
    const lastPoint = current.points[current.points.length - 1];
    if (lastPoint && !shouldAppendPoint(lastPoint, pt)) return;

    current.points.push(pt);
    scheduleRender();

    if (onStrokePoints) {
      pendingPointsRef.current.push(pt);
      if (flushTimerRef.current === null) {
        flushTimerRef.current = window.setTimeout(flushPendingPoints, STROKE_STREAM_FLUSH_MS);
      }
    }
  };

  const finishStroke = (event: PointerEvent<HTMLCanvasElement>, includeFinalPoint: boolean) => {
    if (activePointerIdRef.current !== event.pointerId) return;
    releasePointer(event.pointerId);
    activePointerIdRef.current = null;
    const cachedRect = activeRectRef.current;
    activeRectRef.current = null;

    if (lockedRef.current) {
      if (flushTimerRef.current !== null) {
        window.clearTimeout(flushTimerRef.current);
        flushTimerRef.current = null;
      }
      pendingPointsRef.current = [];
      if (activeStrokeRef.current) {
        frozenStrokeRef.current = activeStrokeRef.current;
        activeStrokeRef.current = null;
        scheduleRender();
      }
      setHasActiveStroke(false);
      return;
    }

    const current = activeStrokeRef.current;
    if (!current) {
      setHasActiveStroke(false);
      return;
    }

    if (includeFinalPoint && canvasRef.current) {
      const finalPt = normalizePointerPoint(
        event.clientX,
        event.clientY,
        cachedRect ?? canvasRef.current.getBoundingClientRect(),
      );
      const lastPoint = current.points[current.points.length - 1];
      if (!lastPoint || finalPt.x !== lastPoint.x || finalPt.y !== lastPoint.y) {
        current.points.push(finalPt);
        if (onStrokePoints) {
          pendingPointsRef.current.push(finalPt);
        }
      }
    }

    flushPendingPoints();
    activeStrokeRef.current = null;
    setHasActiveStroke(false);
    const next = [...strokesRef.current, current];
    strokesRef.current = next;
    setStrokes(next);
    onStrokeEnd?.(current.id);
    if (canvasRef.current && onCanvasSnapshot) {
      flushRender();
      onCanvasSnapshot(canvasRef.current.toDataURL('image/png'));
    } else {
      scheduleRender();
    }
  };

  const handleUndo = () => {
    if (locked || strokesRef.current.length === 0) return;
    disarmClear();
    const next = strokesRef.current.slice(0, -1);
    strokesRef.current = next;
    setStrokes(next);
    onUndo?.();
  };

  const handleClear = () => {
    if (locked || strokesRef.current.length === 0) return;
    if (!clearArmed) {
      if (clearArmTimerRef.current !== null) {
        window.clearTimeout(clearArmTimerRef.current);
      }
      setClearArmed(true);
      clearArmTimerRef.current = window.setTimeout(() => {
        clearArmTimerRef.current = null;
        setClearArmed(false);
      }, CLEAR_CONFIRM_TIMEOUT_MS);
      return;
    }
    disarmClear();
    strokesRef.current = [];
    setStrokes([]);
    onClear?.();
  };

  const handleGoToGuesser = () => {
    let snapshot: string | null = null;
    if (strokesRef.current.length > 0 && canvasRef.current) {
      flushRender();
      snapshot = canvasRef.current.toDataURL('image/png');
    }
    onViewAsGuesser?.(snapshot, strokesRef.current);
  };

  const showPreviewIllustration = previewIllustration && strokes.length === 0 && !hasActiveStroke;
  const teamMeta = teamId ? TEAM_META[teamId] : null;

  return (
    <main
      className={`mx-auto flex w-full max-w-97.5 flex-col px-4 py-3 sm:px-5 sm:py-4 ${
        onViewAsGuesser ? 'min-h-dvh' : 'h-dvh min-h-142'
      }`}
    >
      <header className="shrink-0">
        <div className="flex items-center justify-between gap-2">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-1.5">
              {teamMeta && (
                <span
                  className={`inline-flex shrink-0 items-center rounded-full border-2 border-ink px-2 py-0.5 text-[11px] leading-none font-bold text-ink ${teamMeta.bgClass}`}
                >
                  {teamMeta.name}
                </span>
              )}
              <p className="truncate text-[12px] font-bold tracking-[0.06em] text-ink uppercase">
                {round !== undefined && totalRounds !== undefined
                  ? teamMeta
                    ? `Ronda ${round}/${totalRounds}`
                    : `Estás dibujando · Ronda ${round}/${totalRounds}`
                  : 'Estás dibujando'}
              </p>
            </div>
            <h1 className="truncate font-display text-[26px] leading-tight font-bold text-ink uppercase">
              {secretWord}
            </h1>
          </div>

          <div className="flex shrink-0 items-center gap-1.5">
            <div className="shrink-0 rounded-full border-2 border-ink bg-paper p-1 shadow-[3px_4px_0_var(--color-ink)]">
              <CountdownRing secondsLeft={secondsLeft} totalSeconds={totalSeconds} size={50} />
            </div>

            <SoundToggleButton sound={sound} />

            {onOpenRoomMenu && (
              <RoomMenuButton onClick={onOpenRoomMenu} expanded={isRoomMenuOpen} />
            )}
          </div>
        </div>

        <div className="mt-2.5">
          <TimeBar progress={secondsLeft / Math.max(1, totalSeconds)} />
        </div>
      </header>

      <div className="mt-2.5 flex min-h-0 flex-1 items-center justify-center [container-type:size]">
        <div
          className={
            teamMeta
              ? `flex h-[min(100cqh,calc(100cqw/1.06))] w-[min(100cqw,calc(100cqh*1.06))] items-center justify-center rounded-[24px] border-2 border-ink p-1.5 shadow-[4px_5px_0_var(--color-ink)] ${teamMeta.bgClass}`
              : 'flex h-[min(100cqh,calc(100cqw/1.06))] w-[min(100cqw,calc(100cqh*1.06))] items-center justify-center'
          }
        >
          <div
            ref={containerRef}
            className={`relative h-full w-full overflow-hidden border-2 border-ink bg-paper [container-type:inline-size] ${
              teamMeta
                ? 'rounded-[16px]'
                : 'rounded-[22px] shadow-[4px_5px_0_var(--color-ink)]'
            }`}
          >
          {showPreviewIllustration && (
            <svg
              viewBox="0 0 340 340"
              className="pointer-events-none absolute inset-0 h-full w-full"
              aria-hidden="true"
            >
              <circle cx="66" cy="74" r="22" fill="none" stroke="#FFC400" strokeWidth="4.5" />
              <path d="M40 286 Q170 278 300 288" stroke="#12B552" strokeWidth="4.5" strokeLinecap="round" fill="none" />
              <path d="M110 212 Q92 218 90 238" stroke="#1D1B2E" strokeWidth="4.5" strokeLinecap="round" fill="none" />
              <line x1="122" y1="226" x2="118" y2="282" stroke="#1D1B2E" strokeWidth="4.5" strokeLinecap="round" />
              <line x1="145" y1="228" x2="143" y2="282" stroke="#1D1B2E" strokeWidth="4.5" strokeLinecap="round" />
              <line x1="198" y1="227" x2="201" y2="282" stroke="#1D1B2E" strokeWidth="4.5" strokeLinecap="round" />
              <line x1="219" y1="224" x2="225" y2="282" stroke="#1D1B2E" strokeWidth="4.5" strokeLinecap="round" />
              <ellipse cx="168" cy="212" rx="60" ry="20" fill="white" stroke="#1D1B2E" strokeWidth="4.5" />
              <path
                d="M206 198 L244 92 Q242 84 252 80 Q276 76 286 90 Q288 106 266 105 L260 104 L224 202"
                fill="white"
                stroke="#1D1B2E"
                strokeWidth="4.5"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
              <line x1="248" y1="81" x2="244" y2="66" stroke="#1D1B2E" strokeWidth="4" strokeLinecap="round" />
              <line x1="262" y1="78" x2="264" y2="63" stroke="#1D1B2E" strokeWidth="4" strokeLinecap="round" />
              <circle cx="271" cy="89" r="3.2" fill="#1D1B2E" />
              <circle cx="144" cy="211" r="9.5" fill="#FFC400" stroke="#9A5526" strokeWidth="3.2" />
              <circle cx="178" cy="207" r="7" fill="#FFC400" stroke="#9A5526" strokeWidth="3.2" />
              <circle cx="202" cy="218" r="6.5" fill="#FFC400" stroke="#9A5526" strokeWidth="3.2" />
              <circle cx="236" cy="147" r="6" fill="#FFC400" stroke="#9A5526" strokeWidth="3.2" />
            </svg>
          )}

          <canvas
            ref={canvasRef}
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={(e) => finishStroke(e, true)}
            onPointerCancel={(e) => finishStroke(e, false)}
            aria-disabled={locked}
            className={`h-full w-full touch-none ${locked ? 'cursor-not-allowed' : ''} ${showPreviewIllustration ? 'opacity-0' : 'opacity-100'}`}
          />

          {rivalTeamId && (
            <RivalBoardPip
              teamId={rivalTeamId}
              strokes={rivalStrokeStream ? undefined : rivalLiveStrokes}
              strokeStream={rivalStrokeStream}
              collapsed={rivalPipCollapsed}
              onToggleCollapsed={handleToggleRivalPip}
              dimmed={hasActiveStroke && !locked}
              locked={locked}
            />
          )}

          {announcement && <TurnAnnouncement announcement={announcement} />}
          </div>
        </div>
      </div>

      <section
        className="mt-2.5 shrink-0 rounded-[20px] border-2 border-ink bg-paper px-3 py-2"
        aria-label="Paleta de colores"
      >
        <div className="flex items-center justify-between gap-2">
          {DRAWING_COLORS.map((swatch) => {
            const active = !isEraser && selectedColor === swatch.hex;
            return (
              <button
                key={swatch.id}
                type="button"
                aria-label={swatch.label}
                aria-pressed={active}
                disabled={locked}
                onClick={() => {
                  disarmClear();
                  setSelectedColor(swatch.hex);
                  setIsEraser(false);
                }}
                className={`aspect-square w-full max-w-11 rounded-full border-2 border-ink transition disabled:opacity-40 ${
                  active
                    ? 'ring-2 ring-ink ring-offset-2 ring-offset-paper'
                    : 'hover:scale-105'
                }`}
                style={{ backgroundColor: swatch.hex }}
              />
            );
          })}
        </div>
      </section>

      <section
        className="mt-2 flex shrink-0 items-center justify-between gap-2.5"
        aria-label="Herramientas de dibujo"
      >
        <div className="flex min-w-0 items-center gap-1 rounded-[14px] border-2 border-ink bg-paper p-0.75">
          {BRUSH_SIZES.map((brush, index) => {
            const active = brushIndex === index;
            return (
              <button
                key={brush.id}
                type="button"
                aria-label={`Grosor ${brush.label}`}
                aria-pressed={active}
                disabled={locked}
                onClick={() => {
                  disarmClear();
                  setBrushIndex(index);
                }}
                className={`flex h-9.5 w-11 items-center justify-center rounded-[10px] transition disabled:opacity-40 ${
                  active ? 'bg-sun' : 'hover:bg-paint-soft'
                }`}
              >
                <span
                  className="rounded-full bg-ink"
                  style={{ width: brush.dotPx, height: brush.dotPx }}
                />
              </button>
            );
          })}
        </div>

        <div className="flex shrink-0 items-center gap-2">
          <button
            type="button"
            onClick={handleUndo}
            disabled={locked || strokes.length === 0}
            aria-label="Deshacer último trazo"
            className="flex h-11.5 w-11.5 items-center justify-center rounded-[14px] border-2 border-ink bg-paper text-ink transition enabled:hover:bg-sun-soft active:translate-y-px disabled:border-disabled-ink disabled:bg-disabled disabled:text-disabled-ink"
          >
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden="true">
              <path
                d="M9 14L4 9L9 4"
                stroke="currentColor"
                strokeWidth="2.2"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
              <path
                d="M4 9H14.5C17.5 9 20 11.2 20 14.2C20 17.2 17.5 19.5 14.5 19.5H11"
                stroke="currentColor"
                strokeWidth="2.2"
                strokeLinecap="round"
              />
            </svg>
          </button>

          <button
            type="button"
            onClick={() => {
              disarmClear();
              setIsEraser((prev) => !prev);
            }}
            disabled={locked}
            aria-label="Borrador"
            aria-pressed={isEraser}
            className={`flex h-11.5 w-11.5 items-center justify-center rounded-[14px] border-2 border-ink text-ink transition active:translate-y-px disabled:border-disabled-ink disabled:bg-disabled disabled:text-disabled-ink ${
              isEraser ? 'bg-sun' : 'bg-paper hover:bg-sun-soft'
            }`}
          >
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden="true">
              <path
                d="M16.2 4.8L20.2 8.8L11 18H6.5L3.8 15.3L16.2 4.8Z"
                stroke="currentColor"
                strokeWidth="2.1"
                strokeLinejoin="round"
              />
              <path d="M11 18H20" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" />
            </svg>
          </button>

          <div className="relative">
            {clearArmed && (
              <span
                role="status"
                aria-live="polite"
                className="pointer-events-none absolute -top-8 right-0 z-10 whitespace-nowrap rounded-full border-2 border-ink bg-sun px-2.5 py-0.5 text-[11px] leading-tight font-bold text-ink shadow-[2px_2px_0_var(--color-ink)]"
              >
                ¿Borrar?
              </span>
            )}
            <button
              type="button"
              onClick={handleClear}
              disabled={locked || strokes.length === 0}
              aria-label={clearArmed ? 'Confirmar: limpiar todo el lienzo' : 'Limpiar lienzo'}
              className={`flex h-11.5 w-11.5 items-center justify-center rounded-[14px] border-2 border-ink text-ink transition active:translate-y-px disabled:border-disabled-ink disabled:bg-disabled disabled:text-disabled-ink ${
                clearArmed ? 'bg-sun enabled:hover:bg-sun-hover' : 'bg-paper enabled:hover:bg-sun-soft'
              }`}
            >
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                <path
                  d="M4 7H20M9 7V4.5H15V7M6.5 7L7.5 19.5H16.5L17.5 7M10.5 11V16M13.5 11V16"
                  stroke="currentColor"
                  strokeWidth="2.1"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg>
            </button>
          </div>
        </div>
      </section>

      <section className="mt-2 shrink-0 rounded-[18px] border-2 border-ink bg-paper px-3.5 py-2.5">
        {chat ? (
          <>
            <p className="text-[12px] font-bold tracking-[0.06em] text-muted uppercase">
              {teamMeta ? `Chat del ${teamMeta.name}` : 'Chat en vivo'}
            </p>
            <ChatFeed
              items={chat}
              compact
              emptyText={
                teamMeta
                  ? 'Esperando intentos de tu equipo...'
                  : 'Esperando los primeros intentos del grupo...'
              }
              className="mt-1.5 h-22 border-t-2 border-ink/10 pt-1.5 sm:h-26"
            />
          </>
        ) : (
          <>
            {teamMeta && (
              <p className="mb-1 text-[11.5px] font-bold tracking-[0.06em] text-muted uppercase">
                Chat del {teamMeta.name}
              </p>
            )}
            <p className="truncate text-[13px] text-muted">
              {recentAttempts.length > 0
                ? `Últimos intentos: ${recentAttempts.map((a) => `«${a}»`).join(', ')}`
                : teamMeta
                  ? 'Esperando intentos de tu equipo...'
                  : 'Esperando los primeros intentos del grupo...'}
            </p>
          </>
        )}
      </section>

      {onViewAsGuesser && (
        <div className="mt-3.5 text-center">
          <button
            type="button"
            onClick={handleGoToGuesser}
            className="text-[14px] font-bold text-ink underline underline-offset-4 transition hover:decoration-2"
          >
            Ver lo que ven los demás →
          </button>
        </div>
      )}
    </main>
  );
}
