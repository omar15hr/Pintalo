# SPEC 13 — Adivinar con el teclado abierto: dibujo siempre visible y chat de 4 mensajes

> **Estado:** Implementado
> **Depende de:** SPEC 07, SPEC 09, SPEC 10, SPEC 12
> **Fecha:** 2026-12-25
> **Objetivo:** Que quien adivina vea en el móvil el dibujo y el campo de respuesta a la vez con el teclado abierto, y el dibujo más los 4 últimos mensajes del chat con el teclado cerrado.

## Por qué existe esta spec

Hoy, en `GuesserScreen`, el chat plegado solo muestra 2 mensajes. La pantalla usa `h-dvh` con un mínimo de 600 px (`min-h-150`). Al abrir el teclado en el móvil, la altura visible baja mucho, pero la pantalla no se adapta: el navegador desplaza la página para enseñar el campo y el dibujo queda fuera de la vista. Quien adivina tiene que elegir entre escribir y mirar el dibujo.

Además, entre el dibujo y la tarjeta de mensajes hay un hueco de 16 px y la tarjeta tiene márgenes de 10 px. En un móvil, ese espacio vale más dentro del dibujo.

## Alcance

**Dentro:**

- Solo cambia la pantalla de quien adivina (`GuesserScreen`).
- **Teclado cerrado:**
  - el chat muestra los 4 últimos mensajes, tal cual: intentos de todos (también los propios), `¡casi!`, el aviso de acierto y el de tiempo agotado;
  - el chat tiene una altura fija reservada para 4 mensajes de una línea (unos 104 px), así el dibujo no cambia de tamaño al llegar mensajes;
  - si algún mensaje ocupa dos líneas, el chat hace scroll hasta el último;
  - se mantiene el historial completo, pero el botón con la barrita se sustituye por un enlace pequeño en la esquina superior derecha de la tarjeta.
- **Teclado abierto:**
  - se esconden el chat, el enlace del historial y el enlace "Ir al final de la partida";
  - quedan visibles la barra superior (reloj, quien dibuja, ronda), la pista de letras, el dibujo y el campo de respuesta con el botón "Enviar";
  - la pantalla ocupa exactamente la altura visible sobre el teclado, sin scroll de página;
  - el dibujo toma el espacio que queda, siempre con su proporción 1,06:1;
  - si el historial estaba abierto, se cierra; al cerrar el teclado vuelven los 4 últimos;
  - si el propio intento resulta cercano, aparece una etiqueta pequeña `¡casi!` pegada al campo de respuesta, sin ocupar una fila. Dura 3 s y desaparece antes si se envía otro intento.
- **Detección del teclado:** el teclado se considera abierto si el campo tiene el foco y la altura visible (`window.visualViewport`) es al menos 120 px menor que la altura de referencia de la pantalla. Así también se detecta cuando Android cierra el teclado con "atrás" sin quitar el foco.
- **Menos separación** entre el dibujo y la tarjeta de mensajes:
  - el hueco vertical baja de 16 px a 8 px (lo justo para que se vea la sombra del dibujo);
  - los márgenes de la tarjeta bajan de 10 px a 6 px;
  - se mantienen el borde, las esquinas y la sombra de "pegatina" de ambos.
- Con `locked` (fase `reveal`), el campo se deshabilita, el teclado se da por cerrado y el chat vuelve a verse con el aviso del turno.
- Vista previa: `?preview=5&teclado=1` muestra la pantalla como si el teclado estuviera abierto, con la etiqueta `¡casi!` visible.

**Fuera de alcance (para futuras specs):**

- Cambios en la pantalla de quien dibuja (`DrawerCanvasScreen`): ni su lienzo ni su chat.
- Cambiar la proporción 1,06:1 del lienzo.
- Cambiar `ChatFeed` para todas las pantallas (tamaños, colores o tipos de mensaje).
- `interactive-widget` en la etiqueta `viewport` de `index.html`: afectaría a todas las pantallas con campos de texto.
- Mostrar mensajes de los demás con el teclado abierto.
- Compactar la barra superior o la pista de letras con el teclado abierto.
- Avisos de vibración o sonido para `¡casi!`.

## Modelo de datos

No hay eventos de red nuevos ni cambios en `src/types/room.ts`. Todo es estado local de la pantalla.

```ts
// src/hooks/useKeyboardOpen.ts (nuevo)
interface KeyboardState {
  /** Campo enfocado y altura visible al menos KEYBOARD_MIN_DROP_PX por debajo de la referencia. */
  keyboardOpen: boolean;
  /** Altura de window.visualViewport en px (o window.innerHeight si no existe). */
  visibleHeight: number;
}

export function useKeyboardOpen(inputFocused: boolean): KeyboardState;
```

```ts
// src/components/GuesserScreen.tsx
interface GuesserScreenProps {
  // ...props actuales
  /** Solo vista previa: fuerza el estado de teclado abierto y la etiqueta `¡casi!`. */
  previewKeyboardOpen?: boolean;
}

// Estado local nuevo
const [inputFocused, setInputFocused] = useState(false);
const [closeHintVisible, setCloseHintVisible] = useState(false);
```

Convenciones:

- `KEYBOARD_MIN_DROP_PX = 120` y `CLOSE_HINT_MS = 3000` van en `src/lib/constants.ts`.
- `VISIBLE_GUESSES = 4` sustituye al `slice(-2)` actual de `visibleGuesses`.
- La altura de referencia es la mayor altura visible medida mientras el campo **no** tiene el foco. Se vuelve a medir al girar el móvil (`orientationchange` o cambio de ancho).
- Si `window.visualViewport` no existe, `keyboardOpen` es siempre `false` y la pantalla se comporta como con el teclado cerrado.
- Con el teclado abierto, `<main>` usa `height: visibleHeight` en lugar de `h-dvh`, y pierde `min-h-150`. Con el teclado cerrado sigue igual que hoy.
- La etiqueta `¡casi!` se activa cuando aparece en `guesses` un mensaje nuevo con `isOwn` y `status === 'close'`. Solo se pinta con el teclado abierto; con el teclado cerrado ese mensaje ya se ve en el chat.
- La etiqueta usa los tokens de `¡casi!` (`tangerine`, `tangerine-soft`, `tangerine-ink`). No hay colores en hex.
- El nombre `useKeyboardOpen`, la prop `previewKeyboardOpen` y el parámetro `teclado` son una propuesta de esta spec: revisar al aprobar.

## Plan de implementación

1. **Menos separación y chat de 4 mensajes.** En `GuesserScreen.tsx`:
   - el contenedor del dibujo pasa de `pb-4` a `pb-2`;
   - la tarjeta pasa de `mx-2.5 mb-2.5` a `mx-1.5 mb-1.5`;
   - `visibleGuesses` usa los 4 últimos;
   - el chat plegado tiene una altura fija para 4 líneas de 14,5 px con su separación (unos 104 px).

   Verificación: `pnpm build` pasa y `?preview=5` muestra 4 mensajes con el dibujo más cerca de la tarjeta.
2. **Enlace compacto del historial.** Sustituir el botón con la barrita por una fila de unos 16 px: a la izquierda el número de intentos, a la derecha un enlace de 12 px "Ver todos" / "Ocultar". El enlace solo aparece con más de 4 mensajes. Mantener `aria-expanded` y `aria-controls`. Verificación: en `?preview=5`, el enlace abre y cierra el historial completo.
3. **Hook del teclado.** Crear `src/hooks/useKeyboardOpen.ts` con la regla de foco + `visualViewport` y la altura de referencia. Añadir `KEYBOARD_MIN_DROP_PX` a `src/lib/constants.ts`. Escuchar `resize` y `scroll` de `visualViewport`, y limpiar los listeners al desmontar. Verificación: `pnpm build` pasa.
4. **Estado de teclado abierto.** En `GuesserScreen.tsx`:
   - seguir el foco del campo con `onFocus` / `onBlur`;
   - con `keyboardOpen`, esconder chat, enlace del historial y "Ir al final de la partida", y cerrar el historial;
   - con `keyboardOpen`, usar `visibleHeight` como altura de `<main>` y quitar `min-h-150`;
   - con `locked`, tratar el teclado como cerrado;
   - al volver a mostrarse, el chat queda con scroll en el último mensaje.

   Añadir `previewKeyboardOpen` y conectar `&teclado=1` en `PreviewRouter` (`src/App.tsx`). Verificación: `?preview=5&teclado=1` muestra solo la barra, la pista, el dibujo y el campo.
5. **Etiqueta `¡casi!`.** Detectar el mensaje propio cercano nuevo en `guesses`. Mostrar la etiqueta pegada al campo durante `CLOSE_HINT_MS` (en `src/lib/constants.ts`). Ocultarla al enviar otro intento y al desmontar. Con `previewKeyboardOpen`, se ve fija. Verificación: en el móvil, con el teclado abierto, un intento cercano muestra `¡casi!` unos 3 s.

## Criterios de aceptación

- [ ] `pnpm build` termina sin errores.
- [ ] Con el teclado cerrado, el chat muestra los 4 últimos mensajes, incluidos los propios y los avisos.
- [ ] Con 1 a 4 mensajes, el dibujo tiene el mismo tamaño que con 0 mensajes.
- [ ] Con más de 4 mensajes aparece el enlace "Ver todos"; al pulsarlo se ve el historial completo y "Ocultar" lo pliega.
- [ ] Con 4 mensajes o menos no aparece el enlace del historial.
- [ ] El hueco entre el borde inferior del dibujo y la tarjeta es de unos 8 px, y la sombra del dibujo se ve entera.
- [ ] Los márgenes laterales e inferior de la tarjeta son de 6 px, y su sombra se ve entera.
- [ ] En un móvil de 375×667 con el teclado abierto, el dibujo completo y el campo de respuesta se ven a la vez, sin scroll de página.
- [ ] En un móvil de unos 390×844 con el teclado abierto, pasa lo mismo.
- [ ] Con el teclado abierto no se ven el chat ni el enlace del historial, y sí la barra superior y la pista de letras.
- [ ] Al cerrar el teclado (tocando fuera o con "atrás" en Android) vuelven a verse los 4 últimos mensajes, con el último visible.
- [ ] Si el historial estaba abierto, al abrir el teclado se cierra.
- [ ] Con el teclado abierto, un intento propio cercano muestra `¡casi!` junto al campo y desaparece a los 3 s.
- [ ] Si se envía otro intento antes de 3 s, la etiqueta `¡casi!` desaparece al momento.
- [ ] Un intento cercano de otro jugador no muestra la etiqueta.
- [ ] Al acertar alguien o acabarse el tiempo con el teclado abierto, el campo se bloquea y el chat vuelve a verse con el aviso.
- [ ] La barra de reacciones sigue dentro del dibujo y funciona con el teclado abierto y cerrado.
- [ ] Al girar el móvil, el estado del teclado se sigue detectando bien.
- [ ] `?preview=5` se ve con el teclado cerrado y `?preview=5&teclado=1` con el teclado abierto y la etiqueta `¡casi!`.
- [ ] La pantalla de quien dibuja (`?preview=4`) se ve igual que antes.

## Decisiones

- **Sí:** los 4 últimos mensajes del chat tal cual, incluidos los propios y los avisos. Elegido por el usuario: es lo más simple y no esconde el propio feedback.
- **No:** filtrar solo los intentos de los demás. Escondería tu `¡casi!` y los avisos del turno.
- **Sí:** mantener el historial completo con un enlace pequeño en la esquina. Elegido por el usuario: se ganan unos 20 px sin perder el historial.
- **No:** quitar el historial. Con muchos jugadores, 4 mensajes se quedan cortos.
- **Sí:** altura fija del chat para 4 mensajes. Elegido por el usuario: el dibujo no salta cada vez que llega un mensaje.
- **No:** altura que crece con los mensajes. El dibujo se encogería durante el turno.
- **Sí:** con el teclado abierto se esconde el chat y queda una etiqueta `¡casi!` junto al campo. Elegido por el usuario: sin ella no sabrías que te acercaste.
- **No:** una línea con el último mensaje con el teclado abierto. Quita altura al dibujo, que es lo que se quiere ver.
- **Sí:** con el teclado abierto se mantienen la barra superior y la pista de letras. Elegido por el usuario: el reloj y el número de letras hacen falta para escribir.
- **Sí:** detectar el teclado con foco del campo + `visualViewport`. Elegido por el usuario: cubre el cierre con "atrás" en Android.
- **No:** solo `focus` / `blur`. En Android, cerrar el teclado con "atrás" dejaría el chat escondido.
- **No:** `interactive-widget=resizes-content` en `index.html`. Cambiaría el comportamiento de todas las pantallas, y en iOS no tiene efecto. `visualViewport` sirve igual en iOS y Android.
- **Sí:** la etiqueta `¡casi!` dura 3 s y se va antes al enviar otro intento. Elegido por el usuario.
- **Sí:** al abrir el teclado se cierra el historial. Elegido por el usuario: al cerrar el teclado se vuelve al estado normal.
- **Sí:** reducir el hueco a 8 px y los márgenes a 6 px, sin fusionar tarjeta y dibujo. Elegido por el usuario: mantiene el aspecto de "pegatina" del sistema de diseño.
- **No:** panel pegado al borde inferior o una sola tarjeta para dibujo y chat. Rompe el estilo actual.
- **Sí:** el dibujo sigue ajustándose solo al espacio libre con proporción 1,06:1. Los trazos están normalizados a esa proporción; "dibujo un poco más pequeño" sale de reservar espacio para 4 mensajes, no de cambiar la proporción.
- **Sí:** solo cambia `GuesserScreen`. Elegido por el usuario: quien dibuja no escribe.
- **Sí:** vista previa con `&teclado=1`. Elegido por el usuario: permite revisar el estado sin móvil.

## Riesgos

| Riesgo | Mitigación |
| --- | --- |
| En iOS, al enfocar el campo, Safari desplaza la página aunque la pantalla quepa | `<main>` usa `visibleHeight` y se compensa `visualViewport.offsetTop` (o se vuelve a `scrollTo(0, 0)`) al cambiar la altura visible. Se prueba en un iPhone real. |
| La barra de sugerencias del teclado cambia la altura visible mientras se escribe | El hook escucha `resize` de `visualViewport` y recalcula `visibleHeight` en cada cambio. |
| En un móvil pequeño, con el teclado abierto el dibujo queda bajo (unos 190 px en 375×667) | Es el máximo posible manteniendo barra, pista y campo. Compactar la barra o la pista queda fuera de alcance. |
| La barra de reacciones tapa más parte de un dibujo pequeño | Ya ocupa una esquina y no cambia de tamaño. Si molesta, se ajusta en otra spec. |
| Al girar el móvil, la altura de referencia queda vieja y el teclado se detecta mal | La referencia se vuelve a medir al cambiar la orientación o el ancho de la ventana. |
| Un navegador sin `visualViewport` | `keyboardOpen` es siempre `false`: la pantalla funciona como hoy, solo con 4 mensajes y menos separación. |

## Qué **no** entra en esta spec

- Cambios en la pantalla de quien dibuja.
- Cambiar la proporción del lienzo.
- Cambios globales en `ChatFeed` o en `index.html`.
- Mensajes de los demás con el teclado abierto.
- Compactar la barra superior o la pista de letras.
- Vibración o sonido para `¡casi!`.

Cada uno de esos puntos, si entra en el proyecto, tendrá su propia spec.
