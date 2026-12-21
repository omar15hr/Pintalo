import { useEffect, useRef } from 'react';

/**
 * Mantiene la pantalla encendida mientras `active` sea `true` y la pestaña
 * esté visible (Screen Wake Lock API). Falla en silencio si el navegador no
 * la soporta o rechaza la petición.
 */
export function useWakeLock(active: boolean): void {
  const sentinelRef = useRef<WakeLockSentinel | null>(null);

  useEffect(() => {
    if (!active || typeof navigator === 'undefined' || !('wakeLock' in navigator)) return;

    let cancelled = false;

    const release = async () => {
      const sentinel = sentinelRef.current;
      sentinelRef.current = null;
      if (!sentinel) return;
      try {
        await sentinel.release();
      } catch {
        // Ignorado: no hay nada que hacer si falla.
      }
    };

    const request = async () => {
      if (cancelled || document.visibilityState !== 'visible') return;
      if (sentinelRef.current && !sentinelRef.current.released) return;
      try {
        const sentinel = await navigator.wakeLock.request('screen');
        if (cancelled) {
          try {
            await sentinel.release();
          } catch {
            // Ignorado.
          }
          return;
        }
        sentinelRef.current = sentinel;
      } catch {
        // Sin HTTPS, batería baja, permiso denegado…: se ignora.
      }
    };

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible') void request();
    };

    void request();
    document.addEventListener('visibilitychange', handleVisibilityChange);

    return () => {
      cancelled = true;
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      void release();
    };
  }, [active]);
}
