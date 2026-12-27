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
  subscribeAudioStateChange,
  tryAutoUnlockSound,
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

/**
 * Eventos válidos de activación de usuario en escritorio y móvil:
 * - pointerdown solo otorga user activation con ratón (en táctil se ignora para evitar bloqueos);
 * - pointerup / touchend / click cubren iOS Safari, Chrome Android, Firefox y escritorio;
 * - keydown cubre interacción por teclado.
 */
const UNLOCK_EVENTS = ['pointerdown', 'pointerup', 'touchend', 'click', 'keydown'] as const;
const NON_ACTIVATION_KEYS = new Set(['Escape', 'Shift', 'Control', 'Alt', 'Meta']);

function isDocumentVisible(): boolean {
  return typeof document === 'undefined' || document.visibilityState === 'visible';
}

function isSoundToggleEventTarget(target: EventTarget | null): boolean {
  if (!target || typeof target !== 'object') return false;
  const el =
    'closest' in target && typeof target.closest === 'function'
      ? (target as Element)
      : 'parentElement' in target
        ? (target as Node).parentElement
        : null;
  return el?.closest?.('[data-sound-toggle="true"]') != null;
}

export function shouldUnlockOnGestureEvent(event: Pick<Event, 'type' | 'target'> & {
  pointerType?: string;
  key?: string;
}): boolean {
  if (isSoundToggleEventTarget(event.target)) return false;
  if (event.type === 'pointerdown' && event.pointerType && event.pointerType !== 'mouse') {
    return false;
  }
  if (event.type === 'keydown' && event.key && NON_ACTIVATION_KEYS.has(event.key)) {
    return false;
  }
  return true;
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
      for (const eventName of UNLOCK_EVENTS) {
        window.removeEventListener(eventName, handleUserGesture, true);
      }
    };

    const handleUserGesture = (event: Event) => {
      if (!shouldUnlockOnGestureEvent(event as PointerEvent & KeyboardEvent)) {
        return;
      }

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
      for (const eventName of UNLOCK_EVENTS) {
        window.addEventListener(eventName, handleUserGesture, { capture: true, passive: true });
      }
    };

    const syncRunningState = () => {
      if (!isActive) return;
      if (isSoundUnlocked()) {
        detachUnlockListeners();
        if (!mutedRef.current && isDocumentVisible()) {
          startBackgroundMusic();
        }
      } else {
        stopBackgroundMusic(true);
        attachUnlockListeners();
      }
    };

    const tryResumeOnForeground = () => {
      if (!isActive || !isDocumentVisible()) return;

      if (isSoundUnlocked()) {
        detachUnlockListeners();
        if (!mutedRef.current) {
          startBackgroundMusic();
        }
        return;
      }

      // Re-engancha listeners antes de intentar resume() por si el navegador (p. ej. iOS Safari)
      // requiere un gesto de usuario y deja la promesa de resume() pendiente.
      attachUnlockListeners();

      if (mutedRef.current) return;

      if (getAudioContext() !== null) {
        void unlockSound().then((unlocked) => {
          if (!isActive || !unlocked) return;
          detachUnlockListeners();
          if (!mutedRef.current && isDocumentVisible()) {
            startBackgroundMusic();
          }
        });
      } else if (tryAutoUnlockSound()) {
        detachUnlockListeners();
        startBackgroundMusic();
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

    const unsubscribeStateChange = subscribeAudioStateChange(() => {
      syncRunningState();
    });

    if (isSoundUnlocked()) {
      if (!mutedRef.current && isDocumentVisible()) {
        startBackgroundMusic();
      }
    } else if (!mutedRef.current && isDocumentVisible() && tryAutoUnlockSound()) {
      startBackgroundMusic();
    } else {
      attachUnlockListeners();
    }

    document.addEventListener('visibilitychange', handleVisibilityChange);
    window.addEventListener('pagehide', handlePageHide);
    window.addEventListener('pageshow', handlePageShow);

    return () => {
      isActive = false;
      mountedRef.current = false;
      unsubscribeStateChange();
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
