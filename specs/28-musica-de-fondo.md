# SPEC 28 — Música de fondo estilo ascensor

> **Estado:** Implementado
> **Depende de:** SPEC 24
> **Fecha:** 2026-12-26
> **Objetivo:** Añadir música de fondo continua estilo ascensor/bossa nova sintetizada con Web Audio API en todas las pantallas de Pintalo, integrada con el botón maestro de silencio, pausa automática en segundo plano y atenuación breve ante los avisos principales de SPEC 24.

## Por qué existe esta spec

SPEC 24 incorporó efectos de sonido sintetizados en los momentos clave de la partida, pero dejó la música de fondo reservada para una spec propia. Como resultado, el menú inicial, la sala de espera y la mayor parte del turno de dibujo transcurren en silencio.

Sintetizar una composición original estilo ascensor/bossa nova directamente con Web Audio API aporta un ambiente alegre y ligero pensado para acompañar mientras se dibuja, sin añadir archivos de audio, dependencias ni riesgos de copyright, compartiendo el mismo `AudioContext` y el botón maestro de silencio de SPEC 24 sin sobrecargar las cabeceras móviles de `360 px`.

## Alcance

**Dentro:**

- **Contexto compartido y resultado de reproducción (`src/lib/sound.ts`):**
  - Exportar `getAudioContext(): AudioContext | null`, que devuelve el singleton `audioCtx` cuando existe y su estado no es `'closed'`, para que la música reutilice exactamente el mismo `AudioContext` que los efectos.
  - Hacer que `playSound(effect)` devuelva `boolean` (`true` si el efecto se sintetizó, `false` si se descartó por contexto no `'running'`, enfriamiento de `80 ms` o error), permitiendo coordinar el ducking solo cuando un efecto suena realmente.
- **Motor de música procedimental estilo ascensor / bossa nova (`src/lib/music.ts`):**
  - Reutilizar `getAudioContext()` de `src/lib/sound.ts`. Si no existe soporte Web Audio o el contexto no está en `'running'`, degradar a no-op silencioso sin lanzar excepciones.
  - Construir un bus de mezcla dedicado con nodos separados para evitar conflictos entre rampas de volumen y atenuación:
    - Voces melódicas → filtro paso-bajo cálido (`BiquadFilterNode`, `type = 'lowpass'`, ~`2800 Hz`, `Q ≈ 0.7`) → `musicGain` (`GainNode`, volumen base y fades) → `duckGain` (`GainNode`, multiplicador independiente `1.0` / `~0.28`) → `ctx.destination`.
    - Percusión sutil (filtro paso-alto / paso-banda propio) → `musicGain` → `duckGain` → `ctx.destination`.
    - Si la instancia de `AudioContext` cambia (por cierre y recreación), reconstruir el bus y el buffer de ruido de forma transparente.
  - Componer un bucle original y continuo de **16 compases** (`128` corcheas a ~`114 BPM`, ~`33 s` por ciclo en estructura `A - A' - B - A''` con progresión alegre de acordes mayores/séptimas) con 4 capas ligeras:
    1. **Acordes cálidos tipo piano eléctrico (comping bossa nova):** voces `triangle` + armónico suave `sine` con ataque amable y caída suave en ritmo sincopado.
    2. **Bajo ligero bossa nova:** línea suave de fundamental y quinta (`sine` + cuerpo ligero `triangle`) en un registro equilibrado que no sature altavoces móviles.
    3. **Melodía alegre tipo marimba/vibráfono:** fraseo juguetón con silencios de respiro para acompañar el dibujo sin distraer ni resultar repetitivo.
    4. **Percusión muy sutil:** escobilla/shaker ligera a partir de un pequeño `AudioBuffer` de ruido blanco reutilizable filtrado y toques suaves de clave/rim en acentos bossa.
  - Implementar un planificador lookahead (`window.setInterval` ~`50 ms`, ventana de programación ~`180 ms` sobre `ctx.currentTime`):
    - Desconectar cada oscilador, fuente de buffer y `GainNode` en `onended` para evitar fugas de memoria en sesiones largas.
    - **Protección contra ráfagas tras throttling o segundo plano:** si `nextStepTime < ctx.currentTime - 0.1`, reajustar `nextStepTime = ctx.currentTime + 0.04` en lugar de disparar en ráfaga los pasos perdidos.
    - Garantizar idempotencia en `startBackgroundMusic()` para no lanzar nunca dos bucles paralelos (incluido React `StrictMode`).
  - **Transiciones suaves y atenuación (ducking):**
    - `startBackgroundMusic()`: inicia o reanuda el planificador desde el paso actual con un fade-in suave (~`400 ms`) hasta el volumen base bajo (`~0.11–0.13`, claramente por debajo de los efectos de SPEC 24).
    - `stopBackgroundMusic(immediate?: boolean)`: detiene el `setInterval` al instante para no consumir CPU ni programar nuevas notas; con `immediate = false` (por defecto) aplica un fade-out suave (~`180 ms`) hasta silencio sin chasquidos; con `immediate = true` (desmontaje) corta en ~`20 ms`.
    - `duckBackgroundMusic(holdMs: number)`: atenúa `duckGain` a ~`0.28` en ~`40 ms`, mantiene la bajada al menos `holdMs` (extendiendo el final si se solapan dos avisos consecutivos) y recupera suavemente a `1.0` en ~`350 ms`.
- **Ciclo de vida, silencio maestro y ducking (`src/hooks/useSound.ts`):**
  - Reutilizar la preferencia existente `pintalo:sound:v1` (activada por defecto, `muted = false`) y el botón maestro actual (`SoundToggleButton`).
  - **Arranque tras primer gesto (autoplay):** cuando los listeners globales (`pointerdown` / `keydown`) desbloquean el `AudioContext`, si `!mutedRef.current` y `document.visibilityState === 'visible'`, llamar a `startBackgroundMusic()` con fade-in suave.
  - **Botón maestro (`toggleMuted`):**
    - de activo a silenciado (`false → true`): guarda `'muted'` y llama a `stopBackgroundMusic()` (fade-out suave, sin emitir ningún tono);
    - de silenciado a activo (`true → false`): guarda `'on'`, desbloquea el `AudioContext` de forma síncrona dentro del clic, reproduce `'unmute_test'` y arranca la música con `startBackgroundMusic()` si la pestaña está visible.
  - **Pestaña oculta y ciclo de página (`visibilitychange`, `pagehide`, `pageshow`):**
    - Al pasar a `document.visibilityState === 'hidden'` o dispararse `pagehide`, llamar a `stopBackgroundMusic()`. Se conserva la regla de SPEC 24 por la que `'your_turn'` sigue intentando sonar en segundo plano, pero sin reactivar la música mientras la pestaña siga oculta.
    - Al volver a `document.visibilityState === 'visible'` (o `pageshow` al restaurar desde bfcache) con `!mutedRef.current`: si `isSoundUnlocked()` es `true`, reanudar automáticamente con `startBackgroundMusic()`; si el navegador dejó el contexto en `'suspended'` (p. ej. iOS Safari), intentar `unlockSound()` y, si requiere gesto, re-enganchar los listeners globales de desbloqueo para retomar la música en el primer toque.
  - **Ducking selectivo en `play(effect)`:** cuando `playSound(effect)` devuelve `true`, llamar a `duckBackgroundMusic(holdMs)` únicamente para los 5 avisos principales:
    - `'your_turn'` → `480 ms`
    - `'word_guessed_own'` → `440 ms`
    - `'word_guessed_other'` → `320 ms`
    - `'time_up'` → `380 ms`
    - `'game_finish'` → `680 ms`
    Los efectos breves (`'countdown_tick'`, `'hint_revealed'`, `'close_guess'`, `'unmute_test'`) suenan encima sin activar ducking para evitar que la música bombee durante la cuenta atrás o las pistas.
  - Al desmontar `useSound`, ejecutar `stopBackgroundMusic(true)` en el cleanup para evitar temporizadores o audio huérfanos en `StrictMode`.
  - Al montarse `useSound()` en la raíz de `App` (`src/App.tsx`), la música suena de forma continua sin reiniciarse al cambiar entre `HomeScreen`, `LobbyScreen`, todas las fases de `GameFlow` (`RejoiningScreen`, `SecretWordScreen`, `WaitingForWordScreen`, `DrawerCanvasScreen`, `GuesserScreen`, `TurnSummaryScreen`, `ResultsScreen`) y todas las pantallas de vista previa (`?preview=1`…`9`).
- **Etiquetas accesibles del botón maestro (`src/components/SoundToggleButton.tsx`):**
  - Actualizar `aria-label` a `"Silenciar audio"` y `title` a `muted ? 'Activar audio' : 'Silenciar audio'`, manteniendo sin cambios aspecto visual, tamaños (`md`/`lg`), variantes (`header`/`hud`), iconos y `aria-pressed={muted}`.
- **Documentación (`CLAUDE.md`):**
  - Documentar `src/lib/music.ts`, la música de fondo sintetizada continua en todas las pantallas y en `?preview=1`…`9`, la pausa en segundo plano, el ducking en los avisos principales y las etiquetas actualizadas de `SoundToggleButton`.

**Fuera de alcance (para futuras specs):**

- Controles independientes para música y efectos (segundo botón en cabeceras, popover de audio o interruptor dentro de `RoomMenuSheet`).
- Control deslizante de volumen o selector de pistas/estilos musicales.
- Archivos de audio estáticos (MP3/OGG/WAV) en `public/` o `src/assets/` y librerías externas de síntesis.
- Cambios dinámicos de tempo, intensidad o melodía según la fase o los últimos segundos del turno.
- Nuevas claves en `localStorage` (se reutiliza `pintalo:sound:v1`).
- Cambios en el protocolo Realtime (`src/types/room.ts`, `src/hooks/useRoom.ts`), en `src/components/GameFlow.tsx` o en el layout de las cabeceras de pantalla.

## Modelo de datos

Esta funcionalidad **no introduce nuevos eventos de red, constantes globales ni claves en `localStorage`**: reutiliza `SOUND_STORAGE_KEY = 'pintalo:sound:v1'` y la interfaz `SoundControls` de SPEC 24. Solo extiende la API interna de `src/lib/sound.ts` y añade el módulo puro `src/lib/music.ts`.

```ts
// src/lib/sound.ts (ajustes exportados)
/** Devuelve el AudioContext singleton si existe y no está cerrado. */
export function getAudioContext(): AudioContext | null;
/** Devuelve true si el efecto se sintetizó; false si se descartó o estaba en enfriamiento. */
export function playSound(effect: SoundEffect): boolean;
```

```ts
// src/lib/music.ts (nuevo módulo puro Web Audio)
/** Arranca o reanuda el bucle de música de fondo con fade-in suave si el AudioContext está 'running'. */
export function startBackgroundMusic(): void;
/** Detiene el planificador de música con fade-out suave (o corte rápido si immediate === true). */
export function stopBackgroundMusic(immediate?: boolean): void;
/** Atenúa brevemente la música durante holdMs y la recupera suavemente. */
export function duckBackgroundMusic(holdMs: number): void;
/** Indica si el planificador del bucle musical está activo. */
export function isBackgroundMusicPlaying(): boolean;
```

```ts
// src/hooks/useSound.ts (mapa interno de duración de ducking por aviso principal)
const DUCK_HOLD_MS: Partial<Record<SoundEffect, number>> = {
  your_turn: 480,
  word_guessed_own: 440,
  word_guessed_other: 320,
  time_up: 380,
  game_finish: 680,
};
```

Convenciones:

- La música reutiliza `pintalo:sound:v1` (`'on'` | `'muted'`, por defecto `'on'`). No se añade ninguna clave adicional en `localStorage`.
- Parámetros de mezcla encapsulados dentro de `src/lib/music.ts`: tempo ~`114 BPM`, bucle de `16` compases (`128` pasos de corchea), `MUSIC_BASE_GAIN` en torno a `0.11–0.13`, `MUSIC_DUCK_GAIN` en `0.28`, `fade-in` de `0.4 s`, `fade-out` de `0.18 s`, recuperación de ducking de `0.35 s`, lookahead de `50 ms` con horizonte de `0.18 s`.
- Separación de nodos `musicGain` (volumen base y fades) y `duckGain` (ducking exclusivo) para que nunca se cancelen mutuamente las rampas de `AudioParam`.
- Los nombres `getAudioContext`, `src/lib/music.ts`, `startBackgroundMusic`, `stopBackgroundMusic`, `duckBackgroundMusic`, `isBackgroundMusicPlaying` y `DUCK_HOLD_MS` son una propuesta de esta spec: revisar al aprobar.

## Plan de implementación

1. **Exponer `getAudioContext()` y retorno booleano en `src/lib/sound.ts`.**
   - Exportar `getAudioContext()` devolviendo `audioCtx` cuando existe y `audioCtx.state !== 'closed'`.
   - Cambiar `playSound(effect)` para devolver `true` al sintetizar el efecto y `false` cuando se descarta por contexto suspendido, enfriamiento (`EFFECT_COOLDOWN_MS`) o error.
   - Verificación: `pnpm build` pasa sin errores.
2. **Crear el motor musical estilo ascensor/bossa nova en `src/lib/music.ts`.**
   - Implementar la creación/reconstrucción segura del bus (`lowpassFilter`, filtro de percusión, `musicGain`, `duckGain`) y del buffer reutilizable de ruido blanco sobre `getAudioContext()`.
   - Implementar la secuencia original de 16 compases (`128` corcheas a ~`114 BPM`) con las 4 capas (acordes cálidos tipo piano eléctrico, bajo ligero bossa, melodía alegre tipo marimba/vibráfono y percusión muy sutil de escobilla/clave), desconectando todos los nodos en `onended`.
   - Implementar el planificador lookahead con protección anti-ráfagas, idempotencia de `startBackgroundMusic()`, fade-in/fade-out en `startBackgroundMusic()` / `stopBackgroundMusic(immediate?)`, `duckBackgroundMusic(holdMs)` con gestión de solapamientos e `isBackgroundMusicPlaying()`.
   - Verificación: `pnpm build` pasa sin errores.
3. **Conectar música, visibilidad y ducking en `src/hooks/useSound.ts`.**
   - Arrancar la música con fade-in en cuanto el primer gesto desbloquea el `AudioContext` si `!mutedRef.current` y `document.visibilityState === 'visible'`.
   - En `toggleMuted()`, detener la música con fade-out al silenciar (`false → true`) y, al reactivar (`true → false`), reproducir `'unmute_test'` y arrancar la música suavemente si la pestaña está visible.
   - Gestionar `visibilitychange`, `pagehide`, `pageshow` y el cleanup de desmontaje (`stopBackgroundMusic(true)`), reanudando automáticamente al volver a primer plano o re-enganchando listeners de gesto si el `AudioContext` quedó suspendido.
   - En `play(effect)`, activar `duckBackgroundMusic(holdMs)` únicamente cuando `playSound(effect)` devuelve `true` y `effect` está en `DUCK_HOLD_MS`.
   - Verificación: `pnpm build` pasa sin errores.
4. **Actualizar etiquetas accesibles en `src/components/SoundToggleButton.tsx` y documentación en `CLAUDE.md`.**
   - Cambiar `aria-label` a `"Silenciar audio"` y `title` a `muted ? 'Activar audio' : 'Silenciar audio'` en `src/components/SoundToggleButton.tsx`.
   - Actualizar `CLAUDE.md` con `src/lib/music.ts`, la integración de música de fondo en `useSound()`, el ducking en los 5 avisos principales, la pausa en segundo plano, las etiquetas de `SoundToggleButton` y el comportamiento en `?preview=1`…`9`.
   - Verificación: `pnpm build` pasa sin errores; comprobar manualmente el flujo real entre pantallas y `?preview=1`…`9`.

## Criterios de aceptación

- [ ] `pnpm build` termina sin errores.
- [ ] `src/types/room.ts`, `src/hooks/useRoom.ts`, `src/lib/constants.ts`, `src/components/GameFlow.tsx` y `package.json` no presentan cambios, y no se ha añadido ningún archivo de audio estático en `public/` ni en `src/assets/`.
- [ ] En una sesión limpia sin clave previa en `localStorage`, cargar la app no produce errores de autoplay en consola y, tras el primer toque o tecla en cualquier pantalla (`HomeScreen` o `?preview=1`…`9`), la música estilo ascensor/bossa nova arranca con fade-in suave.
- [ ] Al navegar entre pantallas (`HomeScreen` → `LobbyScreen` → fases de `GameFlow` → `ResultsScreen`, o al avanzar entre pasos de `?preview=`), la música continúa en bucle sin reiniciarse ni cortarse.
- [ ] En `SoundToggleButton`, cuando está activo se expone `aria-label="Silenciar audio"`, `aria-pressed="false"` y `title="Silenciar audio"`, y cuando está silenciado `aria-pressed="true"` y `title="Activar audio"`, manteniendo intacto el layout en viewports de `360 px` y `390 px` (incluido `?preview=5&teclado=1`).
- [ ] Al pulsar `SoundToggleButton` para silenciar (`false → true`), la música baja suavemente con fade-out hasta detenerse por completo, guarda `pintalo:sound:v1 = "muted"` en `localStorage` y, al recargar la página y tocar la pantalla, no suena ni música ni efectos.
- [ ] Al pulsar `SoundToggleButton` para reactivar (`true → false`), guarda `pintalo:sound:v1 = "on"`, suena el tono breve `unmute_test` y la música entra con fade-in suave sin chasquidos.
- [ ] Al cambiar de pestaña o minimizar el navegador (`document.visibilityState === 'hidden'`), la música se detiene; al regresar con el audio activado, se reanuda con fade-in (de inmediato si el `AudioContext` sigue activo o en el primer toque si el navegador lo suspendió) sin disparar una ráfaga de notas atrasadas.
- [ ] Con la pestaña en segundo plano y el audio activado, si llega el turno del jugador (`your_turn`), dicho aviso sigue intentando sonar (SPEC 24) sin reactivar la música mientras la pestaña permanezca oculta.
- [ ] Al sonar `your_turn`, `word_guessed_own`, `word_guessed_other`, `time_up` o `game_finish` (verificable también acertando `jirafa` en `?preview=5`), la música atenúa brevemente su volumen y vuelve suavemente a su nivel normal; al sonar `countdown_tick`, `hint_revealed` o `close_guess`, la música mantiene su volumen estable sin bombear.
- [ ] En modo desarrollo con React `StrictMode`, cargar, interactuar o alternar silencio repetidas veces nunca superpone dos bucles musicales a la vez.
- [ ] En navegadores sin `AudioContext` ni `webkitAudioContext` (simulado antes de cargar) o con `localStorage` bloqueado (`SecurityError`), la app funciona sin errores en consola y oculta `SoundToggleButton` cuando falta Web Audio.
- [ ] `CLAUDE.md` documenta `src/lib/music.ts`, la música de fondo continua, la pausa en segundo plano, el ducking en los avisos principales y las etiquetas de `SoundToggleButton`.

## Decisiones

- **Sí:** sintetizar un bucle original estilo ascensor/bossa nova con Web Audio API reutilizando el `AudioContext` de SPEC 24. Elegido por el usuario: cero peso extra, 100 % libre de copyright, cero dependencias y total coherencia con el motor de audio existente.
- **No:** incluir un archivo MP3/OGG libre de derechos o pre-renderizado en `public/`. Descartado por el usuario para evitar peso extra y gestión de activos de audio.
- **Sí:** textura completa de bossa nova suave en un bucle de 16 compases (~33 s) con acordes tipo piano eléctrico, bajo ligero, melodía alegre tipo marimba/vibráfono y percusión muy sutil (escobilla/clave) a tempo constante. Elegido por el usuario: resulta animada, agradable para dibujar y evita monotonía.
- **No:** versión sin percusión o cambios de ritmo/energía durante los últimos segundos del turno. Descartado por el usuario.
- **Sí:** usar el botón maestro existente (`SoundToggleButton`) y la misma clave `pintalo:sound:v1` para controlar música y efectos juntos, actualizando sus etiquetas accesibles a `"Silenciar audio"` / `"Activar audio"`. Elegido por el usuario: evita añadir un 6.º elemento en la cabecera móvil de `360 px` de `GuesserScreen`.
- **No:** añadir un segundo botón de música en cabeceras, un popover con dos interruptores o un control separado en `RoomMenuSheet`. Descartado por el usuario.
- **Sí:** empezar activada por defecto (arrancando al primer gesto del usuario), pausarse automáticamente al ocultar la pestaña y reanudarse suavemente al volver. Elegido por el usuario: coherente con SPEC 24 y no molesta al cambiar de app en móvil.
- **No:** empezar silenciada por defecto ni mantener música reproduciéndose en segundo plano. Descartado por el usuario.
- **Sí:** mantener el bucle continuo entre todas las pantallas (incluido `?preview=1`…`9`), aplicar fade-in/fade-out suaves, conservar `unmute_test` al reactivar y aplicar ducking únicamente en los 5 avisos principales (`your_turn`, `word_guessed_own`, `word_guessed_other`, `time_up`, `game_finish`). Elegido por el usuario: evita bombeo molesto en los 5 s de tic-tac o pistas y mantiene nítidos los avisos importantes.
- **No:** activar ducking en `countdown_tick`, `hint_revealed` o `close_guess`, omitir `unmute_test` o silenciar la música en `?preview=`. Descartado por el usuario.

## Riesgos

| Riesgo | Mitigación |
| --- | --- |
| Los navegadores bloquean el autoplay hasta una interacción real | La música solo arranca dentro/tras `unlockSound()` en los listeners globales `pointerdown`/`keydown` o al reactivar desde `SoundToggleButton`, sin errores en consola. |
| Throttling de `setInterval` o vuelta desde segundo plano puede acumular pasos vencidos y disparar una ráfaga de notas | El planificador lookahead detecta desfases mayores a `100 ms` respecto a `ctx.currentTime` y reubica `nextStepTime` al presente en lugar de recuperar pasos viejos. |
| Rampas de fade-in/fade-out y de ducking compitiendo en un mismo `GainNode` generan saltos de volumen o cortes | El bus encadena dos nodos dedicados: `musicGain` para volumen base/fades y `duckGain` exclusivo para la atenuación por avisos. |
| Doble montaje de React `StrictMode` en desarrollo podría crear dos bucles musicales simultáneos | `startBackgroundMusic()` es idempotente y el cleanup de `useSound()` invoca `stopBackgroundMusic(true)`. |
| Osciladores crudos pueden sonar metálicos o fatigar durante turnos largos de dibujo | Las voces melódicas pasan por un filtro `lowpass` cálido, la melodía deja silencios de respiro, el bajo evita subgraves excesivos y el volumen base se mantiene deliberadamente bajo. |
| iOS Safari suspende el `AudioContext` al volver de segundo plano o restaurar desde bfcache | `visibilitychange` y `pageshow` intentan reanudar y, si el contexto sigue `'suspended'`, re-enganchan los listeners globales de gesto para retomar música y efectos en el primer toque. |

## Qué **no** entra en esta spec

- Controles separados para música y efectos de sonido (segundo botón, popover o ajuste en `RoomMenuSheet`).
- Control deslizante de volumen o selector de pistas/estilos musicales.
- Archivos de audio estáticos (MP3/OGG/WAV) en el repositorio o librerías externas de audio.
- Cambios dinámicos de velocidad o melodía en los últimos segundos del turno.
- Nuevas claves en `localStorage` o cambios en el protocolo Realtime (`src/types/room.ts` / `src/hooks/useRoom.ts`).

Cada uno de esos puntos, si entra en el proyecto, tendrá su propia spec.
