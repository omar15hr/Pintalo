# SPEC 12 — Animación al terminar el turno: quién adivinó

> **Estado:** Implementado
> **Depende de:** SPEC 02, SPEC 07, SPEC 10
> **Fecha:** 2026-12-21
> **Objetivo:** Mostrar a todos los jugadores, sobre el lienzo, una tarjeta animada con el nombre de quien adivinó la palabra (o con el aviso de tiempo agotado) durante la pausa que sigue al turno.

## Por qué existe esta spec

Hoy, cuando alguien acierta, el lienzo se congela y la noticia solo aparece en el chat y en el texto del campo de respuesta. Es fácil no verla, sobre todo si se está mirando el dibujo. Una tarjeta grande en el centro avisa a todos a la vez de que la palabra ya se adivinó.

## Alcance

**Dentro:**

- Tarjeta central animada sobre el lienzo atenuado, en la fase `reveal`.
- La ven todos los jugadores: quien dibuja, quien acertó y los demás.
- Variante de acierto:
  - los demás ven `{nombre} adivinó` y debajo la palabra;
  - quien acertó ve `¡Adivinaste!` y debajo la palabra;
  - la tarjeta salta al centro y la acompaña un poco de confeti hecho con CSS.
- Variante de tiempo agotado: `¡Se acabó el tiempo!` y debajo la palabra, en otro tono y sin confeti.
- Ocupa la pausa actual (`GUESS_REVEAL_MS`, 2,5 s). No cambia el ritmo de la partida.
- La tarjeta no captura toques (`pointer-events: none`). La barra y la capa de reacciones quedan por encima y siguen funcionando.
- Con `prefers-reduced-motion`, la tarjeta solo aparece con un fundido: sin salto y sin confeti.
- Vista previa: `?preview=4` y `?preview=5` aceptan `&anuncio=acierto` o `&anuncio=tiempo`.

**Fuera de alcance (para futuras specs):**

- Sonido y vibración.
- Puntos ganados dentro de la tarjeta.
- Animación cuando el turno termina por `word_timeout` o `drawer_left`.
- Cambios en `TurnSummaryScreen`, en el chat o en el texto del campo de respuesta.
- Alargar la pausa tras el turno.

## Modelo de datos

No hay eventos de red nuevos: todo sale de `turn:end`.

```ts
// src/components/TurnAnnouncement.tsx (nuevo)
export type Announcement =
  | { kind: 'guessed'; winnerName: string; isOwn: boolean; word: string }
  | { kind: 'time_up'; word: string };

interface TurnAnnouncementProps {
  announcement: Announcement;
}
```

```ts
// GuesserScreen y DrawerCanvasScreen
announcement?: Announcement | null;
```

Convenciones:

- El estado `announcement` vive en `GameFlow.tsx`. Se rellena al aplicar `turn:end` con razón `word_guessed` o `time_up`.
- Las pantallas solo lo reciben mientras `phase === 'reveal'`. Al pasar a `turn-end`, la tarjeta desaparece.
- `winnerName` es el mismo nombre que ya se calcula para el chat.
- La tarjeta lleva `role="status"`.
- Los keyframes van en `src/index.css`, junto a los de las reacciones.

## Plan de implementación

1. **Componente.** Crear `src/components/TurnAnnouncement.tsx` con las dos variantes, el confeti y el fondo atenuado. Añadir los keyframes y el caso de `prefers-reduced-motion` en `src/index.css`. Los nombres largos y las palabras de varias líneas no se salen de la tarjeta. Verificación: `pnpm build` pasa.
2. **Pantallas y vista previa.** Añadir la prop `announcement` a `GuesserScreen` y `DrawerCanvasScreen`, y pintar la tarjeta dentro del contenedor del lienzo, debajo de `ReactionLayer`. Conectar `&anuncio=` en `PreviewRouter` (`src/App.tsx`). Verificación: `?preview=4&anuncio=acierto` y `?preview=5&anuncio=tiempo` muestran la tarjeta.
3. **Partida real.** En `GameFlow.tsx`, rellenar `announcement` en el manejo de `turn:end` y pasarlo a las pantallas en `reveal`. Verificación: con 3 pestañas, un acierto muestra la tarjeta en las 3, y dejar correr el reloj muestra la variante de tiempo agotado.

## Criterios de aceptación

- [ ] `pnpm build` termina sin errores.
- [ ] Tras un acierto, todas las pestañas muestran la tarjeta sobre el lienzo en menos de 1 s.
- [ ] La pestaña de quien acertó muestra `¡Adivinaste!`; las demás, incluida la de quien dibuja, muestran su nombre.
- [ ] La tarjeta muestra la palabra secreta.
- [ ] Al agotarse el tiempo, todas las pestañas muestran `¡Se acabó el tiempo!` con la palabra y sin confeti.
- [ ] La tarjeta desaparece al llegar el resumen del turno, unos 2,5 s después.
- [ ] No aparece cuando el turno termina porque no se eligió palabra o porque se fue quien dibujaba.
- [ ] No aparece en el turno siguiente.
- [ ] Con la tarjeta visible, quien adivina puede seguir enviando reacciones.
- [ ] Con `prefers-reduced-motion` activado, la tarjeta no salta y no hay confeti.
- [ ] En un móvil de 375 px, la tarjeta cabe dentro del lienzo con un nombre del máximo de caracteres.
- [ ] `?preview=4` y `?preview=5` sin `anuncio` se ven como antes.

## Decisiones

- **Sí:** tarjeta central sobre el lienzo atenuado. Elegido por el usuario. Se nota mucho y el dibujo sigue visible detrás.
- **No:** banner superior ni pantalla completa. El primero es discreto de más y la segunda oculta el dibujo.
- **Sí:** nombre y palabra. Elegido por el usuario.
- **No:** puntos en la tarjeta. Ya salen en el resumen del turno.
- **Sí:** dentro de los 2,5 s actuales. Elegido por el usuario: no cambia el ritmo ni las reglas.
- **Sí:** variante propia para el tiempo agotado. Elegido por el usuario.
- **Sí:** quien acertó ve `¡Adivinaste!`, igual que en el chat.
- **Sí:** sin confeti en el tiempo agotado. El confeti significa que alguien acertó.
- **Sí:** animación solo con CSS. No hace falta una librería.
- **Sí:** el nombre `TurnAnnouncement`, el tipo `Announcement` y el parámetro `anuncio` son una propuesta de esta spec: revisar al aprobar.

## Riesgos

| Riesgo | Mitigación |
| --- | --- |
| La tarjeta tapa el dibujo justo cuando se quiere ver completo | El fondo es semitransparente y la tarjeta dura como mucho 2,5 s. |
| En móviles bajos el lienzo es pequeño | Texto y confeti se dimensionan respecto al lienzo, no a la ventana. |
| Alguien vuelve a la partida durante la pausa | No ve la tarjeta: espera en `RejoiningScreen` al turno siguiente, como hoy. |

## Qué **no** entra en esta spec

- Sonido ni vibración.
- Puntos en la tarjeta.
- Animación para `word_timeout` o `drawer_left`.
- Cambios en el resumen del turno, el chat o el campo de respuesta.
- Una pausa más larga.

Cada uno de esos puntos, si entra en el proyecto, tendrá su propia spec.
