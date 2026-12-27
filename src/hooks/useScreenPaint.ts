import { useLayoutEffect } from 'react';

/** Pinturas de fondo definidas en `index.css` (`[data-paint]`). */
export type ScreenPaint = 'sky' | 'pink' | 'grape' | 'mint' | 'sun';

/**
 * Valores exactos de `--color-{paint}` definidos en `src/index.css` (`@theme static`).
 * Mantener sincronizado para actualizar `<meta name="theme-color">` sin `getComputedStyle`.
 */
const PAINT_THEME_COLORS: Record<ScreenPaint, string> = {
  sky: '#48CAFD',
  pink: '#FD8DC5',
  grape: '#B08AFD',
  mint: '#2BE3A2',
  sun: '#FED838',
};

/**
 * Baña la página (y la barra del navegador en el móvil) con la pintura del
 * momento del juego: sky = sala, pink = dibujas, grape = adivinas,
 * mint = acierto, sun = se acabó el tiempo.
 */
export function useScreenPaint(paint: ScreenPaint): void {
  useLayoutEffect(() => {
    document.documentElement.dataset.paint = paint;
    document
      .querySelector('meta[name="theme-color"]')
      ?.setAttribute('content', PAINT_THEME_COLORS[paint]);
  }, [paint]);
}
