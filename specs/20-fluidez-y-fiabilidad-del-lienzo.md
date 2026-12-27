# SPEC 20 — Fluidez y fiabilidad del lienzo

> **Estado:** Implementado
> **Depende de:** SPEC 02, SPEC 07, SPEC 16
> **Fecha:** 2026-12-26
> **Objetivo:** Suavizar los trazos y optimizar el renderizado y el tráfico Realtime del lienzo en dibujante y adivinador, corrigiendo el bloqueo de trazos en curso en `reveal` y protegiendo «Limpiar lienzo» con confirmación en dos toques.

## Por qué existe esta spec

Hoy `DrawerCanvasScreen` y `GuesserScreen` duplican la misma función de pintado con segmentos rectos (`lineTo`) y redibujan todo el historial completo en cada `pointermove` o lote entrante. En móviles con pantallas de alta frecuencia táctil, esto genera curvas quebradas, trabajo innecesario de CPU y paquetes Realtime llenos de coordenadas de 15 decimales separadas por fracciones de píxel.

Además existen dos problemas de fiabilidad en partida real: si el turno pasa a `reveal` (`locked`) mientras el dibujante mantiene el dedo apoyado, soltar el dedo todavía dispara `finishStroke`, añade el trazo y emite `draw:stroke_points` / `draw:stroke_end`; y el botón «Limpiar lienzo» está pegado al borrador y borra todo el dibujo de forma irreversible con un solo toque accidental.

## Alcance

**Dentro:**

- **Módulo compartido de lienzo (`src/lib/canvas.ts`):**
  - **Suavizado cuadrático por puntos medios:** 1 punto se dibuja como círculo relleno; 2 puntos como segmento recto; 3 o más puntos usan `quadraticCurveTo` pasando por el punto medio entre cada par consecutivo y cerrando con `lineTo` hasta el último punto. Tanto el dibujante como los adivinadores renderizan exactamente las mismas curvas.
  - **Normalización, redondeo y filtrado de puntos:** `roundCoord` (3 decimales, `0.001`, con recorte a `[0, 1]`), `roundSizeRatio` (4 decimales, `0.0001`), `normalizePointerPoint` y `shouldAppendPoint` (descarta puntos cuya distancia euclidiana normalizada respecto al último punto guardado sea menor que `STROKE_MIN_POINT_DISTANCE = 0.004`, ~1,4 px en un lienzo de 350 px).
  - **Caché offscreen de trazos cerrados (`CanvasLayerCache`):** mantiene un `<canvas>` en memoria (`document.createElement('canvas')`, compatible con todos los navegadores móviles) con el fondo `#FFFFFF` y los trazos confirmados. Si solo se añade un trazo nuevo al final, se pinta de forma incremental sin redibujar el historial; ante `undo`, `clear`, cambio de tamaño/DPR, `turn:sync` o alteración de trazos previos, reconstruye la capa base completa.
- **Optimización de renderizado y manejo táctil en `DrawerCanvasScreen`:**
  - Sustituir el redibujado completo en cada `pointermove` por la caché offscreen de trazos cerrados más una composición acotada por `requestAnimationFrame` (`drawImage` de la capa base + trazado suavizado solo del trazo activo).
  - Cancelar el `requestAnimationFrame` pendiente al desmontar y forzar su volcado síncrono antes de cualquier `toDataURL` (`onCanvasSnapshot` / `onViewAsGuesser`).
  - **Bloqueo de puntero único (`activePointerIdRef`):** mientras hay un trazo activo se ignoran toques secundarios (segundo dedo o palma) y botones de ratón distintos del principal (`button !== 0`), evitando cortes o pérdida del trazo en curso.
  - Redondear `sizeRatio` y cada punto desde la captura inicial; aplicar `shouldAppendPoint` en `pointermove` y capturar el punto final en `pointerup` si difiere del último guardado; mantener el envío por lotes cada `STROKE_STREAM_FLUSH_MS = 40` ms sin cambiar la estructura del protocolo `draw:*`.
  - Mantener el comportamiento de redimensionado del lienzo (incluyendo redibujo del trazo activo o congelado si cambia el tamaño).
- **Corrección de bloqueo en `reveal` (`locked`) y blindaje en `GameFlow`:**
  - Al pasar `locked` de `false` a `true` mientras el dibujante mantiene el dedo apoyado:
    - se cancela de inmediato el temporizador de envío (`flushTimerRef`) y se descarta `pendingPointsRef`;
    - el trazo que ya estaba pintado en pantalla pasa a `frozenStrokeRef` (solo visual, para mantenerse congelado incluso ante un `resize` y coincidir con lo que ya recibieron los adivinadores por `draw:stroke_start` / `draw:stroke_points`);
    - se libera `activeStrokeRef`, `activePointerIdRef` y la captura del puntero;
    - al soltar el dedo (`pointerup` / `pointercancel`), no se añade el trazo a `strokes` ni se invocan `onStrokePoints` ni `onStrokeEnd`.
  - En `GameFlow.tsx`: reutilizar `roundCoord` y `roundSizeRatio` de `src/lib/canvas.ts` en `snapshotStrokes`, y proteger `handleStrokeStart`, `handleStrokePoints`, `handleStrokeEnd`, `handleUndo` y `handleClear` comprobando `stateRef.current.phase === 'drawing'` para no mutar `drawerStrokesRef` ni emitir eventos `draw:*` fuera de la fase `drawing`.
- **Protección de «Limpiar lienzo» contra toques accidentales (`DrawerCanvasScreen`):**
  - Confirmación en dos toques sobre el propio botón, conservando exactamente su tamaño `h-11.5 w-11.5` para no desplazar la barra de herramientas en móviles de 360 px.
  - Primer toque: arma el botón durante `CLEAR_CONFIRM_TIMEOUT_MS = 3000` ms, cambia su fondo a `bg-sun` (sin usar `tomato`, respetando `design/system.md`), actualiza `aria-label` a `"Confirmar: limpiar todo el lienzo"` y muestra encima una píldora flotante `¿Borrar?` (`role="status"`, `aria-live="polite"`, `pointer-events-none`) sin cubrir el lienzo.
  - Segundo toque dentro de los 3 s: desarma, vacía `strokes` y llama a `onClear`.
  - Se desarma automáticamente si vence el temporizador, si el dibujante empieza un trazo (`pointerdown`), cambia de color o grosor, pulsa «Deshacer» o «Borrador», pulsa `Escape`, `locked` pasa a `true` o el lienzo queda sin trazos.
- **Optimización y suavizado en `GuesserScreen`:**
  - Usar `src/lib/canvas.ts` para renderizar `liveStrokes` con el mismo suavizado cuadrático, caché offscreen de los trazos previos (`liveStrokes.slice(0, -1)`) y composición por `requestAnimationFrame` para el último trazo en curso (`liveStrokes.at(-1)`).
  - Mantener intacto el `ResizeObserver` sobre el contenedor interior `1.06/1` introducido en SPEC 16.
- **Modo vista previa (`PreviewRouter` en `src/App.tsx` y `DrawerCanvasScreen`):**
  - En `?preview=4`, ocultar `previewIllustration` y mostrar el `<canvas>` en cuanto el dibujante apoya el dedo en su primer trazo (en lugar de esperar a soltar).
  - Al pulsar «Ver lo que ven los demás →» desde `?preview=4`, pasar los `DrawStroke[]` dibujados (si existe al menos uno) a `GuesserScreen` (`?preview=5`) como `liveStrokes` para verificar el suavizado en ambas pantallas sin Supabase; si no se dibujó nada, mantener la ilustración de muestra actual.
- Actualizar `CLAUDE.md` documentando `src/lib/canvas.ts`, el suavizado/filtrado en vivo y la confirmación en dos toques de «Limpiar lienzo».

**Fuera de alcance (para futuras specs):**

- Ampliar la paleta de colores o añadir selector de color libre.
- Añadir bote de relleno (flood fill), formas geométricas o pinceles nuevos.
- Añadir botón de rehacer (redo) o deshacer tras limpiar el lienzo.
- Cambios en el diseño general de `DrawerCanvasScreen` o `GuesserScreen`.
- Cambiar el formato de red de `NormalizedPoint` / `DrawStroke` / `draw:*` en `src/types/room.ts` (por ejemplo a tuplas `[x, y]` o enteros).
- Nuevas reglas de puntuación o cambios en los tiempos de turno / `reveal`.

## Modelo de datos

No se modifican los tipos del protocolo de red (`NormalizedPoint`, `DrawStroke`, `GameBroadcastEvent`) en `src/types/room.ts`: todos los eventos `draw:*` y `turn:sync` mantienen su estructura exacta, enviando números ya redondeados y menos puntos redundantes.

```ts
// src/lib/constants.ts (constantes añadidas)
/** Cadencia de envío por lotes de puntos en vivo durante un trazo. */
export const STROKE_STREAM_FLUSH_MS = 40;
/** Distancia euclidiana mínima normalizada (0..1) para conservar un punto consecutivo. */
export const STROKE_MIN_POINT_DISTANCE = 0.004;
/** Ventana de confirmación en dos toques del botón «Limpiar lienzo». */
export const CLEAR_CONFIRM_TIMEOUT_MS = 3000;
```

```ts
// src/lib/canvas.ts (nuevo módulo compartido)
export interface CanvasLayerCache {
  canvas: HTMLCanvasElement;
  width: number;
  height: number;
  dpr: number;
  renderedMeta: Array<{ id: string; pointCount: number }>;
}

export function roundCoord(value: number): number; // clamp [0, 1], 3 decimales
export function roundSizeRatio(value: number): number; // 4 decimales
export function normalizePointerPoint(
  clientX: number,
  clientY: number,
  rect: Pick<DOMRect, 'left' | 'top' | 'width' | 'height'>,
): NormalizedPoint;
export function shouldAppendPoint(
  lastPoint: NormalizedPoint,
  candidate: NormalizedPoint,
  minDistance?: number,
): boolean;

export function createCanvasLayerCache(): CanvasLayerCache;
export function drawStroke(
  ctx: CanvasRenderingContext2D,
  stroke: DrawStroke,
  width: number,
  height: number,
): void;
export function syncCanvasBaseLayer(
  cache: CanvasLayerCache,
  strokes: readonly DrawStroke[],
  width: number,
  height: number,
  dpr: number,
): void;
export function renderCanvasFrame(
  targetCanvas: HTMLCanvasElement,
  cache: CanvasLayerCache,
  committedStrokes: readonly DrawStroke[],
  overlayStroke: DrawStroke | null,
  dpr: number,
): void;
```

```ts
// src/components/DrawerCanvasScreen.tsx (firma ampliada, retrocompatible)
interface DrawerCanvasScreenProps {
  // ...props existentes
  onViewAsGuesser?: (dataUrl: string | null, strokes: DrawStroke[]) => void;
}
```

Convenciones:

- Coordenadas normalizadas en `[0, 1]` con origen arriba-izquierda, redondeadas a 3 decimales (`Math.round(n * 1000) / 1000`) desde el momento de captura, coherentes con `turn:sync`.
- `sizeRatio` se redondea a 4 decimales (`Math.round(n * 10000) / 10000`) antes de almacenar y emitir `draw:stroke_start`.
- Un trazo de un único toque (1 punto) siempre se guarda y emite sin pasar por el filtro de distancia, dibujándose como círculo relleno.
- La píldora `¿Borrar?` y el botón armado usan tokens de `design/system.md` (`bg-sun`, `border-ink`, `text-ink`), sin valores hex fijos y sin `tomato`.
- Los nombres `src/lib/canvas.ts`, `CanvasLayerCache`, `syncCanvasBaseLayer`, `renderCanvasFrame`, `shouldAppendPoint`, `STROKE_STREAM_FLUSH_MS`, `STROKE_MIN_POINT_DISTANCE` y `CLEAR_CONFIRM_TIMEOUT_MS` son una propuesta de esta spec: revisar al aprobar.

## Plan de implementación

1. **Constantes y módulo compartido `src/lib/canvas.ts`.**
   - Añadir `STROKE_STREAM_FLUSH_MS`, `STROKE_MIN_POINT_DISTANCE` y `CLEAR_CONFIRM_TIMEOUT_MS` en `src/lib/constants.ts`.
   - Crear `src/lib/canvas.ts` con `roundCoord`, `roundSizeRatio`, `normalizePointerPoint`, `shouldAppendPoint`, `createCanvasLayerCache`, `drawStroke` (círculo en 1 punto, segmento en 2, Bézier cuadrática por puntos medios + cierre `lineTo` en 3+), `syncCanvasBaseLayer` (actualización incremental cuando solo crecen los trazos al final y reconstrucción completa en el resto) y `renderCanvasFrame`.
   - Verificación: `pnpm build` pasa.
2. **Suavizado, caché offscreen, `rAF`, filtrado y puntero único en `DrawerCanvasScreen.tsx`.**
   - Reemplazar `redrawCanvas` y `STREAM_FLUSH_MS` locales por `src/lib/canvas.ts` y `STROKE_STREAM_FLUSH_MS` de `src/lib/constants.ts`, usando `baseCacheRef` y `rafIdRef` para componer como máximo una vez por fotograma (con limpieza en desmontaje y volcado síncrono previo a `toDataURL`).
   - Incorporar `activePointerIdRef` para ignorar toques secundarios y botones de ratón distintos de `0` mientras un trazo está abierto.
   - Aplicar `normalizePointerPoint`, `roundSizeRatio` y `shouldAppendPoint` en `handlePointerDown` / `handlePointerMove`; en `pointerup` (no en `pointercancel`), añadir el punto de soltado si difiere del último guardado antes de vaciar `pendingPointsRef`.
   - Añadir estado `hasActiveStroke` para que `previewIllustration` se oculte y el `<canvas>` pase a `opacity-100` desde `pointerdown` en el primer trazo, y pasar `strokes` como segundo argumento en `onViewAsGuesser`.
   - Verificación: `pnpm build` pasa; en `?preview=4` el primer trazo se ve suave al instante al arrastrar sin parpadeos y tocar con un segundo dedo no rompe el trazo en curso.
3. **Bloqueo limpio en `reveal` (`locked`) en `DrawerCanvasScreen.tsx` y blindaje en `GameFlow.tsx`.**
   - En `DrawerCanvasScreen.tsx`, añadir `lockedRef` y `frozenStrokeRef`. En un `useEffect` sobre `locked`: cuando pase a `true`, cancelar `flushTimerRef`, vaciar `pendingPointsRef`, trasladar `activeStrokeRef` (si existe) a `frozenStrokeRef` para conservarlo congelado visualmente incluso ante `resize`, soltar `activePointerIdRef` y la captura del puntero, y limpiar `hasActiveStroke` sin llamar a `setStrokes`, `onStrokePoints` ni `onStrokeEnd`. Al pasar a `false`, limpiar `frozenStrokeRef`.
   - Proteger `flushPendingPoints` y `finishStroke` con `lockedRef.current` para impedir cualquier emisión o commit tardío al soltar el dedo.
   - En `GameFlow.tsx`, importar `roundCoord` y `roundSizeRatio` desde `src/lib/canvas.ts` para `snapshotStrokes` (eliminando el `roundCoord` duplicado) y añadir `if (stateRef.current.phase !== 'drawing') return;` al inicio de `handleStrokeStart`, `handleStrokePoints`, `handleStrokeEnd`, `handleUndo` y `handleClear`.
   - Verificación: `pnpm build` pasa; en una partida real con 2–3 pestañas, mantener el dedo dibujando cuando vence el tiempo o alguien acierta congela el trazo parcial en el lienzo del dibujante y, al soltar el dedo, no se añade otro trazo ni se emite ningún `draw:stroke_points` / `draw:stroke_end`.
4. **Confirmación en dos toques para «Limpiar lienzo» en `DrawerCanvasScreen.tsx`.**
   - Añadir estado `clearArmed` y temporizador `clearArmTimerRef` (`CLEAR_CONFIRM_TIMEOUT_MS`), con limpieza al desmontar y desarme por `Escape`.
   - En el botón «Limpiar lienzo», primer toque arma el estado (`bg-sun`, `aria-label="Confirmar: limpiar todo el lienzo"`, píldora flotante `¿Borrar?` con `role="status"` y `aria-live="polite"` en `absolute -top-8 right-0`); segundo toque dentro de los 3 s desarma, vacía `strokes` y llama a `onClear`.
   - Desarmar automáticamente al empezar a dibujar (`pointerdown`), cambiar color o grosor, pulsar «Deshacer» o «Borrador», entrar en `locked` o quedarse sin trazos.
   - Verificación: `pnpm build` pasa; en `?preview=4` (viewport de 360×640 y 375×667 px) el primer toque arma el botón sin desplazar la barra ni tapar el lienzo, la píldora desaparece a los 3 s o al dibujar/cambiar herramienta, y el segundo toque limpia el lienzo.
5. **Suavizado y caché offscreen en `GuesserScreen.tsx`.**
   - Reemplazar `redrawLiveCanvas` por `createCanvasLayerCache`, `renderCanvasFrame` y composición mediante `requestAnimationFrame` en `GuesserScreen.tsx` (capa base para `liveStrokes.slice(0, -1)` y capa superpuesta para `liveStrokes.at(-1) ?? null`), manteniendo el `ResizeObserver` en `containerRef` (SPEC 16) y cancelando el `rAF` al desmontar.
   - Verificación: `pnpm build` pasa; con 2 pestañas reales en partida, los trazos recibidos en `GuesserScreen` se ven suaves e idénticos a `DrawerCanvasScreen`, respondiendo correctamente a `draw:undo`, `draw:clear`, `turn:sync` y al abrir/cerrar el teclado móvil.
6. **Flujo de vista previa `?preview=4` → `?preview=5` y documentación.**
   - En `PreviewRouter` (`src/App.tsx`), guardar `previewStrokes: DrawStroke[] | undefined` al recibir `onViewAsGuesser` desde `step === '4'` (solo si `drawnStrokes.length > 0`) y pasarlo como `liveStrokes={previewStrokes}` a `GuesserScreen` en `step === '5'`.
   - Actualizar `CLAUDE.md` con `src/lib/canvas.ts`, el comportamiento de trazos suavizados/filtrados, el congelado seguro en `reveal` y la confirmación en dos toques de «Limpiar lienzo».
   - Verificación: `pnpm build` pasa; en `?preview=4` dibujar varios trazos y pulsar «Ver lo que ven los demás →» muestra esos mismos trazos suavizados en `?preview=5`, mientras que navegar sin haber dibujado conserva la ilustración de la jirafa.

## Criterios de aceptación

- [ ] `pnpm build` termina sin errores.
- [ ] Al trazar curvas rápidas o círculos en `DrawerCanvasScreen` (`?preview=4` o partida real), los trazos se dibujan con curvas suaves continuas y no como poligonales quebradas, y un toque corto sin arrastre sigue dibujando un punto redondo.
- [ ] En `GuesserScreen` (en partida real o navegando desde `?preview=4` a `?preview=5` con trazos propios), el dibujo renderizado reproduce exactamente las mismas curvas suavizadas que `DrawerCanvasScreen`, incluido el borrador en blanco.
- [ ] Al dibujar un trazo encima de decenas de trazos previos en `DrawerCanvasScreen` y al recibir lotes en `GuesserScreen`, la capa de trazos confirmados se reutiliza desde la caché offscreen sin redibujar el historial completo en cada `pointermove` o lote `draw:stroke_points`.
- [ ] Al apoyar un segundo dedo o la palma sobre el lienzo mientras ya se está dibujando con el primer dedo, el trazo activo no se interrumpe ni se sustituye; soltar el segundo dedo no cierra el trazo principal.
- [ ] Las coordenadas emitidas en `draw:stroke_start`, `draw:stroke_points` y `turn:sync` tienen como máximo 3 decimales en `[0, 1]`, `sizeRatio` tiene como máximo 4 decimales y movimientos menores a `0.004` normalizado no generan puntos redundantes en `draw:stroke_points`.
- [ ] Si el turno pasa a `reveal` (`locked = true`, por acierto o fin de tiempo) mientras el dibujante mantiene el dedo apoyado:
  - el fragmento ya dibujado hasta ese instante permanece visible y congelado en el lienzo del dibujante;
  - al soltar el dedo, el trazo no se añade a `strokes` y no se emite ningún `draw:stroke_points` ni `draw:stroke_end` por Realtime;
  - si había un temporizador de lote pendiente antes del bloqueo, queda cancelado y no emite durante `reveal`.
- [ ] En `DrawerCanvasScreen`, pulsar «Limpiar lienzo» una sola vez con trazos en el lienzo no borra el dibujo: cambia el botón a `bg-sun`, muestra la píldora flotante `¿Borrar?` encima y mantiene el mismo ancho de botón sin desplazar la barra de herramientas en un viewport de 360 px.
- [ ] Pulsar «Limpiar lienzo» una segunda vez dentro de los 3 s borra todos los trazos localmente y emite `draw:clear` a toda la sala.
- [ ] Si tras el primer toque en «Limpiar lienzo» pasan 3 s sin confirmar, o el dibujante toca el lienzo para dibujar, cambia de color/grosor, pulsa «Deshacer» o «Borrador», pulsa `Escape` o el turno pasa a `locked`, el estado armado se cancela y el dibujo permanece intacto.
- [ ] En `GuesserScreen`, «Deshacer», «Limpiar lienzo», la recuperación tras `turn:sync` y el cambio de tamaño al abrir/cerrar el teclado móvil (SPEC 13 / SPEC 16) reconstruyen el lienzo correctamente sin artefactos de caché.
- [ ] En `?preview=4`, la ilustración de la jirafa desaparece al apoyar el dedo en el primer trazo (sin esperar a soltar) y reaparece si se borran todos los trazos; pulsar «Ver lo que ven los demás →» tras dibujar muestra esos trazos en `?preview=5`.

## Decisiones

- **Sí:** suavizado mediante curvas Bézier cuadráticas por puntos medios (`quadraticCurveTo` con cierre `lineTo`) compartido en `src/lib/canvas.ts`. Es C1-continuo, no introduce retardo por espera de puntos futuros, no provoca saltos retroactivos al recibir lotes en streaming y garantiza fidelidad idéntica entre dibujante y adivinadores.
- **No:** splines cúbicas (Catmull-Rom) o suavizado post-trazo al soltar el dedo. Introducirían cambios visibles al cerrar el trazo o mayor coste de cálculo sin mejora apreciable en un lienzo de fiesta.
- **Sí:** optimizar tanto `DrawerCanvasScreen` como `GuesserScreen` con caché offscreen en memoria (`document.createElement('canvas')`) y `requestAnimationFrame`, además de bloqueo de puntero único. Elegido por el usuario: evita redibujar todo el historial en ambos roles y evita problemas de compatibilidad de `OffscreenCanvas` o gestión de dos `<canvas>` en el DOM.
- **No:** doble `<canvas>` apilado en el DOM ni optimizar únicamente `DrawerCanvasScreen`. Descartado por el usuario.
- **Sí:** mantener intacto el protocolo de red `{ x, y }` en `[0, 1]` redondeado a 3 decimales, `sizeRatio` a 4 decimales, filtro de distancia mínima `0.004` y lotes cada `40 ms` con captura del punto final al soltar. Elegido por el usuario: elimina la precisión sobrante y los puntos redundantes con cero cambios rompedores en `src/types/room.ts` ni en `turn:sync`.
- **No:** cambiar `NormalizedPoint` a tuplas `[x, y]` o enteros `0..1000`, ni usar un filtro agresivo (`0.008` / `50 ms`) que degrade trazos pequeños. Descartado por el usuario.
- **Sí:** al entrar en `locked` (`reveal`) con el dedo apoyado, cancelar temporizadores/cola, conservar visualmente congelado lo ya pintado (`frozenStrokeRef`) y no añadir ni emitir `draw:stroke_points`/`draw:stroke_end` al soltar, reforzado con guardas `phase === 'drawing'` en `GameFlow`. Elegido por el usuario: coincide con lo que los adivinadores ya recibieron antes del bloqueo y elimina por completo emisiones tardías.
- **No:** revertir/borrar localmente el fragmento incompleto del dibujante al entrar en `reveal`. Descartado por el usuario: podría generar una ligera divergencia visual frente a los adivinadores.
- **Sí:** proteger «Limpiar lienzo» mediante confirmación en dos toques en el propio botón (tamaño fijo `h-11.5 w-11.5`, fondo `bg-sun`, píldora flotante `¿Borrar?` durante 3 s y desarme automático al actuar sobre el lienzo o herramientas). Elegido por el usuario: rápido con el reloj corriendo, sin tapar el lienzo, sin desbordar en 360 px y respetando `design/system.md` (sin usar `tomato`).
- **No:** diálogo modal, barra de confirmación que desplace botones, pulsación larga (long press) ni botón `bg-tangerine-soft`. Descartado por el usuario.
- **Sí:** ocultar la jirafa en `?preview=4` desde el primer `pointerdown` y transferir los trazos dibujados a `?preview=5` al pulsar «Ver lo que ven los demás →». Elegido por el usuario: permite verificar el suavizado en ambas pantallas sin configurar Supabase.

## Riesgos

| Riesgo | Mitigación |
| --- | --- |
| Un paquete `draw:stroke_points` llega con retraso para un trazo anterior en `GuesserScreen` cuando la caché offscreen ya lo había consolidado | `syncCanvasBaseLayer` compara `id` y `pointCount` de cada trazo de la capa base; cualquier diferencia dispara una reconstrucción completa de forma transparente. |
| Llamar a `canvas.toDataURL()` justo tras un cambio de estado mientras el `requestAnimationFrame` todavía no se ejecutó devuelve un fotograma desactualizado | Forzar un volcado síncrono de `renderCanvasFrame` y cancelar el `rAF` pendiente antes de leer `toDataURL()` en `DrawerCanvasScreen`. |
| Un toque muy rápido con arrastre menor a `0.004` normalizado al levantar el dedo deja un solo punto y no registra un microtrazo intencionado | El punto inicial se registra siempre (dibuja un círculo del grosor del pincel) y en `pointerup` se añade el punto final si sus coordenadas redondeadas difieren del último punto guardado. |
| En iOS/Safari, `releasePointerCapture` lanza excepción si el navegador ya soltó la captura al bloquearse o cancelarse el puntero | Comprobar `canvas.hasPointerCapture(pointerId)` dentro de un `try/catch` defensivo antes de liberar la captura. |
| El temporizador de `flushPendingPoints` se dispara en el mismo tick en que `locked` cambia a `true`, antes de ejecutarse el `useEffect` | Mantener `lockedRef.current = locked` de forma síncrona durante el render y comprobarlo dentro de `flushPendingPoints`, además de comprobar `stateRef.current.phase === 'drawing'` en `GameFlow`. |
| En un viewport muy compacto la píldora flotante `¿Borrar?` coincide visualmente con el borde inferior de la paleta de colores | Usar `pointer-events-none` y `z-10` sobre la píldora para que nunca bloquee toques en la paleta (y tocar un color desarma inmediatamente la confirmación). |

## Qué **no** entra en esta spec

- Ampliar la paleta de colores o añadir selector de color libre.
- Bote de relleno (flood fill), formas geométricas o nuevos tipos de pincel.
- Botón de rehacer (redo) o recuperación tras confirmar «Limpiar lienzo».
- Cambios en el diseño general de la pantalla de dibujo o de adivinanzas.
- Cambios en el formato de red de `src/types/room.ts` (`NormalizedPoint`, `DrawStroke`, `draw:*`).
- Nuevas reglas de puntuación o cambios en los tiempos de turno / `reveal`.

Cada uno de esos puntos, si entra en el proyecto, tendrá su propia spec.
