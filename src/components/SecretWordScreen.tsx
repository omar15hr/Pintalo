import { useEffect, useRef, useState, type FormEvent } from 'react';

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
  totalChooseSeconds = 15,
  initialWord = '',
  onSubmitWord,
  onTimeout,
}: SecretWordScreenProps) {
  const [word, setWord] = useState(initialWord);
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

  const progressPercent = Math.max(
    0,
    Math.min(100, (secondsLeft / Math.max(1, totalChooseSeconds)) * 100),
  );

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
    <main className="mx-auto flex min-h-dvh w-full max-w-[390px] flex-col px-5 py-5">
      <header>
        <div className="flex items-center justify-between gap-3">
          <span className="text-[14.5px] font-bold text-[#625D70]">
            Ronda {round} de {totalRounds}
          </span>

          <div className="flex items-center gap-1.5 rounded-full bg-[#1D1B2E] px-3.5 py-1.5 text-[13.5px] font-bold text-white">
            <svg width="15" height="15" viewBox="0 0 18 18" fill="none" aria-hidden="true">
              <circle cx="9" cy="10" r="6" stroke="white" strokeWidth="1.8" />
              <path d="M9 7V10L11 11.2" stroke="white" strokeWidth="1.8" strokeLinecap="round" />
              <path d="M7 2.2H11" stroke="white" strokeWidth="1.8" strokeLinecap="round" />
            </svg>
            <span>0:{String(secondsLeft).padStart(2, '0')} para elegir</span>
          </div>
        </div>

        <div className="mt-3.5 h-[7px] w-full overflow-hidden rounded-full bg-[#E6DFD0]">
          <div
            className="h-full rounded-full bg-[#1D1B2E] transition-[width] duration-300"
            style={{ width: `${progressPercent}%` }}
          />
        </div>
      </header>

      <section className="mt-7 text-center">
        <div
          className="mx-auto flex h-[76px] w-[76px] items-center justify-center rounded-full bg-[#FFC93C]"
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
                stroke="#1D1B2E"
                strokeWidth="2.6"
              />
              <path
                d="M7 15.5L1.5 21L7 26.5V15.5Z"
                fill="white"
                stroke="#1D1B2E"
                strokeWidth="2.6"
                strokeLinejoin="round"
              />
              <path d="M3.5 19L1.5 21L3.5 23V19Z" fill="#1D1B2E" />
              <rect
                x="27"
                y="15.5"
                width="5"
                height="11"
                fill="#D2401F"
                stroke="#1D1B2E"
                strokeWidth="2.4"
              />
              <rect
                x="32"
                y="15.5"
                width="4.5"
                height="11"
                rx="1.5"
                fill="white"
                stroke="#1D1B2E"
                strokeWidth="2.4"
              />
            </g>
          </svg>
        </div>

        <h1 className="mt-4 font-display text-[32px] leading-tight font-bold text-[#1D1B2E]">
          ¡Te toca dibujar!
        </h1>
        <p className="mx-auto mt-2 max-w-[290px] text-[15px] leading-[1.45] text-[#625D70]">
          Escribe en secreto la palabra que vas a dibujar. Nadie más la verá.
        </p>
      </section>

      <form id="secret-word-form" onSubmit={handleSubmit} className="card-ink mt-6 p-5">
        <label
          htmlFor="secret-word-input"
          className="mb-2 block text-[14px] font-bold text-[#1D1B2E]"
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
            className="h-[54px] w-full rounded-[16px] border-2 border-[#1D1B2E] bg-[#FFFDF8] px-4 pr-12 text-[17px] font-bold tracking-wider text-[#1D1B2E] placeholder:font-normal placeholder:tracking-normal placeholder:text-[#9A93A8] focus:outline-none"
          />

          <button
            type="button"
            onClick={() => setShowWord((prev) => !prev)}
            aria-label={showWord ? 'Ocultar palabra' : 'Mostrar palabra'}
            className="absolute top-1/2 right-3 -translate-y-1/2 rounded-lg p-1.5 text-[#1D1B2E] hover:bg-[#1D1B2E]/5"
          >
            {showWord ? (
              <svg width="22" height="22" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                <path
                  d="M3 3L21 21M10.6 10.6A2.5 2.5 0 0 0 13.4 13.4M9.9 5.2A10.4 10.4 0 0 1 12 5C17 5 20.5 8.5 21.8 12A11.7 11.7 0 0 1 18.2 16.6M6.3 7.1A11.6 11.6 0 0 0 2.2 12C3.5 15.5 7 19 12 19A10 10 0 0 0 15.3 18.4"
                  stroke="#1D1B2E"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg>
            ) : (
              <svg width="22" height="22" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                <path
                  d="M2.2 12C3.5 8.5 7 5 12 5C17 5 20.5 8.5 21.8 12C20.5 15.5 17 19 12 19C7 19 3.5 15.5 2.2 12Z"
                  stroke="#1D1B2E"
                  strokeWidth="2"
                  strokeLinejoin="round"
                />
                <circle cx="12" cy="12" r="3" stroke="#1D1B2E" strokeWidth="2" />
              </svg>
            )}
          </button>
        </div>

        {validationError && (
          <p className="mt-2 text-[12.5px] font-semibold text-[#D2401F]">{validationError}</p>
        )}

        <div className="mt-4 rounded-[16px] bg-[#FFF8EC] px-4 py-3.5">
          <p className="text-[13px] font-bold text-[#625D70]">Los demás verán</p>

          <div className="mt-5 flex flex-wrap items-center gap-x-2.5 gap-y-2.5">
            {previewChars.map((ch, idx) =>
              ch === ' ' ? (
                <span key={idx} className="w-3" aria-hidden="true" />
              ) : (
                <span
                  key={idx}
                  className={`h-[3.5px] w-[20px] rounded-full ${
                    normalized ? 'bg-[#1D1B2E]' : 'bg-[#1D1B2E]/25'
                  }`}
                />
              ),
            )}
          </div>

          <p className="mt-2.5 text-[13px] font-medium text-[#625D70]">
            {displayLetterCount} {displayLetterCount === 1 ? 'letra' : 'letras'}
          </p>
        </div>

        <ul className="mt-4 space-y-1 text-[13px] text-[#625D70]">
          <li className="flex items-start gap-2">
            <span className="mt-0.5 text-[#625D70]">•</span>
            <span>De 3 a 20 letras, máximo dos palabras</span>
          </li>
          <li className="flex items-start gap-2">
            <span className="mt-0.5 text-[#625D70]">•</span>
            <span>Sin números ni símbolos</span>
          </li>
        </ul>
      </form>

      <footer className="mt-auto pt-6">
        <button
          type="submit"
          form="secret-word-form"
          disabled={!isValid}
          className="h-[56px] w-full rounded-[16px] bg-[#D2401F] px-4 font-display text-[18px] font-bold text-white transition hover:bg-[#BE3719] active:translate-y-[1px] disabled:cursor-not-allowed disabled:opacity-55"
        >
          Listo, ¡a dibujar!
        </button>

        <p className="mt-2.5 text-center text-[13px] text-[#625D70]">
          Si se acaba el tiempo, pierdes el turno.
        </p>
      </footer>
    </main>
  );
}
