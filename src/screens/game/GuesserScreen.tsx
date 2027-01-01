import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type FormEvent,
  type KeyboardEvent,
  type PointerEvent,
} from 'react';
import { ChatFeed, type GuessItem } from '../../components/game/ChatFeed';
import { RivalBoardPip } from '../../components/game/RivalBoardPip';
import { TurnAnnouncement, type Announcement } from '../../components/game/TurnAnnouncement';
import { CountdownRing } from '../../components/ui/CountdownRing';
import { RoomMenuButton } from '../../components/ui/RoomMenuButton';
import { SoundToggleButton } from '../../components/ui/SoundToggleButton';
import type { StrokeStream } from '../../features/game/strokeStream';
import { useCountdown } from '../../hooks/useCountdown';
import { useKeyboardOpen } from '../../hooks/useKeyboardOpen';
import { useScreenPaint } from '../../hooks/useScreenPaint';
import type { SoundControls } from '../../hooks/useSound';
import {
  createCanvasLayerCache,
  disposeCanvasElement,
  disposeCanvasLayerCache,
  renderCanvasFrame,
  type CanvasLayerCache,
} from '../../lib/canvas';
import { CLOSE_HINT_MS, GUESS_COOLDOWN_MS, getAvatarColor } from '../../lib/constants';
import { createId } from '../../lib/id';
import { computeGuesserPoints } from '../../lib/scoring';
import { TEAM_META } from '../../lib/teams';
import { isCloseGuess, isCorrectGuess } from '../../lib/text';
import type { DrawStroke, TeamId } from '../../types/room';

export type { GuessItem } from '../../components/game/ChatFeed';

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
  liveStrokeStream?: StrokeStream;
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
  /** Tarjeta sobre el lienzo al terminar el turno (solo durante `reveal`). */
  announcement?: Announcement | null;
  /** Solo vista previa: fuerza el estado de teclado abierto y la etiqueta `¡casi!`. */
  previewKeyboardOpen?: boolean;
  /** Equipo del adivinador en modo por equipos (SPEC 26). */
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

const GUESS_MAX_LENGTH = 40;
/** Mensajes del chat plegado: su altura fija evita que el dibujo cambie de tamaño. */
const VISIBLE_GUESSES = 4;
const EMPTY_STROKES: DrawStroke[] = [];
const NOOP = () => {};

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
  liveStrokeStream,
  initialGuesses = [],
  guesses: controlledGuesses,
  locked = false,
  winnerName = null,
  onSubmitGuess,
  onFinishGame,
  previewIllustration = false,
  revealedPositions = [],
  announcement = null,
  previewKeyboardOpen = false,
  teamId,
  rivalTeamId,
  rivalLiveStrokes = EMPTY_STROKES,
  rivalStrokeStream,
  rivalPipCollapsed = false,
  onToggleRivalPip,
  onOpenRoomMenu,
  isRoomMenuOpen = false,
  sound,
}: GuesserScreenProps) {
  useScreenPaint('grape');

  const secondsLeft = useCountdown({
    initialSeconds: initialSeconds ?? totalSeconds,
    controlledSeconds: controlledSecondsLeft,
  });
  const [guessInput, setGuessInput] = useState('');
  const [internalGuesses, setInternalGuesses] = useState<GuessItem[]>(initialGuesses);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [inputFocused, setInputFocused] = useState(false);
  const [closeHintVisible, setCloseHintVisible] = useState(false);
  const [isCoolingDown, setIsCoolingDown] = useState(false);
  const [cooldownNoticeVisible, setCooldownNoticeVisible] = useState(false);

  const guesses = controlledGuesses ?? internalGuesses;

  const inputRef = useRef<HTMLInputElement | null>(null);
  const cooldownUntilRef = useRef<number>(0);
  const cooldownTimerRef = useRef<number | null>(null);
  const { keyboardOpen, visibleHeight, offsetTop } = useKeyboardOpen(inputFocused);
  // Con `locked` (fase `reveal`) el teclado se da por cerrado y vuelve el chat con el aviso.
  const keyboardUi = !locked && (previewKeyboardOpen || keyboardOpen);

  // En iOS Safari tocar el lienzo o el fondo no quita el foco del input por sí solo:
  // soltamos el foco al tocar fuera del formulario y de botones interactivos para que
  // siempre se pueda cerrar el teclado y volver a ver el chat.
  const handleMainPointerDown = useCallback((event: PointerEvent<HTMLElement>) => {
    const input = inputRef.current;
    if (!input || document.activeElement !== input) return;
    const target = event.target;
    if (!(target instanceof Element)) return;
    if (target.closest('form, button, a, input, textarea, select, [role="dialog"]')) {
      return;
    }
    input.blur();
  }, []);

  const clearCooldown = useCallback(() => {
    if (cooldownTimerRef.current !== null) {
      window.clearTimeout(cooldownTimerRef.current);
      cooldownTimerRef.current = null;
    }
    cooldownUntilRef.current = 0;
    setIsCoolingDown(false);
    setCooldownNoticeVisible(false);
  }, []);

  // Al bloquearse el turno se suelta el foco para que el teclado se cierre de verdad
  // y se limpia cualquier enfriamiento anti-spam activo.
  useEffect(() => {
    if (locked) {
      inputRef.current?.blur();
      clearCooldown();
    }
  }, [locked, clearCooldown]);

  useEffect(() => clearCooldown, [clearCooldown]);

  // Al abrir el teclado se cierra el historial; al cerrarlo vuelven los últimos mensajes.
  useEffect(() => {
    if (keyboardUi) setHistoryOpen(false);
  }, [keyboardUi]);

  // Etiqueta `¡casi!` junto al campo: solo para mensajes propios cercanos nuevos.
  const seenGuessCountRef = useRef(guesses.length);
  const closeHintTimerRef = useRef<number | null>(null);

  const hideCloseHint = useCallback(() => {
    if (closeHintTimerRef.current !== null) {
      window.clearTimeout(closeHintTimerRef.current);
      closeHintTimerRef.current = null;
    }
    setCloseHintVisible(false);
  }, []);

  useEffect(() => {
    const previousCount = seenGuessCountRef.current;
    seenGuessCountRef.current = guesses.length;
    if (guesses.length <= previousCount) return;
    const hasOwnClose = guesses
      .slice(previousCount)
      .some((guess) => guess.isOwn && guess.status === 'close');
    if (!hasOwnClose) return;

    if (closeHintTimerRef.current !== null) window.clearTimeout(closeHintTimerRef.current);
    setCloseHintVisible(true);
    closeHintTimerRef.current = window.setTimeout(() => {
      closeHintTimerRef.current = null;
      setCloseHintVisible(false);
    }, CLOSE_HINT_MS);
  }, [guesses]);

  useEffect(
    () => () => {
      if (closeHintTimerRef.current !== null) window.clearTimeout(closeHintTimerRef.current);
    },
    [],
  );

  const showCooldownNotice = !locked && cooldownNoticeVisible;
  const showCloseHint =
    !showCooldownNotice && keyboardUi && (closeHintVisible || previewKeyboardOpen);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const baseCacheRef = useRef<CanvasLayerCache | null>(null);
  const rafIdRef = useRef<number | null>(null);
  const liveStrokesRef = useRef<DrawStroke[]>(liveStrokes ?? EMPTY_STROKES);
  liveStrokesRef.current = liveStrokes ?? EMPTY_STROKES;
  const hasLiveCanvas = liveStrokeStream !== undefined || liveStrokes !== undefined;
  const [streamHasStrokes, setStreamHasStrokes] = useState<boolean>(
    () => (liveStrokeStream?.getCount() ?? 0) > 0,
  );

  const getBaseCache = useCallback(() => {
    if (!baseCacheRef.current) {
      baseCacheRef.current = createCanvasLayerCache();
    }
    return baseCacheRef.current;
  }, []);

  const renderLiveFrame = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const strokes = liveStrokeStream ? liveStrokeStream.getStrokes() : liveStrokesRef.current;
    const committedStrokes = strokes.length > 1 ? strokes.slice(0, -1) : [];
    const overlayStroke = strokes.length > 0 ? strokes[strokes.length - 1] : null;
    const dpr = window.devicePixelRatio || 1;
    renderCanvasFrame(canvas, getBaseCache(), committedStrokes, overlayStroke, dpr);
  }, [getBaseCache, liveStrokeStream]);

  const flushLiveRender = useCallback(() => {
    if (rafIdRef.current !== null) {
      window.cancelAnimationFrame(rafIdRef.current);
      rafIdRef.current = null;
    }
    renderLiveFrame();
  }, [renderLiveFrame]);

  const scheduleLiveRender = useCallback(() => {
    if (rafIdRef.current !== null) return;
    rafIdRef.current = window.requestAnimationFrame(() => {
      rafIdRef.current = null;
      renderLiveFrame();
    });
  }, [renderLiveFrame]);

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
    if (!hasLiveCanvas) return;
    const canvas = canvasRef.current;
    return () => {
      disposeCanvasElement(canvas);
    };
  }, [hasLiveCanvas]);

  useEffect(() => {
    if (!hasLiveCanvas) return;
    const resize = () => {
      const canvas = canvasRef.current;
      const container = containerRef.current;
      if (!canvas || !container) return;
      const rect = container.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;
      const dpr = window.devicePixelRatio || 1;
      const nextWidth = Math.max(1, Math.floor(rect.width * dpr));
      const nextHeight = Math.max(1, Math.floor(rect.height * dpr));
      if (canvas.width !== nextWidth || canvas.height !== nextHeight) {
        canvas.width = nextWidth;
        canvas.height = nextHeight;
        flushLiveRender();
      } else if (!baseCacheRef.current || baseCacheRef.current.width === 0) {
        flushLiveRender();
      }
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
  }, [hasLiveCanvas, flushLiveRender]);

  useEffect(() => {
    if (!hasLiveCanvas) return;
    if (liveStrokeStream) {
      const sync = () => {
        setStreamHasStrokes(liveStrokeStream.getCount() > 0);
        scheduleLiveRender();
      };
      sync();
      return liveStrokeStream.subscribe(sync);
    }
    scheduleLiveRender();
  }, [hasLiveCanvas, liveStrokeStream, liveStrokes, scheduleLiveRender]);

  const trimmedWord = secretWord.trim();
  const wordChars = trimmedWord.split('');
  const letterCount = trimmedWord.replace(/\s+/g, '').length;
  const hasHistory = guesses.length > VISIBLE_GUESSES;
  const showHistory = historyOpen && hasHistory && !keyboardUi;
  const visibleGuesses = useMemo(
    () => (showHistory ? guesses : guesses.slice(-VISIBLE_GUESSES)),
    [showHistory, guesses],
  );

  const startCooldown = (startedAt: number) => {
    if (cooldownTimerRef.current !== null) {
      window.clearTimeout(cooldownTimerRef.current);
    }
    cooldownUntilRef.current = startedAt + GUESS_COOLDOWN_MS;
    setIsCoolingDown(true);
    setCooldownNoticeVisible(false);

    const finishCooldown = () => {
      const remaining = cooldownUntilRef.current - Date.now();
      if (remaining > 0) {
        cooldownTimerRef.current = window.setTimeout(finishCooldown, remaining);
        return;
      }
      cooldownTimerRef.current = null;
      cooldownUntilRef.current = 0;
      setIsCoolingDown(false);
      setCooldownNoticeVisible(false);
    };

    cooldownTimerRef.current = window.setTimeout(finishCooldown, GUESS_COOLDOWN_MS);
  };

  const submitGuess = () => {
    const text = guessInput.replace(/\s+/g, ' ').trim().slice(0, GUESS_MAX_LENGTH);
    if (!text || locked) return;

    const now = Date.now();
    if (now < cooldownUntilRef.current) {
      setCooldownNoticeVisible(true);
      return;
    }

    // Marca el bloqueo síncrono antes de emitir para impedir envíos dobles en el mismo tick.
    cooldownUntilRef.current = now + GUESS_COOLDOWN_MS;
    // Un intento nuevo sustituye al aviso anterior.
    hideCloseHint();

    if (onSubmitGuess) {
      onSubmitGuess(text);
      startCooldown(Math.max(now, Date.now()));
      setGuessInput('');
      return;
    }

    startCooldown(now);
    const isCorrect = isCorrectGuess(text, trimmedWord);
    if (isCorrect) {
      const earned = computeGuesserPoints(secondsLeft, totalSeconds);
      sound?.play('word_guessed_own');
      setInternalGuesses((prev) => [
        ...prev,
        {
          id: createId(),
          playerName: 'Tú',
          text: trimmedWord,
          status: 'correct',
          points: earned,
          isOwn: true,
          ...(teamId ? { winnerTeamId: teamId, isOwnTeam: true } : {}),
        },
      ]);
    } else {
      const isClose = isCloseGuess(text, trimmedWord);
      if (isClose) sound?.play('close_guess');
      setInternalGuesses((prev) => [
        ...prev,
        {
          id: createId(),
          playerName: 'Tú',
          text,
          status: isClose ? 'close' : 'normal',
          isOwn: true,
        },
      ]);
    }
    setGuessInput('');
  };

  const handleGuessSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    submitGuess();
  };

  const handleInputKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key !== 'Enter' || event.nativeEvent.isComposing) return;
    // Con el botón «Enviar» deshabilitado durante el enfriamiento, el navegador
    // no dispara `onSubmit` al pulsar Enter: lo capturamos aquí para avisar sin borrar el texto.
    if (isCoolingDown || Date.now() < cooldownUntilRef.current) {
      event.preventDefault();
      submitGuess();
    }
  };

  const hudPill =
    'flex items-center gap-2 rounded-full border-2 border-ink bg-paper shadow-[3px_4px_0_var(--color-ink)]';
  const teamMeta = teamId ? TEAM_META[teamId] : null;
  const lockedPlaceholder =
    announcement?.kind === 'guessed' && announcement.winnerTeamId
      ? announcement.isOwnTeam
        ? '¡Tu equipo adivinó!'
        : `¡Ganó ${TEAM_META[announcement.winnerTeamId].name}!`
      : winnerName
        ? `¡${winnerName} adivinó!`
        : '¡Se acabó el tiempo!';

  const showWaitingPlaceholder = liveStrokeStream
    ? !streamHasStrokes
    : liveStrokes !== undefined
      ? liveStrokes.length === 0
      : !drawingDataUrl && !previewIllustration;

  const boardInnerContent = (
    <>
      {(hasLiveCanvas || drawingDataUrl || previewIllustration) && (
        <div
          ref={containerRef}
          className="relative aspect-[1.06/1] w-[min(100cqw,calc(100cqh*1.06))] shrink-0"
        >
          {hasLiveCanvas ? (
            <canvas ref={canvasRef} className="absolute inset-0 h-full w-full" />
          ) : drawingDataUrl ? (
            <img
              src={drawingDataUrl}
              alt="Dibujo en vivo"
              className="absolute inset-0 h-full w-full object-contain"
            />
          ) : (
            <svg viewBox="0 0 340 320" className="absolute inset-0 h-full w-full" aria-hidden="true">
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
          )}
        </div>
      )}

      {showWaitingPlaceholder && (
        <div className="pointer-events-none absolute inset-0 flex items-center justify-center px-6 text-center text-[14px] font-medium text-muted">
          Esperando trazos de {drawerName}...
        </div>
      )}

      {rivalTeamId && (
        <RivalBoardPip
          teamId={rivalTeamId}
          strokes={rivalStrokeStream ? undefined : rivalLiveStrokes}
          strokeStream={rivalStrokeStream}
          collapsed={rivalPipCollapsed}
          onToggleCollapsed={onToggleRivalPip ?? NOOP}
          compact={keyboardUi}
          locked={locked}
        />
      )}

      {announcement && <TurnAnnouncement announcement={announcement} />}
    </>
  );

  return (
    // Con el teclado abierto la pantalla ocupa justo la zona visible sobre el teclado
    // (fija y compensando `offsetTop`, para que iOS no la desplace) y no hay scroll de página.
    <main
      onPointerDown={handleMainPointerDown}
      className={`mx-auto flex w-full max-w-107.5 flex-col ${
        keyboardUi ? 'fixed inset-x-0' : 'relative h-dvh min-h-150'
      }`}
      style={keyboardUi ? { top: offsetTop, height: visibleHeight } : undefined}
    >
      <header className="z-10 flex items-center gap-1.5 px-2.5 pt-3.5">
        <div className={`${hudPill} shrink-0 p-1`}>
          <CountdownRing secondsLeft={secondsLeft} totalSeconds={totalSeconds} size={38} />
        </div>

        <div className="flex min-w-0 items-center gap-1.5 rounded-full border-2 border-ink bg-paper py-1 pr-2.5 pl-1 shadow-[3px_4px_0_var(--color-ink)]">
          <span
            aria-hidden="true"
            className="flex h-7.5 w-7.5 shrink-0 items-center justify-center rounded-full border-2 border-ink font-display text-[14px] font-bold"
            style={{ backgroundColor: getAvatarColor(drawerColorIndex) }}
          >
            {drawerName.trim().charAt(0).toUpperCase() || '?'}
          </span>
          <span className="min-w-0">
            <span className="block truncate text-[13.5px] leading-tight font-bold">{drawerName}</span>
            <span className="flex items-center gap-1 text-[11px] leading-tight font-medium text-muted">
              <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-tomato motion-safe:animate-pulse" />
              <span className="truncate">dibujando</span>
            </span>
          </span>
        </div>

        {teamMeta ? (
          <div
            className={`ml-auto shrink-0 rounded-[16px] border-2 border-ink px-2.5 py-1 text-center shadow-[3px_4px_0_var(--color-ink)] ${teamMeta.bgClass}`}
          >
            <span className="block text-[11px] leading-tight font-bold text-ink">
              {teamMeta.name}
            </span>
            <span className="block text-[10.5px] leading-tight font-semibold text-ink">
              Ronda {round}/{totalRounds}
            </span>
          </div>
        ) : (
          <p className={`${hudPill} ml-auto shrink-0 px-2 py-2 text-[12px] font-bold`}>
            Ronda {round}/{totalRounds}
          </p>
        )}

        <SoundToggleButton variant="hud" sound={sound} />

        {onOpenRoomMenu && (
          <RoomMenuButton
            variant="hud"
            onClick={onOpenRoomMenu}
            expanded={isRoomMenuOpen}
          />
        )}
      </header>

      <div
        className="z-10 mx-auto mt-3 shrink-0 rounded-2xl bg-ink px-4 pt-1.5 pb-2.5 shadow-[3px_4px_0_var(--color-pink)]"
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

      {/* La pizarra ocupa siempre todo el ancho disponible cuando falta altura,
          con su alto acotado a 1,06:1 en pantallas altas; el dibujo real (trazos
          normalizados) se mantiene centrado en proporción 1,06:1 dentro. */}
      <div className="flex min-h-0 flex-1 items-center justify-center px-1.5 pt-3 pb-2 [container-type:size]">
        <section
          aria-label={
            teamMeta
              ? `Dibujo de ${drawerName} (${teamMeta.name}) en vivo`
              : `Dibujo de ${drawerName} en vivo`
          }
          className={
            teamMeta
              ? `flex h-[min(100cqh,calc(100cqw/1.06))] w-full items-center justify-center rounded-[22px] border-2 border-ink p-1.5 shadow-[4px_5px_0_var(--color-ink)] ${teamMeta.bgClass}`
              : 'relative flex h-[min(100cqh,calc(100cqw/1.06))] w-full items-center justify-center overflow-hidden rounded-[20px] border-2 border-ink bg-paper shadow-[4px_5px_0_var(--color-ink)] [container-type:size]'
          }
        >
          {teamMeta ? (
            <div className="relative flex h-full w-full items-center justify-center overflow-hidden rounded-[14px] border-2 border-ink bg-paper [container-type:size]">
              {boardInnerContent}
            </div>
          ) : (
            boardInnerContent
          )}
        </section>
      </div>

      <section
        aria-label={teamMeta ? `Chat del ${teamMeta.name}` : 'Intentos'}
        className="card-ink z-10 mx-1.5 mb-1.5 shrink-0 px-3 pt-2 pb-3"
      >
        {/* Con el teclado abierto solo queda el campo: el chat vuelve al cerrarlo,
            montado de nuevo y con scroll en el último mensaje. */}
        {!keyboardUi && (
          <>
            <div className="mb-1.5 flex h-4 items-center justify-between gap-2">
              <span className="min-w-0 truncate text-[12px] font-semibold text-muted">
                {teamMeta ? `Chat del ${teamMeta.name} · ` : ''}
                {guesses.length} {guesses.length === 1 ? 'intento' : 'intentos'}
              </span>
              {hasHistory && (
                <button
                  type="button"
                  aria-expanded={showHistory}
                  aria-controls="guess-history"
                  onClick={() => setHistoryOpen((open) => !open)}
                  className="shrink-0 rounded-md text-[12px] leading-4 font-bold text-ink underline underline-offset-2 focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-ink"
                >
                  {showHistory ? 'Ocultar' : 'Ver todos'}
                </button>
              )}
            </div>

            <div id="guess-history">
              <ChatFeed
                items={visibleGuesses}
                emptyText={
                  teamMeta
                    ? 'Aún nadie de tu equipo ha escrito. ¡Sé el primero en adivinar!'
                    : 'Aún nadie ha escrito. ¡Sé el primero en adivinar!'
                }
                className={showHistory ? 'max-h-[min(45dvh,360px)] pb-1' : 'h-26.5'}
              />
            </div>
          </>
        )}

        <form
          onSubmit={handleGuessSubmit}
          className={`flex items-center gap-2 ${keyboardUi ? '' : 'mt-2.5'}`}
        >
          <label htmlFor="guess-input" className="sr-only">
            Tu respuesta (no importan tildes ni mayúsculas)
          </label>
          <div className="relative min-w-0 flex-1">
            <input
              ref={inputRef}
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
              placeholder={locked ? lockedPlaceholder : 'Escribe tu respuesta…'}
              onChange={(e) => setGuessInput(e.target.value)}
              onKeyDown={handleInputKeyDown}
              onFocus={() => setInputFocused(true)}
              onBlur={() => setInputFocused(false)}
              className="h-12 w-full rounded-full border-2 border-ink bg-paint-soft px-4 text-[16px] font-medium text-ink placeholder:text-muted focus:outline-none focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-paint disabled:border-disabled-ink disabled:bg-disabled disabled:placeholder:text-disabled-ink"
            />
            {/* Pegada al borde del campo, sin ocupar una fila. */}
            {showCooldownNotice ? (
              <span
                role="status"
                aria-live="polite"
                className="pointer-events-none absolute -top-2 right-4 whitespace-nowrap rounded-full border-2 border-ink bg-sun-soft px-2 py-0.5 text-[11px] leading-none font-bold text-ink"
              >
                Espera un momento…
              </span>
            ) : showCloseHint ? (
              <span
                role="status"
                className="pointer-events-none absolute -top-2 right-4 rounded-full border-2 border-tangerine bg-tangerine-soft px-2 py-0.5 text-[11px] leading-none font-bold text-tangerine-ink"
              >
                ¡casi!
              </span>
            ) : null}
          </div>
          <button
            type="submit"
            disabled={locked || isCoolingDown || !guessInput.trim()}
            // Evita robar el foco al campo: el teclado no se cierra ni desplaza el botón antes del click.
            onMouseDown={(e) => e.preventDefault()}
            className="btn-ink h-12 shrink-0 touch-manipulation rounded-full bg-sun px-4.5 text-[16px] font-bold text-ink hover:bg-sun-hover"
          >
            Enviar
          </button>
        </form>

        {onFinishGame && !keyboardUi && (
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
