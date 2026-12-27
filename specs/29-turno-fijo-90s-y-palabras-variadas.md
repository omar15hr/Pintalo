# SPEC 29 — Turno fijo de 90 s y palabras siempre variadas

> **Estado:** Implementado
> **Depende de:** SPEC 01, SPEC 03, SPEC 18, SPEC 25, SPEC 26
> **Fecha:** 2026-12-27
> **Objetivo:** Simplificar la sala de espera eliminando los selectores de «Tiempo por turno» y «Temática de palabras» para fijar siempre los turnos de dibujo en 90 segundos y las recomendaciones de palabras en «Variado».

## Por qué existe esta spec

Tras sumar «Dibujos por jugador» (SPEC 18), «Temática de palabras» (SPEC 25) y «Modo de juego» (SPEC 26), la sala de espera (`LobbyScreen`) acumula cuatro bloques de botones antes de poder iniciar la partida. En el uso real del juego siempre se prefieren turnos de 90 segundos y el catálogo completo mezclado («Variado»), por lo que esos dos selectores añaden ruido visual y fricción innecesaria en pantallas móviles.

Eliminar ambos controles deja la sala de espera enfocada únicamente en lo que cambia entre partidas (rondas por jugador y modo individual o por equipos), manteniendo intacto el banco ampliado de 280 palabras, la renovación de sugerencias, el envío rápido y el bloqueo de palabras repetidas introducidos en SPEC 25.

## Alcance

**Dentro:**

- **Constantes fijas (`src/lib/constants.ts`):**
  - Cambiar `DEFAULT_TURN_DURATION` de `75` a `90` como duración fija de cada turno de dibujo.
  - Eliminar `TURN_DURATION_OPTIONS` (`[60, 75, 90]`).
  - Conservar `DEFAULT_WORD_CATEGORY = 'variado' as const` como temática fija para las recomendaciones y para la selección automática en modo equipos (SPEC 26).
- **Sala de espera simplificada (`src/components/LobbyScreen.tsx`):**
  - Eliminar los bloques «Tiempo por turno» (3 botones) y «Temática de palabras» (6 botones), dejando visibles únicamente «Dibujos por jugador» (SPEC 18) y «Modo de juego» (SPEC 26).
  - Ajustar el margen superior de «Dibujos por jugador» a `mt-5` para conservar el ritmo visual respecto a la lista de jugadores.
  - Eliminar las props `turnDuration`, `wordCategory`, `onChangeTurnDuration` y `onChangeWordCategory` de `LobbyScreenProps`.
  - Mantener intacto el pie resumen sobre el botón «Empezar partida» (`Se necesitan al menos 3 jugadores (faltan X) · cada jugador dibuja ...` / `Cada jugador dibuja X veces · X rondas` / `2 equipos aleatorios · cada jugador dibuja ...`) sin añadir el texto de `90 s`.
- **Protocolo y estado de sala limpios (`src/types/room.ts` y `src/hooks/useRoom.ts`):**
  - Eliminar el tipo `TurnDuration` y retirar los campos `turnDuration` y `wordCategory` de `PresencePayload`, `GameStartConfig`, `RoomBroadcastEvent` (`game:start`, `room:settings`, `room:rejoin_accept`) y `RoomState`.
  - Conservar el tipo `WordCategory` en `src/types/room.ts` porque sigue tipando la organización interna por packs de `src/lib/wordSuggestions.ts`.
  - Eliminar `setTurnDuration`, `setWordCategory` y toda lectura/escritura/sincronización de duración y temática en `useRoom` (`extractPresenceEntries`, `initialRoomState`, `handlePresenceSync`, `handleRejoinRequest`, `handleBroadcast`, `createRoom`, `joinRoom`, `rejoinRoom`, `updateLobbySettings`, `startGame` y `returnToLobby`).
  - En `startGame` (modo equipos, SPEC 26), llamar a `drawTeamWord(undefined, DEFAULT_WORD_CATEGORY)` usando siempre `'variado'`.
- **Flujo de partida y pantalla de palabra secreta (`src/components/GameFlow.tsx` y `src/components/SecretWordScreen.tsx`):**
  - En `GameFlow`, eliminar la prop `turnDuration` y la lectura de `gameStartConfig.wordCategory`; usar siempre `DEFAULT_TURN_DURATION` (`90`) para el reloj de dibujo, el umbral de pistas (SPEC 08), el cálculo de puntos por rapidez (SPEC 22) y el prop `totalSeconds` de `DrawerCanvasScreen` y `GuesserScreen`, y usar siempre `DEFAULT_WORD_CATEGORY` (`'variado'`) en `drawTeamWord`.
  - En `SecretWordScreen`, eliminar la prop `wordCategory` y la importación `getWordCategoryLabel`, pedir sugerencias siempre con `category: DEFAULT_WORD_CATEGORY` y simplificar el encabezado de sugerencias de `¿Sin ideas? · {Temática}` a `¿Sin ideas?`.
  - Conservar sin cambios el resto de SPEC 25: banco de 280 palabras organizado en los 5 packs dentro de `src/lib/wordSuggestions.ts` (combinados en `'variado'`), botón «Otras» ilimitado sin borrar el campo, envío directo sin modal de confirmación al elegir una sugerencia sin editar y bloqueo de palabras ya jugadas en la partida (`usedWords`).
- **Textos en otras pantallas (`src/components/HomeScreen.tsx` y `src/components/HowToPlaySheet.tsx`):**
  - En `HomeScreen`, actualizar el pie de `De 3 a 12 jugadores · turnos de 60 a 90 s` a `De 3 a 12 jugadores · turnos de 90 s`.
  - En `HowToPlaySheet`:
    - En «Si creas la sala (anfitrión)», actualizar `'En el lobby eliges la duración del turno, cuántas veces dibuja cada jugador y la temática de palabras.'` a `'En el lobby eliges cuántas veces dibuja cada jugador y el modo de juego.'`.
    - Conservar la captura `src/assets/help/empezar.webp` sin regenerarla, cambiando únicamente su `alt` de `'Selector de tiempo por turno y botón Empezar partida'` a `'Ajustes de la sala y botón Empezar partida'` y manteniendo `caption: 'Elige los ajustes y empieza'`.
    - En «Cómo es un turno», actualizar `'El dibujante escribe en secreto la palabra que va a dibujar (o elige y renueva sugerencias de la temática) y luego la dibuja.'` a `'El dibujante escribe en secreto la palabra que va a dibujar (o elige y renueva sugerencias variadas) y tiene 90 segundos para dibujarla.'`.
- **Enrutamiento, vista previa y documentación (`src/App.tsx` y `CLAUDE.md`):**
  - En `App`, dejar de pasar `turnDuration`, `wordCategory`, `onChangeTurnDuration` y `onChangeWordCategory` a `LobbyScreen`, y dejar de pasar `turnDuration` a `GameFlow`.
  - En `PreviewRouter`, eliminar el estado local `turnDuration` y `wordCategory`, dejar de pasar esas props a `?preview=2` (`LobbyScreen`) y `?preview=3` (`SecretWordScreen`), y cambiar `totalSeconds={75}` por `totalSeconds={DEFAULT_TURN_DURATION}` (`90`) en `?preview=4` (`DrawerCanvasScreen`) y `?preview=5` (`GuesserScreen`).
  - Actualizar `CLAUDE.md` reflejando la duración fija de `90 s`, la temática fija `'variado'`, los únicos dos selectores de `LobbyScreen` («Dibujos por jugador» y «Modo de juego»), el encabezado `¿Sin ideas?` en `SecretWordScreen` y el comportamiento actualizado de `useRoom` y `?preview=2`…`5`.

**Fuera de alcance (para futuras specs):**

- Modificar o eliminar los demás selectores de `LobbyScreen` («Dibujos por jugador» de SPEC 18 y «Modo de juego» de SPEC 26).
- Fusionar, eliminar o reorganizar los 5 packs temáticos o las 280 palabras de `src/lib/wordSuggestions.ts`.
- Cambiar el tiempo de elección de palabra (`CHOOSE_WORD_SECONDS = 30`), la duración del resumen (`TURN_SUMMARY_SECONDS = 6`) o las fórmulas de puntuación (`src/lib/scoring.ts`) y umbrales relativos de pistas (`HINT_THRESHOLDS = [0.5, 0.75]`).
- Añadir un selector de duración o de temáticas dentro de `RoomMenuSheet` o desde el podio (`ResultsScreen`).
- Regenerar la captura `src/assets/help/empezar.webp`.

## Modelo de datos

Esta funcionalidad **no introduce nuevas estructuras de datos ni claves de persistencia**; simplifica las constantes y los contratos de sala existentes retirando la variabilidad de duración y temática. `src/lib/wordSuggestions.ts` conserva intactos sus 5 packs internos y `WordCategory`.

```ts
// src/lib/constants.ts
/** Duración fija de cada turno de dibujo en segundos. */
export const DEFAULT_TURN_DURATION = 90;
/** Temática fija para sugerencias y palabras automáticas. */
export const DEFAULT_WORD_CATEGORY = 'variado' as const;
```

```ts
// src/types/room.ts (extracto actualizado)
export interface PresencePayload {
  id: string;
  nickname: string;
  joinedAt: number;
  roomStatus: RoomStatus;
  totalRounds?: TotalRounds;
  gameMode?: GameMode;
}

export interface GameStartConfig {
  turnOrder: string[];
  totalRounds: number;
  startedAt: number;
  gameMode?: GameMode;
  /** Asignación autoritativa playerId -> equipo en modo equipos. */
  teams?: TeamAssignments;
  /** Palabra automática del turno 0 en modo equipos. */
  initialWord?: string;
}

export type RoomBroadcastEvent =
  | {
      type: 'game:start';
      startedBy: string;
      startedAt: number;
      turnOrder?: string[];
      totalRounds?: number;
      gameMode?: GameMode;
      teams?: TeamAssignments;
      initialWord?: string;
    }
  | { type: 'game:return_to_lobby'; triggeredBy: string }
  | {
      type: 'room:settings';
      totalRounds?: TotalRounds;
      gameMode?: GameMode;
      updatedBy: string;
    }
  | { type: 'room:rejoin_request'; playerId: string }
  | {
      type: 'room:rejoin_accept';
      targetId: string;
      gameStartConfig: GameStartConfig;
    }
  | {
      type: 'room:rejoin_reject';
      targetId: string;
      reason?: 'ROOM_FULL' | 'GAME_ALREADY_STARTED';
    };

export interface RoomState {
  code: string | null;
  status: RoomStatus;
  totalRounds: TotalRounds;
  gameMode: GameMode;
  players: Player[];
  currentPlayerId: string;
  hostId: string | null;
  isConnected: boolean;
  isJoining: boolean;
  error: RoomErrorCode | null;
  gameStartConfig: GameStartConfig | null;
  isRejoining: boolean;
  isAutoRejoining: boolean;
  rejoinMode: RejoinMode;
  isConnectionLost: boolean;
}
```

Convenciones:

- `DEFAULT_TURN_DURATION` (`90`) y `DEFAULT_WORD_CATEGORY` (`'variado'`) mantienen sus nombres existentes en `src/lib/constants.ts` para minimizar cambios colaterales.
- `src/lib/scoring.ts`, `src/lib/hints.ts`, `DrawerCanvasScreen` y `GuesserScreen` siguen recibiendo `turnDuration` / `totalSeconds` como parámetro numérico (`90`), sin hardcodear números mágicos dentro de esos módulos.
- `WordCategory` y las 5 listas temáticas de `src/lib/wordSuggestions.ts` se conservan intactos para facilitar mantenimiento o una posible reactivación futura.

## Plan de implementación

1. **Fijar 90 s y «Variado» en `src/lib/constants.ts`, `src/components/SecretWordScreen.tsx`, `src/components/GameFlow.tsx` y las vistas previas de dibujo/palabra en `src/App.tsx`.**
   - Cambiar `DEFAULT_TURN_DURATION` a `90` en `src/lib/constants.ts`.
   - En `src/components/SecretWordScreen.tsx`, quitar la prop `wordCategory` y la importación `getWordCategoryLabel`, pasar siempre `DEFAULT_WORD_CATEGORY` a `drawWordSuggestions` y cambiar el título del grupo de sugerencias a `¿Sin ideas?`.
   - En `src/components/GameFlow.tsx`, quitar la prop `turnDuration` y la lectura de `gameStartConfig?.wordCategory`; usar `DEFAULT_TURN_DURATION` (`90`) para reloj, pistas, puntuación y `totalSeconds`, usar `DEFAULT_WORD_CATEGORY` en `drawTeamWord`, y dejar de pasar `wordCategory` a `SecretWordScreen`.
   - En `src/App.tsx`, dejar de pasar `turnDuration` a `GameFlow` y `wordCategory` a `SecretWordScreen`, y cambiar `totalSeconds={75}` por `totalSeconds={DEFAULT_TURN_DURATION}` en `?preview=4` y `?preview=5`.
   - Verificación: `pnpm build` pasa sin errores.
2. **Eliminar los bloques «Tiempo por turno» y «Temática de palabras» en `src/components/LobbyScreen.tsx`, `src/lib/constants.ts` y `src/App.tsx`.**
   - En `src/components/LobbyScreen.tsx`, eliminar las props `turnDuration`, `wordCategory`, `onChangeTurnDuration` y `onChangeWordCategory`, sus imports asociados (`TURN_DURATION_OPTIONS`, `WORD_CATEGORY_OPTIONS`, `TurnDuration`, `WordCategory`) y ambas secciones de selección; actualizar el margen superior de «Dibujos por jugador» a `mt-5` manteniendo el pie intacto.
   - En `src/lib/constants.ts`, eliminar `TURN_DURATION_OPTIONS` y documentar `DEFAULT_TURN_DURATION` y `DEFAULT_WORD_CATEGORY` como valores fijos.
   - En `src/App.tsx`, eliminar el estado `turnDuration` y `wordCategory` en `PreviewRouter` y dejar de pasar las 4 props retiradas a `LobbyScreen` tanto en `App` como en `?preview=2`.
   - Verificación: `pnpm build` pasa sin errores; comprobar `?preview=2` y `?preview=2&invitado=1`.
3. **Limpiar tipos y sincronización de duración y temática en `src/types/room.ts` y `src/hooks/useRoom.ts`.**
   - En `src/types/room.ts`, eliminar `TurnDuration` y quitar `turnDuration` y `wordCategory` de `PresencePayload`, `GameStartConfig`, `RoomBroadcastEvent` (`game:start`, `room:settings`, `room:rejoin_accept`) y `RoomState` (manteniendo `WordCategory`).
   - En `src/hooks/useRoom.ts`, eliminar `setTurnDuration`, `setWordCategory` y los campos `turnDuration` y `wordCategory` en el estado inicial, `extractPresenceEntries`, `handlePresenceSync`, `handleRejoinRequest`, `handleBroadcast`, `createRoom`, `joinRoom`, `rejoinRoom`, `updateLobbySettings`, `startGame` (usando `drawTeamWord(undefined, DEFAULT_WORD_CATEGORY)`) y `returnToLobby`.
   - Verificación: `pnpm build` pasa sin errores; probar creación de sala, cambio de rondas/modo, inicio, revancha y reconexión.
4. **Actualizar textos en `src/components/HomeScreen.tsx`, `src/components/HowToPlaySheet.tsx` y documentación en `CLAUDE.md`.**
   - En `src/components/HomeScreen.tsx`, cambiar el pie a `De 3 a 12 jugadores · turnos de 90 s`.
   - En `src/components/HowToPlaySheet.tsx`, actualizar los textos de «Si creas la sala (anfitrión)» y «Cómo es un turno», y ajustar el `alt` de `empezarImg` a `'Ajustes de la sala y botón Empezar partida'` conservando `src/assets/help/empezar.webp` sin regenerar.
   - Actualizar `CLAUDE.md` con los ajustes simplificados del lobby, los turnos fijos de 90 s, la temática fija `'variado'` y el modo vista previa actualizado.
   - Verificación: `pnpm build` pasa sin errores; revisar `?preview=1`, `?preview=2`, `?preview=3`, `?preview=4`, `?preview=5` y `?preview=7` en `360 px` y `390 px` sin errores de consola.

## Criterios de aceptación

- [ ] `pnpm build` termina sin errores.
- [ ] `src/lib/wordSuggestions.ts` no presenta cambios y conserva sus 5 packs internos con las 280 palabras únicas en `'variado'`.
- [ ] En `LobbyScreen` (tanto como anfitrión como en `?preview=2&invitado=1`), no aparecen los bloques «Tiempo por turno» ni «Temática de palabras»; solo se muestran «Dibujos por jugador» y «Modo de juego», y el pie mantiene el formato actual sin mencionar `90 s`.
- [ ] Al crear una sala y empezar una partida (en modo individual o en modo equipos, en partida inicial, revancha o tras relevo de anfitrión), cada turno de dibujo arranca siempre en `90` segundos (`1:30`).
- [ ] Durante un turno real de dibujo de 90 s, las pistas de letras aparecen al 50 % (`45 s`) y al 75 % (`67,5 s` transcurridos) y la puntuación por rapidez del anfitrión se calcula sobre `90 s` sin errores.
- [ ] En `SecretWordScreen` (partida real y `?preview=3`), el bloque de sugerencias muestra únicamente el encabezado `¿Sin ideas?` (sin `· Variado`) junto al botón «Otras», reparte 3 sugerencias mezcladas del catálogo completo de 280 palabras, permite renovar con «Otras» sin borrar el texto escrito, omite el modal de confirmación al enviar una sugerencia sin editar y sigue bloqueando palabras ya jugadas (`usedWords`).
- [ ] En modo equipos (SPEC 26), la palabra automática del turno 0 y de los turnos siguientes se selecciona siempre del banco completo `'variado'` sin repetir palabras ya jugadas, y cada turno dura `90 s`.
- [ ] `HomeScreen` muestra en el pie `De 3 a 12 jugadores · turnos de 90 s`.
- [ ] `HowToPlaySheet` (`?preview=7` y botón `?` en lobby) ya no menciona elegir duración del turno ni temática de palabras, indica que cada turno dura 90 segundos con sugerencias variadas, y conserva `src/assets/help/empezar.webp` sin regenerar con `alt="Ajustes de la sala y botón Empezar partida"`.
- [ ] En el modo vista previa, `?preview=2` solo permite interactuar con «Dibujos por jugador» y «Modo de juego», `?preview=3` muestra `¿Sin ideas?` con sugerencias de «Variado», y `?preview=4` y `?preview=5` usan `totalSeconds = 90` sin errores en consola.
- [ ] `src/types/room.ts` y `src/hooks/useRoom.ts` ya no exponen `TurnDuration`, `setTurnDuration`, `setWordCategory` ni sincronizan `turnDuration` / `wordCategory` en `room:settings`, `PresencePayload`, `game:start`, `room:rejoin_accept` o `RoomState`.
- [ ] `CLAUDE.md` refleja la simplificación del lobby, los 90 s fijos, las sugerencias siempre en `'variado'` y el comportamiento actualizado de las vistas previas.

## Decisiones

- **Sí:** fijar la duración del turno en `90 s` (`DEFAULT_TURN_DURATION = 90`) y la temática en `'variado'` (`DEFAULT_WORD_CATEGORY = 'variado'`), eliminando los selectores «Tiempo por turno» y «Temática de palabras» de `LobbyScreen`. Elegido por el usuario para reducir la cantidad de botones en la sala de espera.
- **No:** mantener los selectores ocultos en UI conservando setters y sincronización en `useRoom`, ni fusionar las 280 palabras en una lista plana borrando los packs de `src/lib/wordSuggestions.ts`. Descartado por el usuario: se limpia la lógica muerta de sala/protocolo pero se preservan los packs internos ordenados por si en el futuro se reutilizan.
- **Sí:** mantener el pie de `LobbyScreen` sin añadir `90 s`, y actualizar en cambio el pie de `HomeScreen` (`turnos de 90 s`), el encabezado de sugerencias de `SecretWordScreen` (solo `¿Sin ideas?`) y los textos de `HowToPlaySheet`. Elegido por el usuario para mantener limpia la sala de espera y coherentes todos los textos visibles.
- **No:** añadir `90 s` al pie de `LobbyScreen`, dejar `¿Sin ideas? · Variado` en `SecretWordScreen` o dejar sin actualizar los textos de `HomeScreen` / `HowToPlaySheet`. Descartado por el usuario.
- **Sí:** conservar `src/assets/help/empezar.webp` sin regenerar y ajustar únicamente su texto alternativo (`alt`), igual que en SPEC 18 y SPEC 25. Elegido por el usuario para no meter trabajo de regeneración de capturas en esta spec.
- **No:** eliminar `empezar.webp` de `HowToPlaySheet` o regenerar las capturas `.webp` ahora. Descartado por el usuario.

## Riesgos

| Riesgo | Mitigación |
| --- | --- |
| Durante un despliegue en Vercel, una pestaña con la versión anterior abierta podría enviar `turnDuration` o `wordCategory` en `room:settings` o esperar `turnDuration` en `room:rejoin_accept` | Los clientes nuevos ignoran propiedades desconocidas en eventos entrantes; una recarga única resuelve cualquier sesión mixta efímera porque no existe base de datos ni sesiones persistentes largas. |
| Eliminar el tipo `WordCategory` por descuido rompería `src/lib/wordSuggestions.ts` | Mantener explícitamente `WordCategory` en `src/types/room.ts` y verificar con `pnpm build` sin modificar `src/lib/wordSuggestions.ts`. |

## Qué **no** entra en esta spec

- Quitar o modificar «Dibujos por jugador» (SPEC 18) o «Modo de juego» (SPEC 26) en `LobbyScreen`.
- Eliminar o aplanar los 5 packs temáticos de `src/lib/wordSuggestions.ts` o alterar las reglas de sugerencias/repetidas de SPEC 25.
- Cambiar la puntuación por rapidez (SPEC 22), los porcentajes de pistas (SPEC 08) o los temporizadores de elección/resumen.
- Regenerar las capturas `.webp` de `src/assets/help/`.

Cada uno de esos puntos, si entra en el proyecto, tendrá su propia spec.
