# SPEC 01 — Base del proyecto y salas en tiempo real

> **Estado:** Implementado
> **Depende de:** Ninguna
> **Fecha:** 2026-12-20
> **Objetivo:** Inicializar la aplicación web mobile-first con React, Vite, Tailwind CSS y Supabase Realtime para que un grupo de 3 a 12 jugadores pueda crear salas con código de 4 letras, unirse mediante código o enlace y sincronizar el paso del lobby a partida iniciada.

## Alcance

**Dentro:**

- Inicialización del proyecto con `pnpm`, React, TypeScript, Vite y Tailwind CSS.
- Configuración del cliente de Supabase mediante variables de entorno en `.env.local` (`VITE_SUPABASE_URL` y `VITE_SUPABASE_ANON_KEY`) y plantilla `.env.example`.
- Pantalla de inicio mobile-first (`HomeScreen`) con campo de nickname, creación de sala y unión por código de 4 letras.
- Persistencia local del último nickname usado en `localStorage` bajo la clave `pintalo:nickname:v1`.
- Soporte de enlace compartible con parámetro `?room=XXXX` que pre-llena el código en la pantalla de inicio.
- Gestión de salas efímeras exclusivamente con Supabase Realtime (**Presence + Broadcast**), sin tablas en Postgres.
- Pantalla de lobby (`LobbyScreen`) con código visible, botón para copiar código, botón para copiar enlace, lista de jugadores conectados en vivo, indicador de host y contador `N / 12`.
- Reglas de lobby: mínimo 3 jugadores y máximo 12; el creador es el host; si el host sale, el rol pasa automáticamente al siguiente jugador más antiguo en la sala.
- Validaciones al unirse: rechazar salas inexistentes (sin jugadores activos), salas llenas (12 jugadores) y salas cuya partida ya comenzó.
- Transición sincronizada vía Broadcast cuando el host pulsa "Iniciar partida", mostrando a todos una pantalla temporal (`GamePlaceholderScreen`) con opción exclusiva del host para volver al lobby.

**Fuera de alcance (para futuras specs):**

- Canvas táctil de dibujo y sincronización de trazos en vivo (SPEC 02).
- Bucle de rondas, selección aleatoria del dibujante, ingreso secreto de la palabra, input de adivinanzas, temporizador de 60–90s y cálculo de puntos por rapidez (SPEC 03).
- Tablas en Postgres, migraciones SQL, políticas RLS, cuentas de usuario o login.
- Chat libre dentro del lobby, avatares personalizados o expulsión manual de jugadores.

## Modelo de datos

```ts
// src/types/room.ts

export type RoomStatus = 'lobby' | 'playing';

export interface Player {
  id: string;        // UUID generado con crypto.randomUUID() por pestaña/sesión
  nickname: string;  // 1 a 20 caracteres, sin espacios sobrantes
  joinedAt: number;  // timestamp en ms (Date.now()) para orden y sucesión de host
}

export interface PresencePayload {
  id: string;
  nickname: string;
  joinedAt: number;
  roomStatus: RoomStatus; // Solo el host actualiza este valor al cambiar de fase
}

export type RoomBroadcastEvent =
  | { type: 'game:start'; startedBy: string; startedAt: number }
  | { type: 'game:return_to_lobby'; triggeredBy: string };

export type RoomErrorCode =
  | 'ROOM_NOT_FOUND'
  | 'ROOM_FULL'
  | 'GAME_ALREADY_STARTED'
  | 'MISSING_ENV'
  | 'CONNECTION_ERROR';

export interface RoomState {
  code: string | null;
  status: RoomStatus;
  players: Player[];
  currentPlayerId: string;
  hostId: string | null;
  isConnected: boolean;
  isJoining: boolean;
  error: RoomErrorCode | null;
}
```

Convenciones:

- Canal de Supabase Realtime: `room:${code}` donde `code` son 4 letras mayúsculas del alfabeto sin caracteres ambiguos (`ABCDEFGHJKLMNPQRSTUVWXYZ`, excluyendo `I` y `O`).
- Elección determinista de host: el jugador con menor `joinedAt` en el estado actual de Presence; en caso de empate exacto, el menor `id` en orden lexicográfico.
- Límites de sala como constantes en `src/lib/constants.ts`: `MIN_PLAYERS = 3`, `MAX_PLAYERS = 12`, `NICKNAME_STORAGE_KEY = 'pintalo:nickname:v1'`.

## Plan de implementación

1. Inicializar el proyecto React + TypeScript con Vite y `pnpm`, configurar Tailwind CSS y crear `.gitignore` y `.env.example` (`VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`). Verificación manual: `pnpm dev` levanta la app vacía sin errores.
2. Crear `src/lib/supabase.ts` con la inicialización del cliente de Supabase y validación explícita de variables de entorno faltantes, más `src/lib/constants.ts` y `src/types/room.ts`.
3. Crear `src/lib/roomCode.ts` con generador de códigos de 4 letras sin caracteres ambiguos, normalizador (mayúsculas y trim) y validador de formato.
4. Implementar el hook `src/hooks/useRoom.ts` para crear y abandonar salas sobre el canal `room:${code}` usando Supabase Presence, calculando la lista ordenada de jugadores y el `hostId` determinista.
5. Extender `src/hooks/useRoom.ts` con el flujo de unión a sala existente: esperar el primer evento `sync` de Presence, rechazar con `ROOM_NOT_FOUND` (0 jugadores), `ROOM_FULL` (≥ 12 jugadores) o `GAME_ALREADY_STARTED` (si el host reporta `roomStatus === 'playing'`), y hacer `track` solo si pasa las validaciones.
6. Extender `src/hooks/useRoom.ts` con los eventos de Broadcast `game:start` y `game:return_to_lobby`, actualizando `roomStatus` en el `track` del host para que el estado de la sala sea visible ante nuevas entradas.
7. Crear `src/components/HomeScreen.tsx` con lectura de `?room=XXXX` en la URL, persistencia del nickname en `pintalo:nickname:v1`, validación de nickname no vacío y botones "Crear sala" y "Unirse".
8. Crear `src/components/LobbyScreen.tsx` con diseño mobile-first: código de sala destacado, botones "Copiar código" y "Copiar enlace" (con fallback si `navigator.clipboard` no está disponible), lista en vivo de jugadores con insignia de host, botón "Iniciar partida" habilitado solo para el host cuando `players.length >= 3` y botón "Salir".
9. Crear `src/components/GamePlaceholderScreen.tsx` mostrando el aviso de partida en curso, la lista de jugadores presentes y el botón "Volver al lobby" visible solo para el host.
10. Conectar `HomeScreen`, `LobbyScreen` y `GamePlaceholderScreen` en `src/App.tsx`, sincronizando la query `?room=XXXX` al entrar o salir de una sala y mostrando mensajes claros ante cada `RoomErrorCode`.

## Criterios de aceptación

- [ ] `pnpm build` y `pnpm dev` ejecutan sin errores de TypeScript ni de bundling.
- [ ] Si faltan `VITE_SUPABASE_URL` o `VITE_SUPABASE_ANON_KEY`, la interfaz muestra un error claro de configuración en lugar de una pantalla en blanco.
- [ ] Un jugador puede ingresar su nickname, crear una sala y ver un código de 4 letras en el lobby donde aparece marcado como host.
- [ ] Al recargar la página, el campo de nickname recupera automáticamente el último nombre guardado en `pintalo:nickname:v1`.
- [ ] Al abrir el enlace copiado (`/?room=XXXX`) en otro dispositivo o pestaña, el código de sala aparece pre-llenado y permite unirse tras confirmar el nickname.
- [ ] Cuando un jugador se une o abandona la sala, la lista de jugadores se actualiza en tiempo real en todas las pestañas conectadas sin recargar.
- [ ] Intentar unirse a un código sin jugadores activos muestra el error de sala no encontrada y devuelve al usuario a la pantalla de inicio.
- [ ] El botón "Iniciar partida" solo es visible para el host y permanece deshabilitado mientras haya menos de 3 jugadores.
- [ ] Con 3 o más jugadores, al pulsar "Iniciar partida" el host, todos los clientes conectados transicionan a la pantalla temporal de partida iniciada.
- [ ] Si el host cierra la pestaña o pulsa "Salir", el siguiente jugador más antiguo en la sala pasa a ser host automáticamente y ve los controles de host.
- [ ] Un jugador que intenta unirse cuando la sala ya tiene 12 jugadores o cuando la partida ya inició recibe el mensaje de error correspondiente y no ingresa.
- [ ] Desde la pantalla temporal de partida iniciada, el host puede pulsar "Volver al lobby" y todos los jugadores regresan al lobby sincronizados.

## Decisiones

- **Sí:** Dividir el juego en specs separadas (SPEC 01 salas/lobby, SPEC 02 canvas en vivo, SPEC 03 rondas y puntuación). Reduce el riesgo de bloqueos y permite verificar la capa de tiempo real antes de sumar lógica de juego.
- **No:** Construir todo el MVP en una sola spec. Abarca demasiados dominios a la vez y dificulta aislar fallos de Realtime vs. UI/juego.
- **Sí:** React + Vite (TypeScript) + Tailwind CSS + Supabase Realtime. Elimina la necesidad de mantener un servidor propio y acelera el diseño mobile-first.
- **No:** Servidor Node.js con Socket.io. Requiere infraestructura adicional para desplegar y mantener.
- **Sí:** Solo Supabase Realtime (Presence + Broadcast) sin tablas Postgres. Las salas son efímeras y desaparecen solas al salir todos los jugadores, evitando migraciones y políticas RLS.
- **No:** Persistir salas en tablas Postgres (`rooms`, `players`). Sobreingeniería para partidas sin cuentas ni historial.
- **Sí:** Sucesión automática de host por `joinedAt` más antiguo. Evita que una sala muera si el creador pierde conexión o cierra el navegador.
- **No:** Cerrar la sala cuando sale el host. Penaliza al resto del grupo ante desconexiones móviles frecuentes.
- **Sí:** Códigos de 4 letras sin `I` ni `O` más enlace compartible `?room=XXXX`. Reduce errores al dictar el código en voz alta y agiliza entrar desde WhatsApp o QR.
- **Sí:** `pnpm` como gestor de paquetes. Confirmado por el usuario para este entorno.

## Riesgos

| Riesgo | Mitigación |
| --- | --- |
| Carrera en `presence` al unirse (leer estado vacío antes del primer `sync`) | Esperar explícitamente el evento `sync` (con timeout de seguridad de 3s) antes de decidir si la sala existe o está llena. |
| Colisión de código al crear sala (dos grupos generan el mismo código) | Al crear sala, suscribirse y verificar tras el primer `sync` que la sala está vacía; si ya tiene jugadores, regenerar código automáticamente (hasta 3 intentos). |
| `navigator.clipboard.writeText` bloqueado en pruebas por IP local sin HTTPS | Implementar fallback con `<textarea>` temporal y `document.execCommand('copy')`, mostrando confirmación visual al copiar. |
| Desconexión breve en teléfonos al bloquear pantalla | Presence elimina al jugador tras el timeout de Supabase; si vuelve a abrir el enlace `?room=XXXX` mientras sigue en lobby, puede reingresar con su nickname guardado. |

## Qué **no** entra en esta spec

- Canvas de dibujo táctil, paleta de colores, grosores o borrador (va en SPEC 02).
- Selección aleatoria del dibujante, palabra secreta, input de adivinanzas, temporizador de ronda y tabla de puntuación (va en SPEC 03).
- Base de datos Postgres, historial de partidas, cuentas de usuario o autenticación.
- Chat de texto en el lobby o personalización de avatares.

Cada uno de esos puntos, si entra en el proyecto, tendrá su propia spec.
