# SPEC 02 — El primer acierto cierra el turno

> **Estado:** Implementado
> **Depende de:** SPEC 01
> **Fecha:** 2026-12-20
> **Objetivo:** Que el primer jugador que adivine la palabra cierre el turno al instante: se bloquea el chat para todos, se congela el reloj, el chat anuncia quién acertó y la partida pasa al siguiente dibujante.

## Por qué existe esta spec

Hoy varios jugadores pueden acertar en el mismo turno. El turno solo termina por `all_guessed`, `time_up`, `word_timeout` o `drawer_left`. Esta spec cambia la regla a "el primero que acierta se lo lleva".

Para eso hace falta un árbitro único. Si cada cliente aceptara el primer acierto que le llega, dos dispositivos podrían dar por ganadores a jugadores distintos. El host ya es la autoridad del reloj de juego, así que también arbitra el acierto.

La lógica de juego actual (`GameFlow.tsx`) no tiene spec propia: las SPEC 02/03 que anunciaba la SPEC 01 nunca se escribieron. Esta spec modifica ese código existente.

## Alcance

**Dentro:**

- Regla única de juego: el primer acierto válido termina el turno. Reemplaza por completo la mecánica de varios acertantes. No es un ajuste del lobby.
- Arbitraje del host. El primer `turn:guess` correcto del turno actual que recibe el host gana. El host emite `turn:end` con `reason: 'word_guessed'` y los datos del ganador. Los aciertos posteriores se descartan sin mensaje.
- Los puntos se aplican solo al recibir ese `turn:end`, no al recibir `turn:guess`. El ganador recibe los puntos por rapidez que ya calculaba el cliente (mínimo 80, hasta 220) y el dibujante recibe `+50`.
- Nueva fase `reveal` entre `drawing` y `turn-end`, de 2,5 s. Durante esa fase:
  - El reloj queda congelado en el valor que tenía.
  - El input de adivinanzas está deshabilitado para todos.
  - El lienzo del dibujante está bloqueado: no se puede dibujar, deshacer ni borrar.
  - El chat muestra el aviso del ganador con la palabra revelada: `Ana adivinó: PERRO`. El ganador ve `¡Adivinaste! PERRO`. Ambos avisos muestran `+puntos`.
- Al terminar `reveal`, cada cliente pasa a `turn-end` (`TurnSummaryScreen`, 4 s, sin cambios de duración). Luego el host emite `turn:next` o `game:finish` como hoy.
- `TurnSummaryScreen` gana el caso `word_guessed`: el titular es `¡{ganador} adivinó!` y los puntos muestran al ganador y al dibujante.
- Se elimina la razón `all_guessed` y todo lo que depende de varios acertantes:
  - el estado `guessedPlayerIds`;
  - el campo `guessedPlayerIds` de `turn:sync`;
  - el contador "N de M ya adivinaron" y las insignias de `DrawerCanvasScreen`;
  - la prop `hasGuessed` de `GuesserScreen`.
- El premio "Mejor dibujo" de `ResultsScreen` pasa a ser "Dibujo más rápido". Se otorga al dibujante cuya palabra se adivinó en menos segundos y se muestra como `Luis · perro · 8 s`.
- Se actualizan los mocks de `?preview=` en `src/App.tsx` para que compilen y reflejen la nueva regla.

**Fuera de alcance (para futuras specs):**

- Modo configurable en el lobby ("Todos pueden acertar" frente a "Primero que acierta").
- Cambiar la fórmula de puntos o el bono del dibujante.
- Mensaje "¡Por poco!" para quien acertó tarde.
- Pistas progresivas (revelar letras) o cualquier mecánica nueva durante el dibujo.
- Reconciliar marcadores entre clientes que pierdan un `turn:end`. Es un riesgo que ya existe y no cambia con esta spec.

## Modelo de datos

```ts
// src/types/room.ts

export type TurnEndReason = 'word_guessed' | 'time_up' | 'word_timeout' | 'drawer_left';
// 'all_guessed' desaparece

export interface TurnWinner {
  playerId: string;
  playerName: string;
  points: number;         // calculado por el cliente del acertante, como hoy
  elapsedSeconds: number; // segundos desde que empezó el dibujo
}

// En GameBroadcastEvent:
| {
    type: 'turn:end';
    turnIndex: number;
    reason: TurnEndReason;
    secretWord: string | null;
    winner?: TurnWinner; // presente solo si reason === 'word_guessed'
  }

// turn:sync pierde el campo guessedPlayerIds
```

```ts
// src/components/GameFlow.tsx

type GamePhase = 'choosing' | 'drawing' | 'reveal' | 'turn-end' | 'results';

// Reemplaza a bestDrawing
const [fastestDrawing, setFastestDrawing] = useState<{
  drawerName: string;
  word: string;
  seconds: number;
} | null>(null);
```

```ts
// src/lib/constants.ts
export const GUESS_REVEAL_MS = 2500;
```

```ts
// src/components/GuesserScreen.tsx: GuessItem
// Un ítem con status 'correct' lleva la palabra revelada en `text`.
// Solo se crea al recibir turn:end con winner, nunca desde turn:guess.
```

Convenciones:

- `turn:guess` sigue viajando con `text: ''` cuando `isCorrect` es `true`. La palabra solo se revela en el `turn:end` del host.
- Solo el host consume los `turn:guess` correctos. Los demás clientes los ignoran por completo. Los incorrectos se siguen mostrando en el chat para todos, como hoy.
- El guard `turnEndedSentRef` del host garantiza un único `turn:end` por turno. El primer correcto que lo dispara es el ganador.

## Plan de implementación

1. **Tipos y constante.** En `src/types/room.ts`, añadir `'word_guessed'` a `TurnEndReason` (manteniendo `'all_guessed'` por ahora), crear `TurnWinner` y el campo opcional `winner` en `turn:end`. Añadir `GUESS_REVEAL_MS` en `src/lib/constants.ts`. Verificación: `pnpm build` pasa sin otros cambios.
2. **Arbitraje del host.** En `GameFlow.tsx`, al recibir un `turn:guess` correcto del turno y fase actuales:
   - los no-host lo ignoran;
   - el host llama a `emitTurnEnd` con `'word_guessed'` y `winner`.

   El handler de `turn:end` aplica los puntos (ganador y `+50` al dibujante), `turnEarnedPoints` y `fastestGuess` a partir de `winner`. Se borra el efecto del host que emitía `all_guessed`. `TurnSummaryScreen` recibe una prop `winnerName` y maneja `'word_guessed'`. Verificación: con 3 pestañas, el primer acierto lleva a todos directamente al resumen con los puntos correctos.
3. **Fase `reveal`.** Al recibir `turn:end` con `word_guessed`, pasar a `reveal` en lugar de `turn-end`. Añadir al chat el ítem `correct` con la palabra. Programar un `setTimeout(GUESS_REVEAL_MS)` local que pase a `turn-end`. La cuenta atrás ya solo corre en `drawing`, así que el reloj queda congelado. `turn:end` también se ignora si la fase ya es `reveal`. Las otras razones siguen yendo directo a `turn-end`. En `reveal` se renderizan `DrawerCanvasScreen` y `GuesserScreen` con una nueva prop `locked`. Verificación: tras acertar, la pantalla de dibujo queda 2,5 s con el reloj detenido antes del resumen.
4. **Bloqueo de UI.**
   - `GuesserScreen` con `locked`: input y botón deshabilitados, con placeholder `¡{ganador} adivinó!`.
   - `DrawerCanvasScreen` con `locked`: ignora los punteros sobre el lienzo y deshabilita colores, grosores, deshacer y borrar.
   - `ChatFeed`: el ítem `correct` muestra `{nombre} adivinó: {PALABRA}`, o `¡Adivinaste! {PALABRA}` si es propio.

   Verificación manual en las tres pestañas.
5. **Limpieza de la mecánica de varios acertantes.** Eliminar:
   - `guessedPlayerIds` (estado, `stateRef` y el campo de `turn:sync`);
   - la prop `hasGuessed` y su estado interno en `GuesserScreen`;
   - `guessedPlayers` y `totalGuessers` de `DrawerCanvasScreen`, junto con el bloque "N de M ya adivinaron".

   Se conserva "Últimos intentos". Actualizar los mocks de `PREVIEW_*` en `src/App.tsx`. Verificación: `pnpm build` pasa y `?preview=4` y `?preview=5` se renderizan bien.
6. **Premio "Dibujo más rápido".** Sustituir `bestDrawing` por `fastestDrawing`, que se actualiza en `turn:end` con `word_guessed` si `winner.elapsedSeconds` es menor que el actual. Cambiar en `ResultsScreen` la etiqueta a "Dibujo más rápido". El valor es `{dibujante} · {palabra en minúsculas} · {s} s`, o `Sin dibujos adivinados` si no hubo aciertos.
7. **Retirar `all_guessed`.** Quitarlo de `TurnEndReason` y de las ramas de `TurnSummaryScreen`. Verificación: `pnpm build` pasa y no quedan referencias a `all_guessed` en `src/`.

## Criterios de aceptación

- [ ] `pnpm build` termina sin errores.
- [ ] `src/` no contiene referencias a `all_guessed` ni a `guessedPlayerIds`.
- [ ] Con 3 o más jugadores, cuando un adivinador acierta, en todas las pestañas el input queda deshabilitado en menos de 1 s.
- [ ] Tras un acierto, el número del reloj deja de cambiar en todas las pestañas hasta que aparece el resumen.
- [ ] Tras un acierto, el chat de todas las pestañas (incluida la del dibujante) muestra `{ganador} adivinó: {PALABRA}` con `+puntos`. La pestaña del ganador muestra `¡Adivinaste! {PALABRA}`.
- [ ] Durante la pausa, el dibujante no puede añadir trazos y los botones de deshacer y borrar están deshabilitados.
- [ ] Entre 2 y 3 s después del acierto, todas las pestañas muestran `TurnSummaryScreen` con el titular `¡{ganador} adivinó!`. Unos 4 s después empieza el turno del siguiente dibujante.
- [ ] Solo el ganador suma puntos de acierto en el turno y el dibujante suma exactamente 50. El marcador coincide en todas las pestañas.
- [ ] Si dos jugadores envían la palabra correcta casi a la vez, solo uno aparece como ganador y suma puntos, y es el mismo en todas las pestañas. El otro no ve ningún mensaje propio de acierto.
- [ ] Un intento incorrecto enviado antes del acierto sigue apareciendo en el chat de todos.
- [ ] Si nadie acierta, el turno termina por `time_up` como hoy, sin fase `reveal`.
- [ ] `ResultsScreen` muestra "Dibujo más rápido" con el dibujante, la palabra y los segundos del acierto más rápido de la partida, o `Sin dibujos adivinados` si no hubo ninguno.
- [ ] Las rutas `?preview=4`, `?preview=5` y `?preview=6` se renderizan sin errores en la consola.

## Decisiones

- **Sí:** la regla reemplaza a la mecánica de varios acertantes. Es más simple y evita mantener dos modos de juego.
- **No:** un ajuste del lobby para elegir modo. Añadiría un campo en Presence y en `room:settings` sin que haga falta hoy.
- **Sí:** el host arbitra el primer acierto. Es coherente con que el host ya es la autoridad de `turn:end`. `turnEndedSentRef` ya da la deduplicación.
- **No:** que cada cliente acepte el primer acierto que recibe. Por diferencias de latencia, los marcadores divergirían entre dispositivos.
- **Sí:** aplicar los puntos al recibir `turn:end`, no `turn:guess`. Así solo cuenta el ganador arbitrado.
- **Sí:** se mantiene la fórmula de puntos actual (rapidez para el acertante, `+50` para el dibujante). Confirmado por el usuario.
- **Sí:** fase `reveal` de 2,5 s seguida del `TurnSummaryScreen` actual. Deja ver el aviso en el chat sin quitar el resumen de puntos.
- **No:** saltarse el resumen, o ir directo al resumen sin pausa. El usuario quiere que el aviso se vea en el chat.
- **Sí:** la transición de `reveal` a `turn-end` la hace cada cliente con un temporizador local. Es una espera relativa, sin necesidad de otro evento de broadcast. El host sigue controlando `turn:next`.
- **Sí:** el aviso del chat revela la palabra. El turno ya terminó y no hay nada que ocultar.
- **Sí:** el lienzo se bloquea durante `reveal`. Evita trazos sin efecto en el juego.
- **Sí:** quien acierta tarde no recibe ningún mensaje propio. Ve el aviso del ganador igual que los demás.
- **No:** el mensaje "¡Por poco!". Añade otro estado de UI. Queda fuera de alcance.
- **Sí:** "Mejor dibujo" pasa a "Dibujo más rápido". Con un solo acertante por turno, contar acertantes ya no distingue nada.
- **Sí:** eliminar el contador "N de M ya adivinaron" y `guessedPlayerIds`. Con un solo acertante, el contador siempre marcaría 0 durante el dibujo. Es una consecuencia derivada de la regla, no una petición explícita: revisar al aprobar.

## Riesgos

| Riesgo | Mitigación |
| --- | --- |
| El host se desconecta justo después de recibir un acierto y antes de emitir `turn:end` | El nuevo host no vio el acierto y el turno sigue. El input no se bloquea en local tras enviar un acierto, así que el jugador puede volver a escribir la palabra. |
| Un cliente pierde el `turn:end` (pestaña en segundo plano) y no suma los puntos | Es un riesgo que ya existe con el modelo actual. Al llegar `turn:next`, ese cliente se pone al día de fase, pero su marcador puede quedar desfasado. La reconciliación de marcadores queda fuera de alcance. |
| El host recibe su propio acierto (el host también adivina) | `broadcast: { self: true }` hace que el host procese su propio `turn:guess` por la misma ruta. No necesita un caso especial. |
| Un intento incorrecto llega después del `turn:end` | El handler de `turn:guess` ya exige `phase === 'drawing'`, así que se descarta. |

## Qué **no** entra en esta spec

- Modo de juego configurable en el lobby.
- Cambios en la fórmula de puntos o en el bono del dibujante.
- Mensaje "¡Por poco!" para quien acertó tarde.
- Pistas de letras u otras mecánicas durante el dibujo.
- Reconciliación de marcadores entre clientes.

Cada uno de esos puntos, si entra en el proyecto, tendrá su propia spec.
