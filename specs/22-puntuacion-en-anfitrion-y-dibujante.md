# SPEC 22 — Puntuación autoritativa en el anfitrión y reequilibrio del dibujante

> **Estado:** Implementado
> **Depende de:** SPEC 02, SPEC 03, SPEC 04
> **Fecha:** 2026-12-26
> **Objetivo:** Trasladar al anfitrión el cálculo de los puntos y del tiempo transcurrido al arbitrar el primer acierto válido, reequilibrar la puntuación del dibujante en función de la rapidez (80–180 pts) y reflejar el cambio en la ayuda del juego.

## Por qué existe esta spec

Hoy el cliente del adivinador calcula sus propios `points` y `elapsedSeconds` al enviar `turn:guess`, y el anfitrión los copia sin validar en `turn:end`. Si el reloj local del adivinador tiene desfase (pestaña en segundo plano, reconexión reciente o reloj adelantado/atrasado), los puntos y los premios de `ResultsScreen` («Adivinó más rápido» y «Dibujo más rápido») quedan distorsionados y se rompe el principio de que el anfitrión es la única autoridad del reloj y del marcador (SPEC 02 y SPEC 04).

Además, el dibujante recibe siempre `+50` fijos frente a los `100–220` del acertante, independientemente de que adivinen su dibujo en 4 segundos o sobre la bocina con pistas. Esto infravalora dibujar con claridad y hace que acertar pese desproporcionadamente más que dibujar bien.

## Alcance

**Dentro:**

- **Módulo compartido de puntuación (`src/lib/scoring.ts`) y constantes (`src/lib/constants.ts`):**
  - Añadir en `src/lib/constants.ts`: `GUESSER_BASE_POINTS = 100`, `GUESSER_SPEED_BONUS = 120`, `DRAWER_BASE_POINTS = 80` y `DRAWER_SPEED_BONUS = 100`.
  - Crear `src/lib/scoring.ts` con funciones puras que acotan `secondsLeft` a `[0, turnDuration]` (con `turnDuration >= 1`) y calculan:
    - `ratio = clampedSecondsLeft / safeTurnDuration` (`0..1`);
    - **acertante (`100` a `220` pts):** `Math.round(100 + ratio * 120)` (conserva el rango real actual y elimina el piso muerto `Math.max(80, ...)` que nunca se alcanzaba);
    - **dibujante (`80` a `180` pts):** `Math.round(80 + ratio * 100)`;
    - **tiempo transcurrido (`1` a `turnDuration` s):** `Math.max(1, Math.min(safeTurnDuration, Math.round(safeTurnDuration - clampedSecondsLeft)))`.
- **Protocolo de red (`src/types/room.ts`):**
  - Eliminar `points` y `elapsedSeconds` del evento `turn:guess` en `GameBroadcastEvent`. Los aciertos siguen viajando con `isCorrect: true` y `text: ''` para no filtrar la palabra antes de `turn:end`.
  - Añadir `drawerPoints: number` a `TurnWinner` (presente en `turn:end` cuando `reason === 'word_guessed'`) y actualizar los comentarios JSDoc para reflejar que `points`, `drawerPoints` y `elapsedSeconds` los calcula el anfitrión.
- **Cálculo autoritativo en el anfitrión (`src/components/GameFlow.tsx`):**
  - Eliminar la constante local `DRAWER_BONUS = 50`.
  - En `handleSubmitGuess`, dejar de calcular `points` y `elapsedSeconds` y dejar de enviarlos en `turn:guess`.
  - Al recibir `turn:guess` con `isCorrect: true` en fase `drawing` y turno actual, el anfitrión ignora defensivamente cualquier intento cuyo `playerId` coincida con `current.drawerId`, calcula `{ guesserPoints, drawerPoints, elapsedSeconds }` con `computeTurnScores(current.drawingSecondsLeft, turnDuration)` y emite `turn:end` con `winner: { playerId, playerName, points: guesserPoints, drawerPoints, elapsedSeconds }`.
  - Al corregir desfase de reloj mediante `turn:sync` en el mismo turno (`Math.abs(event.secondsLeft - current.drawingSecondsLeft) > 2`), actualizar también `stateRef.current.drawingSecondsLeft` de forma síncrona junto con `setDrawingSecondsLeft` para que el cálculo del anfitrión refleje el reloj corregido sin esperar al siguiente render.
  - En `applyTurnPoints`, sumar `winner.drawerPoints` al dibujante en lugar de la constante fija `50` (manteniendo intactos `winner.points` para el acertante y `NEAR_MISS_POINTS` para `nearMissIds`).
  - En el handler de `turn:end`, usar `winner.drawerPoints` para el ítem `role: 'drawer'` de `turnEarnedPoints` (mostrado en `TurnSummaryScreen`), manteniendo `winner.points` en `ChatFeed` y `TurnSummaryScreen`, y `winner.elapsedSeconds` en `fastestGuess` y `fastestDrawing`.
- **Reutilización en vista previa (`src/components/GuesserScreen.tsx`):**
  - En el modo autónomo sin `onSubmitGuess` (`?preview=5`), sustituir el cálculo en línea `Math.max(80, ...)` por `computeGuesserPoints(secondsLeft, totalSeconds)` de `src/lib/scoring.ts`.
- **Ayuda y documentación (`src/components/HowToPlaySheet.tsx` y `CLAUDE.md`):**
  - Actualizar el apartado «Puntos» de `HowToPlaySheet.tsx` manteniendo el estilo cualitativo sin cifras (SPEC 03): reemplazar `'El dibujante también suma si adivinan su dibujo.'` por `'El dibujante también gana más puntos cuanto más rápido adivinen su dibujo.'`.
  - Actualizar `CLAUDE.md` documentando `src/lib/scoring.ts`, el cálculo en el anfitrión con `drawingSecondsLeft`, el protocolo actualizado de `turn:guess` / `TurnWinner` y las fórmulas de acertante (`100–220`) y dibujante (`80–180`).

**Fuera de alcance (para futuras specs):**

- Cambiar el premio «¡casi!» de SPEC 09 (`NEAR_MISS_POINTS = 10`) ni sus condiciones de aplicación.
- Mostrar el ranking acumulado en `TurnSummaryScreen` (futura spec aparte).
- Mostrar el tiempo del acierto o modificar el diseño visual de `TurnSummaryScreen` o `ChatFeed`.
- Bonos por racha de aciertos o multiplicadores entre turnos.
- Reglas de normalización o emparejamiento de texto de respuestas (SPEC 21).
- Reemplazar el contador de `drawingSecondsLeft` por un temporizador basado en `Date.now()` o cambiar la mecánica de pistas de letras (SPEC 08).
- Incluir cifras exactas de puntuación en `HowToPlaySheet.tsx`.

## Modelo de datos

```ts
// src/lib/constants.ts (constantes añadidas)
/** Puntuación del acertante según rapidez: 100..220 (SPEC 22). */
export const GUESSER_BASE_POINTS = 100;
export const GUESSER_SPEED_BONUS = 120;
/** Puntuación del dibujante según rapidez del acierto: 80..180 (SPEC 22). */
export const DRAWER_BASE_POINTS = 80;
export const DRAWER_SPEED_BONUS = 100;
```

```ts
// src/lib/scoring.ts (nuevo módulo puro)
export interface TurnScoreResult {
  guesserPoints: number;
  drawerPoints: number;
  elapsedSeconds: number;
}

export function computeSpeedRatio(secondsLeft: number, turnDuration: number): number;
export function computeGuesserPoints(secondsLeft: number, turnDuration: number): number;
export function computeDrawerPoints(secondsLeft: number, turnDuration: number): number;
export function computeElapsedSeconds(secondsLeft: number, turnDuration: number): number;
export function computeTurnScores(secondsLeft: number, turnDuration: number): TurnScoreResult;
```

```ts
// src/types/room.ts (cambios en TurnWinner y GameBroadcastEvent)
export interface TurnWinner {
  playerId: string;
  playerName: string;
  /** Puntos del acertante, calculados por el anfitrión con su reloj del turno. */
  points: number;
  /** Puntos del dibujante, calculados por el anfitrión según la rapidez del acierto. */
  drawerPoints: number;
  /** Segundos transcurridos desde el inicio del dibujo según el reloj del anfitrión. */
  elapsedSeconds: number;
}

// En GameBroadcastEvent, `turn:guess` pierde `points` y `elapsedSeconds`:
| {
    type: 'turn:guess';
    turnIndex: number;
    guessId: string;
    playerId: string;
    playerName: string;
    text: string;
    isCorrect: boolean;
  }
```

Convenciones:

- La fuente del reloj para el cálculo es `stateRef.current.drawingSecondsLeft` del anfitrión junto con `turnDuration` (`60 | 75 | 90`), acotado siempre a `[0, turnDuration]` dentro de `src/lib/scoring.ts`.
- `elapsedSeconds` está siempre en `[1, turnDuration]`: un acierto en el instante inicial (`secondsLeft === turnDuration`) registra `1 s`, `guesserPoints = 220` y `drawerPoints = 180`; un acierto con `secondsLeft === 0` registra `turnDuration s`, `guesserPoints = 100` y `drawerPoints = 80`.
- `scores` en `turn:end`, `turn:next` y `game:finish` mantiene su tipo `ScoreBoard` sin cambios (SPEC 04).
- Los nombres `src/lib/scoring.ts`, `TurnScoreResult`, `computeSpeedRatio`, `computeGuesserPoints`, `computeDrawerPoints`, `computeElapsedSeconds`, `computeTurnScores`, `GUESSER_BASE_POINTS`, `GUESSER_SPEED_BONUS`, `DRAWER_BASE_POINTS`, `DRAWER_SPEED_BONUS` y `TurnWinner.drawerPoints` son una propuesta de esta spec: revisar al aprobar.

## Plan de implementación

1. **Constantes y módulo puro `src/lib/scoring.ts`.**
   - Añadir `GUESSER_BASE_POINTS = 100`, `GUESSER_SPEED_BONUS = 120`, `DRAWER_BASE_POINTS = 80` y `DRAWER_SPEED_BONUS = 100` en `src/lib/constants.ts`.
   - Crear `src/lib/scoring.ts` con `TurnScoreResult`, `computeSpeedRatio`, `computeGuesserPoints`, `computeDrawerPoints`, `computeElapsedSeconds` y `computeTurnScores`.
   - Verificación: `pnpm build` pasa.
2. **Protocolo de red y arbitraje con puntuación en el anfitrión (`src/types/room.ts` y `src/components/GameFlow.tsx`).**
   - En `src/types/room.ts`, añadir `drawerPoints: number` a `TurnWinner` (actualizando los JSDoc) y eliminar `points` y `elapsedSeconds` de la rama `turn:guess` de `GameBroadcastEvent`.
   - En `src/components/GameFlow.tsx`:
     - eliminar `DRAWER_BONUS = 50`;
     - actualizar `applyTurnPoints` para sumar `winner.drawerPoints` al dibujante;
     - simplificar `handleSubmitGuess` para que solo evalúe `isCorrect` y emita `turn:guess` sin `points` ni `elapsedSeconds`;
     - en el listener de `turn:guess` cuando `event.isCorrect` es `true` y `isHostRef.current` es `true`, comprobar `event.playerId !== current.drawerId`, calcular `{ guesserPoints, drawerPoints, elapsedSeconds } = computeTurnScores(current.drawingSecondsLeft, turnDuration)` y emitir `turn:end` con `winner`;
     - en el listener de `turn:sync` del mismo turno, actualizar `stateRef.current.drawingSecondsLeft` junto con `setDrawingSecondsLeft` cuando se corrige el desfase;
     - en el listener de `turn:end`, pasar `winner.drawerPoints` al ítem `role: 'drawer'` de `turnEarnedPoints`.
   - Verificación: `pnpm build` pasa; en partida real con 3 pestañas, al acertar rápido (~5 s en turno de 75 s) `TurnSummaryScreen` y el marcador muestran ~`+212` al acertante y ~`+173` al dibujante en todas las pestañas, y al acertar cerca del final (~70 s) muestran ~`+108` y ~`+87`.
3. **Reutilización de la fórmula en `GuesserScreen.tsx`.**
   - Sustituir el cálculo en línea de `earned` en `handleGuessSubmit` (modo vista previa sin `onSubmitGuess`) por `computeGuesserPoints(secondsLeft, totalSeconds)` de `src/lib/scoring.ts`.
   - Verificación: `pnpm build` pasa; en `?preview=5` escribir `jirafa` muestra los puntos calculados con la misma fórmula sin errores en consola.
4. **Ayuda en `HowToPlaySheet.tsx` y documentación en `CLAUDE.md`.**
   - En `src/components/HowToPlaySheet.tsx`, actualizar el segundo párrafo de la sección «Puntos» a `'El dibujante también gana más puntos cuanto más rápido adivinen su dibujo.'`.
   - En `CLAUDE.md`, añadir `src/lib/scoring.ts` a la arquitectura y actualizar las secciones de reglas de juego y marcador autoritativo para reflejar el cálculo en el anfitrión, `turn:guess` sin puntos/tiempo, `TurnWinner.drawerPoints` y los rangos `100–220` / `80–180`.
   - Verificación: `pnpm build` pasa; `?preview=7` muestra el texto actualizado en «Puntos» sin cifras exactas.

## Criterios de aceptación

- [ ] `pnpm build` termina sin errores.
- [ ] `src/` no contiene referencias a `DRAWER_BONUS` ni a `Math.max(80,` en fórmulas de puntuación.
- [ ] El tipo `turn:guess` en `src/types/room.ts` y las emisiones desde `handleSubmitGuess` no incluyen los campos `points` ni `elapsedSeconds`.
- [ ] Al emitir `turn:end` con `reason: 'word_guessed'`, `winner` incluye `points`, `drawerPoints` y `elapsedSeconds` calculados por el anfitrión a partir de su `drawingSecondsLeft` y `turnDuration`.
- [ ] Con `turnDuration = 75` (y análogamente con `60` y `90`):
  - un acierto inmediato (`secondsLeft = turnDuration`) otorga exactamente `220` al acertante, `180` al dibujante y registra `1 s`;
  - un acierto a mitad de turno (`secondsLeft = 38` en turno de `75 s`) otorga `161` al acertante, `131` al dibujante y registra `37 s`;
  - un acierto con `secondsLeft = 0` otorga `100` al acertante, `80` al dibujante y registra `turnDuration s`.
- [ ] En una partida con 3 pestañas donde la pestaña de un adivinador estuvo en segundo plano y su reloj local diverge del del anfitrión, si ese adivinador acierta, los puntos de acertante y dibujante y los segundos de «Adivinó más rápido» / «Dibujo más rápido» corresponden al reloj del anfitrión y coinciden en todas las pestañas.
- [ ] El número mostrado para el dibujante en `TurnSummaryScreen` (`+drawerPoints`) coincide exactamente con el incremento aplicado al dibujante en `scores` y en el podio de `ResultsScreen`.
- [ ] Un `turn:guess` con `isCorrect: true` enviado con el `playerId` del dibujante actual es ignorado por el anfitrión y no cierra el turno.
- [ ] El premio «¡casi!» de SPEC 09 sigue otorgando exactamente `+10` puntos a los jugadores en `nearMissIds` y no se ve afectado.
- [ ] En `?preview=5`, escribir `jirafa` suma puntos calculados mediante `computeGuesserPoints` sin errores en consola.
- [ ] En `?preview=7`, la sección «Puntos» de `HowToPlaySheet` explica que el dibujante también gana más puntos cuanto más rápido adivinen su dibujo y no contiene cifras exactas de puntuación.
- [ ] `CLAUDE.md` documenta `src/lib/scoring.ts`, el cálculo en el anfitrión y los nuevos rangos de puntuación (`100–220` acertante, `80–180` dibujante).

## Decisiones

- **Sí:** fórmula del dibujante `round(80 + ratio * 100)` (`80–180` pts). Elegido por el usuario: premia con claridad dibujar bien y rápido (~3,6× el techo anterior de `+50`) manteniendo al acertante (`100–220` pts) ligeramente por encima en el mismo turno.
- **No:** paridad 1:1 con el acertante (`100–220`), rango conservador (`60–150`) o porcentaje fijo `80 %` del acertante (`80–176`). Descartado por el usuario.
- **Sí:** mantener el rango real actual del acertante en `100–220` pts (`round(100 + ratio * 120)`) eliminando el piso muerto `Math.max(80, ...)`. Elegido por el usuario: conserva los puntajes a los que ya están acostumbrados los jugadores y limpia código engañoso.
- **No:** bajar el mínimo real del acertante a `80` (`round(80 + ratio * 140)`) ni dejar el `Math.max(80, ...)` muerto. Descartado por el usuario.
- **Sí:** usar `stateRef.current.drawingSecondsLeft` del anfitrión (acotado a `0..turnDuration`) como reloj del turno. Elegido por el usuario: coincide con el reloj en pantalla, con `time_up` y con la continuidad tras un cambio de anfitrión porque todos los clientes ya mantienen `drawingSecondsLeft` sincronizado vía `turn:sync`.
- **No:** llevar un `turnStartedAtRef = Date.now()` separado en el anfitrión. Descartado por el usuario: añade complejidad al migrar de anfitrión y puede divergir ±1 s respecto al reloj visible.
- **Sí:** eliminar `points` y `elapsedSeconds` de `turn:guess` y añadir `drawerPoints: number` dentro de `TurnWinner` en `turn:end`. Elegido por el usuario: convierte al anfitrión en fuente única de verdad para ambos puntajes y mantiene el protocolo mínimo (todos los clientes corren la misma versión desplegada, como en SPEC 04).
- **No:** mantener `points`/`elapsedSeconds` en `turn:guess` por compatibilidad, añadir `drawerPoints` como campo suelto fuera de `TurnWinner` o recalcular `drawerPoints` en cada cliente desde `elapsedSeconds`. Descartado por el usuario.
- **Sí:** extraer las fórmulas a un módulo puro `src/lib/scoring.ts` y sus constantes a `src/lib/constants.ts`. Sigue el patrón de `src/lib/hints.ts` y `src/lib/timeColor.ts` y evita duplicar la fórmula entre `GameFlow.tsx` y `GuesserScreen.tsx` (`?preview=5`).
- **Sí:** actualizar solo el texto cualitativo de «Puntos» en `HowToPlaySheet.tsx` (sin cifras, coherente con SPEC 03) y dejar `TurnSummaryScreen.tsx` sin cambios de diseño. Elegido por el usuario.
- **No:** añadir cifras de puntos a la ayuda o mostrar los segundos transcurridos en `TurnSummaryScreen.tsx`. Descartado por el usuario.

## Riesgos

| Riesgo | Mitigación |
| --- | --- |
| El anfitrión tiene la pestaña en segundo plano durante el dibujo y su `setInterval` de 1 s se ralentiza | El dibujante emite `turn:sync` cada 2,5 s con su `secondsLeft`; si difiere más de 2 s, el anfitrión corrige `drawingSecondsLeft` y actualiza `stateRef.current.drawingSecondsLeft` de inmediato. |
| Si el anfitrión sale a mitad del turno, el nuevo anfitrión podría heredar un reloj ligeramente distinto | Todos los clientes corren su contador y reciben `turn:sync` del dibujante; el nuevo anfitrión toma el relevo con ese mismo `drawingSecondsLeft`, acotado siempre a `[0, turnDuration]`. |
| Un cliente en caché con una versión anterior despliega `turn:guess` con campos extra o espera `TurnWinner` sin `drawerPoints` | Como en SPEC 04, la app es una SPA estática sin persistencia de red y todos los jugadores cargan la misma versión; al recargar se adopta el protocolo nuevo. |
| Condición de carrera cuando un acierto llega en el mismo instante en que `drawingSecondsLeft` alcanza `0` | `turnEndedSentRef` garantiza que solo se emite un `turn:end` (`word_guessed` o `time_up`); si entra `word_guessed` con `0`, `computeTurnScores` acota el resultado a `100` / `80` pts y `turnDuration s` sin valores fuera de rango. |

## Qué **no** entra en esta spec

- Cambiar el premio «¡casi!» de SPEC 09 (`NEAR_MISS_POINTS = 10`).
- Mostrar el ranking acumulado en `TurnSummaryScreen` (futura spec aparte).
- Mostrar los segundos del acierto o rediseñar `TurnSummaryScreen` / `ChatFeed`.
- Bonos por racha de aciertos o multiplicadores entre turnos.
- Reglas de normalización y emparejamiento de texto en español (SPEC 21).
- Reemplazar el reloj `drawingSecondsLeft` por un temporizador basado en `Date.now()`.
- Cifras exactas de puntuación en `HowToPlaySheet.tsx`.

Cada uno de esos puntos, si entra en el proyecto, tendrá su propia spec.
