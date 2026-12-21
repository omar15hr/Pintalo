# SPEC 04 — Marcador sincronizado por el anfitrión

> **Estado:** Implementado
> **Depende de:** SPEC 02
> **Fecha:** 2026-12-20
> **Objetivo:** Que el anfitrión envíe el marcador completo en cada `turn:end`, `turn:next` y `game:finish`, para que todos los clientes terminen con los mismos puntos aunque se pierdan un evento.

## Por qué existe esta spec

Hoy cada cliente suma los puntos por su cuenta al recibir `turn:end`. Si un cliente pierde ese evento (pestaña en segundo plano, pantalla bloqueada, red inestable), su marcador queda desfasado para el resto de la partida. No hay reconciliación: la SPEC 02 lo dejó fuera de alcance como riesgo conocido.

El anfitrión ya es la autoridad del reloj y del acierto. Esta spec lo convierte también en la autoridad del marcador: sus puntos son los que valen.

Es además la base de la SPEC 05 (reconexión), que necesita darle el marcador a quien vuelve, y de la SPEC 09 (premio por intento cerca), que añade puntos calculados por el anfitrión.

## Alcance

**Dentro:**

- `turn:end`, `turn:next` y `game:finish` llevan un campo obligatorio `scores` con el marcador completo después de aplicar el turno.
- El anfitrión calcula `scores` en el momento de emitir `turn:end`: su marcador actual más los puntos del turno (ganador y `+50` al dibujante, como hoy).
- Al recibir `turn:end`, los clientes **reemplazan** su marcador por `event.scores` en lugar de sumar. `turnEarnedPoints`, `fastestGuess`, `fastestDrawing` y el aviso del chat se siguen calculando desde `winner`, como hoy.
- Al recibir `turn:next` o `game:finish`, los clientes también reemplazan su marcador por `event.scores`. Así se corrige quien se perdió el `turn:end`.
- `turn:next` se acepta como hasta ahora. Un cliente que se perdió el `turn:end` (y sigue en `drawing`) ya avanza con `turn:next` cuando el índice es mayor; ahora además llega con el marcador correcto.
- Actualizar `CLAUDE.md`: quitar "there is no reconciliation" y documentar que el marcador del anfitrión es el que vale.

**Fuera de alcance (para futuras specs):**

- Reconciliar `fastestGuess` y `fastestDrawing` (premios de `ResultsScreen`) para quien se perdió un `turn:end`.
- Reenviar el aviso del chat o el resumen del turno a quien se perdió el `turn:end`.
- Heartbeat periódico de marcador fuera de los tres eventos citados.
- Volver a la partida tras una desconexión (SPEC 05).

## Modelo de datos

```ts
// src/types/room.ts

/** Marcador completo: playerId → puntos. Incluye a jugadores que ya salieron. */
export type ScoreBoard = Record<string, number>;

// En GameBroadcastEvent:
| {
    type: 'turn:end';
    turnIndex: number;
    reason: TurnEndReason;
    secretWord: string | null;
    winner?: TurnWinner;
    scores: ScoreBoard; // nuevo: marcador después de aplicar este turno
  }
| { type: 'turn:next'; turnIndex: number; round: number; drawerId: string; scores: ScoreBoard }
| { type: 'game:finish'; turnIndex: number; scores: ScoreBoard }
```

```ts
// src/components/GameFlow.tsx
// Copia síncrona del marcador para que el anfitrión lo lea al emitir eventos
const scoresRef = useRef<ScoreBoard>(scores);
```

Convenciones:

- `scores` siempre es el marcador completo, nunca un delta.
- Un `turn:end` sin ganador (`time_up`, `word_timeout`, `drawer_left`) lleva el marcador sin cambios.
- `DRAWER_BONUS` sigue en `GameFlow.tsx`. La fórmula de puntos no cambia.

## Plan de implementación

1. **Tipos.** Añadir `ScoreBoard` y el campo `scores` a `turn:end`, `turn:next` y `game:finish` en `src/types/room.ts`. En `GameFlow.tsx`, añadir `scoresRef` (actualizado en cada render) y pasar `scoresRef.current` en las tres emisiones del anfitrión, sin cambiar todavía cómo se aplican. Verificación: `pnpm build` pasa.
2. **Cálculo en el anfitrión.** `emitTurnEnd` recibe el ganador y calcula `scores` = `scoresRef.current` + puntos del ganador + `DRAWER_BONUS` al dibujante. Extraer ese cálculo a una función pura `applyTurnPoints(scores, winner, drawerId)` dentro de `GameFlow.tsx`. Verificación: `pnpm build` pasa.
3. **Aplicación en los clientes.** En el handler de `turn:end`, sustituir el `setScores` incremental por `setScores(event.scores)`. En los handlers de `turn:next` y `game:finish`, añadir `setScores(event.scores)`. Verificación: con 3 pestañas, el marcador de la sala de espera y del podio coincide en todas.
4. **Documentación.** Actualizar en `CLAUDE.md` la regla "Scores change only on `turn:end`": el marcador viaja completo en `turn:end`, `turn:next` y `game:finish`, y los clientes lo reemplazan.

## Criterios de aceptación

- [ ] `pnpm build` termina sin errores.
- [ ] `turn:end`, `turn:next` y `game:finish` incluyen `scores` con un valor para cada jugador del `turnOrder`.
- [ ] Con 3 pestañas y una partida completa, el podio de `ResultsScreen` muestra los mismos puntos en todas.
- [ ] Si una pestaña ignora un `turn:end` (simulado comentando temporalmente su handler, o dejándola sin red durante el cierre del turno), tras el siguiente `turn:next` su marcador coincide con el del anfitrión.
- [ ] La puntuación por turno no cambia: el ganador suma lo mismo que antes y el dibujante suma exactamente 50.
- [ ] El resumen del turno sigue mostrando los mismos `+puntos` que antes de esta spec.
- [ ] `CLAUDE.md` ya no dice que no hay reconciliación de marcadores.

## Decisiones

- **Sí:** el anfitrión envía el marcador completo. Es la forma más simple de converger: el último evento recibido manda.
- **No:** deltas por turno. Un delta perdido sigue dejando el marcador mal.
- **Sí:** reemplazar también en `turn:next` y `game:finish`. Son los eventos que llegan a quien se perdió el `turn:end`.
- **No:** incluir el marcador en el heartbeat `turn:sync`. Lo envía el dibujante, que no es la autoridad del marcador.
- **No:** un evento nuevo `score:sync`. Los tres eventos existentes ya cubren todos los cambios de puntos.
- **Sí:** el campo es obligatorio. Todos los clientes usan la misma versión desplegada; no hace falta compatibilidad hacia atrás.
- **Sí:** `applyTurnPoints` como función pura en `GameFlow.tsx`. El nombre es una propuesta de esta spec: revisar al aprobar.

## Riesgos

| Riesgo | Mitigación |
| --- | --- |
| El anfitrión sale y el nuevo anfitrión tenía un marcador desfasado | Todos los clientes reemplazan su marcador en cada `turn:next`. El nuevo anfitrión solo parte de un marcador malo si se perdió también el último `turn:next`. Se acepta: es poco probable y no empeora la situación actual. |
| Un jugador que sale sigue en el marcador | Es intencional: el podio ya muestra a quien salió (`standings` usa `initialOrder`). |
| El tamaño del evento crece con 12 jugadores | 12 pares id → número son unos cientos de bytes. Es despreciable frente a los trazos. |

## Qué **no** entra en esta spec

- Reconciliar los premios de `ResultsScreen` (más rápido).
- Reenviar el aviso del chat o el resumen a quien se perdió el `turn:end`.
- Heartbeat periódico de marcador.
- Volver a la partida tras una desconexión.

Cada uno de esos puntos, si entra en el proyecto, tendrá su propia spec.
