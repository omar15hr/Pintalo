# SPEC 23 — Clasificación acumulada en el resumen de turno y empates en el podio

> **Estado:** Implementado
> **Depende de:** SPEC 04, SPEC 09
> **Fecha:** 2026-12-26
> **Objetivo:** Mostrar la clasificación acumulada actualizada junto con los puntos del turno en `TurnSummaryScreen` y gestionar los empates con ranking olímpico en el titular y el podio de `ResultsScreen`, reutilizando el marcador autoritativo de SPEC 04.

## Por qué existe esta spec

Hoy el marcador acumulado solo aparece brevemente en `WaitingForWordScreen`, una pantalla que el dibujante nunca ve porque está en `SecretWordScreen`. Como resultado, durante la partida los jugadores no tienen una vista clara y compartida de cómo va la tabla después de cada turno.

Además, `ResultsScreen` ordena el marcador únicamente por puntuación descendente y asigna `first = sorted[0]`, `second = sorted[1]`, `third = sorted[2]` y `idx + 4` al resto. Si dos o más jugadores empatan en el primer puesto (o en cualquier otro puesto), la pantalla declara arbitrariamente a un único ganador según el orden interno de la lista y muestra puestos falsos en el podio y en la tabla inferior.

## Alcance

**Dentro:**

- **Módulo puro de clasificación y empates (`src/lib/standings.ts`):**
  - Centralizar el tipo `PlayerScore` (añadiendo `isDisconnected?: boolean`) y reexportarlo desde `ResultsScreen.tsx` para mantener compatibilidad con los imports existentes.
  - Ordenar la clasificación de forma determinista en todos los clientes: puntuación descendente (`b.score - a.score`), desempate visual alfabético en español sin distinguir mayúsculas ni tildes (`a.nickname.localeCompare(b.nickname, 'es', { sensitivity: 'base' })`), y `a.id.localeCompare(b.id)` como último criterio.
  - Asignar puestos con **ranking olímpico** (`1, 1, 3, 4`; si `N` jugadores comparten un puesto, los siguientes `N - 1` puestos se saltan).
  - Agrupar puestos empatados y construir el modelo del podio (`'all-zero'` si todos terminan con `0` puntos, `'classic-podium'` si ningún puesto `1..3` tiene empate, `'tied-podium'` si algún puesto `1..3` tiene 2 o más jugadores empatados).
  - Formatear el titular de `ResultsScreen` según el resultado:
    - sin jugadores: `'¡Fin de la partida!'`;
    - todos con `0` puntos: `'¡Nadie sumó puntos!'`;
    - ganador único en 1.º puesto: `'¡Ganó {nombre}!'`;
    - empate de 2 jugadores en 1.º puesto: `'¡Empate entre {nombre1} y {nombre2}!'` (en orden alfabético determinista);
    - empate de 3 o más jugadores en 1.º puesto: `'¡Empate en el 1.º puesto!'`.
  - Compartir `formatPoints(points)` (`toLocaleString('es-ES') + ' pts'`).
- **Duración del resumen de turno (`src/lib/constants.ts`):**
  - Subir `TURN_SUMMARY_SECONDS` de `4` a `6` segundos para dar tiempo a leer la clasificación acumulada y los puntos del turno sin frenar el ritmo de la partida (actualiza automáticamente el temporizador del anfitrión en `GameFlow` y la cuenta atrás de `TurnSummaryScreen`).
- **Clasificación acumulada unificada en `TurnSummaryScreen` (`src/components/TurnSummaryScreen.tsx`):**
  - Recibir `standings: PlayerScore[]` y `currentPlayerId: string` junto con `earnedPoints: TurnEarnedItem[]`.
  - Reemplazar la tarjeta «Puntos de este turno» por una **lista unificada de clasificación** ordenada mediante `rankStandings(standings)` que muestre a **todos** los jugadores del marcador (hasta 12, con filas compactas y scroll natural de página cuando haga falta):
    - puesto con ranking olímpico (`1`, `2`, `3`…);
    - avatar con su color estable y nombre del jugador;
    - etiqueta `(tú)` y resaltado de fila con `bg-sun-soft` para `currentPlayerId`;
    - aviso discreto `Salió` (tokens `bg-disabled text-disabled-ink`) para jugadores con `isDisconnected: true`, manteniéndolos en la clasificación igual que en el podio (SPEC 04);
    - puntuación acumulada actualizada tras el turno;
    - para quienes sumaron puntos en este turno (`earnedPoints`), subtítulo con su rol (`Adivinó`, `Dibujante` o `Casi lo adivina`) y la pastilla `+pts` (`bg-mint` para acertante/dibujante, `bg-tangerine` para `near_miss`, como hoy).
  - Cuando nadie sumó puntos en el turno (`earnedPoints.length === 0`), mostrar el aviso `Nadie sumó puntos en este turno.` en la cabecera de la tarjeta manteniendo visible la clasificación acumulada completa.
- **Podio y titular conscientes de empates en `ResultsScreen` (`src/components/ResultsScreen.tsx`):**
  - Recibir `currentPlayerId: string`.
  - Usar `buildPodiumModel` y `formatResultsHeadline` de `src/lib/standings.ts`.
  - **Modo `'classic-podium'`** (puntuación máxima `> 0` y sin empates en los puestos `1..3`): conservar el podio clásico de 3 columnas (`2` en `bg-grape-soft`, `1` con corona en `bg-sun`, `3` en `bg-tangerine`), añadiendo `(tú)` junto al apodo del jugador actual cuando aparezca en el podio. Debajo, renderizar los puestos `4+` en la tarjeta `bg-paper` usando su puesto olímpico real (de modo que empates en el 4.º puesto o posteriores muestren el mismo número, p. ej. `4, 4, 6`) y destacando la fila propia con `(tú)` y `bg-sun-soft`.
  - **Modo `'tied-podium'`** (puntuación máxima `> 0` y al menos un empate en los puestos `1`, `2` o `3`): sustituir las 3 columnas estrechas por **tarjetas horizontales por puesto** para cada puesto presente en `1..3` (`1.º` con corona en `bg-sun`, `2.º` en `bg-grape-soft`, `3.º` en `bg-tangerine`, omitiendo los puestos saltados por el ranking olímpico). Cada tarjeta muestra el puesto, una insignia `Empate` (`bg-paper border-ink`) cuando hay 2 o más jugadores en ese puesto, la puntuación compartida y la lista de jugadores de ese puesto con su avatar y nombre, destacando al jugador actual con `(tú)` y fondo contrastado (`bg-paper` dentro de `bg-sun` y `bg-sun-soft` en el resto). Debajo, si hay jugadores con `rank > 3`, mostrar la tarjeta `bg-paper` con sus puestos olímpicos y resaltado de `(tú)`.
  - **Modo `'all-zero'`** (todos los jugadores terminan con `0` puntos): mostrar el titular `¡Nadie sumó puntos!`, ocultar el podio y la corona, y mostrar directamente la tarjeta `bg-paper` con todos los jugadores empatados en `0 pts` (usando `—` en la columna de puesto y resaltando `(tú)` con `bg-sun-soft`).
  - Respetar estrictamente `design/system.md`: usar solo tokens de color declarados y nunca `text-muted` sobre una pintura (`sun`, `grape-soft`, `tangerine`, `sky`).
- **Conexión en `GameFlow` (`src/components/GameFlow.tsx`):**
  - En el cálculo de `standings`, marcar `isDisconnected: !connectedIds.has(id)` según los jugadores actualmente presentes en `players`.
  - Pasar `standings` y `currentPlayerId` a `TurnSummaryScreen`.
  - Pasar `currentPlayerId` a `ResultsScreen`.
- **Soporte de vista previa (`src/App.tsx`) y documentación (`CLAUDE.md`):**
  - Añadir `?preview=8` en `PreviewRouter` para `TurnSummaryScreen`, con parámetro opcional `&motivo=acierto|tiempo` (por defecto `acierto`), incluyendo empates, `(tú)`, `+pts` de los tres roles y un jugador desconectado (`Salió`).
  - Añadir parámetro opcional `&empate=primero|triple|segundo|tercero|cero` en `?preview=6` (`ResultsScreen`) para verificar cada caso de empate sin iniciar una partida en Supabase, pasando `currentPlayerId="p-sofia"`.
  - Actualizar `CLAUDE.md` con `src/lib/standings.ts`, la duración de `TurnSummaryScreen`, el manejo de empates y las nuevas opciones de `?preview=`.

**Fuera de alcance (para futuras specs):**

- Marcador flotante permanente encima del lienzo en `GuesserScreen` o `DrawerCanvasScreen`.
- Cambios en la fórmula de puntos o en el cálculo del dibujante (SPEC 22).
- Nuevos premios, estadísticas adicionales o galería de dibujos en el podio (futura spec).
- Modificar `WaitingForWordScreen` (sigue mostrando jugadores en orden de sala con su progreso de dibujos).
- Modificar el protocolo de red en `src/types/room.ts` (se reutiliza `ScoreBoard` de SPEC 04 sin añadir campos ni eventos).
- Desempates por criterios secundarios (como acierto más rápido o número de aciertos) para romper empates en puntos.
- Animaciones de subida/bajada de puestos o deltas de posición respecto al turno anterior.

## Modelo de datos

No se introducen cambios en el protocolo de red (`src/types/room.ts`) ni en la persistencia local. Se añade un módulo puro de lectura y transformación de `ScoreBoard` en `src/lib/standings.ts`.

```ts
// src/lib/constants.ts (valor actualizado)
export const TURN_SUMMARY_SECONDS = 6;
```

```ts
// src/lib/standings.ts (nuevo módulo puro)
export interface PlayerScore {
  id: string;
  nickname: string;
  score: number;
  colorIndex: number;
  /** True si el jugador no está actualmente en Presence pero sigue en el marcador (SPEC 04). */
  isDisconnected?: boolean;
}

export interface RankedPlayerScore extends PlayerScore {
  /** Puesto según ranking olímpico (1, 1, 3...). */
  rank: number;
  /** Cantidad de jugadores que comparten este mismo puesto. */
  tiedCount: number;
}

export interface RankGroup {
  rank: number;
  score: number;
  players: RankedPlayerScore[];
}

export type PodiumMode = 'classic-podium' | 'tied-podium' | 'all-zero';

export interface PodiumModel {
  mode: PodiumMode;
  ranked: RankedPlayerScore[];
  /** Grupos con rank <= 3 (vacío cuando mode === 'all-zero'). */
  podiumGroups: RankGroup[];
  /** Jugadores fuera del podio (rank > 3, o todos cuando mode === 'all-zero'). */
  rest: RankedPlayerScore[];
}

export function formatPoints(points: number): string;
export function rankStandings(standings: readonly PlayerScore[]): RankedPlayerScore[];
export function groupStandingsByRank(ranked: readonly RankedPlayerScore[]): RankGroup[];
export function buildPodiumModel(standings: readonly PlayerScore[]): PodiumModel;
export function formatResultsHeadline(podium: PodiumModel): string;
```

```ts
// Props añadidas en src/components/TurnSummaryScreen.tsx
interface TurnSummaryScreenProps {
  // ...props existentes
  standings: PlayerScore[];
  currentPlayerId: string;
}

// Prop añadida en src/components/ResultsScreen.tsx
interface ResultsScreenProps {
  // ...props existentes
  currentPlayerId: string;
}
```

Convenciones:

- El orden de empate (`nickname.localeCompare(b.nickname, 'es', { sensitivity: 'base' })`, y luego `id`) es solo un orden determinista de presentación: todos los jugadores empatados conservan el mismo `rank` y aparecen al mismo nivel en el titular y en el podio.
- En `TurnSummaryScreen`, `earnedPoints` contiene a lo sumo un ítem por `playerId` (el acertante, el dibujante y `nearMissIds` son disjuntos por construcción en `GameFlow`, SPEC 02 y SPEC 09), por lo que se indexa en un `Map<string, TurnEarnedItem>` para anotar cada fila de la clasificación unificada.
- Los nombres `src/lib/standings.ts`, `RankedPlayerScore`, `RankGroup`, `PodiumMode`, `PodiumModel`, `rankStandings`, `groupStandingsByRank`, `buildPodiumModel`, `formatResultsHeadline` y `isDisconnected` son una propuesta de esta spec: revisar al aprobar.

## Plan de implementación

1. **Módulo puro `src/lib/standings.ts` y pausa de resumen en `src/lib/constants.ts`.**
   - Actualizar `TURN_SUMMARY_SECONDS = 6` en `src/lib/constants.ts`.
   - Crear `src/lib/standings.ts` con `PlayerScore` (incluyendo `isDisconnected?: boolean`), `RankedPlayerScore`, `RankGroup`, `PodiumMode`, `PodiumModel`, `formatPoints`, `rankStandings`, `groupStandingsByRank`, `buildPodiumModel` y `formatResultsHeadline`.
   - Reexportar `PlayerScore` desde `src/components/ResultsScreen.tsx` y usar `formatPoints` desde `src/lib/standings.ts`.
   - Verificación: `pnpm build` pasa.
2. **Clasificación acumulada unificada en `TurnSummaryScreen` y conexión en `GameFlow`.**
   - Actualizar `TurnSummaryScreen.tsx` para aceptar `standings` y `currentPlayerId`, construir la lista unificada con `rankStandings(standings)` e indexar `earnedPoints` por `playerId`.
   - Renderizar cada fila con puesto olímpico, avatar, apodo (`+ (tú)` y fondo `bg-sun-soft` para el jugador actual), insignia `Salió` cuando `isDisconnected` sea `true`, rol + pastilla `+pts` cuando el jugador haya sumado en ese turno y total acumulado con `formatPoints`. Mostrar el aviso `Nadie sumó puntos en este turno.` cuando `earnedPoints.length === 0`.
   - En `GameFlow.tsx`, añadir `isDisconnected` al construir `standings` y pasar `standings` y `currentPlayerId` a `TurnSummaryScreen`.
   - Verificación: `pnpm build` pasa.
3. **Empates, titular y podio adaptativo en `ResultsScreen` y conexión en `GameFlow`.**
   - Actualizar `ResultsScreen.tsx` para aceptar `currentPlayerId`, calcular `podium = buildPodiumModel(standings)` y usar `formatResultsHeadline(podium)` en el `<h1>`.
   - Implementar las tres ramas visuales del podio (`'classic-podium'`, `'tied-podium'` con tarjetas horizontales por puesto `1..3` e insignia `Empate`, y `'all-zero'` con tarjeta blanca sin podio ni corona) y renderizar la lista inferior `rest` con los puestos olímpicos reales y resaltado `(tú)` con `bg-sun-soft`.
   - En `GameFlow.tsx`, pasar `currentPlayerId` a `ResultsScreen`.
   - Verificación: `pnpm build` pasa.
4. **Modo vista previa (`src/App.tsx`) y documentación (`CLAUDE.md`).**
   - En `src/App.tsx`, habilitar `?preview=8` en `PreviewRouter` con `TurnSummaryScreen` y `&motivo=acierto|tiempo`, y añadir `&empate=primero|triple|segundo|tercero|cero` en `?preview=6` pasando `currentPlayerId="p-sofia"`.
   - Actualizar `CLAUDE.md` con `src/lib/standings.ts`, el comportamiento de `TurnSummaryScreen` y `ResultsScreen`, `TURN_SUMMARY_SECONDS = 6` y los nuevos parámetros de vista previa.
   - Verificación: `pnpm build` pasa; probar en navegador móvil (`390 px`) `?preview=8`, `?preview=8&motivo=tiempo`, `?preview=6` y los 5 valores de `&empate=`.

## Criterios de aceptación

- [ ] `pnpm build` termina sin errores.
- [ ] `TURN_SUMMARY_SECONDS` en `src/lib/constants.ts` vale `6`.
- [ ] En una partida real con 3 pestañas, tanto el dibujante como los adivinadores ven en `TurnSummaryScreen` la clasificación acumulada actualizada (idéntica en todas las pestañas) con el puesto olímpico, los puntos acumulados y la pastilla `+pts` junto al rol para quienes sumaron en ese turno.
- [ ] En `TurnSummaryScreen`, el jugador actual aparece identificado con `(tú)` y fondo `bg-sun-soft`.
- [ ] Si un jugador sale a mitad de la partida, sigue apareciendo en la clasificación de `TurnSummaryScreen` con sus puntos acumulados y la etiqueta `Salió`.
- [ ] Cuando nadie suma puntos en un turno (`time_up` sin «¡casi!», `word_timeout` o `drawer_left`), `TurnSummaryScreen` muestra el aviso `Nadie sumó puntos en este turno.` y debajo la clasificación acumulada completa sin pastillas `+pts`.
- [ ] En `ResultsScreen`, sin empates en los puestos `1..3` (`?preview=6`), se mantiene el podio clásico de 3 columnas (`2 - 1 - 3`) y el titular `¡Ganó Sofía!`.
- [ ] En `ResultsScreen`, con empate de 2 jugadores en 1.º puesto (`?preview=6&empate=primero`), el titular es `¡Empate entre Martina y Sofía!`, el podio muestra tarjetas horizontales para `1.º` (con corona, insignia `Empate` y ambos jugadores) y `3.º` (sin peldaño `2.º`), y el resto continúa en `4`, `5`…
- [ ] En `ResultsScreen`, con empate de 3 jugadores en 1.º puesto (`?preview=6&empate=triple`), el titular es `¡Empate en el 1.º puesto!`, el podio muestra una única tarjeta `1.º` con los 3 jugadores y el resto empieza en el puesto `4`.
- [ ] En `ResultsScreen`, con empate en 2.º puesto (`?preview=6&empate=segundo`), el titular mantiene al ganador único (`¡Ganó Sofía!`), el podio muestra tarjetas horizontales para `1.º` y `2.º` (sin `3.º`) y si hay empate en el `4.º` puesto ambos jugadores en la lista inferior muestran el puesto `4`.
- [ ] En `ResultsScreen`, con empate en 3.º puesto (`?preview=6&empate=tercero`), el titular es `¡Ganó Sofía!`, el podio muestra tarjetas horizontales para `1.º`, `2.º` y `3.º` (con ambos empatados) y el siguiente jugador en la lista inferior muestra el puesto `5`.
- [ ] En `ResultsScreen`, cuando todos los jugadores acaban con `0 pts` (`?preview=6&empate=cero`), el titular es `¡Nadie sumó puntos!`, no aparece podio ni corona, y todos los jugadores se listan en la tarjeta blanca con `0 pts` y `—` en la columna de puesto.
- [ ] En empate, el orden de los jugadores y el titular coinciden exactamente en todos los clientes (orden alfabético en español, insensible a mayúsculas y tildes).
- [ ] En `?preview=8` y `?preview=8&motivo=tiempo`, `TurnSummaryScreen` se renderiza sin errores en consola y con buen contraste en ancho móvil (`390 px`), sin texto `text-muted` sobre pinturas.
- [ ] `CLAUDE.md` documenta `src/lib/standings.ts`, la clasificación en `TurnSummaryScreen`, los empates en `ResultsScreen` y los nuevos parámetros de `?preview=`.

## Decisiones

- **Sí:** lista unificada de clasificación en `TurnSummaryScreen` (puesto + acumulado + rol y pastilla `+pts` en la misma fila). Elegido por el usuario: evita duplicar nombres en dos tarjetas largas y permite leer tanto el turno como la tabla general de un vistazo en móvil.
- **No:** dos tarjetas separadas («Puntos de este turno» y «Clasificación general») ni resumen limitado al Top 3/Top 5. Descartado por el usuario: ocupa más altura con redundancia o esconde jugadores del medio de la tabla.
- **Sí:** mostrar todos los jugadores (con filas compactas y scroll si hace falta) y subir `TURN_SUMMARY_SECONDS` de `4` a `6` segundos. Elegido por el usuario: 4 segundos resultaban insuficientes para leer una clasificación de hasta 12 jugadores.
- **No:** mantener `4` segundos o recortar la lista al Top 5. Descartado por el usuario.
- **Sí:** ranking olímpico (`1, 1, 3`) compartido entre `TurnSummaryScreen` y `ResultsScreen`. Elegido por el usuario: refleja fielmente cuántos jugadores están por delante y es consistente con la estructura de podio de 3 puestos.
- **No:** ranking denso (`1, 1, 2`). Descartado por el usuario.
- **Sí:** podio clásico de 3 columnas cuando no hay empates en los puestos `1..3`, y tarjetas horizontales por puesto (`sun`, `grape-soft`, `tangerine`) cuando sí hay empate en el podio. Elegido por el usuario: conserva la silueta icónica del podio en el caso habitual y escala limpiamente de 2 a 12 empatados en pantallas de `390 px` sin amontonar texto en columnas estrechas.
- **No:** apilar avatares dentro de las columnas estrechas de 3 columnas o usar un diseño mixto de columnas dinámicas según sean 2, 3 o 4+ empatados. Descartado por el usuario.
- **Sí:** titular con nombres cuando empatan 2 en 1.º (`¡Empate entre X y Y!`), genérico con 3+ (`¡Empate en el 1.º puesto!`) y caso explícito `¡Nadie sumó puntos!` sin podio ni corona cuando todos terminan en `0 pts`. Elegido por el usuario.
- **No:** titular genérico siempre ni mostrar corona/1.º puesto cuando nadie sumó puntos. Descartado por el usuario.
- **Sí:** mostrar en `TurnSummaryScreen` a todos los jugadores presentes en `standings` (coherente con SPEC 04 y `ResultsScreen`) marcando con la etiqueta discreta `Salió` a quienes no están en `players`. Elegido por el usuario.
- **No:** ocultar en `TurnSummaryScreen` a los jugadores desconectados o mostrarlos sin indicar que salieron. Descartado por el usuario.
- **Sí:** ordenar los empates alfabéticamente por apodo en español (y `id` como último criterio) y resaltar al jugador actual con `(tú)` y `bg-sun-soft` (o `bg-paper` sobre `bg-sun`). Elegido por el usuario: garantiza el mismo orden y el mismo titular en todos los dispositivos y ayuda a ubicarse al instante.
- **No:** depender del orden de llegada/turno de la sala para listar empates ni omitir el resaltado propio. Descartado por el usuario.
- **Sí:** añadir `?preview=8` (`&motivo=acierto|tiempo`) y `&empate=primero|triple|segundo|tercero|cero` en `?preview=6` dentro de `PreviewRouter`. Elegido por el usuario: permite verificar todos los estados visuales sin montar partidas reales.
- **Sí:** extraer la lógica pura de ordenación, ranking olímpico, agrupación y titulares a `src/lib/standings.ts`. Mantiene `TurnSummaryScreen` y `ResultsScreen` presentacionales y garantiza que ambas pantallas usen exactamente las mismas reglas.

## Riesgos

| Riesgo | Mitigación |
| --- | --- |
| Con 10–12 jugadores, la lista completa de `TurnSummaryScreen` supera el alto de una pantalla móvil | Filas compactas con el subtítulo de rol solo en quienes sumaron en ese turno; el contenedor `main` (`min-h-dvh`) permite scroll vertical natural y los `6` segundos dan margen suficiente para consultar la tabla. |
| Contraste insuficiente al resaltar la fila `(tú)` con `bg-sun-soft` dentro de la tarjeta de 1.º puesto (`bg-sun`) en modo `'tied-podium'` | En las tarjetas horizontales de 1.º puesto (`bg-sun`), la fila del jugador actual usa `bg-paper` con borde `border-ink` en lugar de `bg-sun-soft`, manteniendo contraste alto según `design/system.md`. |
| Un jugador que se desconecta brevemente y reconecta (SPEC 05) aparece marcado como `Salió` durante un turno | `isDisconnected` se calcula en vivo desde `players` (Presence); en cuanto el jugador vuelve a la sala desaparece la etiqueta `Salió` sin perder sus puntos ni su puesto. |
| Nombres muy largos en un empate de 2 jugadores (`¡Empate entre NombreMuyLargo1 y NombreMuyLargo2!`) | El `<h1>` de `ResultsScreen` mantiene `[overflow-wrap:anywhere]` y en empate de 2 jugadores el tamaño tipográfico puede ajustarse ligeramente si hace falta para no desbordar `max-w-97.5`. |

## Qué **no** entra en esta spec

- Marcador flotante permanente encima del lienzo en `GuesserScreen` o `DrawerCanvasScreen`.
- Cambios en la fórmula de puntos o en los puntos del dibujante (SPEC 22).
- Nuevos premios, estadísticas o galería de dibujos en el podio (futura spec).
- Cambios en `WaitingForWordScreen`.
- Cambios en el protocolo de eventos de red (`src/types/room.ts`).
- Criterios de desempate secundarios para romper empates en puntos.
- Indicadores animados de subida o bajada de posición entre turnos.

Cada uno de esos puntos, si entra en el proyecto, tendrá su propia spec.
