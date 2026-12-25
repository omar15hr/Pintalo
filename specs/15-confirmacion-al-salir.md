# SPEC 15 — Confirmación antes de salir al pulsar «Atrás»

> **Estado:** Implementado
> **Depende de:** SPEC 01, SPEC 05, SPEC 13
> **Fecha:** 2026-12-25
> **Objetivo:** Mostrar un diálogo propio de confirmación cuando el jugador pulsa el botón «Atrás» del navegador o del móvil en cualquier pantalla, de modo que varios toques seguidos no lo saquen de Píntalo ni cierren la pestaña sin confirmación explícita.

## Por qué existe esta spec

En móvil (sobre todo en Android), es habitual pulsar el botón o gesto «Atrás» varias veces seguidas para cerrar el teclado al escribir intentos en `GuesserScreen` o al elegir palabra en `SecretWordScreen`. Como Píntalo es una SPA sin historial interno de rutas, el primer «Atrás» cierra el teclado y el siguiente saca al jugador de la web o cierra la pestaña en plena partida.

Un guardián global sobre el historial del navegador permite frenar esa salida accidental en cualquier pantalla y pedir confirmación explícita antes de abandonar la web.

## Alcance

**Dentro:**

- **Interceptación global de «Atrás» en todas las pantallas reales.** Cubre `HomeScreen`, `LobbyScreen` y todas las fases de `GameFlow` (`SecretWordScreen`, `WaitingForWordScreen`, `DrawerCanvasScreen`, `GuesserScreen`, `TurnSummaryScreen`, `RejoiningScreen` y `ResultsScreen`).
- **Resistencia a varios toques seguidos a «Atrás».**
  - El guardián arma un colchón acotado de entradas centinela en `window.history` (hasta `BACK_GUARD_MAX_DEPTH = 3`) aprovechando interacciones reales del usuario (`pointerdown` y `keydown`), evitando disparar la *History Manipulation Intervention* de Chrome.
  - Al interceptar un retroceso (`popstate`), abre el diálogo de confirmación y conserva la URL actual (`?room=CODE` si corresponde) mediante `replaceState`.
  - Si el jugador sigue pulsando «Atrás» mientras el diálogo ya está abierto, el diálogo permanece visible y no sale de la web ni se cierra.
  - Al llegar a la entrada base (`depth = 0`) con el diálogo abierto, se añade un centinela adicional de respaldo (útil en navegadores sin restricción de gesto como Safari o Firefox).
  - La navegación hacia delante (`Forward`) no abre el diálogo.
- **Comportamiento del diálogo de confirmación (`ExitConfirmDialog`).**
  - Aparece encima de cualquier pantalla o panel abierto (`z-60`, por encima de `HowToPlaySheet` y del diálogo de confirmar palabra de `SecretWordScreen`, ambos en `z-50`).
  - No se cierra al tocar el fondo oscuro ni al pulsar «Atrás».
  - En escritorio, pulsar `Escape` equivale a «Quedarse» y detiene la propagación en fase de captura para no cerrar paneles que estuvieran abiertos debajo.
  - Trampa de foco con `Tab` / `Shift+Tab` entre los botones del diálogo y bloqueo del scroll del `body` mientras está abierto.
  - **Textos adaptados según pantalla:**
    - Título siempre: `¿Salir de Píntalo?`
    - Subtítulo en partida (`status === 'playing'`): `Si sales ahora, abandonarás la partida actual.`
    - Subtítulo en lobby (`isConnected && status === 'lobby'`): `Si sales ahora, saldrás de la sala actual.`
    - Subtítulo en inicio (`!isConnected`): `¿Seguro que quieres salir de la web?`
  - **Botones y jerarquía:**
    - `Quedarse`: botón principal destacado (`bg-sun`), recibe el foco inicial al abrir el diálogo. Al pulsarlo cierra el diálogo y repone un centinela con ese mismo gesto. No devuelve el foco a campos `<input>`/`<textarea>` para no reabrir el teclado móvil por sorpresa.
    - `Salir`: botón secundario (`bg-paper`).
- **Confirmar «Salir» y conservación de sesión.**
  - Confirmar «Salir» siempre navega atrás fuera de la web (en inicio, lobby y partida), sin ejecutar `leaveRoom()` ni borrar `sessionStorage`.
  - Cuando el navegador abandona la página, el listener `pagehide` existente en `useRoom` desconecta Presence al instante; si el jugador vuelve con «Adelante» o reabre el enlace en esa pestaña, SPEC 05 conserva sus puntos y dibujos.
  - Para salir limpiamente pasando por todos los centinelas propios, se usa una salida en dos pasos: primero `history.go(-depth)` para aterrizar en la entrada base (`depth = 0`) y, al recibir ese `popstate`, `history.back()`. Así se evita que el navegador aborte `history.go(-(depth + 1))` cuando no existe página previa en la pestaña.
- **Respaldo cuando la pestaña no tiene página anterior** (por ejemplo, enlace abierto directo desde WhatsApp):
  - Los navegadores impiden cerrar la pestaña por código cuando no hay historial previo. Tras intentar `history.back()` desde la entrada base, el guardián queda desarmado y espera `EXIT_FALLBACK_DELAY_MS` (300 ms).
  - Si la página sigue visible pasado ese margen, el diálogo cambia a un estado informativo con el texto `No podemos cerrar la pestaña automáticamente. Pulsa «Atrás» una vez más o cierra la pestaña.` y un único botón `Seguir en Píntalo` (`bg-sun`, con foco).
  - En ese estado, pulsar «Atrás» una vez más cierra la pestaña de forma nativa; pulsar `Seguir en Píntalo` (o `Escape`) cierra el diálogo y vuelve a armar el guardián con ese gesto.
- **Preservación de `history.state` en `updateRoomQueryParam`.** Actualizar `?room=CODE` en `src/App.tsx` mantiene `window.history.state` en lugar de sobrescribirlo con `{}`.
- **Modo vista previa (`?preview=1`…`7`).**
  - Añadir `&salir=1` en `PreviewRouter` (`src/App.tsx`) para mostrar `ExitConfirmDialog` abierto sobre cualquier pantalla de vista previa con el contexto correspondiente (`home` en 1 y 7, `lobby` en 2, `game` en 3, 4, 5 y 6).
  - El guardián real de historial (`useExitGuard`) permanece desactivado en modo `?preview=...`.
- Actualizar `CLAUDE.md` documentando el guardián de salida y `&salir=1`.

**Fuera de alcance (para futuras specs):**

- Aviso nativo del navegador `beforeunload` al recargar la página o cerrar la pestaña.
- Interceptar «Atrás» para cerrar primero paneles internos (`HowToPlaySheet`, historial expandido de `GuesserScreen` o diálogo de confirmar palabra en `SecretWordScreen`).
- Añadir diálogo de confirmación a los botones propios «Salir de la sala» de `LobbyScreen` y `ResultsScreen`.
- Navegación por historial entre pantallas internas de Píntalo (por ejemplo, que «Atrás» en lobby devuelva a `HomeScreen`).
- Cambios en el protocolo Realtime (`src/types/room.ts`) o en `useRoom.ts`.

## Modelo de datos

No hay eventos de red nuevos ni cambios en `src/types/room.ts`. Todo es estado local del navegador y de la interfaz.

```ts
// src/lib/constants.ts (constantes nuevas)
/** Máximo de entradas centinela con gesto real para absorber «Atrás» seguidos. */
export const BACK_GUARD_MAX_DEPTH = 3;

/** Margen para detectar que history.back() no pudo cerrar una pestaña sin historial previo. */
export const EXIT_FALLBACK_DELAY_MS = 300;
```

```ts
// src/hooks/useExitGuard.ts (nuevo)
export type ExitGuardStatus = 'closed' | 'confirm' | 'cannot-close';

/** Marca guardada dentro de window.history.state sin pisar otros campos. */
interface ExitGuardHistoryMarker {
  token: string;
  depth: number;
}

export interface UseExitGuardOptions {
  /** Desactivado en modo ?preview=... */
  enabled: boolean;
  /** Devuelve la URL esperada (con ?room=CODE si aplica) para restaurarla en popstate. */
  getExpectedUrl: () => string;
}

export interface UseExitGuardResult {
  status: ExitGuardStatus;
  stay: () => void;
  confirmExit: () => void;
}

export function useExitGuard(options: UseExitGuardOptions): UseExitGuardResult;
```

```ts
// src/components/ExitConfirmDialog.tsx (nuevo)
export type ExitDialogContext = 'home' | 'lobby' | 'game';

export interface ExitConfirmDialogProps {
  status: ExitGuardStatus;
  context: ExitDialogContext;
  onStay: () => void;
  onConfirmExit: () => void;
}
```

Convenciones:

- El marcador de historial se guarda bajo la clave `__pintaloExitGuard` dentro de `window.history.state`, conservando cualquier otra propiedad previa del objeto de estado.
- `token` se genera una vez por montaje con `createId()` (`src/lib/id.ts`) para distinguir las entradas del documento actual frente a estados heredados de una recarga.
- En el montaje (`enabled === true`) **no** se llama a `history.pushState`; solo se etiqueta la entrada actual como `depth: 0` mediante `history.replaceState`. Los centinelas (`depth: 1..BACK_GUARD_MAX_DEPTH`) se añaden únicamente al recibir gestos del usuario (`pointerdown` o `keydown` no repetido).
- El diálogo usa los tokens del sistema de diseño (`.card-ink`, `.btn-ink`, `bg-ink/55`, `bg-sun`, `bg-paper`, `text-ink`, `text-muted`). No hay colores en hex ni botones `tomato`.
- Los nombres `BACK_GUARD_MAX_DEPTH`, `EXIT_FALLBACK_DELAY_MS`, `useExitGuard`, `ExitGuardStatus`, `ExitConfirmDialog`, `ExitDialogContext`, `__pintaloExitGuard` y el parámetro `&salir=1` son una propuesta de esta spec: revisar al aprobar.

## Plan de implementación

1. **Constantes y preservación de `history.state`.**
   - Añadir `BACK_GUARD_MAX_DEPTH = 3` y `EXIT_FALLBACK_DELAY_MS = 300` en `src/lib/constants.ts`.
   - En `src/App.tsx`, actualizar `updateRoomQueryParam` para pasar `window.history.state` (en vez de `{}`) a `window.history.replaceState` y registrar la última URL esperada en un `ref`.
   - Verificación: `pnpm build` pasa y entrar/salir de una sala sigue actualizando `?room=CODE` igual que antes.
2. **Armado e intercepción del historial en `src/hooks/useExitGuard.ts`.**
   - Crear `src/hooks/useExitGuard.ts` con la lectura/escritura segura de `__pintaloExitGuard` y `token` por documento (`createId()`).
   - Etiquetar la entrada inicial con `depth: 0` vía `replaceState` cuando `enabled` sea `true`.
   - Escuchar `pointerdown` y `keydown` (ignorar `event.repeat`) en captura pasiva para empujar hasta `BACK_GUARD_MAX_DEPTH` centinelas cuando `status === 'closed'` y no esté desarmado ni saliendo.
   - Escuchar `popstate`: ignorar movimientos hacia delante (`nextDepth > prevDepth`); ante retrocesos (`nextDepth < prevDepth` o estado fuera de `token`), restaurar la URL esperada con `replaceState`, abrir o mantener `status = 'confirm'` y, si aterrizó en `depth === 0`, empujar un centinela de respaldo (`depth: 1`). Limpiar listeners al desmontar.
   - Verificación: `pnpm build` pasa.
3. **Acciones `stay`, `confirmExit` y respaldo `'cannot-close'` en `src/hooks/useExitGuard.ts`.**
   - Implementar `stay`: cancelar cualquier temporizador de salida, poner `status = 'closed'`, rearmar el guardián y empujar un centinela (`depth + 1`, hasta `BACK_GUARD_MAX_DEPTH`) aprovechando el gesto del botón o tecla.
   - Implementar `confirmExit`: marcar salida en curso, ejecutar la secuencia de dos pasos (`history.go(-depth)` cuando `depth > 0` y `history.back()` al alcanzar `depth === 0` en `popstate`, o `history.back()` directo si ya está en `0`), dejar el guardián desarmado en `depth === 0` y programar el temporizador de `EXIT_FALLBACK_DELAY_MS` que cambia a `status = 'cannot-close'` si el documento sigue visible.
   - Limpiar el temporizador en `pagehide` y al desmontar.
   - Verificación: `pnpm build` pasa.
4. **Componente `src/components/ExitConfirmDialog.tsx`.**
   - Crear el diálogo modal en `z-60` siguiendo el patrón de `SecretWordScreen` (`fixed inset-0 z-60 flex items-center justify-center bg-ink/55 p-5` y `.card-ink w-full max-w-87.5 p-6 text-center`), con `role="dialog"`, `aria-modal="true"`, `aria-labelledby` y `aria-describedby`.
   - Renderizar el título `¿Salir de Píntalo?`, el subtítulo según `context` (`home` / `lobby` / `game`) y los botones `Quedarse` (`bg-sun`) y `Salir` (`bg-paper`) cuando `status === 'confirm'`.
   - Renderizar el mensaje de pestaña sin historial y el único botón `Seguir en Píntalo` (`bg-sun`) cuando `status === 'cannot-close'`.
   - Gestionar bloqueo de scroll del `body`, foco inicial en el botón principal, trampa de `Tab` / `Shift+Tab`, restauración de foco al cerrar solo si el elemento previo no era `<input>` ni `<textarea>`, y `Escape` en fase de captura (`capture: true`) con `preventDefault()` + `stopImmediatePropagation()` invocando `onStay`. No cerrar al hacer clic en el fondo.
   - Verificación: `pnpm build` pasa.
5. **Integración en `src/App.tsx`, vista previa y documentación.**
   - En `App`, conectar `useExitGuard({ enabled: !previewScreen, getExpectedUrl })`, derivar `exitContext` (`'home'`, `'lobby'` o `'game'`) y renderizar `ExitConfirmDialog` de forma global para todas las pantallas.
   - En `PreviewRouter`, leer `&salir=1` (`getPreviewExitDialogFromUrl`) y renderizar `ExitConfirmDialog` en estado `'confirm'` sobre la pantalla activa con su `context` correspondiente (`home` en 1/7, `lobby` en 2, `game` en 3/4/5/6), permitiendo cerrarlo al pulsar `Quedarse` o pasar a `'cannot-close'` al pulsar `Salir` en la vista previa para poder inspeccionar ambos estados.
   - Documentar el guardián de «Atrás» y `&salir=1` en `CLAUDE.md`.
   - Verificación: `pnpm build` pasa y `?preview=1&salir=1`, `?preview=2&salir=1` y `?preview=5&salir=1` muestran los tres textos del diálogo y ambos estados.

## Criterios de aceptación

- [ ] `pnpm build` termina sin errores.
- [ ] En `HomeScreen`, tras tocar o escribir en la página, pulsar «Atrás» abre el diálogo `¿Salir de Píntalo?` con el subtítulo `¿Seguro que quieres salir de la web?`, botón `Quedarse` en `sun` (con foco) y `Salir` en `paper`.
- [ ] En `LobbyScreen`, pulsar «Atrás» abre el diálogo con el subtítulo `Si sales ahora, saldrás de la sala actual.` y sin desconectar la sala ni borrar `?room=CODE` de la URL.
- [ ] En cualquier pantalla de `GameFlow` (`SecretWordScreen`, `WaitingForWordScreen`, `DrawerCanvasScreen`, `GuesserScreen`, `TurnSummaryScreen`, `RejoiningScreen`, `ResultsScreen`), pulsar «Atrás» abre el diálogo con el subtítulo `Si sales ahora, abandonarás la partida actual.` y la partida sigue sincronizada en segundo plano.
- [ ] En móvil en `GuesserScreen` con el teclado abierto, pulsar «Atrás» 3 veces seguidas cierra el teclado y muestra el diálogo sin sacar al jugador de la web ni cerrar la pestaña.
- [ ] Con el diálogo abierto, pulsar «Atrás» de nuevo o tocar el fondo oscuro mantiene el diálogo abierto sin salir de la web.
- [ ] Con el diálogo abierto, pulsar `Quedarse` cierra el diálogo, no reabre el teclado móvil si el foco venía de un campo de texto y deja el guardián activo para un futuro «Atrás».
- [ ] En escritorio, pulsar `Escape` con el diálogo abierto lo cierra igual que `Quedarse`; si `HowToPlaySheet` o el diálogo de confirmar palabra estaban abiertos debajo, permanecen abiertos.
- [ ] El diálogo aparece visualmente por encima de `HowToPlaySheet` y del diálogo de confirmar palabra de `SecretWordScreen`.
- [ ] Al navegar desde otra página previa a Píntalo y confirmar `Salir` en el diálogo, el navegador vuelve a la página anterior.
- [ ] Si el jugador confirma `Salir` estando en una sala y vuelve a la pestaña (con «Adelante» o recargando el mismo `?room=CODE`), `sessionStorage` se conserva para la reconexión de SPEC 05 y los demás jugadores lo vieron salir en `pagehide`.
- [ ] En una pestaña abierta directamente sin historial previo, confirmar `Salir` cambia el diálogo tras ~300 ms al aviso `No podemos cerrar la pestaña automáticamente. Pulsa «Atrás» una vez más o cierra la pestaña.` con el botón `Seguir en Píntalo`.
- [ ] Desde ese aviso, pulsar «Atrás» una vez más sale/cierra la pestaña de forma nativa; pulsar `Seguir en Píntalo` cierra el diálogo y reactiva la protección.
- [ ] Pulsar los botones propios «Salir de la sala» de `LobbyScreen` y `ResultsScreen` sigue funcionando directamente sin mostrar este diálogo.
- [ ] Recargar la página (F5 / gesto de recarga) no muestra ningún aviso nativo `beforeunload` del navegador.
- [ ] `?preview=1&salir=1`, `?preview=2&salir=1` y `?preview=5&salir=1` muestran el diálogo abierto con el texto correspondiente a inicio, lobby y partida; en `?preview=5` (sin `&salir=1`), el botón «Atrás» navega normalmente sin guardián.

## Decisiones

- **Sí:** confirmar «Salir» siempre saca de la web en cualquier pantalla, en lugar de navegar de lobby/partida a `HomeScreen`. Elegido por el usuario: es coherente con el objetivo global y no duplica el botón «Salir de la sala».
- **Sí:** ignorar nuevos «Atrás» y toques en el fondo mientras el diálogo está abierto, manteniendo `Escape` en escritorio para cancelar. Elegido por el usuario: impide que varios toques seguidos en móvil cierren la app o cierren el diálogo sin querer.
- **No:** patrón «pulsa atrás otra vez para salir» ni cerrar el diálogo en el segundo «Atrás». Chocaría con la protección frente a toques rápidos al cerrar el teclado.
- **Sí:** comportamiento global encima de cualquier panel (`z-60`) sin tocar los botones «Salir de la sala». Elegido por el usuario: evita acoplar cada modal al historial y mantiene una regla única.
- **No:** aviso nativo `beforeunload` al recargar o cerrar pestaña. Elegido por el usuario: mantiene la recarga rápida necesaria para la reconexión automática de SPEC 05.
- **Sí:** no llamar a `leaveRoom()` ni limpiar `sessionStorage` al confirmar «Salir», apoyándose en el `pagehide` existente de `useRoom`. Elegido por el usuario: libera Presence al instante al salir de la página y preserva la reconexión de SPEC 05 si el jugador vuelve; además evita expulsarlo de la sala si la pestaña no puede cerrarse por falta de historial previo.
- **Sí:** colchón acotado de hasta 3 centinelas armados con gestos reales (`pointerdown` / `keydown`) y sin `pushState` al cargar. Evita la *History Manipulation Intervention* de Chrome y absorbe ráfagas rápidas de «Atrás» incluso sin gestos intermedios.
- **No:** empujar un único centinela en el montaje inicial y re-empujar en `popstate`. Chrome descarta entradas sin gesto previo, por lo que dos toques rápidos a «Atrás» sacarían al jugador igualmente.
- **Sí:** salida en dos pasos (`history.go(-depth)` → `history.back()`) con estado de respaldo `'cannot-close'` tras 300 ms cuando no hay historial previo. Garantiza aterrizar en `depth = 0` incluso si `history.go(-(depth + 1))` fuera fuera de rango, y explica al usuario por qué no se cerró la pestaña.
- **Sí:** título único con subtítulo adaptado por pantalla, destacando `Quedarse` (`bg-sun`) frente a `Salir` (`bg-paper`). Elegido por el usuario: reduce salidas accidentales y respeta la regla de `design/system.md` (sin botones `tomato`).
- **Sí:** parámetro `&salir=1` en `PreviewRouter` con el guardián real desactivado en modo `?preview=...`. Elegido por el usuario: sigue el mismo patrón que `&teclado=1` y `&anuncio=...`.
- **Sí:** no devolver el foco a `<input>` o `<textarea>` al pulsar `Quedarse`. Evita que en móvil el teclado vuelva a abrirse inmediatamente tras haberlo cerrado con «Atrás».

## Riesgos

| Riesgo | Mitigación |
| --- | --- |
| El jugador abre la web y pulsa «Atrás» antes de tocar o teclear nada (0 gestos) | Limitación de seguridad de Chrome (*History Manipulation Intervention*): no se puede interceptar «Atrás» sin al menos una interacción previa. En cuanto el jugador toca la pantalla o escribe, el guardián queda armado. |
| El jugador hace más de 4 toques rapidísimos a «Atrás» seguidos en Chrome Android sin tocar la pantalla | El colchón de 3 gestos previos cubre el cierre de teclado más 3 toques extra consecutivos. En navegadores sin restricción de gesto (Safari/Firefox), el centinela de respaldo en `depth = 0` frena también toques posteriores. |
| El gesto nativo de deslizar desde el borde en iOS Safari puede saltarse estados en algunas versiones | El colchón con gestos reales maximiza la compatibilidad; no existe API estándar en iOS Safari para bloquear el gesto de borde por completo. |
| Al entrar a una sala, `updateRoomQueryParam` sobrescribe `history.state` o un `popstate` cambia la barra de direcciones a una URL sin `?room=CODE` | `updateRoomQueryParam` conserva `window.history.state` y `useExitGuard` restaura la URL esperada con `replaceState` en cada `popstate` interceptado. |
| Pulsar `Escape` con `HowToPlaySheet` o el diálogo de confirmar palabra debajo cierra ambos diálogos a la vez | `ExitConfirmDialog` registra `keydown` en fase de captura (`capture: true`) y llama a `stopImmediatePropagation()`. |
| Recargar la página mientras el historial estaba en un centinela viejo deja entradas anteriores en la pestaña | Cada montaje usa un `token` único de documento, así los cálculos de `depth` nunca se mezclan con estados de antes de la recarga. |

## Qué **no** entra en esta spec

- Aviso nativo `beforeunload` al recargar la página o cerrar la pestaña.
- Cerrar `HowToPlaySheet`, el historial del chat o el diálogo de confirmar palabra con «Atrás» antes de mostrar la confirmación de salida.
- Confirmación en los botones propios «Salir de la sala» de `LobbyScreen` y `ResultsScreen`.
- Rutas en el historial del navegador para volver de lobby/partida a `HomeScreen`.
- Cambios en `src/types/room.ts` o en `src/hooks/useRoom.ts`.

Cada uno de esos puntos, si entra en el proyecto, tendrá su propia spec.
