# SPEC 05 — Volver a una partida en curso

> **Estado:** Implementado
> **Depende de:** SPEC 01, SPEC 04
> **Fecha:** 2026-12-20
> **Objetivo:** Que un jugador que pierde la conexión o recarga la página durante una partida vuelva a ella automáticamente, con su mismo id, sus puntos y sus turnos de dibujo pendientes.

## Por qué existe esta spec

En una fiesta los móviles se bloquean, cambian de app o pierden la red. Hoy, cuando eso pasa, Presence saca al jugador de la sala. Al volver, `joinRoom` ve `roomStatus: 'playing'` y lo rechaza con `GAME_ALREADY_STARTED`. Tampoco hay forma de recuperar el id: `playerIdRef` se genera de nuevo en cada carga.

El resultado es que un bloqueo de pantalla de unos segundos echa a alguien de la partida para siempre.

## Alcance

**Dentro:**

- **Sesión guardada.** Al entrar en una sala (crear o unirse), se guarda en `sessionStorage` la clave `pintalo:session:v1` con el código, el id y el nickname. Se borra al pulsar "Salir de la sala". `useRoom` toma el id guardado si existe, en lugar de generar uno nuevo.
- **Vuelta automática al recargar.** Si la URL tiene `?room=CODE` y la sesión guardada es de ese mismo código, la app intenta volver sola al cargar, sin pulsar nada. Mientras tanto, `HomeScreen` muestra el estado de carga actual (`isJoining`) con el texto "Volviendo a la partida…".
- **Vuelta automática tras una caída del socket.** Al volver la pestaña a primer plano (`visibilitychange`) o recuperar la red (`online`), `useRoom` comprueba si su id sigue en Presence. Si no está, vuelve a hacer `track` con un `joinedAt` nuevo. Si el canal se cerró o falló, rehace la suscripción con el mismo id.
- **Validación del anfitrión.** Quien vuelve a una sala en `playing` envía `room:rejoin_request` con su id. El anfitrión lo acepta solo si ese id está en el `turnOrder` de la partida actual. Si lo acepta, responde con `room:rejoin_accept`, que trae `gameStartConfig` y `turnDuration`. Si no, responde `room:rejoin_reject` y el cliente muestra `GAME_ALREADY_STARTED` como hoy.
- **Estado de la partida.** Al montarse `GameFlow` en modo "volviendo", el cliente envía `game:state_request`. El anfitrión responde con `game:state` dirigido a él: turno, ronda, dibujante, fase, palabra, marcador y premios. El cliente adopta ese estado:
  - `choosing`: muestra `WaitingForWordScreen` del turno actual.
  - `drawing`: pide un `turn:sync_request` forzado y la sincronización existente le trae el lienzo y el reloj.
  - `reveal` o `turn-end`: muestra una pantalla de espera "Volviendo a la partida…" hasta el siguiente `turn:next`.
  - `results`: muestra `ResultsScreen` con el marcador recibido.
- **Rol de anfitrión.** Quien vuelve recibe un `joinedAt` nuevo, así que nunca recupera el rol de anfitrión al volver.
- **Turnos de dibujo.** Quien vuelve conserva los turnos que le quedan en el `turnOrder`. Los que pasaron mientras no estaba se saltaron, como hoy.
- **Errores.** Nuevo código `REJOIN_FAILED` cuando el anfitrión no responde en `REJOIN_TIMEOUT_MS`. Mensaje: "No se pudo volver a la partida. Puede que ya haya terminado." En ese caso se borra la sesión guardada.
- **Ayuda.** En `HowToPlaySheet.tsx`, la frase sobre no poder entrar a una partida empezada añade: "salvo que ya estuvieras jugando en ella".
- Actualizar `CLAUDE.md` (sección de la arquitectura de salas) con el flujo de vuelta.

**Fuera de alcance (para futuras specs):**

- Entrar como jugador nuevo a una partida empezada.
- Modo espectador.
- Recuperar la sesión tras cerrar la pestaña (por eso es `sessionStorage`).
- Devolver al jugador el turno de dibujo que se perdió.
- Recuperar el aviso del chat o el resumen del turno que se perdió.
- Mostrar a los demás un aviso de "X se desconectó / volvió".

## Modelo de datos

```ts
// src/lib/session.ts (nuevo)
export interface StoredSession {
  code: string;
  playerId: string;
  nickname: string;
}
// Clave en sessionStorage: 'pintalo:session:v1'
export function loadSession(): StoredSession | null;
export function saveSession(session: StoredSession): void;
export function clearSession(): void;
```

```ts
// src/lib/constants.ts
export const SESSION_STORAGE_KEY = 'pintalo:session:v1';
export const REJOIN_TIMEOUT_MS = 4000;
```

```ts
// src/types/room.ts

export type RoomErrorCode = /* actuales */ | 'REJOIN_FAILED';

// En RoomBroadcastEvent:
| { type: 'room:rejoin_request'; playerId: string }
| {
    type: 'room:rejoin_accept';
    targetId: string;
    turnDuration: TurnDuration;
    gameStartConfig: GameStartConfig;
  }
| { type: 'room:rejoin_reject'; targetId: string }

// En GameBroadcastEvent:
| { type: 'game:state_request'; requesterId: string }
| {
    type: 'game:state';
    targetId: string;
    turnIndex: number;
    round: number;
    drawerId: string;
    phase: 'choosing' | 'drawing' | 'reveal' | 'turn-end' | 'results';
    secretWord: string;
    scores: ScoreBoard;
    fastestGuess: { playerName: string; seconds: number } | null;
    fastestDrawing: { drawerName: string; word: string; seconds: number } | null;
  }
```

```ts
// src/hooks/useRoom.ts
// Nuevo: en RoomState
isRejoining: boolean; // GameFlow arranca en modo "volviendo" y pide game:state

// Nuevo método
rejoinRoom: () => Promise<boolean>; // usa la sesión guardada
```

Convenciones:

- `room:rejoin_*` viajan por el evento `room_event`. `game:state*` viajan por `game_event`.
- Solo el anfitrión responde a `room:rejoin_request` y a `game:state_request`.
- Las respuestas llevan `targetId`. Los demás clientes las ignoran.
- Quien vuelve escucha el canal **antes** de hacer `track`. Solo hace `track` (con `roomStatus: 'playing'`) tras recibir `room:rejoin_accept`.

## Plan de implementación

1. **Investigación del socket.** Comprobar en el navegador, con `supabase-js` 2.49, qué pasa con el canal y con Presence al bloquear el móvil 30 s y al cortar la red: si el canal vuelve solo, y si el `track` se reenvía. Anotar el resultado en el PR. Verificación: los pasos 6 y 7 se ajustan a lo observado.
2. **Sesión guardada.** Crear `src/lib/session.ts` y la constante `SESSION_STORAGE_KEY`. `useRoom` inicializa `playerIdRef` con la sesión guardada si existe. `createRoom` y `joinRoom` guardan la sesión al conectarse; `leaveRoom` la borra. Verificación: tras recargar en el lobby, el id es el mismo (visible en Presence).
3. **Protocolo de vuelta en `useRoom`.** Añadir los tipos `room:rejoin_*` y `REJOIN_FAILED`. Implementar `rejoinRoom`: suscribirse sin `track`, enviar `room:rejoin_request` y esperar respuesta hasta `REJOIN_TIMEOUT_MS`. Con `accept`: hacer `track` con `joinedAt: Date.now()` y `roomStatus: 'playing'`, y pasar a `status: 'playing'` con el `gameStartConfig` recibido y `isRejoining: true`. Con `reject`: `GAME_ALREADY_STARTED`. Sin respuesta: `REJOIN_FAILED`. El anfitrión responde a `room:rejoin_request` según el `turnOrder` de su `gameStartConfig`. Si la sala está en `lobby`, `rejoinRoom` se comporta como `joinRoom`. Verificación: `pnpm build` pasa.
4. **Vuelta al cargar.** En `App.tsx`, si `?room=CODE` coincide con la sesión guardada, llamar a `rejoinRoom` una sola vez al montar. `HomeScreen` muestra "Volviendo a la partida…" mientras `isJoining` sea `true` y haya sesión guardada. Añadir el mensaje de `REJOIN_FAILED` a `ERROR_MESSAGES`. Verificación: recargar en el lobby vuelve al lobby sin escribir nada.
5. **Estado de la partida en `GameFlow`.** Añadir los tipos `game:state*`. Con `isRejoining`, `GameFlow` arranca en una fase de espera, envía `game:state_request` y adopta el `game:state` recibido según la fase, como se describe en el alcance. El anfitrión responde con su estado actual. Reintentar la petición cada 2 s hasta recibir respuesta, con un máximo de 3 intentos. Verificación: recargar a mitad de un turno vuelve a la partida con el marcador correcto.
6. **Caída del socket sin recarga.** En `useRoom`, escuchar `visibilitychange` y `online`. Si el id propio no está en Presence, volver a hacer `track` con `joinedAt` nuevo y marcar `isRejoining` para que `GameFlow` pida `game:state`. Si el canal está cerrado o con error, llamar a `rejoinRoom`. Ajustar según lo visto en el paso 1. Verificación: bloquear el móvil 30 s durante una partida y desbloquearlo devuelve al jugador a la partida.
7. **Ayuda y documentación.** Actualizar la frase de `HowToPlaySheet.tsx` y la sección de arquitectura de `CLAUDE.md`.

## Criterios de aceptación

- [ ] `pnpm build` termina sin errores.
- [ ] Recargar la página en el lobby devuelve al jugador al mismo lobby con el mismo id, sin escribir nada.
- [ ] Recargar la página a mitad de un turno de dibujo devuelve al jugador a ese turno en menos de 6 s, con el lienzo, el reloj y el marcador correctos.
- [ ] Recargar durante el resumen de un turno muestra "Volviendo a la partida…" y luego el siguiente turno con normalidad.
- [ ] Recargar en el podio final muestra `ResultsScreen` con los mismos puntos que el resto.
- [ ] Un jugador que vuelve sigue dibujando en sus turnos posteriores.
- [ ] Si el anfitrión recarga, otro jugador pasa a ser anfitrión y el que recargó vuelve como jugador normal, no como anfitrión.
- [ ] Un jugador que no estaba en la partida y entra con el código sigue recibiendo `GAME_ALREADY_STARTED`.
- [ ] Tras pulsar "Salir de la sala" y volver a abrir el enlace, no se intenta volver a la partida.
- [ ] Si el anfitrión no responde en 4 s, se muestra "No se pudo volver a la partida. Puede que ya haya terminado." y la sesión guardada se borra.
- [ ] Bloquear el móvil 30 s durante una partida y desbloquearlo devuelve al jugador a la partida sin recargar.
- [ ] Dos pestañas del mismo navegador siguen siendo dos jugadores distintos.

## Decisiones

- **Sí:** vuelta automática, sin botón. Elegido por el usuario: menos fricción en el momento en que más se necesita.
- **No:** volver como espectador. El jugador conserva sus puntos y sus turnos.
- **Sí:** `sessionStorage`. Sobrevive a una recarga y es independiente por pestaña, así que probar con varias pestañas sigue funcionando.
- **No:** `localStorage`. Todas las pestañas compartirían el mismo id y se romperían las pruebas con varias pestañas.
- **Sí:** el anfitrión valida contra el `turnOrder`. Evita que alguien ajeno entre a mitad de partida con un id inventado o ajeno a la partida.
- **Sí:** `joinedAt` nuevo al volver. Así el rol de anfitrión no salta de un jugador a otro cada vez que alguien recarga.
- **Sí:** separar la vuelta en dos niveles: `room:rejoin_*` en `useRoom` (sala) y `game:state*` en `GameFlow` (partida). Mantiene la separación de capas actual: `useRoom` no conoce el estado del juego.
- **Sí:** en `drawing` se reutiliza `turn:sync_request`. La sincronización de trazos ya resuelve lienzo y reloj.
- **Sí:** en `reveal` y `turn-end` se espera al siguiente `turn:next`. Reconstruir el resumen exigiría enviar mucho más estado por pocos segundos de pantalla.
- **Sí:** los turnos perdidos no se recuperan. Mantiene intacto el calendario de turnos.
- **Sí:** los nombres `session.ts`, `rejoinRoom`, `isRejoining`, `REJOIN_TIMEOUT_MS` (4 s) y los nombres de los eventos son una propuesta de esta spec: revisar al aprobar.

## Riesgos

| Riesgo | Mitigación |
| --- | --- |
| No se sabe si `supabase-js` reenvía el `track` al reconectar el socket | El paso 1 lo investiga antes de implementar la parte del socket. |
| El anfitrión es quien se desconecta y aún no hay nuevo anfitrión cuando llega `room:rejoin_request` | Presence elige otro anfitrión al detectar la salida. Si nadie responde en 4 s, el cliente muestra `REJOIN_FAILED` y puede reintentar abriendo el enlace. |
| Quien vuelve era el dibujante del turno actual | El anfitrión ya cerró ese turno con `drawer_left` al detectar la salida. Quien vuelve llega a un turno ajeno. |
| El jugador vuelve tras el `game:finish` y el anfitrión ya regresó al lobby | La sala está en `lobby` y `rejoinRoom` se comporta como `joinRoom`. |
| "Duplicar pestaña" copia el `sessionStorage`, y la copia vuelve con el mismo id que la original | Al cargar, `rejoinRoom` comprueba si su id ya está presente en Presence. Si lo está, genera un id nuevo, borra la sesión guardada y entra como un jugador más con `joinRoom`, que la rechazará si la partida ya empezó. |
| Un `game:state` llega mientras el cliente ya adoptó un `turn:sync` más reciente | El cliente ignora un `game:state` cuyo `turnIndex` sea menor que el suyo. |

## Qué **no** entra en esta spec

- Entrar como jugador nuevo a una partida empezada.
- Modo espectador.
- Recuperar la sesión tras cerrar la pestaña.
- Devolver el turno de dibujo perdido.
- Recuperar el aviso del chat o el resumen del turno perdido.
- Avisos de "X se desconectó / volvió".

Cada uno de esos puntos, si entra en el proyecto, tendrá su propia spec.
