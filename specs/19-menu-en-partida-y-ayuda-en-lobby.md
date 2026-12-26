# SPEC 19 — Menú de sala en partida y ayuda en el lobby

> **Estado:** Implementado
> **Depende de:** SPEC 01, SPEC 03, SPEC 14, SPEC 15
> **Fecha:** 2026-12-26
> **Objetivo:** Añadir un menú discreto en todas las pantallas de partida para ver y compartir el código de sala, abrir «Cómo se juega» o salir con confirmación, y ofrecer acceso directo a «Cómo se juega» en el lobby.

## Por qué existe esta spec

Desde SPEC 14 cualquier persona puede sumarse a una partida ya empezada con el código de 4 letras, pero hoy el código desaparece en cuanto el anfitrión pulsa «Empezar partida». Además, durante un turno no existe ningún botón propio para salir de la sala limpiamente (solo en el lobby o al llegar al podio), y quienes entran por enlace directo (`?room=CODE`) llegan al lobby sin haber visto el botón `?` de `HomeScreen`.

Integrar el botón de ayuda en la cabecera existente del lobby y añadir un botón discreto en la cabecera de cada pantalla de `GameFlow` resuelve los tres problemas sin añadir barras superiores fijas ni restar altura útil al lienzo cuando el teclado móvil está abierto (SPEC 13 / SPEC 16).

## Alcance

**Dentro:**

- **Acceso directo a «Cómo se juega» en `LobbyScreen`:**
  - Sustituir el espaciador vacío a la derecha de la cabecera de `LobbyScreen` por un botón circular `?` (`aria-label="Cómo se juega"`, mismo estilo accesible que en `HomeScreen`).
  - Al pulsarlo se abre `HowToPlaySheet` (SPEC 03) con el contenido actual; al cerrarlo el foco vuelve al botón `?`.
- **Utilidad compartida de copia y enlace (`src/lib/share.ts`):**
  - Extraer `copyTextToClipboard` y `shareRoomLink` desde `LobbyScreen.tsx` para reutilizar exactamente el mismo comportamiento (Web Share API con respaldo de portapapeles) tanto en `LobbyScreen` como en el menú de sala.
- **Botón discreto en la cabecera de todas las pantallas de `GameFlow` (`RoomMenuButton`):**
  - Aparece en las 7 pantallas de partida: `SecretWordScreen`, `WaitingForWordScreen`, `DrawerCanvasScreen`, `GuesserScreen`, `TurnSummaryScreen`, `RejoiningScreen` y `ResultsScreen`.
  - Se integra en la fila superior existente de cada pantalla (sin crear una barra extra ni tapar el reloj, la ronda, la palabra o el lienzo):
    - `SecretWordScreen`, `WaitingForWordScreen`, `TurnSummaryScreen`: a la derecha del temporizador superior.
    - `DrawerCanvasScreen`: a la derecha de `CountdownRing`.
    - `GuesserScreen`: en la fila superior de píldoras HUD a la derecha de `Ronda X/Y` (con estilo de píldora HUD para acompañar `offsetTop` cuando el teclado móvil está abierto).
    - `RejoiningScreen` y `ResultsScreen`: en la esquina superior derecha (`absolute top-4 right-4`, dejando margen horizontal en la cabecera centrada de `ResultsScreen` para evitar solapamientos en pantallas estrechas).
  - Al abrir el menú desde un campo enfocado (por ejemplo, el chat de `GuesserScreen` o el campo de palabra de `SecretWordScreen`), se quita el foco al campo activo para cerrar el teclado móvil limpiamente.
- **Hoja inferior del menú de sala (`RoomMenuSheet`):**
  - Mismo patrón visual y de accesibilidad que `HowToPlaySheet`: hoja inferior (`z-50`, ancho máximo `390px`, `role="dialog"`, `aria-modal="true"`, `aria-labelledby`, bloqueo de scroll del `body`, cierre con botón `✕`, toque en el fondo oscuro o tecla `Escape`).
  - Contenido en orden:
    1. **Cabecera:** título `Menú de sala` y botón `✕` (`aria-label="Cerrar menú"`).
    2. **Bloque del código de sala:** tarjeta oscura `bg-ink` coherente con `LobbyScreen`, con las 4 letras usando `ROOM_CODE_COLORS`, botón `Copiar` (feedback `¡Copiado!` 2 s) y botón `Compartir enlace` (`¡Enlace copiado!` 2 s si cae al portapapeles).
    3. **Botón «Cómo se juega»:** cierra `RoomMenuSheet` y abre `HowToPlaySheet` directamente (sin apilar dos hojas a la vez). Al cerrar `HowToPlaySheet`, el jugador vuelve a la pantalla de partida.
    4. **Botón «Salir de la sala» con confirmación en dos pasos dentro de la hoja:**
       - Al pulsarlo por primera vez, el bloque cambia a una confirmación en línea dentro de la propia hoja: título `¿Salir de la sala?`, aviso `Si sales ahora, perderás tus puntos de esta partida si vuelves a entrar.`, botón principal `Cancelar` (`bg-sun`, recibe el foco) y botón secundario `Sí, salir` (`bg-paper`, nunca `tomato` según `design/system.md`, protegido contra doble toque).
       - Al confirmar `Sí, salir`, ejecuta la salida limpia (`onLeaveRoom` → `room.leaveRoom()`, borrando `sessionStorage`, rotando `playerId`, cerrando el canal y quitando `?room=CODE` de la URL para volver a `HomeScreen`).
       - Al cerrar la hoja (`✕`, fondo, `Escape` o abrir «Cómo se juega»), el estado de confirmación se reinicia para que la próxima apertura empiece en el estado inicial.
- **Persistencia ante cambios de turno o fase y coexistencia con SPEC 15:**
  - `GameFlow` mantiene el estado del panel abierto (`'none' | 'menu' | 'help'`) por encima de las pantallas de fase, de modo que si cambia la fase o el turno en segundo plano mientras alguien copia el código o lee la ayuda, la hoja permanece abierta.
  - Tanto `RoomMenuSheet` como `HowToPlaySheet` permanecen en `z-50` y escuchan `Escape` en fase normal; `ExitConfirmDialog` (SPEC 15) sigue en `z-60` con `Escape` en fase de captura (`stopImmediatePropagation`), por lo que pulsar «Atrás» con el menú o la ayuda abiertos muestra `ExitConfirmDialog` encima sin interferencias.
  - Al cerrar `RoomMenuSheet` o `HowToPlaySheet`, nunca se devuelve el foco a un `<input>` ni `<textarea>` para no reabrir el teclado móvil por sorpresa.
- **Modo vista previa (`PreviewRouter` en `src/App.tsx`):**
  - El botón `?` en `?preview=2` (`LobbyScreen`) y el botón de menú en `?preview=3`…`6` (con código `"KPLM"`) funcionan de forma interactiva.
  - Añadir la bandera `&menu=1` para abrir `RoomMenuSheet` directamente sobre cualquier pantalla de partida de vista previa (`?preview=3`…`6`).
- Actualizar `CLAUDE.md` documentando el menú de sala en partida, el acceso a la ayuda en el lobby, `src/lib/share.ts` y `&menu=1`.

**Fuera de alcance (para futuras specs):**

- Expulsar jugadores desde el menú o el lobby.
- Cambiar ajustes de la sala (duración de turno o número de rondas) en medio de la partida.
- Chat en el lobby.
- Rondas configurables en el lobby (SPEC 18).
- Mejoras de reconexión o aviso de estado de conexión (SPEC 17).
- Añadir diálogo de confirmación a los botones propios «Salir de la sala» de `LobbyScreen` y `ResultsScreen`.
- Cambiar los textos o capturas de `HowToPlaySheet`.

## Modelo de datos

No hay eventos de red nuevos ni cambios en `src/types/room.ts` ni en `src/hooks/useRoom.ts`. Todo es estado local de UI y props de presentación.

```ts
// src/lib/share.ts (nuevo)
export function copyTextToClipboard(text: string): Promise<boolean>;
/** Devuelve 'shared' si usó Web Share API, 'copied' si copió al portapapeles, o 'failed'. */
export function shareRoomLink(code: string): Promise<'shared' | 'copied' | 'failed'>;
```

```ts
// src/components/RoomMenuButton.tsx (nuevo)
interface RoomMenuButtonProps {
  onClick: () => void;
  expanded?: boolean;
  /** 'hud' añade sombra de píldora para integrarse en la cabecera de GuesserScreen. */
  variant?: 'header' | 'hud';
  className?: string;
}
```

```ts
// src/components/RoomMenuSheet.tsx (nuevo)
interface RoomMenuSheetProps {
  open: boolean;
  code: string;
  onClose: () => void;
  onOpenHelp: () => void;
  onLeaveRoom: () => void | Promise<void>;
}
```

```ts
// src/components/GameFlow.tsx (props ampliadas y estado local)
interface GameFlowProps {
  roomCode: string;
  // ...props existentes
}

type GameOverlay = 'none' | 'menu' | 'help';
```

```ts
// Props opcionales añadidas a las 7 pantallas de GameFlow:
// SecretWordScreen, WaitingForWordScreen, DrawerCanvasScreen,
// GuesserScreen, TurnSummaryScreen, RejoiningScreen, ResultsScreen
interface WithRoomMenuTriggerProps {
  onOpenRoomMenu?: () => void;
  isRoomMenuOpen?: boolean;
}
```

Convenciones:

- `RoomMenuSheet` usa exclusivamente los tokens del sistema de diseño (`bg-ink`, `text-sky`, `ROOM_CODE_COLORS`, `bg-paper`, `bg-sun`, `bg-paint-soft`, `border-ink`, `text-ink`, `text-muted`; sin colores hex fijos y sin botones `tomato`).
- `RoomMenuSheet` y `HowToPlaySheet` comparten capa `z-50`, siempre por debajo de `ExitConfirmDialog` (`z-60`, SPEC 15).
- En `GameFlow`, al montar una revancha nueva (`key={room.gameStartConfig?.startedAt}`), `activeOverlay` se reinicia en `'none'` de forma natural junto con el resto del estado de la partida.
- Los nombres `shareRoomLink`, `RoomMenuButton`, `RoomMenuSheet`, `GameOverlay`, `roomCode`, `onOpenRoomMenu`, `isRoomMenuOpen` y `&menu=1` son una propuesta de esta spec: revisar al aprobar.

## Plan de implementación

1. **Utilidad compartida de copia/enlace y botón de ayuda en `LobbyScreen`.**
   - Crear `src/lib/share.ts` extrayendo `copyTextToClipboard` y `shareRoomLink` desde `src/components/LobbyScreen.tsx`.
   - En `LobbyScreen.tsx`, reutilizar `src/lib/share.ts`, sustituir el `<div className="h-11 w-11" aria-hidden="true" />` de la cabecera por el botón circular `?` (`aria-label="Cómo se juega"`, `aria-haspopup="dialog"`, `aria-expanded={isHelpOpen}`) y montar `<HowToPlaySheet open={isHelpOpen} onClose={closeHelp} />` devolviendo el foco al botón `?` al cerrar.
   - Verificación: `pnpm build` pasa; en `?preview=2` pulsar `?` abre `HowToPlaySheet`, cerrarla devuelve el foco a `?`, y copiar/compartir en el lobby sigue funcionando igual.
2. **Componentes `RoomMenuButton.tsx` y `RoomMenuSheet.tsx`.**
   - Crear `src/components/RoomMenuButton.tsx` con icono discreto de tres puntos (`⋯`), `aria-label="Menú de sala"`, `aria-haspopup="dialog"`, `aria-expanded={expanded}` y variantes `'header'` (`h-9.5 w-9.5` o `h-10 w-10` redondeado con `border-2 border-ink bg-paper hover:bg-sun`) y `'hud'` (misma estética que las píldoras de `GuesserScreen` con `shadow-[3px_4px_0_var(--color-ink)]`).
   - Crear `src/components/RoomMenuSheet.tsx` como hoja inferior en `z-50` con:
     - bloqueo de scroll del `body`, foco inicial en `✕`, cierre con `✕`, toque en el fondo y `Escape` (fase normal, compatible con SPEC 15), y restauración de foco segura (sin enfocar `<input>` ni `<textarea>`);
     - bloque del código en tarjeta `bg-ink` con `ROOM_CODE_COLORS`, `Copiar` y `Compartir enlace` usando `src/lib/share.ts`;
     - botón `Cómo se juega` (`onOpenHelp`);
     - botón `Salir de la sala` que alterna a confirmación en línea (`¿Salir de la sala?`, texto de pérdida de puntos, `Cancelar` en `bg-sun` con foco y `Sí, salir` en `bg-paper` con protección `isLeaving` contra doble toque), reiniciando la confirmación cada vez que la hoja se cierra.
   - Verificación: `pnpm build` pasa.
3. **Integrar `RoomMenuButton` en las 7 pantallas de partida.**
   - Añadir props opcionales `onOpenRoomMenu` e `isRoomMenuOpen` e integrar `<RoomMenuButton />` en:
     - `SecretWordScreen.tsx`, `WaitingForWordScreen.tsx`, `TurnSummaryScreen.tsx` (junto al bloque derecho de `<header>`, con `min-w-0 truncate` en el texto de ronda);
     - `DrawerCanvasScreen.tsx` (junto a `CountdownRing` en `<header>`);
     - `GuesserScreen.tsx` (`variant="hud"` a la derecha de la píldora `Ronda X/Y` en `<header>`, ajustando `gap` y padding de la píldora de ronda para que quepa holgado en 360–390 px sin desbordar);
     - `RejoiningScreen.tsx` y `ResultsScreen.tsx` (`absolute top-4 right-4`, añadiendo `px-11` al `<header>` de `ResultsScreen`).
   - Verificación: `pnpm build` pasa.
4. **Conectar `RoomMenuSheet` y `HowToPlaySheet` en `GameFlow.tsx` y `App.tsx`.**
   - En `src/components/GameFlow.tsx`, añadir `roomCode: string`, estado `activeOverlay: GameOverlay`, handler `handleOpenRoomMenu` (quita foco a cualquier `<input>`/`<textarea>`/`contentEditable` activo antes de abrir), pasar `onOpenRoomMenu` e `isRoomMenuOpen={activeOverlay === 'menu'}` a las 7 pantallas y renderizar `<RoomMenuSheet>` y `<HowToPlaySheet>` al final de `GameFlow` (por encima del render condicional de fases, de modo que persistan si cambia la fase o el turno).
   - En `src/App.tsx`, pasar `roomCode={room.code}` a `<GameFlow>`.
   - Verificación: `pnpm build` pasa; en una partida real con 3 pestañas, abrir el menú en cualquier fase muestra el código correcto, permite copiar/compartir para que entre una 4.ª pestaña (SPEC 14), mantiene el menú abierto al pasar de fase y salir tras confirmar devuelve limpiamente a `HomeScreen`.
5. **Vista previa (`?preview=...`) y documentación.**
   - En `PreviewRouter` (`src/App.tsx`), añadir lectura de `&menu=1` (`getPreviewMenuOpenFromUrl`), estado local de overlay (`'none' | 'menu' | 'help'`) para las pantallas `3`…`6`, pasar `onOpenRoomMenu` / `isRoomMenuOpen` a `SecretWordScreen`, `DrawerCanvasScreen`, `GuesserScreen` y `ResultsScreen`, y renderizar `RoomMenuSheet` (código `"KPLM"`, `onLeaveRoom` vuelve a `step = '1'`) y `HowToPlaySheet`.
   - Actualizar `CLAUDE.md` con el menú de sala en partida, el botón de ayuda en el lobby, `src/lib/share.ts` y la bandera `&menu=1`.
   - Verificación: `pnpm build` pasa; inspeccionar `?preview=2`, `?preview=3&menu=1`, `?preview=4`, `?preview=5`, `?preview=5&teclado=1`, `?preview=5&salir=1&menu=1` y `?preview=6` en viewports móviles (375×667 y 375×380).

## Criterios de aceptación

- [ ] `pnpm build` termina sin errores.
- [ ] En `LobbyScreen` aparece el botón circular `?` en la esquina superior derecha de la cabecera; al pulsarlo se abre `HowToPlaySheet` y al cerrarla el foco vuelve al botón `?`.
- [ ] En todas las pantallas de partida (`SecretWordScreen`, `WaitingForWordScreen`, `DrawerCanvasScreen`, `GuesserScreen`, `TurnSummaryScreen`, `RejoiningScreen` y `ResultsScreen`) aparece un botón discreto de menú (`aria-label="Menú de sala"`) sin tapar el reloj, el texto de ronda, la palabra secreta, el lienzo ni el campo de chat.
- [ ] En `GuesserScreen` con el teclado móvil abierto (`?preview=5&teclado=1` o móvil real), el botón de menú sigue visible en la fila superior sin reducir la altura del lienzo; al pulsarlo se cierra el teclado y se abre la hoja inferior.
- [ ] Abrir el menú durante una partida real muestra el código de 4 letras de la sala actual con `ROOM_CODE_COLORS`, y los botones `Copiar` y `Compartir enlace` funcionan (mostrando `¡Copiado!` / `¡Enlace copiado!` al copiar al portapapeles) permitiendo que otra persona entre a la partida con SPEC 14.
- [ ] Pulsar `Cómo se juega` dentro del menú cierra la hoja del menú y abre `HowToPlaySheet`; al cerrar `HowToPlaySheet`, el jugador vuelve a la partida sin perder su dibujo ni su estado.
- [ ] Pulsar `Salir de la sala` dentro del menú no abandona la sala todavía: muestra la confirmación en línea (`¿Salir de la sala?`) con `Cancelar` (`bg-sun`, con foco) y `Sí, salir` (`bg-paper`).
- [ ] Pulsar `Cancelar` (o cerrar y reabrir el menú) vuelve a mostrar las opciones normales sin haber salido de la sala.
- [ ] Pulsar `Sí, salir` abandona la sala limpiamente: desconecta Presence, borra la sesión de `sessionStorage`, quita `?room=CODE` de la URL y devuelve al jugador a `HomeScreen`; si el jugador vuelve a entrar con el código en esa misma pestaña, entra con `0` puntos como jugador nuevo (SPEC 14).
- [ ] Si cambia la fase o el turno en segundo plano (por ejemplo de `choosing` a `drawing`, o de `drawing` a `turn-end`) mientras el menú o `HowToPlaySheet` está abierto, la hoja permanece abierta y la pantalla de fondo se actualiza normalmente.
- [ ] Al pulsar «Atrás» con `RoomMenuSheet` o `HowToPlaySheet` abierto, `ExitConfirmDialog` (SPEC 15) se muestra encima (`z-60`); pulsar `Escape` cierra solo `ExitConfirmDialog` y mantiene abierta la hoja que estaba debajo.
- [ ] Al salir de la sala desde el menú y pulsar «Atrás» ya en `HomeScreen`, `ExitConfirmDialog` muestra el contexto de inicio (`¿Seguro que quieres salir de la web?`) y no restaura `?room=CODE`.
- [ ] `?preview=3&menu=1`, `?preview=4&menu=1`, `?preview=5&menu=1` y `?preview=6&menu=1` muestran el menú abierto sin errores en consola, y en `?preview=2`…`6` los botones de ayuda y menú son interactivos.

## Decisiones

- **Sí:** integrar un botón compacto en la cabecera de cada pantalla de `GameFlow` en lugar de añadir una barra fija global arriba. Elegido por el usuario: evita perder ~40 px de altura en `GuesserScreen` (crítico con teclado móvil abierto en SPEC 13 y SPEC 16) y evita solapar relojes o píldoras.
- **No:** barra superior fija con el código visible todo el tiempo ni botón flotante desplazando márgenes. Descartado por el usuario.
- **Sí:** mostrar el menú en las 7 pantallas de `GameFlow`, incluyendo `RejoiningScreen` y `ResultsScreen`. Elegido por el usuario: permite compartir el código incluso desde el podio antes de una revancha y da salida limpia desde `RejoiningScreen`.
- **No:** excluir el podio o `RejoiningScreen`. Descartado por el usuario.
- **Sí:** hoja inferior (`RoomMenuSheet`) estilo `HowToPlaySheet` en `z-50`. Elegido por el usuario: coherente con el diseño mobile-first y cómodo con una mano.
- **No:** modal centrado ni popover desplegable. Descartado por el usuario.
- **Sí:** confirmación en línea en dos pasos dentro del menú antes de ejecutar «Salir de la sala», con `Cancelar` en `bg-sun` y `Sí, salir` en `bg-paper` (sin botones `tomato`, respetando `design/system.md`). Elegido por el usuario: protege los puntos y la sesión en curso ante un toque accidental.
- **No:** salir al primer toque dentro del menú ni apilar un segundo modal encima de la hoja. Descartado por el usuario.
- **Sí:** mantener el menú y `HowToPlaySheet` abiertos si cambia la fase o el turno en segundo plano, gestionando el estado en `GameFlow`. Elegido por el usuario: evita interrupciones al copiar el código o leer las reglas.
- **No:** cerrar automáticamente el menú al cambiar de turno o fase. Descartado por el usuario.
- **Sí:** al pulsar «Cómo se juega» desde el menú, reemplazar `RoomMenuSheet` por `HowToPlaySheet` en vez de apilar dos hojas. Mantiene la navegación simple y el bloqueo de scroll limpio.
- **Sí:** extraer `src/lib/share.ts` para compartir `copyTextToClipboard` y `shareRoomLink` entre `LobbyScreen` y `RoomMenuSheet`. Evita duplicar la lógica de Web Share API y el respaldo con `<textarea>`.
- **Sí:** añadir `&menu=1` y botones interactivos en `PreviewRouter` (`?preview=2`…`6`) siguiendo el patrón de `&salir=1` (SPEC 15).

## Riesgos

| Riesgo | Mitigación |
| --- | --- |
| En pantallas muy estrechas (320–360 px) la fila superior de `GuesserScreen` o `SecretWordScreen` se desborda al añadir el botón de menú | Usar `min-w-0 truncate` en el nombre del dibujante / texto de ronda, ajustar `gap-1.5` y el relleno de la píldora de ronda en `GuesserScreen` y verificar en viewport de 360 px y 375 px. |
| Abrir el menú en `GuesserScreen` mientras el teclado móvil está abierto deja la hoja tapada o desplazada en iOS | Quitar el foco (`blur()`) al elemento activo antes de abrir `RoomMenuSheet` y no restaurar foco a `<input>`/`<textarea>` al cerrar. |
| El bloqueo de `document.body.style.overflow` se desincroniza al alternar `RoomMenuSheet` → `HowToPlaySheet` o al superponerse `ExitConfirmDialog` | Cambiar `activeOverlay` en una sola actualización (`'menu'` → `'help'`) para que la limpieza de `RoomMenuSheet` restaure `overflow` antes de montarse `HowToPlaySheet`; `ExitConfirmDialog` restaura el valor previo al cerrarse. |
| El usuario cierra `RoomMenuSheet` con `Escape` cuando `ExitConfirmDialog` (SPEC 15) está abierto encima | `RoomMenuSheet` y `HowToPlaySheet` escuchan `Escape` en fase normal; `ExitConfirmDialog` lo intercepta en captura (`capture: true`) con `stopImmediatePropagation()`. |
| Doble toque rápido en `Sí, salir` lanza dos llamadas simultáneas a `leaveRoom` | Deshabilitar `Sí, salir` y `Cancelar` mientras `isLeaving` es `true`, igual que el guard `isSubmitting` de `ResultsScreen`. |

## Qué **no** entra en esta spec

- Expulsar jugadores desde el menú o el lobby.
- Cambiar ajustes de la sala (duración del turno o número de rondas) en medio de la partida.
- Chat en el lobby.
- Rondas configurables en el lobby (SPEC 18).
- Mejoras de reconexión o aviso de estado de conexión (SPEC 17).
- Añadir diálogo de confirmación a los botones propios «Salir de la sala» de `LobbyScreen` y `ResultsScreen`.
- Modificar los textos o capturas de `HowToPlaySheet`.

Cada uno de esos puntos, si entra en el proyecto, tendrá su propia spec.
