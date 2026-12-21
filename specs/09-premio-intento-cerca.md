# SPEC 09 — Premio por quedarse cerca

> **Estado:** Implementado
> **Depende de:** SPEC 02, SPEC 03, SPEC 04
> **Fecha:** 2026-12-20
> **Objetivo:** Dar +10 puntos al cerrar el turno a cada jugador que tuvo al menos un intento "cerca" de la palabra y no ganó el turno.

## Por qué existe esta spec

Con la regla de la SPEC 02, solo el primero que acierta suma puntos como adivinador. En salas de 8 a 12 jugadores, mucha gente se pasa la partida sin sumar nada, aunque haya estado a una letra de acertar.

Ya existe la detección de "cerca" (`isCloseGuess`, con distancia de Levenshtein), pero hoy solo sirve para mostrar "¡casi!" a su autor. Esta spec la convierte en un pequeño premio.

## Alcance

**Dentro:**

- Cada cliente lleva, para el turno actual, el conjunto de jugadores que han enviado al menos un intento incorrecto "cerca" (`isCloseGuess(text, secretWord)`). Se calcula con los `turn:guess` incorrectos, que ya llegan a todos con su texto.
- Al emitir `turn:end` con `reason` `word_guessed` o `time_up`, el anfitrión incluye `nearMissIds`: ese conjunto sin el ganador ni el dibujante.
- Cada jugador de `nearMissIds` suma `NEAR_MISS_POINTS` (10). Como mucho una vez por turno, envíe los intentos cerca que envíe.
- Los puntos entran en el `scores` del `turn:end` (SPEC 04). Los clientes no suman nada por su cuenta.
- En `word_timeout` y `drawer_left` no hay premio por quedarse cerca.
- `TurnSummaryScreen` muestra cada premio como una fila más de "Puntos de este turno", con el texto "Casi lo adivina" y `+10`. Van después del acertante y del dibujante.
- Con `time_up` y premios por quedarse cerca, el resumen ya no dice "Nadie sumó puntos en este turno".
- Los demás no ven en el chat que un intento ajeno era "cerca". Sigue viéndolo solo su autor, como hoy.
- Ayuda: en la sección "Puntos" de `HowToPlaySheet.tsx`, añadir "Si te quedas muy cerca de la palabra, también sumas algunos puntos."
- Actualizar `CLAUDE.md`: el premio por quedarse cerca no es una lista de acertantes y no reintroduce el "todos adivinan".

**Fuera de alcance (para futuras specs):**

- Mostrar a todos en el chat que un intento ajeno fue "cerca".
- Puntos distintos según lo cerca que estuvo el intento.
- Premio por quedarse cerca en `ResultsScreen`.
- Cambiar los umbrales de `isCloseGuess`.

## Modelo de datos

```ts
// src/types/room.ts
// En GameBroadcastEvent, turn:end gana un campo:
| {
    type: 'turn:end';
    turnIndex: number;
    reason: TurnEndReason;
    secretWord: string | null;
    winner?: TurnWinner;
    scores: ScoreBoard;      // SPEC 04
    nearMissIds?: string[];  // nuevo: solo con 'word_guessed' o 'time_up'
  }
```

```ts
// src/lib/constants.ts
export const NEAR_MISS_POINTS = 10;
```

```ts
// src/components/GameFlow.tsx
// Se vacía en turn:word_selected, turn:next y al adoptar un turno por turn:sync
const nearMissIdsRef = useRef<Set<string>>(new Set());
```

```ts
// src/components/TurnSummaryScreen.tsx
export interface TurnEarnedItem {
  playerId: string;
  playerName: string;
  colorIndex: number;
  points: number;
  role: 'guesser' | 'drawer' | 'near_miss'; // 'near_miss' es nuevo
}
```

Convenciones:

- Todos los clientes llevan `nearMissIdsRef`, no solo el anfitrión. Si el anfitrión sale a mitad de turno, el nuevo anfitrión ya tiene el conjunto.
- La función `applyTurnPoints` de la SPEC 04 recibe también `nearMissIds`.

## Plan de implementación

1. **Tipos y constante.** Añadir `nearMissIds` a `turn:end`, `NEAR_MISS_POINTS` a `constants.ts` y `'near_miss'` a `TurnEarnedItem['role']`. Verificación: `pnpm build` pasa.
2. **Seguimiento.** En `GameFlow.tsx`, al recibir un `turn:guess` incorrecto aceptado (mismo turno, fase `drawing`, `guessId` no visto), añadir `playerId` a `nearMissIdsRef` si `isCloseGuess(event.text, current.secretWord)`. Vaciar el conjunto al empezar cada turno. Verificación: `pnpm build` pasa.
3. **Emisión y puntos.** `emitTurnEnd` incluye `nearMissIds` (sin ganador ni dibujante) en `word_guessed` y `time_up`, y `applyTurnPoints` suma `NEAR_MISS_POINTS` a cada uno. Verificación: con 3 pestañas, escribir "jirafo" para "jirafa" y dejar acabar el tiempo suma 10 a ese jugador.
4. **Resumen.** Al recibir `turn:end`, añadir a `turnEarnedPoints` un ítem `near_miss` por cada id. Esto también aplica en `time_up`, que hoy no añade ítems. `TurnSummaryScreen` muestra "Casi lo adivina" para ese rol, con una `key` que no choque con otros roles. Verificación manual.
5. **Ayuda y documentación.** Añadir la frase a "Puntos" en `HowToPlaySheet.tsx` y la aclaración en `CLAUDE.md`.

## Criterios de aceptación

- [ ] `pnpm build` termina sin errores.
- [ ] Un jugador que envía "jirafo" cuando la palabra es "jirafa", y no gana, suma exactamente 10 puntos al cerrar el turno.
- [ ] Un jugador que envía 3 intentos cerca en el mismo turno suma 10, no 30.
- [ ] El jugador que gana el turno no suma los 10 aunque antes tuviera un intento cerca.
- [ ] Si el turno termina por `time_up`, quien estuvo cerca suma 10 y el resumen lo muestra con "Casi lo adivina".
- [ ] Si el turno termina por `word_timeout` o `drawer_left`, nadie suma puntos por quedarse cerca.
- [ ] Un intento que no es cerca (por ejemplo "perro" para "jirafa") no suma puntos.
- [ ] El marcador coincide en todas las pestañas tras el turno.
- [ ] Los demás jugadores no ven "¡casi!" en el intento de otro.
- [ ] La sección "Puntos" de la ayuda menciona el premio sin dar cifras.

## Decisiones

- **Sí:** +10 una vez por turno para cada jugador con algún intento cerca. Elegido por el usuario. Al dar como mucho 10 por turno, no compensa enviar variaciones para sumar más.
- **No:** premio solo cuando nadie acierta. Quedarse cerca tiene mérito aunque otro gane.
- **Sí:** el anfitrión decide la lista y la envía en `turn:end`. Mantiene la regla de que los puntos solo cambian con eventos del anfitrión.
- **Sí:** todos los clientes llevan el conjunto. Así un cambio de anfitrión a mitad de turno no lo pierde.
- **No:** que cada cliente sume por su cuenta. Los clientes que pierdan un `turn:guess` divergirían.
- **Sí:** sin premio en `word_timeout` ni en `drawer_left`. En el primero no hubo dibujo, y en el segundo el turno quedó a medias.
- **Sí:** la lista es de intentos cerca, no de acertantes. No contradice la regla de la SPEC 02 ni la prohibición de `guessedPlayerIds` en `CLAUDE.md`.
- **Sí:** el texto "Casi lo adivina" y los nombres `nearMissIds` y `NEAR_MISS_POINTS` son una propuesta de esta spec: revisar al aprobar.

## Riesgos

| Riesgo | Mitigación |
| --- | --- |
| El anfitrión pierde un `turn:guess` cerca y el jugador no recibe el premio | Se acepta. Son 10 puntos y el marcador sigue siendo el mismo en todos los clientes. |
| Palabras muy cortas hacen que casi cualquier intento sea "cerca" | `isCloseGuess` ya exige distancia 1 en palabras de 4 letras o menos. |
| Un jugador manda muchas variaciones para asegurar el premio | Como mucho suma 10 por turno, así que no gana nada extra. |

## Qué **no** entra en esta spec

- Avisar a todos de los intentos cerca ajenos.
- Puntos variables según la cercanía.
- Premio por quedarse cerca en el podio.
- Cambiar los umbrales de `isCloseGuess`.

Cada uno de esos puntos, si entra en el proyecto, tendrá su propia spec.
