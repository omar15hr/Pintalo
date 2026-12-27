import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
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

export function useSound(): SoundControls {
  const [supported] = useState<boolean>(() => isSoundSupported());
  const [muted, setMuted] = useState<boolean>(() => loadSoundMuted());
  const mutedRef = useRef<boolean>(muted);
  mutedRef.current = muted;

  useEffect(() => {
    if (!supported) return;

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
        return;
      }
      void unlockSound().then((unlocked) => {
        if (unlocked) detachUnlockListeners();
      });
    };

    const attachUnlockListeners = () => {
      if (listenersAttached || isSoundUnlocked()) return;
      listenersAttached = true;
      window.addEventListener('pointerdown', handleUserGesture, { capture: true, passive: true });
      window.addEventListener('keydown', handleUserGesture, { capture: true, passive: true });
    };

    // En iOS Safari el AudioContext puede volver a 'suspended' al regresar desde segundo plano.
    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible' && !isSoundUnlocked()) {
        attachUnlockListeners();
      }
    };

    attachUnlockListeners();
    document.addEventListener('visibilitychange', handleVisibilityChange);

    return () => {
      detachUnlockListeners();
      document.removeEventListener('visibilitychange', handleVisibilityChange);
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
      playSound(effect);
    },
    [supported],
  );

  const toggleMuted = useCallback(() => {
    if (!supported) return;
    const nextMuted = !mutedRef.current;
    mutedRef.current = nextMuted;
    setMuted(nextMuted);
    saveSoundMuted(nextMuted);

    if (!nextMuted) {
      if (isSoundUnlocked()) {
        playSound('unmute_test');
      } else {
        void unlockSound().then((unlocked) => {
          if (unlocked && !mutedRef.current) {
            playSound('unmute_test');
          }
        });
      }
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
