import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  duckBackgroundMusic,
  startBackgroundMusic,
  stopBackgroundMusic,
} from '../lib/music';
import {
  getAudioContext,
  isSoundSupported,
  isSoundUnlocked,
  loadSoundMuted,
  playSound,
  saveSoundMuted,
  unlockSound,
  type SoundEffect,
} from '../lib/sound';

export interface SoundControls {
  supported: boolean;
  muted: boolean;
  toggleMuted: () => void;
  play: (effect: SoundEffect) => void;
}

const DUCK_HOLD_MS: Partial<Record<SoundEffect, number>> = {
  your_turn: 480,
  word_guessed_own: 440,
  word_guessed_other: 320,
  time_up: 380,
  game_finish: 680,
};

function isDocumentVisible(): boolean {
  return typeof document === 'undefined' || document.visibilityState === 'visible';
}

export function useSound(): SoundControls {
  const [supported] = useState<boolean>(() => isSoundSupported());
  const [muted, setMuted] = useState<boolean>(() => loadSoundMuted());
  const mutedRef = useRef<boolean>(muted);
  mutedRef.current = muted;
  const mountedRef = useRef<boolean>(true);

  useEffect(() => {
    if (!supported) return;

    let isActive = true;
    mountedRef.current = true;
    let listenersAttached = false;

    const detachUnlockListeners = () => {
      if (!listenersAttached) return;
      listenersAttached = false;
      window.removeEventListener('pointerdown', handleUserGesture, true);
      window.removeEventListener('keydown', handleUserGesture, true);
    };

    const handleUserGesture = () => {
      if (isSoundUnlocked()) {
        detachUnlockListeners();
        if (isActive && !mutedRef.current && isDocumentVisible()) {
          startBackgroundMusic();
        }
        return;
      }
      void unlockSound().then((unlocked) => {
        if (!isActive || !unlocked) return;
        detachUnlockListeners();
        if (!mutedRef.current && isDocumentVisible()) {
          startBackgroundMusic();
        }
      });
    };

    const attachUnlockListeners = () => {
      if (listenersAttached || isSoundUnlocked()) return;
      listenersAttached = true;
      window.addEventListener('pointerdown', handleUserGesture, { capture: true, passive: true });
      window.addEventListener('keydown', handleUserGesture, { capture: true, passive: true });
    };

    const tryResumeOnForeground = () => {
      if (!isActive || !isDocumentVisible()) return;

      if (isSoundUnlocked()) {
        if (!mutedRef.current) {
          startBackgroundMusic();
        }
        return;
      }

      // Re-engancha listeners antes de intentar resume() por si el navegador (p. ej. iOS Safari)
      // requiere un gesto de usuario y deja la promesa de resume() pendiente.
      attachUnlockListeners();

      // Solo intentamos reanudar si ya existía un AudioContext previo desbloqueado por el usuario,
      // evitando crear un AudioContext fuera de gesto en una carga inicial limpia.
      if (!mutedRef.current && getAudioContext() !== null) {
        void unlockSound().then((unlocked) => {
          if (!isActive || !unlocked) return;
          detachUnlockListeners();
          if (!mutedRef.current && isDocumentVisible()) {
            startBackgroundMusic();
          }
        });
      }
    };

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'hidden') {
        stopBackgroundMusic();
        return;
      }
      if (document.visibilityState === 'visible') {
        tryResumeOnForeground();
      }
    };

    const handlePageHide = () => {
      stopBackgroundMusic();
    };

    const handlePageShow = (event: PageTransitionEvent) => {
      if (event.persisted) {
        tryResumeOnForeground();
      }
    };

    if (isSoundUnlocked()) {
      if (!mutedRef.current && isDocumentVisible()) {
        startBackgroundMusic();
      }
    } else {
      attachUnlockListeners();
    }

    document.addEventListener('visibilitychange', handleVisibilityChange);
    window.addEventListener('pagehide', handlePageHide);
    window.addEventListener('pageshow', handlePageShow);

    return () => {
      isActive = false;
      mountedRef.current = false;
      detachUnlockListeners();
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      window.removeEventListener('pagehide', handlePageHide);
      window.removeEventListener('pageshow', handlePageShow);
      stopBackgroundMusic(true);
    };
  }, [supported]);

  const play = useCallback(
    (effect: SoundEffect) => {
      if (!supported || mutedRef.current) return;
      if (
        typeof document !== 'undefined' &&
        document.visibilityState === 'hidden' &&
        effect !== 'your_turn'
      ) {
        return;
      }
      const played = playSound(effect);
      if (played) {
        const duckHoldMs = DUCK_HOLD_MS[effect];
        if (duckHoldMs !== undefined) {
          duckBackgroundMusic(duckHoldMs);
        }
      }
    },
    [supported],
  );

  const toggleMuted = useCallback(() => {
    if (!supported) return;
    const nextMuted = !mutedRef.current;
    mutedRef.current = nextMuted;
    setMuted(nextMuted);
    saveSoundMuted(nextMuted);

    if (nextMuted) {
      stopBackgroundMusic();
      return;
    }

    if (isSoundUnlocked()) {
      playSound('unmute_test');
      if (isDocumentVisible()) {
        startBackgroundMusic();
      }
    } else {
      void unlockSound().then((unlocked) => {
        if (unlocked && mountedRef.current && !mutedRef.current) {
          playSound('unmute_test');
          if (isDocumentVisible()) {
            startBackgroundMusic();
          }
        }
      });
    }
  }, [supported]);

  return useMemo(
    () => ({
      supported,
      muted,
      toggleMuted,
      play,
    }),
    [supported, muted, toggleMuted, play],
  );
}
