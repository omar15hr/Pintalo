# SPEC 07 — Lienzo congelado al acabarse el tiempo

> **Estado:** Implementado
> **Depende de:** SPEC 02
> **Fecha:** 2026-12-20
> **Objetivo:** Que, cuando el turno termina por tiempo, todos vean el dibujo congelado 2,5 s con la palabra revelada en el chat antes del resumen, igual que tras un acierto.

## Por qué existe esta spec

Hoy, tras un acierto, la SPEC 02 deja el lienzo congelado 2,5 s (fase `reveal`). Pero si se acaba el tiempo sin que nadie acierte, el turno pasa directo a `TurnSummaryScreen` y el dibujo desaparece en el mismo instante. Nadie puede comparar el dibujo con la palabra, que es uno de los momentos más divertidos del juego.

## Alcance

**Dentro:**

- Un `turn:end` con `reason: 'time_up'` lleva a la fase `reveal`, igual que `word_guessed`. Tras `GUESS_REVEAL_MS`, cada cliente pasa a `turn-end` con su temporizador local, como hoy.
- Durante esa fase `reveal`:
  - el reloj queda congelado en 0;
  - el input de adivinanzas está deshabilitado, con el placeholder `¡Se acabó el tiempo!`;
  - el lienzo y las herramientas del dibujante están bloqueados (`locked`);
  - el chat de todos (incluido el dibujante) muestra un aviso nuevo: `Se acabó el tiempo · era PALABRA`.
- `word_timeout` y `drawer_left` siguen yendo directo a `turn-end`.
- `TurnSummaryScreen` no cambia: el caso `time_up` ya existe.
- Actualizar `CLAUDE.md`: `reveal` sigue a `word_guessed` y a `time_up`.

**Fuera de alcance (para futuras specs):**

- Miniatura del dibujo en `TurnSummaryScreen`.
- Galería de dibujos de la partida en `ResultsScreen`.
- Duraciones distintas para `reveal` según la razón.
- Congelar el lienzo en `drawer_left`.

## Modelo de datos

No hay eventos nuevos ni campos nuevos en la red. Solo cambian tipos de UI:

```ts
// src/components/GuesserScreen.tsx
export interface GuessItem {
  id: string;
  playerName: string;
  text: string;
  status: 'normal' | 'correct' | 'close' | 'timeout'; // 'timeout' es nuevo
  points?: number;
  isOwn?: boolean;
}
// Un ítem 'timeout' lleva la palabra revelada en `text` y un `playerName` vacío.
// Se crea solo al recibir turn:end con reason 'time_up'.
```

```ts
// src/lib/constants.ts
/** Pausa con el lienzo congelado tras un acierto o al acabarse el tiempo. */
export const GUESS_REVEAL_MS = 2500; // solo cambia el comentario
```

Convenciones:

- El id del ítem es `timeout-${turnIndex}`, como el `winner-${turnIndex}` actual.
- El ítem `timeout` usa el estilo de un aviso neutro (fondo amarillo `#FFF3CC`, borde `#C9862B`), distinto del verde del acierto.

## Plan de implementación

1. **Ítem de chat.** Añadir `'timeout'` a `GuessItem['status']`. En `ChatFeed.tsx`, renderizar ese estado como `Se acabó el tiempo · era {PALABRA}`. Verificación: `pnpm build` pasa.
2. **Fase `reveal` para `time_up`.** En el handler de `turn:end` de `GameFlow.tsx`, si `reason === 'time_up'`, añadir el ítem `timeout` al chat, pasar a `reveal` y actualizar `stateRef`. Las demás razones sin ganador siguen yendo a `turn-end`. Verificación: con 3 pestañas, dejar acabar el tiempo muestra el lienzo congelado unos 2,5 s antes del resumen.
3. **Placeholder.** En `GuesserScreen.tsx`, con `locked` y sin `winnerName`, el placeholder es `¡Se acabó el tiempo!`. Verificación manual.
4. **Documentación.** Actualizar en `CLAUDE.md` la descripción de `reveal` en la sección de `GameFlow` y en "Turn flow".

## Criterios de aceptación

- [ ] `pnpm build` termina sin errores.
- [ ] Cuando el reloj llega a 0 sin aciertos, todas las pestañas siguen mostrando el dibujo entre 2 y 3 s antes de mostrar el resumen.
- [ ] Durante esa pausa, el chat de todas las pestañas, incluida la del dibujante, muestra `Se acabó el tiempo · era {PALABRA}`.
- [ ] Durante esa pausa, el input de adivinanzas está deshabilitado con el placeholder `¡Se acabó el tiempo!`.
- [ ] Durante esa pausa, el dibujante no puede añadir trazos y los botones de deshacer y borrar están deshabilitados.
- [ ] El reloj marca 0 y no cambia durante la pausa.
- [ ] El resumen tras la pausa sigue mostrando "¡Se acabó el tiempo!" y la palabra.
- [ ] Si el dibujante no escribe la palabra a tiempo (`word_timeout`) o sale (`drawer_left`), el resumen aparece directamente, sin pausa.
- [ ] Tras un acierto, el comportamiento es el mismo que antes de esta spec.

## Decisiones

- **Sí:** reutilizar la fase `reveal` y `GUESS_REVEAL_MS`. Elegido por el usuario. Es el mismo patrón que el acierto y no añade fases nuevas.
- **No:** miniatura en el resumen. Exigiría guardar una imagen del lienzo y enviarla o reconstruirla.
- **Sí:** aviso en el chat con la palabra. El turno ya terminó y no hay nada que ocultar.
- **Sí:** mantener el nombre `GUESS_REVEAL_MS`. Renombrar obliga a tocar más archivos sin ganar nada. Solo se actualiza el comentario.
- **No:** congelar el lienzo en `drawer_left`. El dibujante se fue y el dibujo suele quedar incompleto.
- **Sí:** el estilo amarillo del aviso es una propuesta de esta spec: revisar al aprobar.

## Riesgos

| Riesgo | Mitigación |
| --- | --- |
| Llegan trazos o `turn:sync` del turno ya cerrado durante `reveal` | El handler ya ignora `draw:*` y `turn:sync` del mismo turno en `reveal`, sin pedir sincronización. |
| Un `turn:guess` correcto llega justo después del `time_up` | El handler de `turn:guess` exige `phase === 'drawing'`, así que se descarta. |

## Qué **no** entra en esta spec

- Miniatura del dibujo en el resumen.
- Galería de dibujos en el podio.
- Duraciones distintas de la pausa según la razón.
- Pausa en `drawer_left`.

Cada uno de esos puntos, si entra en el proyecto, tendrá su propia spec.
