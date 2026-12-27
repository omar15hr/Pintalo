import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { useScreenPaint } from '../hooks/useScreenPaint';
import type { SoundControls } from '../hooks/useSound';
import {
  CHOOSE_WORD_SECONDS,
  COUNTDOWN_TICK_SECONDS,
  DEFAULT_WORD_CATEGORY,
} from '../lib/constants';
import { toWordKey } from '../lib/text';
import { drawWordSuggestions, getWordCategoryLabel } from '../lib/wordSuggestions';
import type { WordCategory } from '../types/room';
import { RoomMenuButton } from './RoomMenuButton';
import { SoundToggleButton } from './SoundToggleButton';
import { TimeBar } from './TimeBar';

interface SecretWordScreenProps {
  round: number;
  totalRounds: number;
  /** Which draw this is for the current drawer (1..totalRounds). */
  drawNumber?: number;
  initialSeconds?: number;
  totalChooseSeconds?: number;
  initialWord?: string;
  wordCategory?: WordCategory;
  usedWords?: readonly string[];
  onSubmitWord: (word: string) => void;
  onTimeout?: () => void;
  onOpenRoomMenu?: () => void;
  isRoomMenuOpen?: boolean;
  sound?: SoundControls;
}

const VALID_WORD_REGEX = /^[A-Za-zÁÉÍÓÚÜÑáéíóúüñ]+(?:\s[A-Za-zÁÉÍÓÚÜÑáéíóúüñ]+)?$/;

function normalizeSecretWord(raw: string): string {
  return raw.replace(/\s+/g, ' ').trim();
}

function countLetters(word: string): number {
  return word.replace(/\s+/g, '').length;
}

export function SecretWordScreen({
  round,
  totalRounds,
  drawNumber,
  initialSeconds = CHOOSE_WORD_SECONDS,
  totalChooseSeconds = CHOOSE_WORD_SECONDS,
  initialWord = '',
  wordCategory = DEFAULT_WORD_CATEGORY,
  usedWords = [],
  onSubmitWord,
  onTimeout,
  onOpenRoomMenu,
  isRoomMenuOpen = false,
  sound,
}: SecretWordScreenProps) {
  useScreenPaint('pink');

  const [word, setWord] = useState(initialWord);
  const [pickedSuggestion, setPickedSuggestion] = useState<string | null>(null);
  const [suggestions, setSuggestions] = useState<string[]>(() =>
    drawWordSuggestions({ category: wordCategory, excludeWords: usedWords }),
  );
  const [secondsLeft, setSecondsLeft] = useState(initialSeconds);
  const [validationError, setValidationError] = useState<string | null>(null);
  const [pendingWord, setPendingWord] = useState<string | null>(null);
  const [isConfirming, setIsConfirming] = useState(false);

  const timedOutRef = useRef(false);
  const submittedRef = useRef(false);
  const prevSecondsRef = useRef(initialSeconds);
  const playSound = sound?.play;
  const inputRef = useRef<HTMLInputElement | null>(null);
  const dialogRef = useRef<HTMLDivElement | null>(null);
  const cancelButtonRef = useRef<HTMLButtonElement | null>(null);
  const confirmButtonRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    const prev = prevSecondsRef.current;
    prevSecondsRef.current = secondsLeft;
    if (
      secondsLeft < prev &&
      secondsLeft >= 1 &&
      secondsLeft <= COUNTDOWN_TICK_SECONDS
    ) {
      playSound?.('countdown_tick');
    }
  }, [secondsLeft, playSound]);

  useEffect(() => {
    if (secondsLeft <= 0) {
      if (!timedOutRef.current) {
        timedOutRef.current = true;
        onTimeout?.();
      }
      return;
    }
    const timer = window.setInterval(() => {
      setSecondsLeft((prev) => Math.max(0, prev - 1));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [secondsLeft, onTimeout]);

  useEffect(() => {
    if (pendingWord === null) return;

    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    dialogRef.current?.focus();

    const handleKeyDown = (event: globalThis.KeyboardEvent) => {
      if (submittedRef.current) return;

      if (event.key === 'Escape') {
        event.preventDefault();
        setPendingWord(null);
        inputRef.current?.focus();
        return;
      }

      if (event.key === 'Tab') {
        const cancelBtn = cancelButtonRef.current;
        const confirmBtn = confirmButtonRef.current;
        if (!cancelBtn || !confirmBtn) return;

        if (event.shiftKey) {
          if (
            document.activeElement === cancelBtn ||
            document.activeElement === dialogRef.current
          ) {
            event.preventDefault();
            confirmBtn.focus();
          }
        } else if (document.activeElement === confirmBtn) {
          event.preventDefault();
          cancelBtn.focus();
        }
      }
    };

    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('keydown', handleKeyDown);
      document.body.style.overflow = previousOverflow;
    };
  }, [pendingWord]);

  const usedWordKeys = useMemo(
    () => new Set(usedWords.map(toWordKey).filter((key) => key.length > 0)),
    [usedWords],
  );

  const normalized = normalizeSecretWord(word);
  const normalizedKey = toWordKey(normalized);
  const isAlreadyUsed = normalizedKey.length > 0 && usedWordKeys.has(normalizedKey);
  const letterCount = countLetters(normalized);
  const words = normalized ? normalized.split(' ') : [];
  const isValid =
    letterCount >= 3 &&
    letterCount <= 20 &&
    words.length <= 2 &&
    VALID_WORD_REGEX.test(normalized);
  const displayedError = isAlreadyUsed
    ? 'Esa palabra ya se jugó en esta partida. Elige otra.'
    : validationError;
  const categoryLabel = getWordCategoryLabel(wordCategory);

  const handleRefreshSuggestions = () => {
    setSuggestions((prev) =>
      drawWordSuggestions({
        category: wordCategory,
        excludeWords: usedWords,
        avoidWords: prev,
      }),
    );
  };

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (pendingWord !== null || submittedRef.current) return;
    if (isAlreadyUsed) return;
    if (!isValid) {
      setValidationError('Escribe de 3 a 20 letras (máximo dos palabras, sin números ni símbolos).');
      return;
    }
    setValidationError(null);
    inputRef.current?.blur();

    if (pickedSuggestion !== null && normalized === normalizeSecretWord(pickedSuggestion)) {
      if (timedOutRef.current && onTimeout) return;
      submittedRef.current = true;
      setIsConfirming(true);
      onSubmitWord(normalized);
      return;
    }

    setPendingWord(normalized);
  };

  const handleCancelConfirm = () => {
    if (submittedRef.current) return;
    setPendingWord(null);
    inputRef.current?.focus();
  };

  const handleConfirmWord = () => {
    if (!pendingWord || submittedRef.current) return;
    if (timedOutRef.current && onTimeout) return;
    submittedRef.current = true;
    setIsConfirming(true);
    onSubmitWord(pendingWord);
  };

  const previewChars = normalized ? normalized.split('') : Array.from({ length: 6 }, () => '_');
  const displayLetterCount = normalized ? letterCount : 0;

  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-97.5 flex-col px-5 py-5">
      <header>
        <div className="flex items-center justify-between gap-1.5">
          <span className="min-w-0 truncate text-[13.5px] font-bold text-ink">
            {drawNumber !== undefined && drawNumber !== round
              ? `Ronda ${round} de ${totalRounds} · Dibujo ${drawNumber}/${totalRounds}`
              : `Ronda ${round} de ${totalRounds}`}
          </span>

          <div className="flex shrink-0 items-center gap-1.5">
            <div className="flex items-center gap-1 rounded-full bg-ink px-2.5 py-1.5 text-[12.5px] font-bold text-white">
              <svg width="14" height="14" viewBox="0 0 18 18" fill="none" aria-hidden="true">
                <circle cx="9" cy="10" r="6" stroke="white" strokeWidth="1.8" />
                <path d="M9 7V10L11 11.2" stroke="white" strokeWidth="1.8" strokeLinecap="round" />
                <path d="M7 2.2H11" stroke="white" strokeWidth="1.8" strokeLinecap="round" />
              </svg>
              <span>0:{String(secondsLeft).padStart(2, '0')} para elegir</span>
            </div>

            <SoundToggleButton sound={sound} />

            {onOpenRoomMenu && (
              <RoomMenuButton onClick={onOpenRoomMenu} expanded={isRoomMenuOpen} />
            )}
          </div>
        </div>

        <div className="mt-3.5">
          <TimeBar progress={secondsLeft / Math.max(1, totalChooseSeconds)} />
        </div>
      </header>

      <section className="mt-7 text-center">
        <div
          className="mx-auto flex h-19 w-19 items-center justify-center rounded-full border-2 border-ink bg-sun shadow-[3px_4px_0_var(--color-ink)]"
          aria-hidden="true"
        >
          <svg width="42" height="42" viewBox="0 0 42 42" fill="none">
            <g transform="rotate(-45 21 21)">
              <rect
                x="7"
                y="15.5"
                width="24"
                height="11"
                rx="2"
                fill="white"
                stroke="currentColor"
                strokeWidth="2.6"
              />
              <path
                d="M7 15.5L1.5 21L7 26.5V15.5Z"
                fill="white"
                stroke="currentColor"
                strokeWidth="2.6"
                strokeLinejoin="round"
              />
              <path d="M3.5 19L1.5 21L3.5 23V19Z" fill="currentColor" />
              <rect
                x="27"
                y="15.5"
                width="5"
                height="11"
                className="fill-tomato"
                stroke="currentColor"
                strokeWidth="2.4"
              />
              <rect
                x="32"
                y="15.5"
                width="4.5"
                height="11"
                rx="1.5"
                fill="white"
                stroke="currentColor"
                strokeWidth="2.4"
              />
            </g>
          </svg>
        </div>

        <h1 className="text-sticker mt-4 font-display text-[36px] leading-tight font-bold tracking-[0.01em]">
          ¡Te toca dibujar!
        </h1>
        <p className="mx-auto mt-2.5 max-w-72.5 text-[15px] leading-[1.45] font-medium text-ink">
          Escribe en secreto la palabra que vas a dibujar. Nadie más la verá.
        </p>
      </section>

      <form id="secret-word-form" onSubmit={handleSubmit} className="card-ink mt-6 mb-4 p-5">
        <label
          htmlFor="secret-word-input"
          className="mb-2 block text-[14px] font-bold text-ink"
        >
          Tu palabra secreta
        </label>

        <input
          ref={inputRef}
          id="secret-word-input"
          type="text"
          value={word}
          maxLength={21}
          autoComplete="off"
          autoCorrect="off"
          spellCheck={false}
          placeholder="Ej. Jirafa"
          onChange={(e) => {
            setWord(e.target.value);
            if (pickedSuggestion !== null) setPickedSuggestion(null);
            if (validationError) setValidationError(null);
          }}
          className="h-13.5 w-full rounded-2xl border-2 border-ink bg-paper px-4 text-[17px] font-bold text-ink placeholder:font-normal placeholder:text-muted/85 focus:bg-paint-soft focus:outline-none focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-paint"
        />

        {displayedError && (
          <p className="mt-2 text-[12.5px] font-semibold text-tomato">{displayedError}</p>
        )}

        <div className="mt-4" role="group" aria-labelledby="word-suggestions-label">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p id="word-suggestions-label" className="text-[13px] font-bold text-muted">
              ¿Sin ideas? · {categoryLabel}
            </p>
            <button
              type="button"
              onClick={handleRefreshSuggestions}
              aria-label="Cargar nuevas sugerencias"
              className="inline-flex min-h-9 shrink-0 items-center gap-1.5 rounded-full border-2 border-ink bg-paper px-3 py-1 text-[13px] font-bold text-ink transition hover:bg-sun-soft active:translate-y-px"
            >
              <svg width="14" height="14" viewBox="0 0 18 18" fill="none" aria-hidden="true">
                <path
                  d="M14.7 9a5.7 5.7 0 1 1-1.45-3.8"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                />
                <path
                  d="M13.8 2.7v2.9h-2.9"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg>
              <span>Otras</span>
            </button>
          </div>
          <div className="mt-2 flex flex-wrap gap-2">
            {suggestions.map((suggestion) => {
              const selected = suggestion === normalized;
              return (
                <button
                  key={suggestion}
                  type="button"
                  aria-pressed={selected}
                  onClick={() => {
                    setWord(suggestion);
                    setPickedSuggestion(suggestion);
                    setValidationError(null);
                  }}
                  className={`min-h-11 rounded-full border-2 border-ink px-3.5 text-[14px] font-bold text-ink transition active:translate-y-px ${
                    selected ? 'bg-sun' : 'bg-paper hover:bg-sun-soft'
                  }`}
                >
                  {suggestion}
                </button>
              );
            })}
          </div>
        </div>

        <div className="mt-4 rounded-2xl bg-grape-soft px-4 py-3.5">
          <p className="text-[13px] font-bold text-muted">Los demás verán</p>

          <div className="mt-5 flex flex-wrap items-center gap-x-2.5 gap-y-2.5">
            {previewChars.map((ch, idx) =>
              ch === ' ' ? (
                <span key={idx} className="w-3" aria-hidden="true" />
              ) : (
                <span
                  key={idx}
                  className={`h-[3.5px] w-5 rounded-full ${
                    normalized ? 'bg-ink' : 'bg-ink/25'
                  }`}
                />
              ),
            )}
          </div>

          <p className="mt-2.5 text-[13px] font-medium text-muted">
            {displayLetterCount} {displayLetterCount === 1 ? 'letra' : 'letras'}
          </p>
        </div>

        <ul className="mt-4 space-y-1 text-[13px] text-muted">
          <li className="flex items-start gap-2">
            <span className="mt-0.5 text-muted">•</span>
            <span>De 3 a 20 letras, máximo dos palabras</span>
          </li>
          <li className="flex items-start gap-2">
            <span className="mt-0.5 text-muted">•</span>
            <span>Sin números ni símbolos</span>
          </li>
        </ul>
      </form>

      <footer className="sticky bottom-0 -mx-5 -mb-5 mt-auto bg-linear-to-t from-paint from-85% to-transparent px-5 pt-5 pb-4">
        <button
          type="submit"
          form="secret-word-form"
          disabled={!isValid || isAlreadyUsed || isConfirming}
          className="btn-ink h-14 w-full rounded-2xl bg-sun px-4 font-display text-[18px] font-bold text-ink hover:bg-sun-hover"
        >
          Listo, ¡a dibujar!
        </button>

        <p className="mt-3 text-center text-[13px] font-medium text-ink">
          Si se acaba el tiempo, pierdes el turno.
        </p>
      </footer>

      {pendingWord !== null && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-ink/55 p-5">
          <div
            ref={dialogRef}
            role="dialog"
            aria-modal="true"
            aria-labelledby="confirm-word-title"
            aria-describedby="confirm-word-value"
            tabIndex={-1}
            className="card-ink w-full max-w-87.5 p-6 text-center focus:outline-none"
          >
            <h2
              id="confirm-word-title"
              className="font-display text-[22px] leading-snug font-bold text-ink"
            >
              ¿Está correcta la palabra que vas a dibujar?
            </h2>

            <div
              id="confirm-word-value"
              className="mt-4 rounded-2xl border-2 border-ink bg-paint-soft px-4 py-3.5"
            >
              <p className="font-display text-[26px] leading-tight font-bold text-ink [overflow-wrap:anywhere]">
                {pendingWord}
              </p>
            </div>

            <div className="mt-5 grid grid-cols-2 gap-3">
              <button
                ref={cancelButtonRef}
                type="button"
                disabled={isConfirming}
                onClick={handleCancelConfirm}
                className="btn-ink h-13 rounded-2xl bg-paper px-4 font-display text-[18px] font-bold text-ink hover:bg-paint-soft"
              >
                No
              </button>
              <button
                ref={confirmButtonRef}
                type="button"
                disabled={isConfirming}
                onClick={handleConfirmWord}
                className="btn-ink h-13 rounded-2xl bg-sun px-4 font-display text-[18px] font-bold text-ink hover:bg-sun-hover"
              >
                Sí
              </button>
            </div>
          </div>
        </div>
      )}
    </main>
  );
}
