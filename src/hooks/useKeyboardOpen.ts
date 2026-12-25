import { useEffect, useRef, useState } from 'react';
import { KEYBOARD_MIN_DROP_PX } from '../lib/constants';

export interface KeyboardState {
  /** Campo enfocado y altura visible al menos KEYBOARD_MIN_DROP_PX por debajo de la referencia. */
  keyboardOpen: boolean;
  /** Altura de window.visualViewport en px (o window.innerHeight si no existe). */
  visibleHeight: number;
  /**
   * Desplazamiento de la zona visible respecto al viewport de layout. iOS lo
   * cambia al enfocar el campo; sirve para mantener la pantalla en la zona visible.
   */
  offsetTop: number;
}

function readViewport(): { height: number; offsetTop: number } {
  const viewport = window.visualViewport;
  if (!viewport) return { height: window.innerHeight, offsetTop: 0 };
  return { height: viewport.height, offsetTop: viewport.offsetTop };
}

/**
 * Detecta el teclado del móvil con el foco del campo + `visualViewport`.
 * Con solo `focus`/`blur`, cerrar el teclado con "atrás" en Android lo dejaría
 * como abierto: aquí cuenta la altura visible real.
 *
 * La altura de referencia es la mayor altura visible medida sin el foco en el
 * campo, y se vuelve a medir al girar el móvil (cambio de ancho u orientación).
 */
export function useKeyboardOpen(inputFocused: boolean): KeyboardState {
  const [viewport, setViewport] = useState(readViewport);
  // Sin medidas aún (el campo usa autoFocus), el viewport de layout es la mejor
  // estimación: no encoge con el teclado en iOS ni en Android moderno.
  const [referenceHeight, setReferenceHeight] = useState(() =>
    Math.max(window.innerHeight, readViewport().height),
  );
  const focusedRef = useRef(inputFocused);
  const widthRef = useRef(window.innerWidth);

  useEffect(() => {
    focusedRef.current = inputFocused;
    if (!inputFocused) {
      const { height } = readViewport();
      setReferenceHeight((prev) => Math.max(prev, height));
    }
  }, [inputFocused]);

  useEffect(() => {
    const visualViewport = window.visualViewport;
    if (!visualViewport) return;

    const update = () => {
      const next = readViewport();
      const width = window.innerWidth;

      if (width !== widthRef.current) {
        // Giro o cambio de ancho: la referencia anterior ya no sirve.
        widthRef.current = width;
        setReferenceHeight(focusedRef.current ? Math.max(window.innerHeight, next.height) : next.height);
      } else if (!focusedRef.current) {
        setReferenceHeight((prev) => Math.max(prev, next.height));
      }

      setViewport((prev) =>
        prev.height === next.height && prev.offsetTop === next.offsetTop ? prev : next,
      );
    };

    const handleOrientationChange = () => {
      // Fuerza a volver a medir la referencia en el próximo `resize`.
      widthRef.current = -1;
      update();
    };

    visualViewport.addEventListener('resize', update);
    visualViewport.addEventListener('scroll', update);
    window.addEventListener('resize', update);
    window.addEventListener('orientationchange', handleOrientationChange);
    update();

    return () => {
      visualViewport.removeEventListener('resize', update);
      visualViewport.removeEventListener('scroll', update);
      window.removeEventListener('resize', update);
      window.removeEventListener('orientationchange', handleOrientationChange);
    };
  }, []);

  const keyboardOpen =
    window.visualViewport !== null &&
    window.visualViewport !== undefined &&
    inputFocused &&
    referenceHeight - viewport.height >= KEYBOARD_MIN_DROP_PX;

  return { keyboardOpen, visibleHeight: viewport.height, offsetTop: viewport.offsetTop };
}
