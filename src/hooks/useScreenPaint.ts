import { useLayoutEffect } from 'react';

/** Pinturas de fondo definidas en `index.css` (`[data-paint]`). */
export type ScreenPaint = 'sky' | 'pink' | 'grape' | 'mint' | 'sun';

/**
 * Baña la página (y la barra del navegador en el móvil) con la pintura del
 * momento del juego: sky = sala, pink = dibujas, grape = adivinas,
 * mint = acierto, sun = se acabó el tiempo.
 */
export function useScreenPaint(paint: ScreenPaint): void {
  useLayoutEffect(() => {
    const root = document.documentElement;
    root.dataset.paint = paint;
    const color = getComputedStyle(root).getPropertyValue('--paint').trim();
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', color);
  }, [paint]);
}
