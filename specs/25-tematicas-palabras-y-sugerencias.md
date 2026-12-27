# SPEC 25 — Temáticas de palabras, renovación de sugerencias y palabras sin repetir

> **Estado:** Implementado
> **Depende de:** SPEC 01, SPEC 03, SPEC 05, SPEC 11, SPEC 14, SPEC 18
> **Fecha:** 2026-12-26
> **Objetivo:** Ampliar el diccionario en temáticas seleccionables por el anfitrión en el lobby, permitir renovar sugerencias y omitir la confirmación al elegir una del sistema en `SecretWordScreen`, y evitar palabras repetidas durante una misma partida.

## Por qué existe esta spec

El banco actual en `src/lib/wordSuggestions.ts` solo tiene 60 palabras de un único tono humorístico. En grupos grandes (8–12 jugadores) o en varias partidas seguidas el catálogo se agota rápido y no se adapta al estilo de cada grupo.

Además, en `SecretWordScreen` el dibujante queda atrapado con las 3 sugerencias iniciales sin opción de pedir otras si no sabe cómo dibujarlas, y al elegir una palabra sugerida por el propio sistema todavía debe pasar por el modal «¿Está correcta la palabra que vas a dibujar?», pensado para detectar erratas al escribir a mano. Por último, no existe memoria por partida de las palabras ya jugadas, por lo que una misma palabra puede repetirse en turnos distintos de la misma partida.

## Alcance

**Dentro:**

- **Normalización canónica compartida (`src/lib/text.ts`):**
  - Exportar `toWordKey(str: string): string` reutilizando la normalización compacta actual (`compactWord`: sin tildes, minúsculas, solo alfanuméricos, sin espacios), de modo que `isCorrectGuess`, el filtro de sugerencias y el bloqueo de repetidas usen exactamente la misma equivalencia.
- **Banco ampliado y organizado por temáticas (`src/lib/wordSuggestions.ts` y `src/lib/constants.ts`):**
  - Definir `DEFAULT_WORD_CATEGORY = 'variado'` en `src/lib/constants.ts`.
  - Organizar el diccionario en **5 packs temáticos** + la opción virtual **`Variado`** (valor por defecto, mezcla todos los packs), con ~50–60 palabras por pack (~280 palabras únicas en total):
    1. `variado` — **Variado** (mezcla los 5 packs).
    2. `divertidas` — **Divertidas** (conserva íntegras las 60 palabras actuales de `FUNNY_WORDS`).
    3. `animales` — **Animales** (~55 palabras dibujables).
    4. `comida` — **Comida** (~55 palabras dibujables).
    5. `objetos` — **Objetos y casa** (~55 palabras dibujables).
    6. `personajes` — **Personajes y acciones** (~55 palabras dibujables).
  - Mayoría de palabras de 1 sola palabra, admitiendo algunas expresiones muy dibujables de **máximo 2 palabras** (p. ej. `Pez espada`, `Oso polar`, `Huevo frito`).
  - **Invariantes del catálogo:** cada palabra de todos los packs cumple la validación vigente de `SecretWordScreen` (3 a 20 letras sin contar espacios, máximo 2 palabras, solo letras españolas `[A-Za-zÁÉÍÓÚÜÑáéíóúüñ]`, sin números ni símbolos), no hay duplicados entre packs según `toWordKey`, y cada pack individual contiene al menos 50 palabras (suficiente para superar los 36 turnos máximos de 12 jugadores × 3 rondas sin agotar opciones).
  - Mantener una baraja mezclada por temática y ampliar `drawWordSuggestions(options)` para aceptar `category`, `count` (por defecto `3`), `excludeWords` (ya jugadas en la partida) y `avoidWords` (sugerencias visibles actualmente al renovar), reciclando solo palabras no jugadas cuando se agota la baraja y degradando al pack completo únicamente si no quedaran suficientes palabras sin jugar.
  - Exportar `WORD_CATEGORY_OPTIONS`, `isWordCategory`, `normalizeWordCategory` y `getWordCategoryLabel`.
- **Selección y sincronización de temática en el lobby (`src/types/room.ts`, `src/hooks/useRoom.ts`, `src/components/LobbyScreen.tsx`):**
  - Selección única por sala, siempre iniciada en `'variado'` (solo en memoria por sala, sin `localStorage`).
  - En `LobbyScreen`, añadir el bloque «Temática de palabras» debajo de «Tiempo por turno» (o debajo de «Dibujos por jugador» si SPEC 18 ya está aplicada) como cuadrícula de 2 columnas (`grid-cols-2 gap-2.5`) con el mismo estilo de botones (`rounded-[14px] border-2 border-ink`, activo en `bg-sun`, inactivo en `bg-paper enabled:hover:bg-paint-soft`, `aria-pressed={selected}`). Solo el anfitrión puede cambiarla; los invitados ven la selección sincronizada en vivo y deshabilitada (`disabled={!isHost}`).
  - Incluir `wordCategory` en `PresencePayload`, `room:settings`, `game:start`, `GameStartConfig` (y por tanto en `room:rejoin_accept`) y `RoomState`, de forma opcional y retrocompatible en los eventos de red para convivir sin conflictos con SPEC 18 (actualmente en borrador).
  - Conservar la temática elegida en: nuevas entradas al lobby, relevo de anfitrión (en lobby o durante la partida), revancha directa desde el podio (SPEC 11), vuelta al lobby y entrada/reconexión a una partida en curso (SPEC 05 / SPEC 14).
- **Renovación de sugerencias, flujo ágil sin confirmación y bloqueo de repetidas (`src/components/SecretWordScreen.tsx`):**
  - Mostrar la temática activa junto al título del grupo de sugerencias (`¿Sin ideas? · {Temática}`) y un botón compacto a su derecha (`Otras`, con icono de recarga y `aria-label="Cargar nuevas sugerencias"`), usando `flex-wrap` para no desbordar en `360 px`.
  - Pulsar «Otras» carga 3 sugerencias nuevas de la temática activa excluyendo `usedWords` y evitando repetir las 3 recién mostradas (`avoidWords`), de forma **ilimitada** durante los 30 segundos del temporizador y sin borrar lo que el jugador ya tenga escrito o seleccionado en el campo; tocar una sugerencia nueva sustituye el contenido del campo.
  - **Flujo ágil al usar una sugerencia del sistema:**
    - Tocar una chip de sugerencia rellena el campo (actualizando la vista previa de rayas y el contador de letras) y marca esa palabra como elegida del sistema (`pickedSuggestion`).
    - Al pulsar «Listo, ¡a dibujar!» (o enviar con Enter), si la palabra normalizada coincide exactamente con la sugerencia seleccionada sin haber sido editada a mano, **omite el modal de confirmación** y envía la palabra directamente al lienzo.
    - Si el jugador escribe manualmente la palabra o modifica aunque sea un carácter tras tocar una sugerencia, `pickedSuggestion` se limpia y se mantiene el modal de confirmación «¿Está correcta la palabra que vas a dibujar?».
  - **Bloqueo de palabras repetidas en la misma partida:**
    - Recibir `usedWords` y comparar con `toWordKey`.
    - Si el jugador escribe una palabra ya jugada en esta partida, mostrar de inmediato el aviso en `text-tomato` (`Esa palabra ya se jugó en esta partida. Elige otra.`), deshabilitar «Listo, ¡a dibujar!» y bloquear el envío en `handleSubmit`.
- **Historial de palabras jugadas por partida (`src/components/GameFlow.tsx`):**
  - Leer `wordCategory` desde `gameStartConfig` mediante `normalizeWordCategory`.
  - Mantener `usedWords` (`usedWordsRef` + estado `usedWords: string[]` de claves normalizadas `toWordKey`), que nace vacío en cada partida nueva y se reinicia automáticamente en cada revancha gracias al remontaje de `GameFlow` por `gameStartConfig.startedAt` (SPEC 11).
  - Registrar la palabra jugada en `turn:word_selected` y como red de seguridad en `turn:sync` (si trae `word`) y `turn:end` (si trae `secretWord`).
  - Incluir `usedWords` en `game:state` (cuando el anfitrión responde a `game:state_request`) y adoptarlo al recibir `game:state`, garantizando continuidad tras reconexiones (SPEC 05), entradas en curso (SPEC 14) y relevos de anfitrión.
  - Pasar `wordCategory` y `usedWords` a `SecretWordScreen`.
- **Ayuda («Cómo se juega»), vista previa y documentación (`HowToPlaySheet.tsx`, `src/App.tsx`, `CLAUDE.md`):**
  - En `HowToPlaySheet`, actualizar los textos de «Si creas la sala (anfitrión)» (mencionar elección de temática de palabras en el lobby) y «Cómo es un turno» (mencionar que el dibujante puede escribir una palabra o elegir/renovar sugerencias), sin regenerar ninguna captura `.webp`.
  - En `PreviewRouter` (`src/App.tsx`), conectar `wordCategory` de forma interactiva en `?preview=2` (`LobbyScreen`) y propagarla a `?preview=3` (`SecretWordScreen`), añadiendo en `?preview=3` palabras ya jugadas de ejemplo (p. ej. `['elefante', 'pizza']`) para probar el botón «Otras», el envío directo al tocar una sugerencia y el bloqueo al escribir una palabra repetida.
  - Actualizar `CLAUDE.md` documentando las temáticas en `wordSuggestions.ts`, `wordCategory` en `useRoom` / `LobbyScreen` / `GameFlow`, la renovación y flujo rápido en `SecretWordScreen` y `usedWords` en `game:state`.

**Fuera de alcance (para futuras specs):**

- Palabras personalizadas por sala, listas creadas por usuarios o carga desde archivo externo.
- Traducción del banco de palabras o interfaz a otros idiomas.
- Cambio de temática desde el podio (`ResultsScreen`).
- Cambios en las reglas de validación de longitud o caracteres (siguen siendo 3–20 letras, máximo dos palabras, sin números ni símbolos).
- Multiselección o combinación personalizada de varios packs a la vez.
- Persistencia de la última temática elegida en `localStorage`.
- Historial de palabras compartidas entre revanchas seguidas (cada revancha inicia con el historial limpio).
- Regenerar las capturas `.webp` de `src/assets/help/`.

## Modelo de datos

```ts
// src/types/room.ts
export type WordCategory =
  | 'variado'
  | 'divertidas'
  | 'animales'
  | 'comida'
  | 'objetos'
  | 'personajes';

export interface PresencePayload {
  id: string;
  nickname: string;
  joinedAt: number;
  roomStatus: RoomStatus;
  turnDuration?: TurnDuration;
  wordCategory?: WordCategory;
}

export interface GameStartConfig {
  turnOrder: string[];
  totalRounds: number;
  startedAt: number;
  wordCategory?: WordCategory;
}

// Ampliaciones retrocompatibles en RoomBroadcastEvent:
| {
    type: 'game:start';
    startedBy: string;
    startedAt: number;
    turnDuration?: TurnDuration;
    turnOrder?: string[];
    totalRounds?: number;
    wordCategory?: WordCategory;
  }
| {
    type: 'room:settings';
    turnDuration: TurnDuration;
    wordCategory?: WordCategory;
    updatedBy: string;
  }

// Ampliación retrocompatible en GameBroadcastEvent (`game:state`):
| {
    type: 'game:state';
    targetId: string;
    turnIndex: number;
    round: number;
    drawerId: string;
    phase: GameStatePhase;
    secretWord: string;
    secondsLeft?: number;
    scores: ScoreBoard;
    drawCounts: DrawCounts;
    fastestGuess: { playerName: string; seconds: number } | null;
    fastestDrawing: { drawerName: string; word: string; seconds: number } | null;
    /** Claves normalizadas (`toWordKey`) de palabras ya jugadas en esta partida. */
    usedWords?: string[];
  }

// En RoomState:
export interface RoomState {
  // ...campos existentes
  turnDuration: TurnDuration;
  wordCategory: WordCategory;
}
```

```ts
// src/lib/constants.ts
export const DEFAULT_WORD_CATEGORY = 'variado' as const;
```

```ts
// src/lib/text.ts
/** Clave canónica sin tildes, minúsculas ni espacios (compartida con isCorrectGuess). */
export function toWordKey(str: string): string;
```

```ts
// src/lib/wordSuggestions.ts
export interface WordCategoryOption {
  id: WordCategory;
  label: string;
}

export const WORD_CATEGORY_OPTIONS: readonly WordCategoryOption[] = [
  { id: 'variado', label: 'Variado' },
  { id: 'divertidas', label: 'Divertidas' },
  { id: 'animales', label: 'Animales' },
  { id: 'comida', label: 'Comida' },
  { id: 'objetos', label: 'Objetos y casa' },
  { id: 'personajes', label: 'Personajes y acciones' },
];

export interface DrawWordSuggestionsOptions {
  category?: WordCategory;
  count?: number;
  excludeWords?: readonly string[];
  avoidWords?: readonly string[];
}

export function isWordCategory(raw: unknown): raw is WordCategory;
export function normalizeWordCategory(raw?: unknown): WordCategory;
export function getWordCategoryLabel(category: WordCategory): string;
export function drawWordSuggestions(options?: DrawWordSuggestionsOptions): string[];
```

```ts
// src/hooks/useRoom.ts (en UseRoomReturn)
export interface UseRoomReturn extends RoomState {
  // ...propiedades y métodos existentes
  setWordCategory: (category: WordCategory) => Promise<void>;
}

// src/components/LobbyScreen.tsx
interface LobbyScreenProps {
  // ...props existentes
  wordCategory: WordCategory;
  onChangeWordCategory: (category: WordCategory) => Promise<void>;
}

// src/components/SecretWordScreen.tsx
interface SecretWordScreenProps {
  // ...props existentes
  wordCategory?: WordCategory;
  usedWords?: readonly string[];
}
```

Convenciones:

- No se crean tipos nuevos de evento en `RoomBroadcastEvent` ni en `GameBroadcastEvent`; se amplían de forma opcional `room:settings`, `game:start`, `GameStartConfig` (reutilizado en `room:rejoin_accept`) y `game:state`.
- `room:settings` siempre envía todos los ajustes vigentes del lobby (`turnDuration` y `wordCategory`, y cualquier ajuste adicional de SPEC 18 si ya está implementado) para no pisar un ajuste al cambiar otro; los receptores ignoran `room:settings` cuando `statusRef.current !== 'lobby'`.
- `usedWords` en `GameFlow` almacena claves normalizadas con `toWordKey` (sin duplicados y en orden de inserción), por lo que nunca excede el número de turnos jugados en la partida (máximo 36 cadenas cortas).
- En `SecretWordScreen`, `pickedSuggestion` solo se activa al tocar una chip de sugerencia y se anula en cuanto el `<input>` recibe cualquier cambio manual (`onChange`). Renovar sugerencias con «Otras» no modifica el `<input>` ni anula `pickedSuggestion`.
- Los nombres `WordCategory`, `DEFAULT_WORD_CATEGORY`, `WORD_CATEGORY_OPTIONS`, `WordCategoryOption`, `DrawWordSuggestionsOptions`, `isWordCategory`, `normalizeWordCategory`, `getWordCategoryLabel`, `toWordKey`, `setWordCategory`, `onChangeWordCategory`, `usedWords` y el rótulo del botón `Otras` son una propuesta de esta spec: revisar al aprobar.

## Plan de implementación

1. **Tipos, constante por defecto y normalización compartida (`src/types/room.ts`, `src/lib/constants.ts`, `src/lib/text.ts`).**
   - En `src/lib/text.ts`, exportar `toWordKey` (usando la misma lógica de `compactWord` y haciéndolo usar por `isCorrectGuess` e `isCloseGuess`).
   - En `src/types/room.ts`, añadir `WordCategory`, incluir `wordCategory?: WordCategory` en `PresencePayload`, `GameStartConfig`, `game:start` y `room:settings`, incluir `wordCategory: WordCategory` en `RoomState`, y añadir `usedWords?: string[]` a `game:state`.
   - En `src/lib/constants.ts`, añadir `DEFAULT_WORD_CATEGORY = 'variado' as const`.
   - Inicializar `wordCategory: DEFAULT_WORD_CATEGORY` en `initialRoomState` de `src/hooks/useRoom.ts` para dejar el build verde desde el primer paso.
   - Verificación: `pnpm build` pasa.
2. **Diccionario temático ampliado y baraja sin repeticiones (`src/lib/wordSuggestions.ts`).**
   - Conservar las 60 palabras existentes en el pack `divertidas` y añadir los 4 nuevos packs (`animales`, `comida`, `objetos`, `personajes`) con 50–60 palabras dibujables cada uno (~280 palabras únicas en total), validando que todas cumplan 3–20 letras, máximo 2 palabras, solo letras españolas y cero duplicados entre packs según `toWordKey`.
   - Implementar `WORD_CATEGORY_OPTIONS`, `isWordCategory`, `normalizeWordCategory`, `getWordCategoryLabel` y la baraja por temática en `drawWordSuggestions(options)` con soporte de `excludeWords` y `avoidWords`, reciclado seguro de palabras no jugadas y respaldo ante agotamiento extremo.
   - Verificación: `pnpm build` pasa; comprobar con un chequeo puntual que ninguna entrada viola la regex/longitud de `SecretWordScreen` ni repite `toWordKey` entre packs.
3. **Sincronización de `wordCategory` en `src/hooks/useRoom.ts`.**
   - Parsear `wordCategory` en `extractPresenceEntries` con `isWordCategory`.
   - Incluir `wordCategory: DEFAULT_WORD_CATEGORY` al crear sala (`createRoom`), leerlo desde la presencia del anfitrión al unirse en lobby (`joinRoom`), y adoptarlo desde `normalizeWordCategory(response.gameStartConfig.wordCategory)` al entrar o volver a una partida en curso (`joinRoom` en `playing` y `rejoinRoom`).
   - Unificar la actualización de ajustes en un helper interno `updateLobbySettings` usado por `setTurnDuration` y `setWordCategory`: validar anfitrión y `statusRef.current === 'lobby'`, actualizar `myPresenceRef.current` y `stateRef.current` síncronamente antes del `await`, llamar a `setState`, `channel.track` y emitir `room:settings` con ambos campos vigentes.
   - En `handleBroadcast`: en `room:settings`, ignorar si `statusRef.current !== 'lobby'` y actualizar `turnDuration` y `wordCategory` (si viene informado y es válido); en `game:start`, sincronizar `state.wordCategory` y guardar `wordCategory` normalizado dentro de `gameStartConfig`.
   - En `handlePresenceSync`, cuando el cliente hereda el rol de anfitrión, sincronizar `roomStatus`, `turnDuration` y `wordCategory` en `PresencePayload` si difieren.
   - En `startGame`, enviar `wordCategory: stateRef.current.wordCategory` y conservar los ajustes en `PresencePayload`; en `returnToLobby`, conservar `turnDuration` y `wordCategory` en `PresencePayload`.
   - Exponer `setWordCategory` en `UseRoomReturn`.
   - Verificación: `pnpm build` pasa.
4. **Selector de temáticas en `src/components/LobbyScreen.tsx` y conexión en `src/App.tsx`.**
   - Añadir props `wordCategory` y `onChangeWordCategory` a `LobbyScreen`.
   - Renderizar el bloque «Temática de palabras» debajo de «Tiempo por turno» (o de «Dibujos por jugador» si SPEC 18 ya está presente) en `grid-cols-2 gap-2.5` con `WORD_CATEGORY_OPTIONS`, `min-h-11.5 px-2.5 py-2 text-[14px] leading-tight font-bold`, `bg-sun` en la activa, `aria-pressed={selected}` y `disabled={!isHost}`.
   - Conectar `wordCategory={room.wordCategory}` y `onChangeWordCategory={room.setWordCategory}` desde `src/App.tsx`.
   - Verificación: `pnpm build` pasa; con 2 pestañas reales en lobby, cambiar de temática como anfitrión se refleja al instante en invitados y en una 3.ª pestaña que se una después.
5. **Renovación de sugerencias, flujo sin modal y bloqueo de repetidas en `src/components/SecretWordScreen.tsx`.**
   - Añadir props opcionales `wordCategory = DEFAULT_WORD_CATEGORY` y `usedWords = []`.
   - Mostrar en la cabecera de sugerencias `¿Sin ideas? · {getWordCategoryLabel(wordCategory)}` y el botón `Otras` (con icono de recarga y `aria-label="Cargar nuevas sugerencias"`), repartiendo 3 nuevas sugerencias con `excludeWords: usedWords` y `avoidWords: suggestions` sin alterar el `<input>` ni `pickedSuggestion`.
   - Registrar `pickedSuggestion` al pulsar una chip y limpiarlo en `onChange` del `<input>`.
   - Evaluar `isAlreadyUsed` con `toWordKey`: si es `true`, mostrar el error en `text-tomato` (`Esa palabra ya se jugó en esta partida. Elige otra.`), deshabilitar «Listo, ¡a dibujar!» y bloquear el envío en `handleSubmit`.
   - En `handleSubmit`, cuando `pickedSuggestion !== null && normalized === normalizeSecretWord(pickedSuggestion)`, omitir `setPendingWord` y llamar directamente a `onSubmitWord(normalized)` (respetando `submittedRef` y `timedOutRef`); mantener el modal de confirmación para cualquier palabra escrita o editada a mano.
   - Verificación: `pnpm build` pasa.
6. **Seguimiento de palabras jugadas y propagación en `src/components/GameFlow.tsx`.**
   - Derivar `wordCategory = normalizeWordCategory(gameStartConfig?.wordCategory)`.
   - Mantener `usedWordsRef` + estado `usedWords: string[]` y un helper `recordUsedWords(words: readonly string[])` que normaliza con `toWordKey` y evita duplicados.
   - Llamar a `recordUsedWords` en `turn:word_selected`, `turn:sync` (si trae `word`), `turn:end` (si trae `secretWord`) y `game:state` (combinando `event.usedWords` y `event.secretWord`, tanto si el destino es `currentPlayerId` como para otros clientes cuando `event.turnIndex >= current.turnIndex`).
   - Incluir `usedWords: usedWordsRef.current` al emitir `game:state` como anfitrión.
   - Pasar `wordCategory={wordCategory}` y `usedWords={usedWords}` a `SecretWordScreen`.
   - Verificación: `pnpm build` pasa; en partida real de 3 pestañas, las palabras jugadas no reaparecen en sugerencias ni pueden escribirse de nuevo, se conservan tras recargar una pestaña (SPEC 05) y se reinician al pulsar «Jugar otra vez» (SPEC 11).
7. **Ayuda (`HowToPlaySheet.tsx`), vista previa (`PreviewRouter` en `src/App.tsx`) y documentación (`CLAUDE.md`).**
   - En `src/components/HowToPlaySheet.tsx`, actualizar el párrafo de ajustes del anfitrión para mencionar la temática de palabras y el párrafo del turno del dibujante para mencionar la opción de elegir y renovar sugerencias (sin modificar archivos `.webp`).
   - En `PreviewRouter` (`src/App.tsx`), añadir estado interactivo `wordCategory` en `?preview=2`, propagarlo a `?preview=3` y pasar `usedWords={['elefante', 'pizza']}` en `?preview=3`.
   - Actualizar `CLAUDE.md` con el banco temático, `wordCategory`, la renovación y flujo rápido en `SecretWordScreen` y `usedWords` en `game:state`.
   - Verificación: `pnpm build` pasa; probar en navegador móvil (`360 px` y `390 px`) `?preview=2`, `?preview=3` y `?preview=7`.

## Criterios de aceptación

- [ ] `pnpm build` termina sin errores.
- [ ] `src/lib/wordSuggestions.ts` conserva las 60 palabras originales dentro del pack `divertidas` y ofrece 5 packs temáticos (`divertidas`, `animales`, `comida`, `objetos`, `personajes`) más `variado`, con al menos 50 palabras por pack individual (~280 palabras únicas en total).
- [ ] Todas las palabras de los 5 packs cumplen la validación vigente de `SecretWordScreen` (3 a 20 letras sin espacios, máximo 2 palabras, solo letras españolas, sin números ni símbolos) y no existen duplicados entre packs al normalizar con `toWordKey`.
- [ ] Al crear una sala nueva, «Temática de palabras» aparece preseleccionada en `Variado` sin leer ni guardar nada en `localStorage`.
- [ ] En `LobbyScreen`, el anfitrión puede cambiar entre las 6 temáticas en una cuadrícula de 2 columnas; los invitados ven la temática seleccionada en `bg-sun` actualizarse en vivo sin poder modificarla.
- [ ] Un jugador que se une al lobby después de que el anfitrión cambió a `Animales` ve `Animales` seleccionado al entrar.
- [ ] Si el anfitrión elige una temática en el lobby y abandona la sala, el nuevo anfitrión conserva esa temática y cualquier jugador que se una después también la recibe.
- [ ] Al iniciar la partida con una temática concreta (p. ej. `Comida`), `SecretWordScreen` muestra `¿Sin ideas? · Comida` y únicamente sugiere palabras del pack `comida`.
- [ ] Al pulsar «Otras» en `SecretWordScreen`, se cargan 3 sugerencias nuevas de la temática activa distintas de las 3 recién mostradas y de las palabras ya jugadas; se puede pulsar tantas veces como se quiera durante los 30 segundos y no borra lo que el jugador ya escribió o seleccionó en el campo.
- [ ] Al tocar una sugerencia del sistema en `SecretWordScreen`, se rellena el campo con su vista previa de rayas; al pulsar «Listo, ¡a dibujar!» sin editarla, se omite el modal de confirmación y el turno pasa directamente a `DrawerCanvasScreen`.
- [ ] Si el jugador escribe una palabra manualmente o edita aunque sea un carácter después de tocar una sugerencia, al pulsar «Listo, ¡a dibujar!» aparece el modal «¿Está correcta la palabra que vas a dibujar?» antes de pasar al lienzo.
- [ ] Una palabra ya jugada en un turno anterior de la misma partida no vuelve a aparecer en las sugerencias iniciales ni al pulsar «Otras».
- [ ] Si el dibujante escribe manualmente una palabra ya jugada en la misma partida (incluso variando mayúsculas, tildes o espacios, p. ej. `camion` tras jugarse `Camión`), aparece el aviso `Esa palabra ya se jugó en esta partida. Elige otra.` y «Listo, ¡a dibujar!» permanece deshabilitado.
- [ ] Si un jugador recarga o entra a mitad de partida (SPEC 05 / SPEC 14), recibe `wordCategory` (en `room:rejoin_accept`) y `usedWords` (en `game:state`), por lo que cuando le toca dibujar mantiene la temática y sigue bloqueando las palabras ya jugadas antes de su llegada.
- [ ] Al pulsar «Jugar otra vez» desde el podio (SPEC 11), la revancha conserva la temática elegida en la partida anterior (incluso si cambió el anfitrión) y reinicia el historial de palabras jugadas para que puedan volver a salir.
- [ ] Al pulsar «Volver al lobby» desde el podio, el lobby conserva seleccionada la temática configurada.
- [ ] En `?preview=2` se puede cambiar la temática de forma interactiva y al pulsar «Empezar partida» (`?preview=3`) se refleja en `¿Sin ideas? · {Temática}`; en `?preview=3` funciona el botón «Otras», tocar una sugerencia + «Listo, ¡a dibujar!» salta el modal, y escribir `elefante` o `pizza` muestra el aviso de palabra ya jugada sin errores en consola en anchos de `360 px` y `390 px`.
- [ ] `HowToPlaySheet` (`?preview=7`) menciona la temática en el lobby y la opción de renovar sugerencias, sin modificar los archivos `.webp` existentes, y `CLAUDE.md` queda actualizado.

## Decisiones

- **Sí:** selección única de temática en `LobbyScreen` con `Variado` (mezcla todos los packs) por defecto. Elegido por el usuario: encaja con los selectores existentes del lobby, evita estados inválidos de 0 packs activos y simplifica el protocolo.
- **No:** multiselección de varios packs a la vez. Descartado por el usuario.
- **Sí:** 5 packs temáticos (`Divertidas` con las 60 actuales, `Animales`, `Comida`, `Objetos y casa`, `Personajes y acciones`) + `Variado` (~50–60 palabras por pack, ~280 en total), mayoría de 1 palabra y algunas expresiones muy dibujables de máximo 2 palabras. Elegido por el usuario.
- **No:** catálogo reducido de 3 packs o prohibir palabras de 2 términos ya permitidas por la validación. Descartado por el usuario.
- **Sí:** al tocar una sugerencia se rellena el campo (mostrando la vista previa de rayas) y al pulsar «Listo, ¡a dibujar!» sin editarla se omite el modal de confirmación; el modal se mantiene solo para palabras escritas o editadas a mano. Elegido por el usuario: elimina la fricción redundante sin arriesgar envíos accidentales en un solo toque.
- **No:** envío inmediato al primer toque sobre la chip ni doble toque sobre la chip. Descartado por el usuario.
- **Sí:** renovar sugerencias de forma ilimitada durante los 30 s sin borrar el texto ya presente en el campo. Elegido por el usuario: el temporizador de 30 s ya acota la elección y evita perder texto escrito por error al curiosear más ideas.
- **No:** límite de 3 renovaciones por turno ni limpiar el campo automáticamente al pulsar «Otras». Descartado por el usuario.
- **Sí:** evitar repeticiones tanto en las sugerencias del sistema como bloqueando escritura manual duplicada dentro de la misma partida, reiniciando el historial en cada revancha. Elegido por el usuario.
- **No:** aplicar el filtro solo a sugerencias o arrastrar palabras prohibidas entre revanchas seguidas. Descartado por el usuario.
- **Sí:** mantener `wordCategory` solo en memoria por sala (arrancando siempre en `Variado` sin `localStorage`), sincronizada en `PresencePayload`, `room:settings`, `game:start` y `GameStartConfig`. Elegido por el usuario: coherente con `turnDuration` y SPEC 18.
- **No:** persistir la temática elegida en `localStorage`. Descartado por el usuario.
- **Sí:** cuadrícula de 2 columnas en `LobbyScreen` con el mismo estilo de botón que «Tiempo por turno», y etiqueta `¿Sin ideas? · {Temática}` siempre visible en `SecretWordScreen`. Elegido por el usuario.
- **No:** chips en `flex-wrap` u ocultar la temática en `SecretWordScreen`. Descartado por el usuario.
- **Sí:** actualizar los textos de `HowToPlaySheet` (sin regenerar `.webp`) y habilitar el flujo interactivo en `?preview=2` y `?preview=3`. Elegido por el usuario.
- **Sí:** sincronizar `usedWords` (como claves `toWordKey`) en `game:state` en lugar de añadir eventos nuevos de red. Reutiliza el flujo de reconexión de SPEC 05 / SPEC 14 con sobrecarga mínima.

## Riesgos

| Riesgo | Mitigación |
| --- | --- |
| Conflicto de evolución en `room:settings`, `PresencePayload` y `LobbyScreen` con SPEC 18 (rondas configurables, aún en borrador) | `wordCategory` se añade como campo opcional en `room:settings`, `PresencePayload` y `GameStartConfig`, y `useRoom` unifica los ajustes en `updateLobbySettings` enviando todos los campos vigentes; así SPEC 25 funciona sola y coexiste con SPEC 18 sin romper compatibilidad. |
| Palabra del nuevo catálogo que incumpla `VALID_WORD_REGEX` (p. ej. 3 palabras como «Reloj de arena», >20 letras o guiones) o duplique una de `FUNNY_WORDS` | Verificar al implementar cada pack contra las mismas reglas de `SecretWordScreen` y comprobar unicidad global por `toWordKey`. |
| Desborde horizontal en móviles de `360 px` con la etiqueta `Personajes y acciones` en `LobbyScreen` o `¿Sin ideas? · Personajes y acciones` junto al botón `Otras` en `SecretWordScreen` | En `LobbyScreen` usar `min-h-11.5 px-2.5 py-2 text-[14px] leading-tight` en la cuadrícula de 2 columnas; en `SecretWordScreen` usar `flex flex-wrap items-center justify-between gap-2` para que el encabezado se adapte sin recortar el botón. |
| El anfitrión toca duración y temática casi a la vez y la segunda llamada lee un estado anterior de React | Actualizar `stateRef.current` y `myPresenceRef.current` de forma síncrona dentro de `updateLobbySettings` antes de `await channel.track(...)`. |
| Relevo de anfitrión en el lobby o en el podio antes de pulsar «Jugar otra vez» | `handlePresenceSync` re-publica `turnDuration` y `wordCategory` en el `PresencePayload` del nuevo anfitrión; en partida, `joinRoom` y `rejoinRoom` copian `gameStartConfig.wordCategory` a `RoomState.wordCategory`. |
| Un jugador que se reconecta en mitad de partida hereda el rol de anfitrión y necesita responder `game:state_request` sin perder palabras ya jugadas | Todos los clientes acumulan `usedWords` desde `turn:word_selected`, `turn:sync`, `turn:end` y `game:state`, de modo que el nuevo anfitrión conserva el historial completo. |

## Qué **no** entra en esta spec

- Palabras personalizadas por sala o importación de listas externas.
- Traducción del diccionario o de la interfaz a otros idiomas.
- Cambio de temática desde el podio (`ResultsScreen`).
- Cambios en las reglas de validación de 3–20 letras, máximo dos palabras y solo letras españolas.
- Multiselección o mezcla parcial de varios packs.
- Persistencia de la temática seleccionada en `localStorage`.
- Historial de palabras compartidas entre revanchas seguidas.
- Regeneración de capturas `.webp` en `src/assets/help/`.

Cada uno de esos puntos, si entra en el proyecto, tendrá su propia spec.
