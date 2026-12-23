import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { useScreenPaint } from '../hooks/useScreenPaint';
import { getAvatarColor } from '../lib/constants';
import { createId } from '../lib/id';
import { isCloseGuess, isCorrectGuess } from '../lib/text';
import type { DrawStroke, ReactionEmoji } from '../types/room';
import { ChatFeed } from './ChatFeed';
import { CountdownRing } from './CountdownRing';
import { ReactionBar } from './ReactionBar';
import { ReactionLayer, type FloatingReaction } from './ReactionLayer';
import { TurnAnnouncement, type Announcement } from './TurnAnnouncement';

export interface GuessItem {
  id: string;
  playerName: string;
  text: string;
  /** 'timeout' carries the revealed word in `text` and an empty `playerName`. */
  status: 'normal' | 'correct' | 'close' | 'timeout';
  points?: number;
  isOwn?: boolean;
}

interface GuesserScreenProps {
  drawerName: string;
  drawerColorIndex: number;
  round: number;
  totalRounds: number;
  secretWord: string;
  totalSeconds: number;
  initialSeconds?: number;
  secondsLeft?: number;
  drawingDataUrl?: string | null;
  liveStrokes?: DrawStroke[];
  initialGuesses?: GuessItem[];
  guesses?: GuessItem[];
  /** Turn already won: input and send button are disabled. */
  locked?: boolean;
  /** Name of the player who guessed the word (shown while locked; null when time ran out). */
  winnerName?: string | null;
  onSubmitGuess?: (text: string) => void;
  onFinishGame?: () => void;
  previewIllustration?: boolean;
  /** Posiciones de wordChars que se muestran como letra en lugar de raya. */
  revealedPositions?: number[];
  reactions?: FloatingReaction[];
  /** Tarjeta sobre el lienzo al terminar el turno (solo durante `reveal`). */
  announcement?: Announcement | null;
  onReact?: (emoji: ReactionEmoji) => void;
}

const GUESS_MAX_LENGTH = 40;

export function GuesserScreen({
  drawerName,
  drawerColorIndex,
  round,
  totalRounds,
  secretWord,
  totalSeconds,
  initialSeconds,
  secondsLeft: controlledSecondsLeft,
  drawingDataUrl,
  liveStrokes,
  initialGuesses = [],
  guesses: controlledGuesses,
  locked = false,
  winnerName = null,
  onSubmitGuess,
  onFinishGame,
  previewIllustration = false,
  revealedPositions = [],
  reactions = [],
  announcement = null,
  onReact,
}: GuesserScreenProps) {
  useScreenPaint('grape');

  const [internalSecondsLeft, setInternalSecondsLeft] = useState(initialSeconds ?? totalSeconds);
  const secondsLeft = controlledSecondsLeft ?? internalSecondsLeft;
  const [guessInput, setGuessInput] = useState('');
  const [internalGuesses, setInternalGuesses] = useState<GuessItem[]>(initialGuesses);
  const [historyOpen, setHistoryOpen] = useState(false);

  const guesses = controlledGuesses ?? internalGuesses;

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const liveStrokesRef = useRef<DrawStroke[]>(liveStrokes ?? []);
  liveStrokesRef.current = liveStrokes ?? [];

  useEffect(() => {
    if (controlledSecondsLeft !== undefined) return;
    if (internalSecondsLeft <= 0) return;
    const timer = window.setInterval(() => {
      setInternalSecondsLeft((prev) => Math.max(0, prev - 1));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [controlledSecondsLeft, internalSecondsLeft]);

  const redrawLiveCanvas = useCallback((strokes: DrawStroke[]) => {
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

    for (const stroke of strokes) {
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
  }, []);

  useEffect(() => {
    if (liveStrokes === undefined) return;
    const resize = () => {
      const canvas = canvasRef.current;
      const container = containerRef.current;
      if (!canvas || !container) return;
      const rect = container.getBoundingClientRect();
      const dpr = window.devicePixelRatio || 1;
      canvas.width = Math.max(1, Math.floor(rect.width * dpr));
      canvas.height = Math.max(1, Math.floor(rect.height * dpr));
      redrawLiveCanvas(liveStrokesRef.current);
    };

    resize();
    // The board resizes with the guess sheet, not only with the window.
    const container = containerRef.current;
    if (typeof ResizeObserver !== 'undefined' && container) {
      const observer = new ResizeObserver(resize);
      observer.observe(container);
      return () => observer.disconnect();
    }
    window.addEventListener('resize', resize);
    return () => window.removeEventListener('resize', resize);
  }, [liveStrokes !== undefined, redrawLiveCanvas]);

  useEffect(() => {
    if (liveStrokes === undefined) return;
    redrawLiveCanvas(liveStrokes);
  }, [liveStrokes, redrawLiveCanvas]);

  const trimmedWord = secretWord.trim();
  const wordChars = trimmedWord.split('');
  const letterCount = trimmedWord.replace(/\s+/g, '').length;
  const visibleGuesses = historyOpen ? guesses : guesses.slice(-2);

  const handleGuessSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const text = guessInput.replace(/\s+/g, ' ').trim().slice(0, GUESS_MAX_LENGTH);
    if (!text || locked) return;

    if (onSubmitGuess) {
      onSubmitGuess(text);
      setGuessInput('');
      return;
    }

    const isCorrect = isCorrectGuess(text, trimmedWord);
    if (isCorrect) {
      const earned = Math.max(80, Math.round(100 + (secondsLeft / Math.max(1, totalSeconds)) * 120));
      setInternalGuesses((prev) => [
        ...prev,
        {
          id: createId(),
          playerName: 'Tú',
          text: trimmedWord,
          status: 'correct',
          points: earned,
          isOwn: true,
        },
      ]);
    } else {
      setInternalGuesses((prev) => [
        ...prev,
        {
          id: createId(),
          playerName: 'Tú',
          text,
          status: isCloseGuess(text, trimmedWord) ? 'close' : 'normal',
          isOwn: true,
        },
      ]);
    }
    setGuessInput('');
  };

  const hudPill =
    'flex items-center gap-2 rounded-full border-2 border-ink bg-paper shadow-[3px_4px_0_var(--color-ink)]';

  return (
    <main className="relative mx-auto flex h-dvh min-h-150 w-full max-w-107.5 flex-col">
      <header className="z-10 flex items-center gap-2 px-3.5 pt-3.5">
        <div className={`${hudPill} p-1`}>
          <CountdownRing secondsLeft={secondsLeft} totalSeconds={totalSeconds} size={38} />
        </div>

        <div className={`${hudPill} min-w-0 py-1 pr-3.5 pl-1`}>
          <span
            aria-hidden="true"
            className="flex h-7.5 w-7.5 shrink-0 items-center justify-center rounded-full border-2 border-ink font-display text-[14px] font-bold"
            style={{ backgroundColor: getAvatarColor(drawerColorIndex) }}
          >
            {drawerName.trim().charAt(0).toUpperCase() || '?'}
          </span>
          <span className="min-w-0">
            <span className="block truncate text-[14px] leading-tight font-bold">{drawerName}</span>
            <span className="flex items-center gap-1 text-[11px] leading-tight font-medium text-muted">
              <span className="h-1.5 w-1.5 rounded-full bg-tomato motion-safe:animate-pulse" />
              dibujando
            </span>
          </span>
        </div>

        <p className={`${hudPill} ml-auto shrink-0 px-3 py-2 text-[13px] font-bold`}>
          Ronda {round}/{totalRounds}
        </p>
      </header>

      <div
        className="z-10 mx-auto mt-3 rounded-2xl bg-ink px-4 pt-1.5 pb-2.5 shadow-[3px_4px_0_var(--color-pink)]"
        aria-label={`Pista: palabra de ${letterCount} ${letterCount === 1 ? 'letra' : 'letras'}`}
        role="img"
      >
        <p className="text-center text-[11px] font-semibold tracking-[0.06em] text-sun uppercase">
          {letterCount} {letterCount === 1 ? 'letra' : 'letras'}
        </p>
        <div className="mt-1 flex min-h-5 flex-wrap items-end justify-center gap-1.5">
          {wordChars.map((ch, idx) =>
            ch === ' ' ? (
              <span key={idx} className="w-3" />
            ) : revealedPositions.includes(idx) ? (
              <span key={idx} className="flex w-4 flex-col items-center gap-0.5">
                <span className="font-display text-[15px] leading-none font-bold text-white">
                  {ch.toUpperCase()}
                </span>
                <span className="h-[3.5px] w-4 rounded-full bg-sun" />
              </span>
            ) : (
              <span key={idx} className="h-[3.5px] w-4 rounded-full bg-white" />
            ),
          )}
        </div>
      </div>

      {/* The board keeps the drawer's 1.06:1 ratio (strokes are normalized to it)
          and takes the largest size that fits the free space. */}
      <div className="flex min-h-0 flex-1 items-center justify-center px-2 pt-3 pb-4 [container-type:size]">
        <section
          ref={containerRef}
          aria-label={`Dibujo de ${drawerName} en vivo`}
          className="relative aspect-[1.06/1] w-[min(100cqw,calc(100cqh*1.06))] overflow-hidden rounded-[20px] bg-paper shadow-[0_0_0_2px_var(--color-ink),4px_5px_0_2px_var(--color-ink)]"
        >
          {liveStrokes !== undefined ? (
            <>
              <canvas ref={canvasRef} className="h-full w-full" />
              {liveStrokes.length === 0 && (
                <div className="pointer-events-none absolute inset-0 flex items-center justify-center px-6 text-center text-[14px] font-medium text-muted">
                  Esperando trazos de {drawerName}...
                </div>
              )}
            </>
          ) : drawingDataUrl ? (
            <img
              src={drawingDataUrl}
              alt="Dibujo en vivo"
              className="h-full w-full object-contain"
            />
          ) : previewIllustration ? (
            <svg viewBox="0 0 340 320" className="h-full w-full" aria-hidden="true">
              <circle cx="72" cy="70" r="22" fill="none" stroke="#FFC400" strokeWidth="4.5" />
              <path d="M46 276 Q170 268 294 278" stroke="#12B552" strokeWidth="4.5" strokeLinecap="round" fill="none" />
              <path d="M112 204 Q94 210 92 230" stroke="#1D1B2E" strokeWidth="4.5" strokeLinecap="round" fill="none" />
              <line x1="124" y1="218" x2="120" y2="272" stroke="#1D1B2E" strokeWidth="4.5" strokeLinecap="round" />
              <line x1="147" y1="220" x2="145" y2="272" stroke="#1D1B2E" strokeWidth="4.5" strokeLinecap="round" />
              <line x1="198" y1="219" x2="201" y2="272" stroke="#1D1B2E" strokeWidth="4.5" strokeLinecap="round" />
              <line x1="218" y1="216" x2="224" y2="272" stroke="#1D1B2E" strokeWidth="4.5" strokeLinecap="round" />
              <ellipse cx="168" cy="204" rx="58" ry="20" fill="white" stroke="#1D1B2E" strokeWidth="4.5" />
              <path
                d="M206 190 L242 86 Q240 78 250 74 Q274 70 284 84 Q286 100 264 99 L258 98 L224 194"
                fill="white"
                stroke="#1D1B2E"
                strokeWidth="4.5"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
              <line x1="246" y1="75" x2="242" y2="60" stroke="#1D1B2E" strokeWidth="4" strokeLinecap="round" />
              <line x1="260" y1="72" x2="262" y2="57" stroke="#1D1B2E" strokeWidth="4" strokeLinecap="round" />
              <circle cx="269" cy="83" r="3.2" fill="#1D1B2E" />
              <circle cx="145" cy="203" r="9" fill="#FFC400" stroke="#9A5526" strokeWidth="3.2" />
              <circle cx="178" cy="199" r="6.8" fill="#FFC400" stroke="#9A5526" strokeWidth="3.2" />
              <circle cx="201" cy="210" r="6.2" fill="#FFC400" stroke="#9A5526" strokeWidth="3.2" />
              <circle cx="235" cy="140" r="5.8" fill="#FFC400" stroke="#9A5526" strokeWidth="3.2" />
            </svg>
          ) : (
            <div className="flex h-full w-full items-center justify-center px-6 text-center text-[14px] font-medium text-muted">
              Esperando trazos de {drawerName}...
            </div>
          )}

          {announcement && <TurnAnnouncement announcement={announcement} />}
          <ReactionLayer reactions={reactions} />
          {/* Sigue activa con `locked`: en la pausa tras el turno aún se puede reaccionar */}
          {onReact && (
            <div className="absolute right-1.5 bottom-1.5">
              <ReactionBar disabled={false} onReact={onReact} />
            </div>
          )}
        </section>
      </div>

      <section
        aria-label="Intentos"
        className="card-ink z-10 mx-2.5 mb-2.5 shrink-0 px-3 pt-2 pb-3"
      >
        <button
          type="button"
          aria-expanded={historyOpen}
          aria-controls="guess-history"
          onClick={() => setHistoryOpen((open) => !open)}
          className="block w-full rounded-xl pt-1 pb-2 text-[12px] font-semibold text-muted focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-ink"
        >
          <span aria-hidden="true" className="mx-auto mb-1.5 block h-1.25 w-10 rounded-full bg-ink/20" />
          {historyOpen
            ? 'Ocultar intentos'
            : guesses.length > 2
              ? `Ver los ${guesses.length} intentos`
              : `${guesses.length} ${guesses.length === 1 ? 'intento' : 'intentos'}`}
        </button>

        <div id="guess-history">
          <ChatFeed
            items={visibleGuesses}
            emptyText="Aún nadie ha escrito. ¡Sé el primero en adivinar!"
            className={historyOpen ? 'max-h-[min(45dvh,360px)] pb-1' : 'max-h-23 pb-1'}
          />
        </div>

        <form onSubmit={handleGuessSubmit} className="mt-2.5 flex items-center gap-2">
          <label htmlFor="guess-input" className="sr-only">
            Tu respuesta (no importan tildes ni mayúsculas)
          </label>
          <input
            id="guess-input"
            type="text"
            value={guessInput}
            disabled={locked}
            maxLength={GUESS_MAX_LENGTH}
            autoComplete="off"
            autoCorrect="off"
            autoCapitalize="off"
            spellCheck={false}
            enterKeyHint="send"
            autoFocus
            placeholder={
              locked
                ? winnerName
                  ? `¡${winnerName} adivinó!`
                  : '¡Se acabó el tiempo!'
                : 'Escribe tu respuesta…'
            }
            onChange={(e) => setGuessInput(e.target.value)}
            className="h-12 min-w-0 flex-1 rounded-full border-2 border-ink bg-paint-soft px-4 text-[16px] font-medium text-ink placeholder:text-muted focus:outline-none focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-paint disabled:border-disabled-ink disabled:bg-disabled disabled:placeholder:text-disabled-ink"
          />
          <button
            type="submit"
            disabled={locked || !guessInput.trim()}
            className="btn-ink h-12 shrink-0 rounded-full bg-sun px-4.5 text-[16px] font-bold text-ink hover:bg-sun-hover"
          >
            Enviar
          </button>
        </form>

        {onFinishGame && (
          <div className="mt-2 text-center">
            <button
              type="button"
              onClick={onFinishGame}
              className="text-[13px] font-bold text-ink underline underline-offset-4 transition hover:decoration-2"
            >
              Ir al final de la partida →
            </button>
          </div>
        )}
      </section>
    </main>
  );
}
