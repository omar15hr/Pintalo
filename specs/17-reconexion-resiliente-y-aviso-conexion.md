# SPEC 17 — Reconexión resiliente y aviso de estado de conexión

> **Estado:** Implementado
> **Depende de:** SPEC 05, SPEC 14
> **Fecha:** 2026-12-26
> **Objetivo:** Evitar bloqueos durante la reconexión del dibujante o al fallar la sincronización en `RejoiningScreen`, y mostrar un aviso discreto en pantalla cuando se pierde la conexión del canal.

## Por qué existe esta spec

En partidas reales desde el móvil, los cortes breves de red (cambio de Wi-Fi a datos, ascensor, bloqueo de pantalla) exponen tres fallos en el flujo actual de SPEC 05 y SPEC 14:

1. **Bloqueo del dibujante:** si el dibujante activo sufre un microcorte de socket y `useRoom` re-registra su presencia (`retrackSelf`), `GameFlow` entra en `rejoining`, borra sus trazos al recibir `game:state` en fase `drawing` y envía `turn:sync_request`. Como solo el dibujante activo responde a `turn:sync_request` (e ignora sus propias peticiones), queda atrapado en `RejoiningScreen` hasta que termina el turno por tiempo.
2. **Espera sin salida en `RejoiningScreen`:** tras 3 intentos de `game:state_request` sin respuesta del anfitrión (~6 s), `GameFlow` deja de reintentar, pero la pantalla sigue mostrando el spinner indefinidamente sin botón para reintentar ni para salir de la sala.
3. **Desconexiones silenciosas:** cuando el navegador pierde red (`offline`) o el canal de Supabase Realtime reporta `CHANNEL_ERROR` / `TIMED_OUT`, la interfaz no muestra ningún aviso. El jugador sigue dibujando o enviando intentos sin saber que no están llegando al grupo.

## Alcance

**Dentro:**

- **Recuperación del dibujante en su propio turno (`drawing`):**
  - El anfitrión incluye el tiempo restante del turno (`secondsLeft`) en `game:state`.
  - Si un jugador en `rejoining` recibe `game:state` con `phase === 'drawing'` y `drawerId === currentPlayerId`, sale de `rejoining` directamente hacia `DrawerCanvasScreen` sin emitir `turn:sync_request`.
  - Si fue un microcorte en la misma instancia y mismo turno (`event.turnIndex === current.turnIndex`), `GameFlow` conserva los trazos locales (`drawerStrokesRef`) y los pasa a `DrawerCanvasScreen` mediante `initialStrokes` para que el dibujante recupere el dibujo que llevaba hecho.
  - Si hubo una recarga completa (sin trazos locales en memoria) y el anfitrión aún mantenía su turno abierto, el dibujante retoma `DrawerCanvasScreen` con el lienzo vacío y el reloj sincronizado con `event.secondsLeft` del anfitrión.
  - Al retomar `drawing`, el dibujante emite de inmediato un `turn:sync` para mantener sincronizado al resto de clientes.
- **Estado de fallo con reintento y salida en `RejoiningScreen`:**
  - Si se agotan los intentos automáticos de `game:state_request` sin recibir `game:state` (`STATE_REQUEST_MAX_ATTEMPTS * STATE_REQUEST_RETRY_MS`, 6 s), `RejoiningScreen` pasa a estado de fallo.
  - Como red de seguridad adicional, si `game:state` sí llegó pero el cliente permanece atrapado en `rejoining` esperando `turn:sync` o `turn:next` durante `REJOIN_STUCK_FALLBACK_MS` (10 s), también se activa el estado de fallo.
  - En el estado de fallo, `RejoiningScreen` reemplaza los puntos de carga por un aviso claro y dos botones:
    - **«Reintentar»** (botón principal `bg-sun`): verifica/reactiva la conexión del canal (`retryConnection` en `useRoom`) y lanza una nueva tanda de intentos de sincronización volviendo al estado de carga.
    - **«Salir de la sala»** (botón secundario `bg-paper`): ejecuta la salida limpia de la sala (`onLeaveRoom`), borrando la sesión guardada y volviendo a `HomeScreen`.
- **Aviso visible de conexión perdida (`ConnectionBanner`):**
  - `useRoom` expone `isConnectionLost` (verdadero mientras el jugador está en una sala y el navegador está `offline` o el canal reportó `CHANNEL_ERROR`, `TIMED_OUT` o `CLOSED`, hasta volver a estar online y en `SUBSCRIBED` / `joined`).
  - Mientras `room.isConnected && room.isConnectionLost`, `App.tsx` muestra una píldora fija superior discreta y **no bloqueante** (`pointer-events-none`) con el texto `Sin conexión · Reconectando…`.
  - Cubre tanto `LobbyScreen` como todas las pantallas de `GameFlow`, por encima de hojas/modales de juego (`z-55`) y por debajo de `ExitConfirmDialog` (`z-60`, SPEC 15).
  - Desaparece automáticamente en cuanto la conexión se restablece.
  - No deshabilita el lienzo, los botones ni el campo de respuestas.
- **Soporte en modo vista previa (`?preview=...`):**
  - Añadir `&red=1` en `PreviewRouter` (`src/App.tsx`) para previsualizar `ConnectionBanner` sobre cualquier pantalla de vista previa (`?preview=1`…`8`).
  - Añadir `?preview=8` para previsualizar `RejoiningScreen` en estado de carga y `?preview=8&estado=error` para su estado de fallo con «Reintentar» y «Salir de la sala» interactivos en vista previa.
- Actualizar `CLAUDE.md` documentando el aviso de conexión, la recuperación del dibujante, el estado de fallo en `RejoiningScreen` y las nuevas banderas de vista previa.

**Fuera de alcance (para futuras specs):**

- Rondas configurables en el lobby.
- Menú de sala durante la partida (ver/compartir código o botón de salida en las demás pantallas de juego).
- Avisos al resto del grupo en el chat o en pantalla cuando un jugador pierde o recupera la conexión.
- Persistir trazos del dibujante en `sessionStorage` para recuperarlos tras una recarga completa de página.
- Encolar o reenviar automáticamente intentos de chat o trazos hechos mientras no había red.
- Cambiar la mecánica de turnos, `drawer_left` o las reglas de reconexión de SPEC 05 / SPEC 14.

## Modelo de datos

```ts
// src/lib/constants.ts (constantes promovidas / nuevas)
/** Cadencia e intentos automáticos de `game:state_request` al entrar o volver a una partida. */
export const STATE_REQUEST_RETRY_MS = 2000;
export const STATE_REQUEST_MAX_ATTEMPTS = 3;
/** Margen máximo esperando `turn:sync` o `turn:next` tras recibir `game:state` antes de ofrecer reintento. */
export const REJOIN_STUCK_FALLBACK_MS = 10000;
```

```ts
// src/types/room.ts

// En GameBroadcastEvent → `game:state` (se añade `secondsLeft` opcional para compatibilidad):
| {
    type: 'game:state';
    targetId: string;
    turnIndex: number;
    round: number;
    drawerId: string;
    phase: GameStatePhase;
    secretWord: string;
    /** Segundos restantes del reloj de dibujo en el anfitrión (presente en `drawing`). */
    secondsLeft?: number;
    scores: ScoreBoard;
    drawCounts: DrawCounts;
    fastestGuess: { playerName: string; seconds: number } | null;
    fastestDrawing: { drawerName: string; word: string; seconds: number } | null;
  }

// En RoomState:
export interface RoomState {
  // ...campos existentes
  /** True mientras estamos conectados a una sala pero sin red o con el canal caído/reconectando. */
  isConnectionLost: boolean;
}
```

```ts
// src/hooks/useRoom.ts (en UseRoomReturn)
export interface UseRoomReturn extends RoomState {
  // ...propiedades y métodos existentes
  /** Reintenta restaurar presencia o canal desde RejoiningScreen cuando falla la sincronización. */
  retryConnection: () => Promise<void>;
}
```

```ts
// src/components/ConnectionBanner.tsx (nuevo)
interface ConnectionBannerProps {
  visible: boolean;
}
```

```ts
// src/components/RejoiningScreen.tsx (props ampliadas)
interface RejoiningScreenProps {
  round: number;
  totalRounds: number;
  mode?: RejoinMode;
  failed?: boolean;
  onRetry?: () => void;
  onLeaveRoom?: () => void | Promise<void>;
}
```

```ts
// src/components/DrawerCanvasScreen.tsx (prop nueva)
interface DrawerCanvasScreenProps {
  // ...props existentes
  /** Trazos locales preservados si el dibujante retomó el turno tras un microcorte. */
  initialStrokes?: DrawStroke[];
}
```

Convenciones:

- No se añaden eventos nuevos a `RoomBroadcastEvent` ni a `GameBroadcastEvent`; solo el campo opcional `secondsLeft` en `game:state`.
- `isConnectionLost` combina dos señales locales en `useRoom`: estado de red del navegador (`offline` / `online` vía `navigator.onLine`) y estado del canal (`CHANNEL_ERROR` / `TIMED_OUT` / `CLOSED` frente a `SUBSCRIBED` / `joined`). Solo es relevante mientras `isConnected` es `true`.
- `ConnectionBanner` usa los tokens del sistema de diseño (`bg-tomato-soft`, `text-tomato-ink`, `border-ink`, `shadow-[3px_4px_0_var(--color-ink)]`, sin hex fijos), `role="status"`, `aria-live="polite"`, `pointer-events-none` y `z-55` (debajo de `ExitConfirmDialog` en `z-60`).
- Para evitar leer `refs` durante el render en React 19, `GameFlow` copia `drawerStrokesRef.current` a un estado `restoredDrawerStrokes` únicamente al retomar un turno propio de dibujo y lo vacía al empezar un turno nuevo (`turn:word_selected` / `turn:next`).
- Los nombres `isConnectionLost`, `retryConnection`, `ConnectionBanner`, `STATE_REQUEST_RETRY_MS`, `STATE_REQUEST_MAX_ATTEMPTS`, `REJOIN_STUCK_FALLBACK_MS`, `initialStrokes`, `&red=1`, `?preview=8` y `&estado=error` son una propuesta de esta spec: revisar al aprobar.

## Plan de implementación

1. **Constantes y tipos compartidos.**
   - Mover `STATE_REQUEST_RETRY_MS` y `STATE_REQUEST_MAX_ATTEMPTS` a `src/lib/constants.ts` y añadir `REJOIN_STUCK_FALLBACK_MS = 10000`.
   - Añadir `secondsLeft?: number` a `game:state` y `isConnectionLost: boolean` a `RoomState` en `src/types/room.ts`.
   - Verificación: `pnpm build` pasa sin errores (inicializando `isConnectionLost: false` en `useRoom.ts`).
2. **Detección de conexión perdida y `retryConnection` en `src/hooks/useRoom.ts`.**
   - Llevar refs internas `channelErrorRef` y `isOfflineRef` (inicializada con `typeof navigator !== 'undefined' && navigator.onLine === false`) más un helper `syncConnectionLost()` que actualice `isConnectionLost` solo cuando haya canal activo.
   - En `handleLaterStatus`: marcar `channelErrorRef = true` en `CHANNEL_ERROR`, `TIMED_OUT` y `CLOSED`; limpiar `channelErrorRef = false` en `SUBSCRIBED`.
   - Escuchar `window` `'offline'` (marcar `isOfflineRef = true`) y `'online'` (marcar `isOfflineRef = false` y ejecutar la comprobación existente de canal/presencia). Limpiar ambos flags en `cleanupChannel`, `createRoom`, `joinRoom` y `rejoinRoom`.
   - Implementar `retryConnection`: si el canal está `closed` o nulo, ejecutar `rejoinRoom()`; si está `joined` y falta nuestra presencia, ejecutar `retrackSelf(channel)`; en cualquier otro caso, dejar que `GameFlow` relance `game:state_request`.
   - Verificación: `pnpm build` pasa.
3. **Recuperación del dibujante en `DrawerCanvasScreen.tsx` y `GameFlow.tsx`.**
   - En `DrawerCanvasScreen.tsx`, añadir la prop `initialStrokes?: DrawStroke[]` e inicializar `strokes` con `initialStrokes ?? []`.
   - En `GameFlow.tsx`:
     - Incluir `secondsLeft: current.drawingSecondsLeft` al responder `game:state_request`.
     - Al recibir `game:state` en `phase === 'rejoining'` con `event.phase === 'drawing'` y `event.drawerId === currentPlayerId`: conservar `drawerStrokesRef.current` cuando `event.turnIndex === current.turnIndex` (y copiarlos a `restoredDrawerStrokes`), sincronizar `drawingSecondsLeft` desde `event.secondsLeft` (acotado entre `0` y `turnDuration`), pasar directamente a `phase = 'drawing'` sin llamar a `requestSync` y emitir `sendSync()` de inmediato.
     - Limpiar `restoredDrawerStrokes` en `turn:word_selected`, `turn:next` y cuando `event.turnIndex !== current.turnIndex`.
   - Verificación: `pnpm build` pasa; al simular un microcorte del dibujante durante `drawing`, vuelve a `DrawerCanvasScreen` con sus trazos y sigue emitiendo al grupo.
4. **Estado de fallo con reintento y salida en `RejoiningScreen.tsx` y `GameFlow.tsx`.**
   - Ampliar `RejoiningScreen.tsx` con `failed`, `onRetry` y `onLeaveRoom`: cuando `failed` es `true`, mostrar el título `No pudimos sincronizar la partida`, una frase explicativa breve y los botones `Reintentar` (`bg-sun`) y `Salir de la sala` (`bg-paper`, protegido contra doble toque).
   - En `GameFlow.tsx`, añadir `rejoinTimedOut`, los temporizadores de fallo (6 s si no llega `game:state`, 10 s de respaldo si sigue en `rejoining` tras recibir `game:state`), y el handler de reintento que llama a `onRetryRejoin`, resetea `rejoinTimedOut` e incrementa `stateRequestNonce`. Conectar `onLeaveRoom` a `RejoiningScreen`.
   - Verificación: `pnpm build` pasa.
5. **Componente `ConnectionBanner.tsx`, integración en `App.tsx`, vista previa y documentación.**
   - Crear `src/components/ConnectionBanner.tsx` (píldora superior fija `z-55`, `pointer-events-none`, tokens `tomato-soft`/`tomato-ink`/`ink`, texto `Sin conexión · Reconectando…`, respeto de `prefers-reduced-motion`).
   - En `src/App.tsx`: renderizar `<ConnectionBanner visible={room.isConnected && room.isConnectionLost} />`, pasar `onRetryRejoin={room.retryConnection}` a `GameFlow`.
   - En `PreviewRouter`: soportar `&red=1` en cualquier vista previa y añadir `?preview=8` (con `&estado=error` opcional) para previsualizar `RejoiningScreen` en carga y en fallo.
   - Actualizar `CLAUDE.md` con el comportamiento nuevo y las banderas de vista previa.
   - Verificación: `pnpm build` pasa y se inspeccionan `?preview=2&red=1`, `?preview=4&red=1`, `?preview=5&red=1`, `?preview=8` y `?preview=8&estado=error`.

## Criterios de aceptación

- [ ] `pnpm build` termina sin errores.
- [ ] Si el dibujante sufre un microcorte de socket durante `drawing` mientras el anfitrión mantiene el turno abierto, vuelve automáticamente a `DrawerCanvasScreen` sin quedarse bloqueado en `RejoiningScreen`.
- [ ] Al volver tras ese microcorte (sin recargar la página), el dibujante conserva en el lienzo los trazos que ya había dibujado, puede deshacerlos o seguir dibujando y los demás ven sus trazos y reloj sincronizados.
- [ ] Si el dibujante recarga la página y logra volver antes de que el anfitrión cierre el turno por `drawer_left`, entra a `DrawerCanvasScreen` con el lienzo limpio y el reloj sincronizado con el `secondsLeft` del anfitrión.
- [ ] Un adivinador que se reconecta o entra tarde durante `drawing` sigue recibiendo el lienzo completo vía `turn:sync_request` igual que en SPEC 05 y SPEC 14.
- [ ] Si un cliente en `RejoiningScreen` no recibe `game:state` tras los 3 intentos automáticos (~6 s), la tarjeta cambia al estado de fallo mostrando los botones `Reintentar` y `Salir de la sala`.
- [ ] Si un cliente recibe `game:state` pero permanece atrapado en `RejoiningScreen` más de 10 s sin recibir `turn:sync` ni `turn:next`, la tarjeta muestra igualmente `Reintentar` y `Salir de la sala`.
- [ ] Pulsar `Reintentar` en `RejoiningScreen` vuelve al estado de carga, intenta restablecer conexión/presencia y vuelve a solicitar `game:state`; si el anfitrión responde, el jugador entra a la partida con normalidad.
- [ ] Pulsar `Salir de la sala` en `RejoiningScreen` limpia la sesión guardada, quita `?room=CODE` de la URL y devuelve al jugador a `HomeScreen`.
- [ ] En `LobbyScreen` y en cualquier pantalla de `GameFlow`, al desconectar la red del navegador (`offline`) o fallar el canal (`CHANNEL_ERROR` / `TIMED_OUT`), aparece en la parte superior la píldora `Sin conexión · Reconectando…`.
- [ ] Mientras el aviso de conexión está visible, los botones, el lienzo y el teclado siguen siendo accesibles (el aviso no captura toques) y `ExitConfirmDialog` sigue mostrándose por encima si el jugador pulsa «Atrás».
- [ ] Al recuperar la red y el estado `SUBSCRIBED` del canal, el aviso desaparece automáticamente sin intervención del usuario.
- [ ] En `HomeScreen` (sin estar dentro de una sala) no aparece el aviso superior de reconexión.
- [ ] `?preview=8` muestra `RejoiningScreen` cargando, `?preview=8&estado=error` muestra el estado de fallo con `Reintentar` y `Salir de la sala`, y añadir `&red=1` a cualquier vista previa muestra `ConnectionBanner` sin errores en consola.

## Decisiones

- **Sí:** que el dibujante retome `DrawerCanvasScreen` conservando sus trazos locales en memoria tras un microcorte (y sincronizando el reloj con el anfitrión si recargó). Elegido por el usuario: evita perder un dibujo en progreso por un parpadeo de red móvil.
- **No:** cerrar el turno automáticamente al volver el dibujante o borrar siempre sus trazos locales. Descartado por el usuario.
- **Sí:** añadir `secondsLeft` opcional a `game:state` del anfitrión. Permite al dibujante (y como respaldo a cualquier jugador) conocer el reloj restante sin depender de `turn:sync_request`.
- **Sí:** mostrar en `RejoiningScreen` los dos botones (`Reintentar` en `sun` y `Salir de la sala` en `paper`) solo cuando se agotan los intentos automáticos. Elegido por el usuario: mantiene limpia la pantalla de carga normal de 1–2 s y da salida clara ante un fallo real.
- **No:** mostrar «Salir de la sala» desde el segundo 0 ni expulsar automáticamente a `HomeScreen` sin opción de reintento. Descartado por el usuario.
- **Sí:** añadir un margen de respaldo de 10 s si llegó `game:state` pero nunca llega `turn:sync` o `turn:next`. Cubre el caso borde en que el dibujante o anfitrión se cae justo tras enviar `game:state`, sin interferir con una espera normal de `reveal` + `turn-end` (6,5 s).
- **Sí:** aviso superior fijo discreto y no bloqueante (`pointer-events-none`) en `z-55`, disparado por `offline` y errores/timeouts del canal. Elegido por el usuario: informa al instante sin interrumpir el dibujo ni bloquear controles, y queda por debajo de `ExitConfirmDialog` (`z-60`).
- **No:** deshabilitar controles ni mostrar modal bloqueante al perder red. Descartado por el usuario: sería intrusivo ante cortes breves de 1–2 s.
- **Sí:** añadir `&red=1`, `?preview=8` y `&estado=error` en `PreviewRouter`. Elegido por el usuario: permite verificar visualmente todos los estados nuevos sin configurar Supabase.

## Riesgos

| Riesgo | Mitigación |
| --- | --- |
| El navegador dispara `online` antes de que `supabase-js` termine de reconectar el WebSocket | `isConnectionLost` combina `isOfflineRef || channelErrorRef`; solo se limpia cuando el navegador está online y el canal vuelve a `SUBSCRIBED` (o ya estaba `joined`). |
| Un corte breve del dibujante hace que el anfitrión cierre el turno por `drawer_left` antes de que vuelva | El anfitrión responderá `game:state` con `phase: 'turn-end'` o con un `turnIndex` nuevo y otro dibujante; la rama especial solo se activa si `event.phase === 'drawing' && event.drawerId === currentPlayerId`. |
| Un cliente con versión anterior aún desplegada responde `game:state` sin `secondsLeft` | `secondsLeft` es opcional; si falta, el dibujante conserva su `drawingSecondsLeft` en microcorte o usa `turnDuration` como respaldo. |
| En `GuesserScreen` la píldora superior de conexión coincide visualmente con la cabecera del reloj/dibujante | Al ser una píldora compacta centrada con `pointer-events-none` y solo visible durante desconexiones reales, no bloquea interacciones y desaparece sola al reconectar. |
| Al pulsar `Reintentar` en `RejoiningScreen` mientras el canal ya se cerró por completo, `rejoinRoom` falla con `CONNECTION_ERROR` | `rejoinRoom` ya maneja ese caso llevando a `HomeScreen` con el error claro y conservando `sessionStorage` para poder volver al recuperar red. |

## Qué **no** entra en esta spec

- Rondas configurables en el lobby.
- Menú de sala durante la partida (ver/compartir código o botón de salida en las pantallas activas de juego).
- Avisos al resto del grupo cuando un jugador se desconecta o vuelve.
- Guardar trazos en `sessionStorage` para sobrevivir recargas completas de página.
- Cola offline de intentos de chat o de trazos enviados sin conexión.

Cada uno de esos puntos, si entra en el proyecto, tendrá su propia spec.
