# SPEC 14 — Entrar a una partida ya empezada con el código

> **Estado:** Implementado
> **Depende de:** SPEC 01, SPEC 04, SPEC 05
> **Fecha:** 2026-12-25
> **Objetivo:** Permitir que cualquier jugador entre con el código a una partida ya empezada (hasta el límite de 12 conectados), recibiendo los mismos dibujos pendientes que la mayoría del grupo.

## Por qué existe esta spec

Hoy, SPEC 05 solo permite volver automáticamente si el navegador conserva la sesión en `sessionStorage` y se recarga `?room=CODE`. Si alguien cierra la pestaña, sale del navegador por accidente o llega tarde con el código, `joinRoom` ve `roomStatus: 'playing'` y lo rechaza con `GAME_ALREADY_STARTED`.

En una partida presencial esto deja fuera a quien salió sin querer o llegó unos minutos después. Permitir la entrada con el código —y sincronizar sus dibujos pendientes con la mayoría del grupo— hace que pueda sumarse sin reiniciar la sala ni alargar la partida.

## Alcance

**Dentro:**

- **Entrada libre con el código durante `playing`.** Cualquier jugador que introduzca el código de 4 letras (o abra el enlace `?room=CODE`) puede entrar a una partida en curso mientras haya menos de `MAX_PLAYERS` (12) jugadores conectados.
- **Puntos e identidad.**
  - Un jugador nuevo (o quien cerró la pestaña o pulsó "Salir de la sala") entra con un `playerId` nuevo y `0` puntos.
  - Al pulsar "Salir de la sala", `leaveRoom` genera un `playerId` nuevo tras borrar la sesión, para que volver a entrar en esa misma pestaña cuente como entrada nueva.
  - Si un jugador conserva su sesión guardada en `sessionStorage` para ese mismo código (misma pestaña, sin haber pulsado "Salir de la sala") e introduce el código manualmente en `HomeScreen`, mantiene su `playerId`, sus puntos y sus dibujos pendientes (como en SPEC 05).
- **Cálculo de dibujos completados para quien entra nuevo.**
  - El anfitrión asigna al recién llegado un valor inicial en `drawCounts` igual a la **moda** (valor más frecuente) de los dibujos ya completados por los jugadores actualmente conectados que ya están registrados en `drawCounts` (excluyendo al recién llegado y a jugadores desconectados).
  - Ejemplo: si los conectados tienen `[2, 2, 1]` dibujos completados, la mayoría dibujó `2` veces, así que quien entra arranca con `drawCounts = 2` y dibujará `1` sola vez como el resto.
  - **Empate:** si dos o más valores tienen la misma frecuencia máxima (por ejemplo `[1, 1, 2, 2]`), se toma el **mayor** (`2`) para no alargar la partida.
  - **Final de partida:** si la mayoría ya completó sus `3` dibujos (por ejemplo `[3, 3, 2]`), se respeta la mayoría (`3`). Quien entra adivina lo que queda de la partida sin añadir un turno extra y juega completo en la revancha.
  - Si no hubiera ningún jugador conectado con conteo registrado, el valor inicial es `0`.
- **Sincronización con todos los clientes.** Al inicializar a un recién llegado en `drawCounts` y `scores`, el anfitrión lo incluye en `game:state`. El resto de clientes también adopta las entradas nuevas de `drawCounts` y `scores` que lleguen en `game:state`, de modo que `WaitingForWordScreen`, la vista del siguiente dibujante y un eventual relevo de anfitrión mantengan el mismo conteo.
- **Comportamiento por fase al entrar** (misma lógica que SPEC 05):
  - `choosing`: muestra `WaitingForWordScreen` del turno actual.
  - `drawing`: pide `turn:sync_request`, recibe el lienzo y el reloj, y entra directo a `GuesserScreen` pudiendo adivinar en ese mismo turno.
  - `reveal` o `turn-end`: espera en `RejoiningScreen` hasta el siguiente `turn:next`.
  - `results`: entra directo al podio (`ResultsScreen`), apareciendo al final con `0` puntos para confirmar que ya está en la sala para la revancha o el regreso al lobby.
- **Sin avisos al resto del grupo.** Quien entra aparece en la lista de jugadores y participa sin mostrar notificaciones ni mensajes en el chat.
- **Textos de carga y ayuda.**
  - `RejoiningScreen` muestra `"Entrando a la partida…"` cuando se entra manualmente como jugador nuevo, y mantiene `"Volviendo a la partida…"` en reconexión automática o al volver con sesión guardada.
  - En `HomeScreen`, el banner `"Volviendo a la partida…"` solo aparece durante la reconexión automática (`rejoinRoom`), no al entrar manualmente con el botón.
  - El mensaje de error `REJOIN_FAILED` pasa a `"No se pudo entrar a la partida. Puede que ya haya terminado."` para cubrir ambos casos.
  - Actualizar el texto de `HowToPlaySheet.tsx` ("Si te unes (invitado)") para explicar que sí se puede entrar a una partida ya empezada y que solo se bloquea cuando la sala está llena (12 jugadores).
- Actualizar `CLAUDE.md` con las nuevas reglas de entrada en curso y rotación de `playerId` al salir.

**Fuera de alcance (para futuras specs):**

- Confirmación antes de salir de la web o interceptar el botón "atrás" del navegador (irá en SPEC 15).
- Recuperar puntos o dibujos buscando coincidencias por nombre (`nickname`) tras cerrar la pestaña.
- Mostrar avisos en el chat o en pantalla cuando alguien entra o sale a mitad de partida.
- Modo espectador o esperar sin adivinar hasta el siguiente turno.
- Superar el límite de 12 jugadores conectados.

## Modelo de datos

```ts
// src/lib/rounds.ts (nuevo helper puro)
/**
 * Calcula los dibujos ya completados con los que arranca un jugador que entra a
 * mitad de partida: moda de los jugadores conectados ya registrados en `drawCounts`.
 * En empate elige el mayor; respeta `drawsPerPlayer` sin topar por debajo.
 */
export function computeLateJoinDrawCount(
  drawCounts: DrawCounts,
  activePlayerIds: readonly string[],
  excludePlayerId?: string,
  drawsPerPlayer?: number,
): number;
```

```ts
// src/types/room.ts

/** Origen de la sincronización al entrar a una partida en curso. */
export type RejoinMode = 'rejoin' | 'join';

// En RoomBroadcastEvent (se amplía `room:rejoin_reject` sin romper compatibilidad):
| {
    type: 'room:rejoin_reject';
    targetId: string;
    reason?: 'ROOM_FULL' | 'GAME_ALREADY_STARTED';
  }

// En RoomState:
export interface RoomState {
  // ...campos actuales
  isRejoining: boolean;
  /** Solo true mientras corre la reconexión automática al recargar (`rejoinRoom`). */
  isAutoRejoining: boolean;
  /** Distingue "Volviendo a la partida…" ('rejoin') de "Entrando a la partida…" ('join'). */
  rejoinMode: RejoinMode;
}
```

```ts
// src/components/RejoiningScreen.tsx
interface RejoiningScreenProps {
  round: number;
  totalRounds: number;
  mode?: RejoinMode;
}
```

Convenciones:

- No se añaden eventos nuevos a `GameBroadcastEvent`: se reutilizan `game:state_request` y `game:state`.
- No se añaden eventos nuevos a `RoomBroadcastEvent`: `joinRoom` reutiliza el intercambio `room:rejoin_request` / `room:rejoin_accept` / `room:rejoin_reject` cuando la sala está en `playing`.
- El límite de `MAX_PLAYERS` (12) cuenta jugadores conectados en Presence; el anfitrión lo valida al responder `room:rejoin_request` para cubrir entradas simultáneas.
- Una clave presente en `drawCounts` indica que ese `playerId` ya pertenece a la partida (sea del arranque o inicializado al entrar tarde). Así, si un recién llegado luego recarga con SPEC 05, conserva su conteo asignado y no se vuelve a recalcular.

## Plan de implementación

1. **Cálculo de dibujos iniciales.** Añadir `computeLateJoinDrawCount` en `src/lib/rounds.ts` (moda sobre conectados ya presentes en `drawCounts`, desempate por el valor mayor, límite superior `drawsPerPlayer`, `0` si no hay datos). Verificación: `pnpm build` pasa.
2. **Tipos y acceso a partidas en curso en `useRoom`.**
   - Añadir `RejoinMode`, `reason` opcional en `room:rejoin_reject`, y `isAutoRejoining` / `rejoinMode` en `RoomState` (`src/types/room.ts`).
   - En `src/hooks/useRoom.ts`:
     - En `leaveRoom`, generar un nuevo `playerIdRef.current = createId()` tras `clearSession()`.
     - En `handleRejoinRequest` (anfitrión), aceptar cualquier `playerId` mientras la sala esté en `playing` y haya menos de `MAX_PLAYERS` otros jugadores conectados; si ya está llena, responder `room:rejoin_reject` con `reason: 'ROOM_FULL'`.
     - Extraer un helper interno para la petición con reintentos (`room:rejoin_request`) y usarlo tanto desde `rejoinRoom` como desde `joinRoom` cuando `isPlaying` sea `true`.
     - En `joinRoom`, si `loadSession()?.code === code` y el `playerId` ya está en Presence, ejecutar la comprobación de pestaña duplicada (`isPlayerIdUsedByAnotherTab`) igual que `rejoinRoom`. Si el `playerId` ya estaba en `gameStartConfig.turnOrder`, marcar `rejoinMode: 'rejoin'`; en caso contrario, `rejoinMode: 'join'`.
     - Si el anfitrión rechaza con `reason: 'ROOM_FULL'`, mostrar `ROOM_FULL`; si no responde en `REJOIN_TIMEOUT_MS`, mostrar `REJOIN_FAILED`.
   - Verificación: `pnpm build` pasa.
3. **Inicialización y sincronización de recién llegados en `GameFlow`.**
   - Añadir en `GameFlow.tsx` una función `ensureLateJoinersInitialized(ids)` (solo anfitrión) que inicialice en `drawCountsRef` (vía `computeLateJoinDrawCount`) y en `scoresRef` (`0`) a cualquier jugador que aún no tenga clave en `drawCountsRef`.
   - Invocarla en el anfitrión en tres puntos: al detectar nuevos jugadores en `players`, al responder `game:state_request` (antes de emitir `game:state`) y justo antes de `selectNextTurn` al cerrar `turn-end` (evita la condición de carrera si alguien entra segundos antes de cambiar de turno).
   - Al recibir `game:state`:
     - Si `event.targetId === currentPlayerId` y aún no se había recibido `game:state` (por ejemplo, si un `turn:sync` llegó antes y ya pasó la fase a `drawing`), adoptar igual `scores`, `drawCounts`, `fastestGuess` y `fastestDrawing` sin reiniciar la fase.
     - Si `event.targetId !== currentPlayerId` y `current.phase !== 'rejoining'` con `event.turnIndex >= current.turnIndex`, incorporar al propio `drawCounts` y `scores` cualquier jugador nuevo presente en `event.drawCounts` que aún no existiera localmente.
   - Verificación: con 4 pestañas, iniciar partida con 3, completar turnos hasta `[2, 2, 1]` y unir la 4.ª pestaña por código; comprobar que entra en `drawing`/`choosing` con `2/3 dibujos` y dibuja 1 vez.
4. **Pantallas, textos y documentación.**
   - En `RejoiningScreen.tsx`, añadir la prop `mode?: RejoinMode` para mostrar `"Entrando a la partida…"` con `'join'` y `"Volviendo a la partida…"` con `'rejoin'`.
   - En `App.tsx`, pasar `isRejoining={room.isAutoRejoining}` a `HomeScreen`, pasar `rejoinMode={room.rejoinMode}` a `GameFlow` (y este a `RejoiningScreen`), y actualizar `ERROR_MESSAGES.REJOIN_FAILED`.
   - Actualizar el texto correspondiente en `HowToPlaySheet.tsx` y documentar el flujo en `CLAUDE.md`.
   - Verificación: `pnpm build` pasa y `?preview=7` muestra el texto actualizado en "Cómo se juega".

## Criterios de aceptación

- [ ] `pnpm build` termina sin errores.
- [ ] Escribir el código de una partida en `choosing` en una pestaña nueva entra en `WaitingForWordScreen` con `0` puntos.
- [ ] Escribir el código de una partida en `drawing` en una pestaña nueva muestra el lienzo sincronizado, el reloj correcto y permite enviar intentos y adivinar en ese mismo turno.
- [ ] Escribir el código durante `reveal` o `turn-end` muestra `"Entrando a la partida…"` y pasa automáticamente al siguiente turno.
- [ ] Escribir el código cuando el grupo está en el podio (`results`) entra directo a `ResultsScreen`, el recién llegado aparece con `0` puntos y queda dentro cuando el anfitrión pulsa "Jugar de nuevo" o "Volver al lobby".
- [ ] Con jugadores conectados en `[2, 2, 1]` dibujos completados, quien entra nuevo arranca en `2/3` dibujos y dibuja exactamente `1` vez antes del final.
- [ ] Con jugadores conectados en `[1, 1, 2, 2]` (empate), quien entra nuevo arranca en `2/3` dibujos y dibuja `1` vez.
- [ ] Con jugadores conectados en `[3, 3, 2]` (último turno de la partida), quien entra nuevo arranca en `3/3` dibujos, puede adivinar el último turno y la partida termina sin añadirle un turno de dibujo.
- [ ] Un jugador desconectado con `0` dibujos no altera la mayoría calculada para quien entra nuevo.
- [ ] Si un jugador que tenía sesión guardada en la misma pestaña (sin pulsar "Salir de la sala") vuelve a meter el código manualmente, conserva sus puntos y sus dibujos pendientes anteriores.
- [ ] Si un jugador pulsa "Salir de la sala" y vuelve a meter el código en la misma pestaña, entra con `0` puntos y con los dibujos de la mayoría.
- [ ] Si el anfitrión se desconecta justo después de entrar un jugador nuevo (antes del siguiente `turn:end`), el nuevo anfitrión conserva el `drawCounts` asignado al recién llegado y no lo hace dibujar 3 veces.
- [ ] Si ya hay 12 jugadores conectados en la partida, intentar entrar con el código muestra el error `ROOM_FULL`.
- [ ] Si la sala ya no tiene anfitrión o no responde en `REJOIN_TIMEOUT_MS` (4 s), se muestra `"No se pudo entrar a la partida. Puede que ya haya terminado."`.
- [ ] Al entrar manualmente no aparece el aviso superior `"Volviendo a la partida…"` en `HomeScreen`; al recargar `?room=CODE` con sesión guardada sí aparece.
- [ ] `?preview=7` muestra en "Si te unes (invitado)" que se puede entrar a una partida ya empezada con el código.

## Decisiones

- **Sí:** permitir entrar a cualquier jugador con el código hasta 12 conectados, empezando en `0` puntos (salvo sesión guardada en la misma pestaña). Elegido por el usuario: resuelve tanto a quien salió por accidente como a amigos que llegan tarde, sin complejidad de emparejar nombres.
- **No:** recuperar puntos y dibujos buscando por `nickname`. Descartado por el usuario: un cambio de letra o tilde fallaría y alguien podría tomar la identidad de otro jugador.
- **Sí:** rotar `playerId` en `leaveRoom`. Garantiza que pulsar "Salir de la sala" cierre de verdad la sesión previa y que reingresar después se trate como entrada nueva.
- **Sí:** moda de los dibujos completados de los conectados, desempatando hacia el mayor. Elegido por el usuario: replica fielmente "cuántas veces ha dibujado la mayoría" sin alargar la partida en empates.
- **No:** promedio redondeado ni desempate hacia el menor. Descartados por el usuario.
- **Sí:** respetar la mayoría incluso cuando vale `3` (sin topar en `2`). Elegido por el usuario: en el último turno el recién llegado adivina y entra completo en la revancha.
- **Sí:** entrar directo a adivinar en `drawing` y entrar directo al podio en `results` apareciendo con `0` puntos. Elegido por el usuario: reutiliza el flujo de SPEC 05 y da confirmación visual de estar en la sala.
- **No:** aviso o toast en el chat cuando entra alguien a mitad de partida. Elegido por el usuario: menos ruido durante el turno.
- **Sí:** reutilizar `room:rejoin_*` y `game:state*` en vez de crear eventos nuevos, añadiendo solo `reason` opcional a `room:rejoin_reject` y sincronizando las claves nuevas de `drawCounts` a todos los clientes. Mantiene el protocolo compacto y evita fallos en relevo de anfitrión.
- **Sí:** diferenciar `"Entrando a la partida…"` y `"Volviendo a la partida…"`, y actualizar `HowToPlaySheet`. Elegido por el usuario.
- **Sí:** los nombres `computeLateJoinDrawCount`, `RejoinMode`, `isAutoRejoining`, `rejoinMode` y `ensureLateJoinersInitialized` son una propuesta de esta spec: revisar al aprobar.

## Riesgos

| Riesgo | Mitigación |
| --- | --- |
| Un jugador entra instantes antes de que termine `turn-end` y `selectNextTurn` lo ve con `0` dibujos antes de llegar `game:state_request` | El anfitrión ejecuta `ensureLateJoinersInitialized` al detectar nuevos jugadores en `players` y también justo antes de llamar a `selectNextTurn`. |
| Un `turn:sync` periódico del dibujante llega antes que `game:state` y saca al recién llegado de `phase === 'rejoining'` | El listener de `game:state` sigue aplicando `scores`, `drawCounts` y premios si todavía no había recibido `game:state` en esa entrada. |
| El anfitrión se desconecta antes del primer `turn:end` tras la llegada del jugador nuevo | Todos los clientes incorporan al jugador nuevo a su `drawCounts` cuando pasa el `game:state` por el canal, así el nuevo anfitrión ya lo conoce. |
| Dos personas entran a la vez cuando la sala tiene 11 jugadores | Además de la comprobación inicial en cliente, el anfitrión valida `MAX_PLAYERS` al responder `room:rejoin_request` y rechaza con `ROOM_FULL`. |
| Un cliente antiguo todavía desplegado recibe `room:rejoin_reject` sin `reason` | `reason` es opcional y `GAME_ALREADY_STARTED` se mantiene en `RoomErrorCode` como fallback. |

## Qué **no** entra en esta spec

- Confirmación antes de salir de la web o interceptar el botón "atrás" del navegador (irá en SPEC 15).
- Recuperar puntos o dibujos emparejando por nombre tras cerrar el navegador.
- Avisos en el chat o banners cuando entra un jugador a mitad de partida.
- Modo espectador o esperar al siguiente turno antes de poder adivinar.
- Cambiar el límite máximo de 12 jugadores conectados.

Cada uno de esos puntos, si entra en el proyecto, tendrá su propia spec.
