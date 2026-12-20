import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { createId } from '../lib/id';
import { isCloseGuess, isCorrectGuess } from '../lib/text';
import type { DrawStroke } from '../types/room';
import { ChatFeed } from './ChatFeed';
import { CountdownRing } from './CountdownRing';

export interface GuessItem {
  id: string;
  playerName: string;
  text: string;
  status: 'normal' | 'correct' | 'close';
  points?: number;
  isOwn?: boolean;
}

interface GuesserScreenProps {
  drawerName: string;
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
  hasGuessed?: boolean;
  onSubmitGuess?: (text: string) => void;
  onFinishGame?: () => void;
  previewIllustration?: boolean;
}

const GUESS_MAX_LENGTH = 40;

export function GuesserScreen({
  drawerName,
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
  hasGuessed: controlledHasGuessed,
  onSubmitGuess,
  onFinishGame,
  previewIllustration = false,
}: GuesserScreenProps) {
  const [internalSecondsLeft, setInternalSecondsLeft] = useState(initialSeconds ?? totalSeconds);
  const secondsLeft = controlledSecondsLeft ?? internalSecondsLeft;
  const [guessInput, setGuessInput] = useState('');
  const [internalGuesses, setInternalGuesses] = useState<GuessItem[]>(initialGuesses);
  const [internalHasGuessed, setInternalHasGuessed] = useState(false);

  const guesses = controlledGuesses ?? internalGuesses;
  const hasGuessed = controlledHasGuessed ?? internalHasGuessed;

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
  const progressPercent = Math.max(0, Math.min(100, (secondsLeft / Math.max(1, totalSeconds)) * 100));

  const handleGuessSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const text = guessInput.replace(/\s+/g, ' ').trim().slice(0, GUESS_MAX_LENGTH);
    if (!text || hasGuessed) return;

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
          text,
          status: 'correct',
          points: earned,
          isOwn: true,
        },
      ]);
      setInternalHasGuessed(true);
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

  return (
    <main className="mx-auto flex h-dvh min-h-[660px] w-full max-w-[390px] flex-col px-5 py-4">
      <header>
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0 pt-0.5">
            <p className="truncate text-[13.5px] font-bold text-[#625D70]">
              Dibuja {drawerName} · Ronda {round} de {totalRounds}
            </p>

            {hasGuessed ? (
              <p className="mt-1.5 font-display text-[22px] leading-tight font-bold text-[#17603F] uppercase">
                {trimmedWord}
              </p>
            ) : (
              <>
                <div className="mt-3 flex flex-wrap items-center gap-x-2 gap-y-2">
                  {wordChars.map((ch, idx) =>
                    ch === ' ' ? (
                      <span key={idx} className="w-3" aria-hidden="true" />
                    ) : (
                      <span key={idx} className="h-[3.5px] w-[19px] rounded-full bg-[#1D1B2E]" />
                    ),
                  )}
                </div>

                <p className="mt-1.5 text-[12.5px] font-medium text-[#625D70]">
                  {letterCount} {letterCount === 1 ? 'letra' : 'letras'}
                </p>
              </>
            )}
          </div>

          <CountdownRing secondsLeft={secondsLeft} totalSeconds={totalSeconds} />
        </div>

        <div className="mt-2 h-[6px] w-full overflow-hidden rounded-full bg-[#E6DFD0]">
          <div
            className="h-full rounded-full bg-[#D2401F] transition-[width] duration-300"
            style={{ width: `${progressPercent}%` }}
          />
        </div>
      </header>

      <section
        ref={containerRef}
        className="relative mt-3 aspect-[1.06/1] w-full shrink-0 overflow-hidden rounded-[22px] border-2 border-[#1D1B2E] bg-white"
      >
        <div className="absolute top-3 left-3 z-10 flex items-center gap-1.5 rounded-full bg-[#1D1B2E] px-3 py-1 text-[11.5px] font-bold tracking-[0.06em] text-white uppercase">
          <span className="h-2 w-2 animate-pulse rounded-full bg-[#D2401F]" />
          <span>En vivo</span>
        </div>

        {liveStrokes !== undefined ? (
          <>
            <canvas ref={canvasRef} className="h-full w-full" />
            {liveStrokes.length === 0 && (
              <div className="pointer-events-none absolute inset-0 flex items-center justify-center px-6 text-center text-[14px] font-medium text-[#9A93A8]">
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
            <circle cx="72" cy="70" r="22" fill="none" stroke="#FFC93C" strokeWidth="4.5" />
            <path d="M46 276 Q170 268 294 278" stroke="#2E9C6A" strokeWidth="4.5" strokeLinecap="round" fill="none" />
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
            <circle cx="145" cy="203" r="9" fill="#F2BE5C" stroke="#C9862B" strokeWidth="3.2" />
            <circle cx="178" cy="199" r="6.8" fill="#F2BE5C" stroke="#C9862B" strokeWidth="3.2" />
            <circle cx="201" cy="210" r="6.2" fill="#F2BE5C" stroke="#C9862B" strokeWidth="3.2" />
            <circle cx="235" cy="140" r="5.8" fill="#F2BE5C" stroke="#C9862B" strokeWidth="3.2" />
          </svg>
        ) : (
          <div className="flex h-full w-full items-center justify-center px-6 text-center text-[14px] font-medium text-[#9A93A8]">
            Esperando trazos de {drawerName}...
          </div>
        )}
      </section>

      <section className="mt-3 flex min-h-[110px] flex-1 flex-col" aria-label="Chat en vivo">
        <div className="mb-1.5 flex items-center justify-between px-0.5">
          <span className="text-[12px] font-bold tracking-[0.06em] text-[#625D70] uppercase">
            Chat en vivo
          </span>
          <span className="text-[12px] font-medium text-[#9A93A8]">
            {guesses.length} {guesses.length === 1 ? 'intento' : 'intentos'}
          </span>
        </div>
        <ChatFeed
          items={guesses}
          emptyText="Aún nadie ha escrito. ¡Sé el primero en adivinar!"
          className="min-h-0 flex-1 rounded-[16px] border-[1.5px] border-[#E3DDD0] bg-white p-2.5"
        />
      </section>

      <form onSubmit={handleGuessSubmit} className="mt-3 shrink-0">
        <label
          htmlFor="guess-input"
          className="mb-1.5 flex items-baseline justify-between gap-2 text-[13.5px] font-bold text-[#1D1B2E]"
        >
          <span>Tu respuesta</span>
          <span className="text-[11.5px] font-medium text-[#9A93A8]">
            No importan tildes ni mayúsculas
          </span>
        </label>

        <div className="flex items-center gap-2.5">
          <input
            id="guess-input"
            type="text"
            value={guessInput}
            disabled={hasGuessed}
            maxLength={GUESS_MAX_LENGTH}
            autoComplete="off"
            autoCorrect="off"
            autoCapitalize="off"
            spellCheck={false}
            enterKeyHint="send"
            autoFocus
            placeholder={hasGuessed ? '¡Ya adivinaste esta ronda!' : 'Escribe y envía'}
            onChange={(e) => setGuessInput(e.target.value)}
            className="h-[52px] flex-1 rounded-[16px] border-2 border-[#1D1B2E] bg-white px-4 text-[15px] font-medium text-[#1D1B2E] placeholder:text-[#8B8699] focus:outline-none disabled:bg-[#FFFDF8] disabled:opacity-60"
          />

          <button
            type="submit"
            disabled={hasGuessed || !guessInput.trim()}
            aria-label="Enviar respuesta"
            className="flex h-[52px] w-[52px] shrink-0 items-center justify-center rounded-[16px] bg-[#D2401F] text-white transition hover:bg-[#BE3719] active:translate-y-[1px] disabled:opacity-50"
          >
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" aria-hidden="true">
              <path
                d="M5 12H19M13.5 6.5L19 12L13.5 17.5"
                stroke="white"
                strokeWidth="2.5"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
          </button>
        </div>
      </form>

      {onFinishGame && (
        <div className="mt-3 text-center">
          <button
            type="button"
            onClick={onFinishGame}
            className="text-[14px] font-bold text-[#D2401F] underline underline-offset-4 transition hover:text-[#BE3719]"
          >
            Ir al final de la partida →
          </button>
        </div>
      )}
    </main>
  );
}
