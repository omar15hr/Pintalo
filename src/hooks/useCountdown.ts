import { useEffect, useRef, useState } from 'react';

export interface UseCountdownOptions {
  /** Valor inicial en segundos cuando el contador corre en modo local (no controlado). */
  initialSeconds: number;
  /** Si se define, el contador muestra este valor externo y no inicia ningún intervalo local. */
  controlledSeconds?: number;
  /** Clave opcional para reiniciar el contador local sin remontar el componente. */
  resetKey?: string | number;
  /** Se invoca una única vez al llegar a 0 (tanto en modo local como controlado). */
  onTimeout?: () => void;
}

/**
 * Cuenta regresiva en segundos con un único `setInterval` estable (sin recrearse cada segundo).
 */
export function useCountdown({
  initialSeconds,
  controlledSeconds,
  resetKey,
  onTimeout,
}: UseCountdownOptions): number {
  const safeInitial = Math.max(0, Math.floor(initialSeconds));
  const isControlled = controlledSeconds !== undefined;
  const [internalSeconds, setInternalSeconds] = useState(safeInitial);
  const secondsLeft = isControlled ? controlledSeconds : internalSeconds;

  const onTimeoutRef = useRef(onTimeout);
  onTimeoutRef.current = onTimeout;
  const timedOutRef = useRef(false);

  useEffect(() => {
    if (isControlled) return;
    setInternalSeconds(safeInitial);
    if (safeInitial <= 0) return;

    const timer = window.setInterval(() => {
      setInternalSeconds((prev) => {
        if (prev <= 1) {
          window.clearInterval(timer);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);

    return () => window.clearInterval(timer);
  }, [isControlled, safeInitial, resetKey]);

  useEffect(() => {
    if (secondsLeft > 0) {
      timedOutRef.current = false;
      return;
    }
    if (!timedOutRef.current) {
      timedOutRef.current = true;
      onTimeoutRef.current?.();
    }
  }, [secondsLeft]);

  return secondsLeft;
}
