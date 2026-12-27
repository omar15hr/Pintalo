import {
  DRAWER_BASE_POINTS,
  DRAWER_SPEED_BONUS,
  GUESSER_BASE_POINTS,
  GUESSER_SPEED_BONUS,
} from './constants';

export interface TurnScoreResult {
  guesserPoints: number;
  drawerPoints: number;
  elapsedSeconds: number;
}

function getSafeTurnDuration(turnDuration: number): number {
  return Number.isFinite(turnDuration) ? Math.max(1, turnDuration) : 1;
}

function clampSecondsLeft(secondsLeft: number, safeTurnDuration: number): number {
  if (!Number.isFinite(secondsLeft)) return 0;
  return Math.max(0, Math.min(safeTurnDuration, secondsLeft));
}

/** Fracción restante del turno acotada a `[0, 1]`. */
export function computeSpeedRatio(secondsLeft: number, turnDuration: number): number {
  const safeTurnDuration = getSafeTurnDuration(turnDuration);
  const clampedSecondsLeft = clampSecondsLeft(secondsLeft, safeTurnDuration);
  return clampedSecondsLeft / safeTurnDuration;
}

/** Puntos del acertante según rapidez: `100` a `220` (SPEC 22). */
export function computeGuesserPoints(secondsLeft: number, turnDuration: number): number {
  const ratio = computeSpeedRatio(secondsLeft, turnDuration);
  return Math.round(GUESSER_BASE_POINTS + ratio * GUESSER_SPEED_BONUS);
}

/** Puntos del dibujante según rapidez del acierto: `80` a `180` (SPEC 22). */
export function computeDrawerPoints(secondsLeft: number, turnDuration: number): number {
  const ratio = computeSpeedRatio(secondsLeft, turnDuration);
  return Math.round(DRAWER_BASE_POINTS + ratio * DRAWER_SPEED_BONUS);
}

/** Segundos transcurridos desde el inicio del dibujo, acotados a `[1, turnDuration]`. */
export function computeElapsedSeconds(secondsLeft: number, turnDuration: number): number {
  const safeTurnDuration = getSafeTurnDuration(turnDuration);
  const clampedSecondsLeft = clampSecondsLeft(secondsLeft, safeTurnDuration);
  return Math.max(
    1,
    Math.min(safeTurnDuration, Math.round(safeTurnDuration - clampedSecondsLeft)),
  );
}

/** Calcula los puntos del acertante y del dibujante junto con el tiempo transcurrido. */
export function computeTurnScores(secondsLeft: number, turnDuration: number): TurnScoreResult {
  return {
    guesserPoints: computeGuesserPoints(secondsLeft, turnDuration),
    drawerPoints: computeDrawerPoints(secondsLeft, turnDuration),
    elapsedSeconds: computeElapsedSeconds(secondsLeft, turnDuration),
  };
}
