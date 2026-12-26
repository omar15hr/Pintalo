import { useCallback, useEffect, useRef, useState, type PointerEvent } from 'react';
import { useScreenPaint } from '../hooks/useScreenPaint';
import { BRUSH_SIZES, DRAWING_COLORS } from '../lib/constants';
import { createId } from '../lib/id';
import type { DrawStroke, NormalizedPoint } from '../types/room';
import { ChatFeed } from './ChatFeed';
import { CountdownRing } from './CountdownRing';
import type { GuessItem } from './GuesserScreen';
import { RoomMenuButton } from './RoomMenuButton';
import { TimeBar } from './TimeBar';
import { TurnAnnouncement, type Announcement } from './TurnAnnouncement';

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
  onViewAsGuesser?: (dataUrl: string | null) => void;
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
  onOpenRoomMenu?: () => void;
  isRoomMenuOpen?: boolean;
}

const STREAM_FLUSH_MS = 40;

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
  onOpenRoomMenu,
  isRoomMenuOpen = false,
}: DrawerCanvasScreenProps) {
  useScreenPaint('pink');

  const [internalSecondsLeft, setInternalSecondsLeft] = useState(initialSeconds ?? totalSeconds);
  const secondsLeft = controlledSecondsLeft ?? internalSecondsLeft;
  const [selectedColor, setSelectedColor] = useState<string>(DRAWING_COLORS[0].hex);
  const [brushIndex, setBrushIndex] = useState<number>(1);
  const [isEraser, setIsEraser] = useState(false);
  const [strokes, setStrokes] = useState<DrawStroke[]>(() => initialStrokes ?? []);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const activeStrokeRef = useRef<DrawStroke | null>(null);
  const strokesRef = useRef<DrawStroke[]>([]);
  strokesRef.current = strokes;

  const pendingPointsRef = useRef<NormalizedPoint[]>([]);
  const flushTimerRef = useRef<number | null>(null);

  useEffect(() => {
    if (controlledSecondsLeft !== undefined) return;
    if (internalSecondsLeft <= 0) return;
    const timer = window.setInterval(() => {
      setInternalSecondsLeft((prev) => Math.max(0, prev - 1));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [controlledSecondsLeft, internalSecondsLeft]);

  useEffect(() => {
    return () => {
      if (flushTimerRef.current !== null) {
        window.clearTimeout(flushTimerRef.current);
      }
    };
  }, []);

  const flushPendingPoints = useCallback(() => {
    if (flushTimerRef.current !== null) {
      window.clearTimeout(flushTimerRef.current);
      flushTimerRef.current = null;
    }
    const active = activeStrokeRef.current;
    if (!active || pendingPointsRef.current.length === 0) return;
    const batch = pendingPointsRef.current;
    pendingPointsRef.current = [];
    onStrokePoints?.(active.id, batch);
  }, [onStrokePoints]);

  const redrawCanvas = useCallback(
    (allStrokes: DrawStroke[], currentStroke: DrawStroke | null) => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      const dpr = window.devicePixelRatio || 1;
      const width = canvas.width / dpr;
      const height = canvas.height / dpr;

      ctx.save();
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(0, 0, width, height);
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';

      const list = currentStroke ? [...allStrokes, currentStroke] : allStrokes;
      for (const stroke of list) {
        if (stroke.points.length === 0) continue;
        const lineWidth = Math.max(1.5, stroke.sizeRatio * width);
        ctx.strokeStyle = stroke.color;
        ctx.fillStyle = stroke.color;
        ctx.lineWidth = lineWidth;

        if (stroke.points.length === 1) {
          ctx.beginPath();
          ctx.arc(
            stroke.points[0].x * width,
            stroke.points[0].y * height,
            lineWidth / 2,
            0,
            Math.PI * 2,
          );
          ctx.fill();
          continue;
        }

        ctx.beginPath();
        ctx.moveTo(stroke.points[0].x * width, stroke.points[0].y * height);
        for (let i = 1; i < stroke.points.length; i++) {
          ctx.lineTo(stroke.points[i].x * width, stroke.points[i].y * height);
        }
        ctx.stroke();
      }
      ctx.restore();
    },
    [],
  );

  useEffect(() => {
    const resize = () => {
      const canvas = canvasRef.current;
      const container = containerRef.current;
      if (!canvas || !container) return;
      const rect = container.getBoundingClientRect();
      const dpr = window.devicePixelRatio || 1;
      canvas.width = Math.max(1, Math.floor(rect.width * dpr));
      canvas.height = Math.max(1, Math.floor(rect.height * dpr));
      redrawCanvas(strokesRef.current, activeStrokeRef.current);
    };

    resize();
    window.addEventListener('resize', resize);
    return () => window.removeEventListener('resize', resize);
  }, [redrawCanvas]);

  useEffect(() => {
    redrawCanvas(strokes, null);
  }, [strokes, redrawCanvas]);

  const getNormalizedPoint = (event: PointerEvent<HTMLCanvasElement>): NormalizedPoint => {
    const canvas = canvasRef.current!;
    const rect = canvas.getBoundingClientRect();
    const width = Math.max(1, rect.width);
    const height = Math.max(1, rect.height);
    return {
      x: Math.max(0, Math.min(1, (event.clientX - rect.left) / width)),
      y: Math.max(0, Math.min(1, (event.clientY - rect.top) / height)),
    };
  };

  const handlePointerDown = (event: PointerEvent<HTMLCanvasElement>) => {
    if (locked) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    const canvas = canvasRef.current!;
    const rect = canvas.getBoundingClientRect();
    const width = Math.max(1, rect.width);
    const pt = getNormalizedPoint(event);
    const brushPx = isEraser ? BRUSH_SIZES[brushIndex].size * 2.2 : BRUSH_SIZES[brushIndex].size;
    const sizeRatio = brushPx / width;
    const stroke: DrawStroke = {
      id: createId(),
      color: isEraser ? '#FFFFFF' : selectedColor,
      sizeRatio,
      points: [pt],
    };
    activeStrokeRef.current = stroke;
    pendingPointsRef.current = [];
    redrawCanvas(strokesRef.current, stroke);
    onStrokeStart?.(stroke.id, stroke.color, stroke.sizeRatio, pt);
  };

  const handlePointerMove = (event: PointerEvent<HTMLCanvasElement>) => {
    const current = activeStrokeRef.current;
    if (!current || locked) return;
    const pt = getNormalizedPoint(event);
    current.points.push(pt);
    redrawCanvas(strokesRef.current, current);

    if (onStrokePoints) {
      pendingPointsRef.current.push(pt);
      if (flushTimerRef.current === null) {
        flushTimerRef.current = window.setTimeout(flushPendingPoints, STREAM_FLUSH_MS);
      }
    }
  };

  const finishStroke = () => {
    const current = activeStrokeRef.current;
    if (!current) return;
    flushPendingPoints();
    activeStrokeRef.current = null;
    const next = [...strokesRef.current, current];
    setStrokes(next);
    onStrokeEnd?.(current.id);
    if (canvasRef.current && onCanvasSnapshot) {
      onCanvasSnapshot(canvasRef.current.toDataURL('image/png'));
    }
  };

  const handleUndo = () => {
    if (locked) return;
    setStrokes((prev) => {
      if (prev.length === 0) return prev;
      return prev.slice(0, -1);
    });
    onUndo?.();
  };

  const handleClear = () => {
    if (locked) return;
    setStrokes([]);
    onClear?.();
  };

  const handleGoToGuesser = () => {
    const snapshot = strokes.length > 0 && canvasRef.current ? canvasRef.current.toDataURL('image/png') : null;
    onViewAsGuesser?.(snapshot);
  };

  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-97.5 flex-col px-5 py-4">
      <header>
        <div className="flex items-center justify-between gap-2">
          <div className="min-w-0">
            <p className="truncate text-[12px] font-bold tracking-[0.06em] text-ink uppercase">
              {round !== undefined && totalRounds !== undefined
                ? `Estás dibujando · Ronda ${round}/${totalRounds}`
                : 'Estás dibujando'}
            </p>
            <h1 className="truncate font-display text-[26px] leading-tight font-bold text-ink uppercase">
              {secretWord}
            </h1>
          </div>

          <div className="flex shrink-0 items-center gap-2">
            <div className="shrink-0 rounded-full border-2 border-ink bg-paper p-1 shadow-[3px_4px_0_var(--color-ink)]">
              <CountdownRing secondsLeft={secondsLeft} totalSeconds={totalSeconds} size={50} />
            </div>

            {onOpenRoomMenu && (
              <RoomMenuButton onClick={onOpenRoomMenu} expanded={isRoomMenuOpen} />
            )}
          </div>
        </div>

        <div className="mt-3">
          <TimeBar progress={secondsLeft / Math.max(1, totalSeconds)} />
        </div>
      </header>

      <div
        ref={containerRef}
        className="relative mt-3 aspect-[1.06/1] w-full shrink-0 overflow-hidden rounded-[22px] border-2 border-ink bg-paper shadow-[4px_5px_0_var(--color-ink)]"
      >
        {previewIllustration && strokes.length === 0 && (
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
          onPointerUp={finishStroke}
          onPointerCancel={finishStroke}
          aria-disabled={locked}
          className={`h-full w-full touch-none ${locked ? 'cursor-not-allowed' : ''} ${previewIllustration && strokes.length === 0 ? 'opacity-0' : 'opacity-100'}`}
        />

        {announcement && <TurnAnnouncement announcement={announcement} />}
      </div>

      <section
        className="mt-4 rounded-[20px] border-2 border-ink bg-paper px-3 py-2.5"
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

      <section className="mt-3 flex items-center justify-between gap-2.5" aria-label="Herramientas de dibujo">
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
                onClick={() => setBrushIndex(index)}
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
            onClick={() => setIsEraser((prev) => !prev)}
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

          <button
            type="button"
            onClick={handleClear}
            disabled={locked || strokes.length === 0}
            aria-label="Limpiar lienzo"
            className="flex h-11.5 w-11.5 items-center justify-center rounded-[14px] border-2 border-ink bg-paper text-ink transition enabled:hover:bg-sun-soft active:translate-y-px disabled:border-disabled-ink disabled:bg-disabled disabled:text-disabled-ink"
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
      </section>

      <section className="mt-3 rounded-[18px] border-2 border-ink bg-paper px-4 py-3">
        {chat ? (
          <>
            <p className="text-[12px] font-bold tracking-[0.06em] text-muted uppercase">
              Chat en vivo
            </p>
            <ChatFeed
              items={chat}
              compact
              emptyText="Esperando los primeros intentos del grupo..."
              className="mt-2 h-33 border-t-2 border-ink/10 pt-2"
            />
          </>
        ) : (
          <p className="truncate text-[13px] text-muted">
            {recentAttempts.length > 0
              ? `Últimos intentos: ${recentAttempts.map((a) => `«${a}»`).join(', ')}`
              : 'Esperando los primeros intentos del grupo...'}
          </p>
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
