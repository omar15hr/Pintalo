import { useCallback, useEffect, useRef, useState } from 'react';
import { BACK_GUARD_MAX_DEPTH, EXIT_FALLBACK_DELAY_MS } from '../lib/constants';
import { createId } from '../lib/id';

export type ExitGuardStatus = 'closed' | 'confirm' | 'cannot-close';

/** Marca guardada dentro de window.history.state sin pisar otros campos. */
interface ExitGuardHistoryMarker {
  token: string;
  depth: number;
}

export interface UseExitGuardOptions {
  /** Desactivado en modo ?preview=... */
  enabled: boolean;
  /** Devuelve la URL esperada (con ?room=CODE si aplica) para restaurarla en popstate. */
  getExpectedUrl: () => string;
}

export interface UseExitGuardResult {
  status: ExitGuardStatus;
  stay: () => void;
  confirmExit: () => void;
}

const HISTORY_STATE_KEY = '__pintaloExitGuard';

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function readMarker(state: unknown): ExitGuardHistoryMarker | null {
  if (!isPlainRecord(state)) return null;
  const raw = state[HISTORY_STATE_KEY];
  if (!isPlainRecord(raw)) return null;
  if (
    typeof raw.token !== 'string' ||
    typeof raw.depth !== 'number' ||
    !Number.isInteger(raw.depth) ||
    raw.depth < 0
  ) {
    return null;
  }
  return { token: raw.token, depth: raw.depth };
}

function withMarker(state: unknown, marker: ExitGuardHistoryMarker): Record<string, unknown> {
  const base = isPlainRecord(state) ? state : {};
  return { ...base, [HISTORY_STATE_KEY]: marker };
}

function safeReplaceState(state: Record<string, unknown>, url: string): boolean {
  try {
    window.history.replaceState(state, '', url);
    return true;
  } catch {
    return false;
  }
}

function safePushState(state: Record<string, unknown>, url: string): boolean {
  try {
    window.history.pushState(state, '', url);
    return true;
  } catch {
    return false;
  }
}

/**
 * Si hay un modal o panel (`role="dialog"[aria-modal="true"]`) abierto mientras el diálogo
 * de salida está cerrado, despacha `Escape` para cerrar primero ese panel con «Atrás».
 */
function tryDismissOpenModal(): boolean {
  if (typeof document === 'undefined' || typeof KeyboardEvent === 'undefined') {
    return false;
  }
  const openModal = document.querySelector('[role="dialog"][aria-modal="true"]');
  if (!openModal) return false;
  const escapeEvent = new KeyboardEvent('keydown', {
    key: 'Escape',
    bubbles: true,
    cancelable: true,
  });
  document.dispatchEvent(escapeEvent);
  return escapeEvent.defaultPrevented;
}

/**
 * Guardián global del botón «Atrás» (SPEC 15).
 * Arma un colchón acotado de centinelas en window.history usando gestos reales
 * del usuario para absorber toques seguidos a «Atrás» y pedir confirmación.
 */
export function useExitGuard({
  enabled,
  getExpectedUrl,
}: UseExitGuardOptions): UseExitGuardResult {
  const [status, setStatus] = useState<ExitGuardStatus>('closed');

  const enabledRef = useRef(enabled);
  enabledRef.current = enabled;

  const getExpectedUrlRef = useRef(getExpectedUrl);
  getExpectedUrlRef.current = getExpectedUrl;

  const tokenRef = useRef<string | null>(null);
  const statusRef = useRef<ExitGuardStatus>('closed');
  const currentDepthRef = useRef(0);
  const armedRef = useRef(false);
  const exitingRef = useRef(false);
  const awaitingBasePopRef = useRef(false);
  const fallbackTimerRef = useRef<number | null>(null);

  const setGuardStatus = useCallback((next: ExitGuardStatus) => {
    statusRef.current = next;
    setStatus(next);
  }, []);

  const clearFallbackTimer = useCallback(() => {
    if (fallbackTimerRef.current !== null) {
      window.clearTimeout(fallbackTimerRef.current);
      fallbackTimerRef.current = null;
    }
  }, []);

  const scheduleCannotCloseFallback = useCallback(() => {
    clearFallbackTimer();
    fallbackTimerRef.current = window.setTimeout(() => {
      fallbackTimerRef.current = null;
      exitingRef.current = false;
      awaitingBasePopRef.current = false;
      if (document.visibilityState === 'visible') {
        setGuardStatus('cannot-close');
      }
    }, EXIT_FALLBACK_DELAY_MS);
  }, [clearFallbackTimer, setGuardStatus]);

  const pushSentinel = useCallback((nextDepth: number): boolean => {
    const token = tokenRef.current;
    if (!token) return false;
    const nextState = withMarker(window.history.state, { token, depth: nextDepth });
    if (!safePushState(nextState, getExpectedUrlRef.current())) return false;
    currentDepthRef.current = nextDepth;
    return true;
  }, []);

  useEffect(() => {
    if (!enabled) {
      clearFallbackTimer();
      armedRef.current = false;
      exitingRef.current = false;
      awaitingBasePopRef.current = false;
      setGuardStatus('closed');
      return;
    }

    const token = tokenRef.current ?? createId();
    tokenRef.current = token;

    // Etiquetar solo la entrada actual como depth 0 (sin pushState al cargar).
    currentDepthRef.current = 0;
    armedRef.current = true;
    exitingRef.current = false;
    awaitingBasePopRef.current = false;
    safeReplaceState(
      withMarker(window.history.state, { token, depth: 0 }),
      getExpectedUrlRef.current(),
    );

    const armOnGesture = () => {
      if (statusRef.current !== 'closed' || !armedRef.current || exitingRef.current) return;
      if (currentDepthRef.current >= BACK_GUARD_MAX_DEPTH) return;
      pushSentinel(currentDepthRef.current + 1);
    };

    const handlePointerDown = () => {
      armOnGesture();
    };

    const handleKeyDown = (event: globalThis.KeyboardEvent) => {
      if (event.repeat) return;
      armOnGesture();
    };

    const handlePopState = (event: PopStateEvent) => {
      const marker = readMarker(event.state);

      // Segundo paso de salida: al aterrizar en depth 0 tras history.go(-depth), salimos con history.back().
      if (exitingRef.current) {
        if (awaitingBasePopRef.current) {
          awaitingBasePopRef.current = false;
          if (marker && marker.token === token) {
            currentDepthRef.current = marker.depth;
            if (marker.depth > 0) {
              awaitingBasePopRef.current = true;
              window.history.go(-marker.depth);
              return;
            }
          } else {
            currentDepthRef.current = 0;
          }
          // Mantener la URL esperada (?room=CODE si aplica) en depth 0 tanto si
          // falla el cierre ('cannot-close') como si el jugador vuelve con «Adelante».
          safeReplaceState(
            withMarker(event.state, { token, depth: 0 }),
            getExpectedUrlRef.current(),
          );
          scheduleCannotCloseFallback();
          window.history.back();
        }
        return;
      }

      // Guardián desarmado (p. ej. tras fallback 'cannot-close'): dejar pasar el «Atrás» nativo.
      if (!armedRef.current) {
        if (marker && marker.token === token) {
          currentDepthRef.current = marker.depth;
        }
        return;
      }

      const prevDepth = currentDepthRef.current;

      if (marker && marker.token === token) {
        const nextDepth = marker.depth;
        currentDepthRef.current = nextDepth;

        // La navegación hacia delante (Forward) no abre el diálogo.
        if (nextDepth >= prevDepth) {
          return;
        }

        safeReplaceState(
          withMarker(event.state, { token, depth: nextDepth }),
          getExpectedUrlRef.current(),
        );
        if (statusRef.current === 'closed' && tryDismissOpenModal()) {
          if (nextDepth === 0) {
            pushSentinel(1);
          }
          return;
        }
        setGuardStatus('confirm');

        if (nextDepth === 0) {
          pushSentinel(1);
        }
        return;
      }

      // Estado fuera de nuestro token (p. ej. heredado antes de una recarga): tratar como retroceso en depth 0.
      currentDepthRef.current = 0;
      safeReplaceState(
        withMarker(event.state, { token, depth: 0 }),
        getExpectedUrlRef.current(),
      );
      if (statusRef.current === 'closed' && tryDismissOpenModal()) {
        pushSentinel(1);
        return;
      }
      setGuardStatus('confirm');
      pushSentinel(1);
    };

    const handlePageHide = () => {
      clearFallbackTimer();
    };

    const handlePageShow = (event: PageTransitionEvent) => {
      if (!event.persisted) return;
      clearFallbackTimer();
      exitingRef.current = false;
      awaitingBasePopRef.current = false;
      armedRef.current = true;
      setGuardStatus('closed');

      const marker = readMarker(window.history.state);
      if (marker && marker.token === token) {
        currentDepthRef.current = marker.depth;
      } else {
        currentDepthRef.current = 0;
        safeReplaceState(
          withMarker(window.history.state, { token, depth: 0 }),
          getExpectedUrlRef.current(),
        );
      }
    };

    window.addEventListener('pointerdown', handlePointerDown, { capture: true, passive: true });
    window.addEventListener('keydown', handleKeyDown, { capture: true, passive: true });
    window.addEventListener('popstate', handlePopState);
    window.addEventListener('pagehide', handlePageHide);
    window.addEventListener('pageshow', handlePageShow);

    return () => {
      clearFallbackTimer();
      window.removeEventListener('pointerdown', handlePointerDown, { capture: true });
      window.removeEventListener('keydown', handleKeyDown, { capture: true });
      window.removeEventListener('popstate', handlePopState);
      window.removeEventListener('pagehide', handlePageHide);
      window.removeEventListener('pageshow', handlePageShow);
    };
  }, [enabled, clearFallbackTimer, pushSentinel, scheduleCannotCloseFallback, setGuardStatus]);

  const stay = useCallback(() => {
    clearFallbackTimer();
    exitingRef.current = false;
    awaitingBasePopRef.current = false;
    setGuardStatus('closed');

    if (!enabledRef.current) return;
    armedRef.current = true;

    const token = tokenRef.current;
    if (!token) return;

    const currentMarker = readMarker(window.history.state);
    const baseDepth =
      currentMarker && currentMarker.token === token
        ? currentMarker.depth
        : currentDepthRef.current;
    currentDepthRef.current = baseDepth;

    if (baseDepth < BACK_GUARD_MAX_DEPTH) {
      pushSentinel(baseDepth + 1);
    }
  }, [clearFallbackTimer, pushSentinel, setGuardStatus]);

  const confirmExit = useCallback(() => {
    if (!enabledRef.current || exitingRef.current) return;

    clearFallbackTimer();
    exitingRef.current = true;
    armedRef.current = false;

    const token = tokenRef.current;
    const currentMarker = readMarker(window.history.state);
    const depth =
      token && currentMarker && currentMarker.token === token
        ? currentMarker.depth
        : currentDepthRef.current;
    currentDepthRef.current = depth;

    if (depth > 0) {
      awaitingBasePopRef.current = true;
      scheduleCannotCloseFallback();
      window.history.go(-depth);
    } else {
      awaitingBasePopRef.current = false;
      scheduleCannotCloseFallback();
      window.history.back();
    }
  }, [clearFallbackTimer, scheduleCannotCloseFallback]);

  return { status, stay, confirmExit };
}
