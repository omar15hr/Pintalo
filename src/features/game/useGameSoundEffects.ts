import { useEffect, useRef, type MutableRefObject } from 'react';
import type { SoundControls } from '../../hooks/useSound';
import { COUNTDOWN_TICK_SECONDS } from '../../lib/constants';
import type { GamePhase } from './types';

interface UseGameSoundEffectsParams {
  isTeamMode: boolean;
  phase: GamePhase;
  isDrawer: boolean;
  turnIndex: number;
  revealedHintsCount: number;
  drawingSecondsLeft: number;
  skipYourTurnSoundForTurnRef: MutableRefObject<number>;
  playSoundRef: MutableRefObject<SoundControls['play'] | undefined>;
}

/**
 * Triggers deduplicated SPEC 24 phase/clock/hint audio cues without retroactive bursts
 * after reconnects.
 */
export function useGameSoundEffects({
  isTeamMode,
  phase,
  isDrawer,
  turnIndex,
  revealedHintsCount,
  drawingSecondsLeft,
  skipYourTurnSoundForTurnRef,
  playSoundRef,
}: UseGameSoundEffectsParams): void {
  // SPEC 24: aviso destacado cuando te toca dibujar (deduplicado por turnIndex)
  const lastYourTurnSoundRef = useRef<number>(-1);
  useEffect(() => {
    const shouldNotifyTurn = isTeamMode
      ? phase === 'drawing' && isDrawer && skipYourTurnSoundForTurnRef.current !== turnIndex
      : phase === 'choosing' && isDrawer;
    if (shouldNotifyTurn && lastYourTurnSoundRef.current !== turnIndex) {
      lastYourTurnSoundRef.current = turnIndex;
      playSoundRef.current?.('your_turn');
    }
  }, [isTeamMode, phase, isDrawer, turnIndex, skipYourTurnSoundForTurnRef, playSoundRef]);

  // SPEC 24: sonido al revelarse una pista nueva para adivinadores (sin disparo retroactivo en rejoin)
  const lastHintStateRef = useRef<{ turnIndex: number; count: number } | null>(null);
  useEffect(() => {
    if (phase !== 'drawing' || isDrawer) {
      lastHintStateRef.current = null;
      return;
    }
    const prev = lastHintStateRef.current;
    if (!prev || prev.turnIndex !== turnIndex) {
      lastHintStateRef.current = { turnIndex, count: revealedHintsCount };
      return;
    }
    if (revealedHintsCount > prev.count) {
      lastHintStateRef.current = { turnIndex, count: revealedHintsCount };
      playSoundRef.current?.('hint_revealed');
    }
  }, [phase, isDrawer, turnIndex, revealedHintsCount, playSoundRef]);

  // SPEC 24: tic-tac en los últimos 5 s de dibujo, deduplicado por (turnIndex, secondsLeft)
  const drawingTickStateRef = useRef<{
    turnIndex: number;
    prevSeconds: number;
    ticked: Set<number>;
  } | null>(null);
  useEffect(() => {
    if (phase !== 'drawing') {
      drawingTickStateRef.current = null;
      return;
    }
    const prev = drawingTickStateRef.current;
    if (!prev || prev.turnIndex !== turnIndex) {
      drawingTickStateRef.current = {
        turnIndex,
        prevSeconds: drawingSecondsLeft,
        ticked: new Set(),
      };
      return;
    }
    const decreased = drawingSecondsLeft < prev.prevSeconds;
    prev.prevSeconds = drawingSecondsLeft;
    if (
      decreased &&
      drawingSecondsLeft >= 1 &&
      drawingSecondsLeft <= COUNTDOWN_TICK_SECONDS &&
      !prev.ticked.has(drawingSecondsLeft)
    ) {
      prev.ticked.add(drawingSecondsLeft);
      playSoundRef.current?.('countdown_tick');
    }
  }, [phase, turnIndex, drawingSecondsLeft, playSoundRef]);
}
