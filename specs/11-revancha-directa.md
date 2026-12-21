# SPEC 11 — Revancha directa desde el podio

> **Estado:** Implementado
> **Depende de:** SPEC 01, SPEC 02
> **Fecha:** 2026-12-20
> **Objetivo:** Que el botón "Jugar otra vez" del podio empiece al instante una partida nueva con los mismos jugadores y ajustes, y que los invitados vean que esperan al anfitrión.

## Por qué existe esta spec

Hoy, en `ResultsScreen`, "Jugar otra vez" solo funciona para el anfitrión y llama a `returnToLobby`. Todos vuelven al lobby y el anfitrión tiene que pulsar "Iniciar partida" otra vez. Los invitados ven un botón deshabilitado sin ninguna explicación.

Al terminar una partida, lo habitual es querer otra con el mismo grupo. Basta un toque.

## Alcance

**Dentro:**

- Si hay al menos `MIN_PLAYERS` jugadores presentes, el anfitrión ve "Jugar otra vez". Al pulsarlo, empieza una partida nueva:
  - mismos jugadores presentes;
  - misma duración de turno;
  - mismo número de rondas;
  - orden de turnos barajado de nuevo;
  - marcador a cero.
- Si hay menos de `MIN_PLAYERS` jugadores presentes, el anfitrión ve "Volver al lobby", que llama a `returnToLobby` como hoy.
- Los invitados no ven un botón deshabilitado. En su lugar ven el texto "Esperando al anfitrión…", con el mismo tamaño que el botón.
- "Salir de la sala" no cambia.
- La partida nueva usa el `game:start` actual. Como `GameFlow` está montado con `key` igual a `startedAt`, el `startedAt` nuevo lo vuelve a montar con todo el estado limpio.
- Si el anfitrión sale en el podio, el nuevo anfitrión pasa a ver el botón, sin cambios extra: `isHost` ya se recalcula.
- Ruta `?preview=6`: muestra la variante del anfitrión. El mock sigue funcionando.

**Fuera de alcance (para futuras specs):**

- Cambiar la duración o las rondas desde el podio.
- Votación de los invitados para la revancha.
- Cuenta atrás automática para la revancha.
- Conservar el marcador acumulado entre partidas.
- Que los invitados puedan volver al lobby por su cuenta.

## Modelo de datos

No hay eventos de red nuevos: se reutiliza `game:start`.

```ts
// src/components/ResultsScreen.tsx
type PlayAgainMode = 'restart' | 'lobby' | 'waiting';

interface ResultsScreenProps {
  totalRounds: number;
  standings: PlayerScore[];
  fastestGuesserLabel: string;
  fastestDrawingLabel: string;
  playAgainMode: PlayAgainMode;          // reemplaza a canPlayAgain
  onPlayAgain: () => void | Promise<void>;
  onLeaveRoom: () => void | Promise<void>;
}
```

```ts
// src/hooks/useRoom.ts
// startGame se reutiliza tal cual: hoy ya funciona con status 'playing'
// (exige ser anfitrión y tener al menos MIN_PLAYERS jugadores).
```

```ts
// src/components/GameFlow.tsx
interface GameFlowProps {
  // ...props actuales
  onRestartGame: () => Promise<void>; // nuevo: room.startGame
}
```

Convenciones:

- `playAgainMode` lo calcula `GameFlow`:
  - `'waiting'` si no es anfitrión;
  - `'restart'` si es anfitrión y `players.length >= MIN_PLAYERS`;
  - `'lobby'` si es anfitrión con menos jugadores.
- Con `'restart'`, el botón llama a `onRestartGame`. Con `'lobby'`, a `onReturnToLobby`.

## Plan de implementación

1. **Pantalla.** En `ResultsScreen.tsx`, sustituir `canPlayAgain` por `playAgainMode`:
   - `'restart'`: botón "Jugar otra vez";
   - `'lobby'`: botón "Volver al lobby";
   - `'waiting'`: texto "Esperando al anfitrión…" en un bloque de 56 px de alto.

   Actualizar el mock de `?preview=6`. Verificación: `pnpm build` pasa y `?preview=6` se ve bien.
2. **Lógica.** Añadir la prop `onRestartGame` a `GameFlow` y pasarle `room.startGame` desde `App.tsx`. Calcular `playAgainMode` y conectar `onPlayAgain` según el modo. Verificación: con 3 pestañas, al terminar la partida el anfitrión pulsa "Jugar otra vez" y las 3 pestañas empiezan una partida nueva con el marcador a cero.
3. **Comprobación del remontaje.** Confirmar que un `game:start` recibido con `status` ya en `playing` actualiza `gameStartConfig.startedAt` y vuelve a montar `GameFlow`. Si algún estado de `useRoom` impide la segunda partida, corregirlo en `handleBroadcast`. Verificación: la segunda partida empieza en la ronda 1 con un orden de turnos nuevo.

## Criterios de aceptación

- [ ] `pnpm build` termina sin errores.
- [ ] Con 3 o más jugadores en el podio, el anfitrión ve "Jugar otra vez". Al pulsarlo, todas las pestañas pasan a la pantalla de elegir palabra o de espera de la ronda 1, sin pasar por el lobby.
- [ ] En la partida nueva el marcador empieza a cero en todas las pestañas.
- [ ] La partida nueva usa la misma duración de turno que la anterior.
- [ ] El orden de turnos de la partida nueva se genera de nuevo, no se copia de la anterior.
- [ ] Los invitados ven "Esperando al anfitrión…" en lugar de un botón deshabilitado.
- [ ] Con menos de 3 jugadores presentes, el anfitrión ve "Volver al lobby" y al pulsarlo todos vuelven al lobby.
- [ ] Si el anfitrión sale en el podio, el nuevo anfitrión ve el botón y puede iniciar la revancha.
- [ ] Un jugador que no estaba en la sala sigue recibiendo `GAME_ALREADY_STARTED` al intentar entrar durante la revancha.
- [ ] `?preview=6` se renderiza sin errores en la consola.

## Decisiones

- **Sí:** revancha directa sin pasar por el lobby. Elegido por el usuario: un toque en lugar de dos.
- **Sí:** reutilizar `startGame` y `game:start`. Ya funcionan con la sala en `playing`, y el remontaje por `key` limpia el estado.
- **No:** un evento nuevo `game:restart`. Repetiría lo que ya hace `game:start`.
- **Sí:** "Volver al lobby" cuando no hay jugadores suficientes. Es la única salida útil y mantiene el comportamiento actual en ese caso.
- **Sí:** los invitados ven un texto, no un botón deshabilitado. Un botón deshabilitado parece un fallo.
- **Sí:** orden de turnos barajado de nuevo. `startGame` ya lo baraja y así varía quién dibuja primero.
- **Sí:** el nombre `playAgainMode` y la prop `onRestartGame` son una propuesta de esta spec: revisar al aprobar.

## Riesgos

| Riesgo | Mitigación |
| --- | --- |
| Un cliente que aún está en el resumen del último turno recibe el `game:start` | El remontaje por `key` descarta su estado. Empieza la partida nueva igual que los demás. |
| Con la SPEC 05 implementada, alguien vuelve durante la revancha con un id de la partida anterior | El anfitrión valida contra el `turnOrder` de la partida nueva. Si el id no está, se rechaza. |
| Ningún invitado puede volver al lobby si el anfitrión no hace nada | Pueden salir de la sala. Volver al lobby por su cuenta queda fuera de alcance. |

## Qué **no** entra en esta spec

- Cambiar ajustes desde el podio.
- Votación o cuenta atrás para la revancha.
- Marcador acumulado entre partidas.
- Vuelta al lobby por parte de los invitados.

Cada uno de esos puntos, si entra en el proyecto, tendrá su propia spec.
