import { useEffect, useRef, useState, type FormEvent } from 'react';
import { useScreenPaint } from '../hooks/useScreenPaint';
import { drawWordSuggestions } from '../lib/wordSuggestions';
import { TimeBar } from './TimeBar';

interface SecretWordScreenProps {
  round: number;
  totalRounds: number;
  initialSeconds?: number;
  totalChooseSeconds?: number;
  initialWord?: string;
  onSubmitWord: (word: string) => void;
  onTimeout?: () => void;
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
  initialSeconds = 12,
  totalChooseSeconds = 20,
  initialWord = '',
  onSubmitWord,
  onTimeout,
}: SecretWordScreenProps) {
  useScreenPaint('pink');

  const [word, setWord] = useState(initialWord);
  const [suggestions] = useState(() => drawWordSuggestions());
  const [showWord, setShowWord] = useState(false);
  const [secondsLeft, setSecondsLeft] = useState(initialSeconds);
  const [validationError, setValidationError] = useState<string | null>(null);
  const timedOutRef = useRef(false);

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

  const normalized = normalizeSecretWord(word);
  const letterCount = countLetters(normalized);
  const words = normalized ? normalized.split(' ') : [];
  const isValid =
    letterCount >= 3 &&
    letterCount <= 20 &&
    words.length <= 2 &&
    VALID_WORD_REGEX.test(normalized);

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!isValid) {
      setValidationError('Escribe de 3 a 20 letras (máximo dos palabras, sin números ni símbolos).');
      return;
    }
    setValidationError(null);
    onSubmitWord(normalized);
  };

  const previewChars = normalized ? normalized.split('') : Array.from({ length: 6 }, () => '_');
  const displayLetterCount = normalized ? letterCount : 0;

  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-97.5 flex-col px-5 py-5">
      <header>
        <div className="flex items-center justify-between gap-3">
          <span className="text-[14.5px] font-bold text-ink">
            Ronda {round} de {totalRounds}
          </span>

          <div className="flex items-center gap-1.5 rounded-full bg-ink px-3.5 py-1.5 text-[13.5px] font-bold text-white">
            <svg width="15" height="15" viewBox="0 0 18 18" fill="none" aria-hidden="true">
              <circle cx="9" cy="10" r="6" stroke="white" strokeWidth="1.8" />
              <path d="M9 7V10L11 11.2" stroke="white" strokeWidth="1.8" strokeLinecap="round" />
              <path d="M7 2.2H11" stroke="white" strokeWidth="1.8" strokeLinecap="round" />
            </svg>
            <span>0:{String(secondsLeft).padStart(2, '0')} para elegir</span>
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

        <div className="relative">
          <input
            id="secret-word-input"
            type={showWord ? 'text' : 'password'}
            value={word}
            maxLength={21}
            autoComplete="off"
            autoCorrect="off"
            spellCheck={false}
            placeholder="Ej. Jirafa"
            onChange={(e) => {
              setWord(e.target.value);
              if (validationError) setValidationError(null);
            }}
            className="h-13.5 w-full rounded-2xl border-2 border-ink bg-paper px-4 pr-12 text-[17px] font-bold tracking-wider text-ink placeholder:font-normal placeholder:tracking-normal placeholder:text-muted/85 focus:bg-paint-soft focus:outline-none focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-paint"
          />

          <button
            type="button"
            onClick={() => setShowWord((prev) => !prev)}
            aria-label={showWord ? 'Ocultar palabra' : 'Mostrar palabra'}
            className="absolute top-1/2 right-3 -translate-y-1/2 rounded-lg p-1.5 text-ink hover:bg-ink/5"
          >
            {showWord ? (
              <svg width="22" height="22" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                <path
                  d="M3 3L21 21M10.6 10.6A2.5 2.5 0 0 0 13.4 13.4M9.9 5.2A10.4 10.4 0 0 1 12 5C17 5 20.5 8.5 21.8 12A11.7 11.7 0 0 1 18.2 16.6M6.3 7.1A11.6 11.6 0 0 0 2.2 12C3.5 15.5 7 19 12 19A10 10 0 0 0 15.3 18.4"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg>
            ) : (
              <svg width="22" height="22" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                <path
                  d="M2.2 12C3.5 8.5 7 5 12 5C17 5 20.5 8.5 21.8 12C20.5 15.5 17 19 12 19C7 19 3.5 15.5 2.2 12Z"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinejoin="round"
                />
                <circle cx="12" cy="12" r="3" stroke="currentColor" strokeWidth="2" />
              </svg>
            )}
          </button>
        </div>

        {validationError && (
          <p className="mt-2 text-[12.5px] font-semibold text-tomato">{validationError}</p>
        )}

        <div className="mt-4" role="group" aria-labelledby="word-suggestions-label">
          <p id="word-suggestions-label" className="text-[13px] font-bold text-muted">
            ¿Sin ideas? Elige una
          </p>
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
          disabled={!isValid}
          className="btn-ink h-14 w-full rounded-2xl bg-sun px-4 font-display text-[18px] font-bold text-ink hover:bg-sun-hover"
        >
          Listo, ¡a dibujar!
        </button>

        <p className="mt-3 text-center text-[13px] font-medium text-ink">
          Si se acaba el tiempo, pierdes el turno.
        </p>
      </footer>
    </main>
  );
}
