# SPEC 10 — Vibración en los momentos clave

> **Estado:** Borrador
> **Depende de:** SPEC 02
> **Fecha:** 2026-12-20
> **Objetivo:** Hacer vibrar el móvil cuando te toca dibujar, cuando alguien acierta, cuando aciertas tú y en los últimos segundos del turno.

## Por qué existe esta spec

En una partida presencial la gente mira a los demás, no solo la pantalla. Hoy no hay ninguna señal física de que te toca dibujar o de que el tiempo se acaba, y es fácil perderse el inicio de tu turno de dibujo (`word_timeout`). Una vibración corta llama la atención sin hacer ruido.

## Alcance

**Dentro:**

- Nuevo módulo `src/lib/haptics.ts` con una función `vibrate(pattern)` que llama a `navigator.vibrate` si existe y nunca lanza errores.
- Patrones fijos para cuatro momentos:
  - **Te toca dibujar:** al entrar en `choosing` siendo el dibujante.
  - **Acertaste:** al recibir el `turn:end` con `winner` igual a ti.
  - **Alguien acertó:** al recibir un `turn:end` con `winner` distinto de ti, también si eres el dibujante.
  - **Se acaba el tiempo:** durante `drawing`, un pulso corto al llegar a 10 s y otro en cada uno de los últimos 3 s (3, 2, 1). Vibra para el dibujante y para quienes adivinan.
- Solo vibra si la pestaña está visible (`document.visibilityState === 'visible'`).
- La lógica vive en efectos de `GameFlow.tsx` que reaccionan a la fase, al turno y al reloj. Cada momento vibra una sola vez por turno.

**Fuera de alcance (para futuras specs):**

- Sonidos (descartado por el usuario: solo vibración).
- Botón para desactivar la vibración, o ajuste guardado en `localStorage`.
- Vibrar al revelar una pista (SPEC 08) o con reacciones (SPEC 11).
- Alternativas para iOS, que no soporta `navigator.vibrate`.

## Modelo de datos

No hay eventos ni estado de red nuevos.

```ts
// src/lib/haptics.ts (nuevo)
export const HAPTIC_PATTERNS = {
  yourTurnToDraw: [100, 60, 100],
  youGuessed: [60, 40, 160],
  someoneGuessed: [80],
  timeWarning: [40],
} as const;

export function vibrate(pattern: readonly number[]): void;
```

```ts
// src/lib/constants.ts
export const TIME_WARNING_SECONDS = [10, 3, 2, 1] as const;
```

Convenciones:

- Patrones en milisegundos, en el formato de `navigator.vibrate` (vibración, pausa, vibración…).
- Un `useRef` con el último `turnIndex` en que se vibró cada momento evita repeticiones al re-renderizar.

## Plan de implementación

1. **Módulo.** Crear `src/lib/haptics.ts` y la constante `TIME_WARNING_SECONDS`. Verificación: `pnpm build` pasa.
2. **Te toca dibujar.** Efecto en `GameFlow.tsx`: si `phase === 'choosing'` y `isDrawer`, vibrar `yourTurnToDraw` una vez por `turnIndex`. Verificación: en Chrome para Android, el móvil vibra al empezar tu turno de dibujo.
3. **Aciertos.** En el handler de `turn:end` con `winner`, vibrar `youGuessed` si `winner.playerId === currentPlayerId`, o `someoneGuessed` en otro caso. Verificación manual con 2 móviles.
4. **Últimos segundos.** Efecto en `GameFlow.tsx`: si `phase === 'drawing'` y `drawingSecondsLeft` está en `TIME_WARNING_SECONDS`, vibrar `timeWarning` una vez por valor y turno. Verificación manual.

## Criterios de aceptación

- [ ] `pnpm build` termina sin errores.
- [ ] En Chrome para Android, el móvil del dibujante vibra al aparecer la pantalla para escribir su palabra secreta.
- [ ] El móvil de quien acierta vibra con un patrón distinto al del resto de jugadores.
- [ ] Cuando alguien acierta, los móviles del dibujante y de los demás jugadores vibran una vez.
- [ ] Durante el dibujo, el móvil vibra al llegar el reloj a 10, 3, 2 y 1 segundos, y en ningún otro segundo.
- [ ] Si alguien acierta antes de los 10 s finales, no hay vibraciones de tiempo en ese turno.
- [ ] Ningún momento vibra dos veces en el mismo turno.
- [ ] En iOS Safari y en navegadores de escritorio sin `navigator.vibrate`, no aparece ningún error en la consola.
- [ ] Las rutas `?preview=` no vibran.

## Decisiones

- **Sí:** solo vibración. Elegido por el usuario. No molesta en una sala ruidosa ni obliga a gestionar audio.
- **No:** sonidos con Web Audio o con archivos. Descartados por el usuario.
- **No:** ajuste para desactivarla. Sin sonido, la vibración es discreta. Se puede añadir si alguien lo pide.
- **Sí:** 4 momentos concretos. Más vibraciones pasan a ser ruido.
- **Sí:** avisos de tiempo a los 10 s y en los 3 últimos segundos. Avisa con margen sin vibrar cada segundo. Este calendario es una propuesta de esta spec: revisar al aprobar.
- **Sí:** los patrones concretos son una propuesta: revisar al probar en un móvil real.

## Riesgos

| Riesgo | Mitigación |
| --- | --- |
| Chrome bloquea `navigator.vibrate` si no ha habido un toque del usuario en la página | El jugador ya tocó la pantalla para crear o unirse a la sala. |
| iOS no soporta la vibración web | Se acepta. En iOS la partida funciona igual, sin vibrar. |
| Un cliente adopta el turno por `turn:sync` ya pasados los 10 s | El efecto solo vibra con los valores exactos de `TIME_WARNING_SECONDS`. Si alguno se salta, no pasa nada. |

## Qué **no** entra en esta spec

- Sonidos.
- Ajuste para desactivar la vibración.
- Vibración en pistas o reacciones.
- Alternativas para iOS.

Cada uno de esos puntos, si entra en el proyecto, tendrá su propia spec.
