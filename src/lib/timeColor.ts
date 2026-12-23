import { TIME_URGENT_RATIO, TIME_WARNING_RATIO } from './constants';

/** Color del reloj según el tiempo que queda (0–1): verde, naranja y rojo al final. */
export function getTimeColor(progress: number): string {
  if (progress <= TIME_URGENT_RATIO) return 'var(--color-tomato)';
  if (progress <= TIME_WARNING_RATIO) return 'var(--color-tangerine)';
  return 'var(--color-mint)';
}
