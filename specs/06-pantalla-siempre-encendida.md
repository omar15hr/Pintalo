# SPEC 06 — Pantalla siempre encendida durante la sala

> **Estado:** Implementado
> **Depende de:** SPEC 01
> **Fecha:** 2026-12-20
> **Objetivo:** Evitar que el móvil apague la pantalla mientras el jugador está en una sala, usando la Screen Wake Lock API.

## Por qué existe esta spec

En una partida hay momentos largos sin tocar la pantalla: esperar a que el dibujante elija palabra, mirar el dibujo, ver el resumen. Muchos móviles se apagan a los 30 s sin actividad. Al apagarse, el navegador suspende la pestaña y el jugador se pierde eventos, o sale de Presence.

La Screen Wake Lock API pide al sistema que no apague la pantalla mientras la pestaña está visible. Es barata de implementar y evita gran parte de las desconexiones.

## Alcance

**Dentro:**

- Nuevo hook `src/hooks/useWakeLock.ts` con la firma `useWakeLock(active: boolean): void`.
- Mientras `active` sea `true` y la pestaña esté visible, el hook mantiene un bloqueo `navigator.wakeLock.request('screen')`.
- El navegador libera el bloqueo al ocultar la pestaña. El hook lo vuelve a pedir al recibir `visibilitychange` con la pestaña visible.
- Al pasar `active` a `false` o desmontarse, el hook libera el bloqueo.
- Se activa en `App.tsx` mientras el jugador está conectado a una sala (lobby y partida): `useWakeLock(room.isConnected && !previewScreen)`.
- Si el navegador no soporta la API, o rechaza la petición (sin HTTPS, batería baja, permiso denegado), el hook no hace nada: sin errores en consola ni mensajes al usuario.

**Fuera de alcance (para futuras specs):**

- Interruptor para desactivar el bloqueo.
- Alternativas para navegadores sin soporte (vídeo en bucle invisible, librerías como NoSleep.js).
- Avisar al usuario de que su navegador no lo soporta.
- Mantener la pestaña activa en segundo plano.

## Modelo de datos

Esta feature no introduce estructuras de datos ni eventos de red. Solo añade el hook:

```ts
// src/hooks/useWakeLock.ts
export function useWakeLock(active: boolean): void;
// Estado interno: useRef<WakeLockSentinel | null>
```

Convenciones:

- Comprobar el soporte con `'wakeLock' in navigator`.
- Toda llamada a `request` y `release` va dentro de `try/catch`, y los errores se ignoran.

## Plan de implementación

1. **Hook.** Crear `src/hooks/useWakeLock.ts`. Con `active` en `true`, pedir el bloqueo si `document.visibilityState === 'visible'`. Escuchar `visibilitychange` para volver a pedirlo. Liberarlo en la limpieza del efecto. Verificación: `pnpm build` pasa.
2. **Integración.** Llamar a `useWakeLock` en `App.tsx` con `room.isConnected && !previewScreen`. Verificación: en Chrome de escritorio sobre `localhost`, al entrar a una sala `navigator.wakeLock` devuelve un bloqueo activo (comprobable con un `console.log` temporal en el hook, que se retira antes de terminar).

## Criterios de aceptación

- [ ] `pnpm build` termina sin errores.
- [ ] En Chrome para Android, con la app servida por HTTPS (despliegue de Vercel), la pantalla no se apaga en el lobby ni en la partida pasado el tiempo de apagado del sistema.
- [ ] Tras cambiar de app y volver, la pantalla sigue sin apagarse.
- [ ] En la pantalla de inicio (sin sala) la pantalla se apaga con normalidad.
- [ ] Tras pulsar "Salir de la sala", la pantalla vuelve a apagarse con normalidad.
- [ ] En un navegador sin `navigator.wakeLock`, o sirviendo por HTTP en la red local, no aparece ningún error en la consola.
- [ ] Las rutas `?preview=` no piden el bloqueo.

## Decisiones

- **Sí:** activo en lobby y en partida. En el lobby también se espera sin tocar la pantalla.
- **No:** solo durante la partida. Se perdería a gente mientras el anfitrión espera a que lleguen todos.
- **Sí:** fallo silencioso. No hay nada que el jugador pueda hacer si su navegador no lo soporta.
- **No:** NoSleep.js ni el truco del vídeo en bucle. Añaden una dependencia o un hack para cubrir navegadores antiguos.
- **No:** interruptor de usuario. Ninguna partida se beneficia de que la pantalla se apague.
- **Sí:** el nombre `useWakeLock` es una propuesta de esta spec: revisar al aprobar.

## Riesgos

| Riesgo | Mitigación |
| --- | --- |
| La API exige un contexto seguro: no funciona al probar por la IP de la red local (`pnpm dev` por HTTP) | Se acepta. En producción (Vercel) es HTTPS. El fallo es silencioso. |
| iOS Safari solo la soporta desde la versión 16.4 | En versiones anteriores no hace nada, igual que hoy. |
| Más consumo de batería | Solo mientras hay sala abierta y la pestaña visible. Al salir de la sala se libera. |

## Qué **no** entra en esta spec

- Interruptor para desactivar el bloqueo.
- Alternativas para navegadores sin soporte.
- Avisos al usuario sobre el soporte.
- Mantener la pestaña activa en segundo plano.

Cada uno de esos puntos, si entra en el proyecto, tendrá su propia spec.
