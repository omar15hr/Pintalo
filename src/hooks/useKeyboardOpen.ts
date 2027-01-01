import { useEffect, useRef, useState } from 'react';
import { KEYBOARD_MIN_DROP_PX } from '../lib/constants';

export interface KeyboardState {
  /** Campo enfocado y altura visible claramente reducida por el teclado virtual móvil. */
  keyboardOpen: boolean;
  /** Altura de window.visualViewport en px (o window.innerHeight si no existe). */
  visibleHeight: number;
  /**
   * Desplazamiento de la zona visible respecto al viewport de layout. iOS lo
   * cambia al enfocar el campo; sirve para mantener la pantalla en la zona visible.
   */
  offsetTop: number;
}

export interface ComputeKeyboardOpenParams {
  hasVisualViewport: boolean;
  inputFocused: boolean;
  referenceHeight: number;
  viewportHeight: number;
  viewportScale: number;
  layoutHeight: number;
  hasCoarsePointer: boolean;
}

/** Fracción mínima de caída de altura respecto a la referencia para distinguir teclado virtual de barras del navegador. */
const KEYBOARD_MIN_DROP_RATIO = 0.22;
/** Tiempo de asentamiento sin foco antes de reducir la altura de referencia (p. ej. barras del navegador o pantalla dividida). */
const REFERENCE_SHRINK_SETTLE_MS = 250;

export function computeIsKeyboardOpen({
  hasVisualViewport,
  inputFocused,
  referenceHeight,
  viewportHeight,
  viewportScale,
  layoutHeight,
  hasCoarsePointer,
}: ComputeKeyboardOpenParams): boolean {
  if (!hasVisualViewport || !inputFocused) return false;
  const safeScale = viewportScale > 0 ? viewportScale : 1;
  const effectiveHeight = viewportHeight * safeScale;

  // En escritorio con ratón/trackpad (sin puntero táctil), cambiar el alto de la ventana
  // o abrir DevTools encoge a la vez `innerHeight` y `visualViewport`: no hay teclado virtual.
  if (!hasCoarsePointer && Math.abs(layoutHeight - effectiveHeight) < 24) {
    return false;
  }

  const minDropPx = Math.max(
    KEYBOARD_MIN_DROP_PX,
    Math.round(referenceHeight * KEYBOARD_MIN_DROP_RATIO),
  );
  return referenceHeight - effectiveHeight >= minDropPx;
}

interface ViewportSnapshot {
  height: number;
  offsetTop: number;
  scale: number;
  layoutHeight: number;
  hasCoarsePointer: boolean;
}

function detectCoarsePointer(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return true;
  }
  const coarse = window.matchMedia('(pointer: coarse)').matches;
  const fine = window.matchMedia('(pointer: fine)').matches;
  return coarse || !fine;
}

function readViewport(): ViewportSnapshot {
  const viewport = window.visualViewport;
  const layoutHeight = window.innerHeight;
  const hasCoarsePointer = detectCoarsePointer();
  if (!viewport) {
    return {
      height: layoutHeight,
      offsetTop: 0,
      scale: 1,
      layoutHeight,
      hasCoarsePointer,
    };
  }
  const scale = typeof viewport.scale === 'number' && viewport.scale > 0 ? viewport.scale : 1;
  return {
    height: viewport.height,
    offsetTop: viewport.offsetTop,
    scale,
    layoutHeight,
    hasCoarsePointer,
  };
}

/**
 * Detecta el teclado virtual del móvil combinando foco del campo + `visualViewport`.
 * Compensa el zoom (`visualViewport.scale`), ignora cambios de barras del navegador o
 * redimensionado de ventana en escritorio, y reajusta la altura de referencia cuando el
 * campo no tiene el foco para que el chat nunca quede oculto por una referencia antigua.
 */
export function useKeyboardOpen(inputFocused: boolean): KeyboardState {
  const [viewport, setViewport] = useState(readViewport);
  const [referenceHeight, setReferenceHeight] = useState(() => {
    const initial = readViewport();
    const effective = initial.height * initial.scale;
    return inputFocused ? Math.max(initial.layoutHeight, effective) : effective;
  });
  const focusedRef = useRef(inputFocused);
  const widthRef = useRef(window.innerWidth);
  const shrinkTimerRef = useRef<number | null>(null);

  const clearShrinkTimer = () => {
    if (shrinkTimerRef.current !== null) {
      window.clearTimeout(shrinkTimerRef.current);
      shrinkTimerRef.current = null;
    }
  };

  useEffect(() => {
    focusedRef.current = inputFocused;
    clearShrinkTimer();

    if (!inputFocused) {
      const snap = readViewport();
      const effective = snap.height * snap.scale;
      setReferenceHeight((prev) => {
        if (effective >= prev) return effective;
        shrinkTimerRef.current = window.setTimeout(() => {
          shrinkTimerRef.current = null;
          if (!focusedRef.current) {
            const settled = readViewport();
            setReferenceHeight(settled.height * settled.scale);
          }
        }, REFERENCE_SHRINK_SETTLE_MS);
        return prev;
      });
    }

    return clearShrinkTimer;
  }, [inputFocused]);

  useEffect(() => {
    const visualViewport = window.visualViewport;
    if (!visualViewport) return;

    const update = () => {
      const next = readViewport();
      const effective = next.height * next.scale;
      const width = window.innerWidth;

      if (width !== widthRef.current) {
        clearShrinkTimer();
        widthRef.current = width;
        setReferenceHeight(
          focusedRef.current ? Math.max(next.layoutHeight, effective) : effective,
        );
      } else if (!next.hasCoarsePointer && Math.abs(next.layoutHeight - effective) < 24) {
        clearShrinkTimer();
        setReferenceHeight(effective);
      } else if (!focusedRef.current) {
        setReferenceHeight((prev) => {
          if (effective >= prev) {
            clearShrinkTimer();
            return effective;
          }
          if (shrinkTimerRef.current === null) {
            shrinkTimerRef.current = window.setTimeout(() => {
              shrinkTimerRef.current = null;
              if (!focusedRef.current) {
                const settled = readViewport();
                setReferenceHeight(settled.height * settled.scale);
              }
            }, REFERENCE_SHRINK_SETTLE_MS);
          }
          return prev;
        });
      }

      setViewport((prev) =>
        prev.height === next.height &&
        prev.offsetTop === next.offsetTop &&
        prev.scale === next.scale &&
        prev.layoutHeight === next.layoutHeight &&
        prev.hasCoarsePointer === next.hasCoarsePointer
          ? prev
          : next,
      );
    };

    const handleOrientationChange = () => {
      widthRef.current = -1;
      update();
    };

    visualViewport.addEventListener('resize', update);
    visualViewport.addEventListener('scroll', update);
    window.addEventListener('resize', update);
    window.addEventListener('orientationchange', handleOrientationChange);
    update();

    return () => {
      clearShrinkTimer();
      visualViewport.removeEventListener('resize', update);
      visualViewport.removeEventListener('scroll', update);
      window.removeEventListener('resize', update);
      window.removeEventListener('orientationchange', handleOrientationChange);
    };
  }, []);

  const keyboardOpen = computeIsKeyboardOpen({
    hasVisualViewport: window.visualViewport !== null && window.visualViewport !== undefined,
    inputFocused,
    referenceHeight,
    viewportHeight: viewport.height,
    viewportScale: viewport.scale,
    layoutHeight: viewport.layoutHeight,
    hasCoarsePointer: viewport.hasCoarsePointer,
  });

  return { keyboardOpen, visibleHeight: viewport.height, offsetTop: viewport.offsetTop };
}
