# SPEC 16 — Pizarra a ancho completo en la pantalla de quien adivina

> **Estado:** Implementado
> **Depende de:** SPEC 12, SPEC 13
> **Fecha:** 2026-12-25
> **Objetivo:** Hacer que la pizarra de `GuesserScreen` mantenga siempre todo el ancho disponible cuando falta altura (como al abrir el teclado móvil), conservando el dibujo centrado en su proporción 1,06:1 sobre papel blanco continuo.

## Por qué existe esta spec

Hoy, en `GuesserScreen`, el marco visual de la pizarra y el contenedor 1,06:1 del lienzo son el mismo elemento (`w-[min(100cqw,calc(100cqh*1.06))]`). Cuando la altura libre baja —sobre todo al abrir el teclado móvil para escribir una adivinanza (SPEC 13), al desplegar el historial completo con «Ver todos» o en pantallas compactas—, la pizarra blanca también se encoge a lo ancho y queda como un cuadro pequeño flotando con huecos morados (`grape`) a izquierda y derecha, desalineado respecto a la tarjeta inferior.

Separar el marco visual de la pizarra del área real de dibujo 1,06:1 permite que la pizarra conserve todo el ancho alineada con la tarjeta de respuestas sin alterar ni deformar los trazos del dibujante.

## Alcance

**Dentro:**

- Solo cambia la presentación de la pizarra en `GuesserScreen` (y el escalado relativo de `TurnAnnouncement` para adaptarse a pizarras más anchas que altas).
- **Ancho completo siempre que falte altura:** en `GuesserScreen`, la pizarra visual ocupa todo el ancho disponible de la columna tanto con el teclado móvil abierto (SPEC 13) como al abrir el historial «Ver todos» o en pantallas bajas/horizontales.
- **Altura acotada en pantallas altas:** cuando la altura libre supera la relación 1,06:1 respecto al ancho, la pizarra no se estira verticalmente; conserva su altura máxima proporcional (1,06:1) centrada verticalmente como hoy.
- **Marco de pegatina alineado con la tarjeta de respuestas:** la pizarra mantiene su aspecto de pegatina (`rounded-[20px]`, borde de 2 px en `ink`, fondo `paper` y sombra `4px 5px 0` en `ink`), con márgenes laterales de 6 px (`px-1.5`) para alinearse exactamente con la tarjeta inferior (`mx-1.5`) y conservando los 8 px de hueco inferior (`pb-2`) para que la sombra se vea entera.
- **Dibujo centrado sin deformación sobre papel blanco continuo:**
  - el área real de dibujo (`liveStrokes`, `drawingDataUrl` o la ilustración de vista previa `previewIllustration`) se mantiene centrada horizontalmente con su proporción 1,06:1 exacta;
  - las franjas laterales sobrantes quedan en blanco (`paper`) liso continuo, sin separadores, bordes ni cambios de tono.
- **Texto de espera y anuncio de fin de turno sobre la pizarra completa:**
  - el texto `"Esperando trazos de {drawerName}..."` se centra sobre todo el ancho de la pizarra para no comprimirse en columnas estrechas;
  - `TurnAnnouncement` (SPEC 12) cubre con su velo translúcido toda la pizarra y escala su tarjeta y confeti con `cqmin` (manteniendo `max-w-[84cqw]`) para no recortarse en altura cuando la pizarra es ancha y baja.
- **Vista previa sin altura simulada:** `?preview=5` y `?preview=5&teclado=1` se mantienen sin cambios de simulación; el estado reducido se verifica en móvil o ajustando el alto de la ventana/DevTools.

**Fuera de alcance (para futuras specs):**

- Cambios en la pantalla de quien dibuja (`DrawerCanvasScreen`), en su lienzo o en su paleta.
- Cambiar la proporción 1,06:1 del lienzo o el sistema de coordenadas normalizadas de los trazos.
- Cambios en la detección del teclado (`useKeyboardOpen`), en la altura fija del chat o en la etiqueta `¡casi!` de SPEC 13.
- Simular una altura reducida artificial en `?preview=5&teclado=1` sobre pantallas altas de escritorio.
- Franjas laterales tintadas, guías visuales del límite del lienzo o pizarra de borde a borde sin márgenes laterales.
- Animaciones o transiciones al reducirse o ampliarse la pizarra.

## Modelo de datos

Esta funcionalidad no introduce estructuras de datos, eventos de red, props ni estado nuevos. Reutiliza el estado y la detección del teclado de SPEC 13 y el anuncio de fin de turno de SPEC 12; todos los cambios son de estructura y estilos locales en `GuesserScreen`, `TurnAnnouncement` y `src/index.css`.

## Plan de implementación

1. **Desacoplar el marco de la pizarra del lienzo 1,06:1 en `src/components/GuesserScreen.tsx`.**
   - Cambiar el relleno lateral del contenedor exterior de la pizarra de `px-2` a `px-1.5` (manteniendo `pt-3 pb-2 [container-type:size]`) para alinear ambos bordes con la tarjeta de respuestas (`mx-1.5`, 6 px).
   - Convertir `<section aria-label={...}>` en el marco visual a ancho completo con altura acotada a 1,06:1: `w-full h-[min(100cqh,calc(100cqw/1.06))]`, `relative flex items-center justify-center overflow-hidden rounded-[20px] border-2 border-ink bg-paper shadow-[4px_5px_0_var(--color-ink)]`.
   - Mover `ref={containerRef}` a un contenedor interior dedicado al dibujo (`relative aspect-[1.06/1] h-full max-w-full shrink-0`) que aloje el `<canvas>` de `liveStrokes`, la imagen `drawingDataUrl` o el `<svg>` de `previewIllustration`. Así `ResizeObserver` y `redrawLiveCanvas` siguen midiendo exclusivamente el rectángulo 1,06:1 y los trazos no se deforman.
   - Mantener el mensaje `"Esperando trazos de {drawerName}..."` (tanto con `liveStrokes` vacío como en el estado sin dibujo) y `TurnAnnouncement` posicionados sobre el `<section>` exterior completo (`absolute inset-0`).
   - Verificación: `pnpm build` pasa; en `?preview=5&teclado=1` con un viewport de 375×380 px (o `?preview=5` en 375×667 px con «Ver todos» abierto), la pizarra blanca ocupa todo el ancho alineada con la tarjeta inferior y la ilustración queda centrada en 1,06:1 sobre blanco continuo.
2. **Adaptar el escalado relativo de `TurnAnnouncement` a pizarras anchas y bajas.**
   - En `src/components/TurnAnnouncement.tsx`, sustituir `cqw` por `cqmin` en las distancias del confeti (`--confetti-x`, `--confetti-y`) y en las dimensiones de la tarjeta (`rounded-[5cqmin]`, `px-[5cqmin]`, `py-[4cqmin]`, `text-[7cqmin]`, `mt-[1cqmin]`, `text-[10cqmin]`), manteniendo `max-w-[84cqw]` para que las palabras largas aprovechen el ancho disponible.
   - En `src/index.css`, cambiar de `cqw` a `cqmin` el tamaño, los márgenes, el radio y la caída vertical de `.announcement-confetti` y `@keyframes announcement-confetti`.
   - Verificación: `pnpm build` pasa; en `?preview=5&anuncio=acierto` y `?preview=5&anuncio=tiempo` con una ventana ancha y baja (por ejemplo 430×480 px), el velo cubre toda la pizarra y la tarjeta y el confeti no se recortan verticalmente; en `?preview=4&anuncio=acierto` el resultado sigue siendo visualmente equivalente al actual.

## Criterios de aceptación

- [ ] `pnpm build` termina sin errores.
- [ ] En `GuesserScreen` con el teclado abierto (por ejemplo en un móvil real o en `?preview=5&teclado=1` con viewport de 375×380 px), la pizarra blanca ocupa todo el ancho disponible de la columna, alineada a 6 px con los bordes izquierdo y derecho de la tarjeta de respuestas inferior.
- [ ] En ese estado reducido, el dibujo (trazos en vivo, `drawingDataUrl` e ilustración de vista previa) permanece centrado horizontalmente en proporción 1,06:1 sin estirarse ni recortarse.
- [ ] Las zonas sobrantes a izquierda y derecha del dibujo se ven como papel blanco (`paper`) liso continuo, sin separadores, bordes internos ni cambios de color respecto al lienzo.
- [ ] Al desplegar el historial completo («Ver todos») en `?preview=5` con más de 4 mensajes, la pizarra mantiene todo el ancho alineada con la tarjeta inferior mientras el dibujo se reduce centrado en 1,06:1.
- [ ] En una pantalla alta con el teclado cerrado (por ejemplo 390×844 px en `?preview=5`), la pizarra no se estira verticalmente por encima de su relación 1,06:1.
- [ ] En una pantalla compacta con el teclado cerrado (por ejemplo 375×667 px en `?preview=5`), la pizarra ocupa todo el ancho alineada con la tarjeta inferior y deja ver íntegros su borde de 2 px y su sombra inferior.
- [ ] En una partida real con trazos en vivo, al abrir y cerrar el teclado móvil los trazos se redibujan nítidos y mantienen las mismas proporciones que en `DrawerCanvasScreen`.
- [ ] Cuando aún no hay trazos (`liveStrokes` vacío), `"Esperando trazos de {drawerName}..."` aparece centrado sobre todo el ancho de la pizarra.
- [ ] Durante `reveal` (`?preview=5&anuncio=acierto` y `?preview=5&anuncio=tiempo`) en un viewport bajo donde la pizarra es más ancha que 1,06:1, el velo translúcido cubre toda la pizarra y la tarjeta del anuncio cabe completa en altura sin recortarse.
- [ ] La pantalla de quien dibuja (`?preview=4` y `?preview=4&anuncio=acierto`) mantiene el mismo aspecto y comportamiento que antes.

## Decisiones

- **Sí:** aplicar la pizarra a ancho completo siempre que falte altura en `GuesserScreen` (teclado abierto, historial «Ver todos» o pantallas bajas), manteniendo la altura acotada a 1,06:1 cuando sobra altura. Elegido por el usuario: elimina el efecto de cuadro flotante en cualquier estado reducido y mantiene la coherencia visual con la tarjeta inferior.
- **No:** limitar el ancho completo solo a `keyboardOpen`. Descartado por el usuario: dejaría el cuadro estrecho al abrir «Ver todos» o en móviles compactos.
- **Sí:** conservar el marco de pegatina (`rounded-[20px]`, borde de 2 px y sombra `4px 5px 0`) alineado a 6 px con la tarjeta de respuestas (`px-1.5` frente a `mx-1.5`). Elegido por el usuario: respeta `design/system.md` y alinea ambos bloques.
- **No:** mantener el margen de 8 px (`px-2`) ni llevar la pizarra de borde a borde sin márgenes laterales. Descartado por el usuario.
- **Sí:** mostrar las franjas laterales como papel blanco (`paper`) continuo sin delimitaciones. Elegido por el usuario: da un resultado más limpio y estético al reducirse la pantalla.
- **No:** añadir un fondo distinto (`grape-soft`) o líneas divisorias para marcar el borde del área 1,06:1. Descartado por el usuario.
- **Sí:** desacoplar el marco visual (`<section>`) del elemento observado por `containerRef` (`aspect-[1.06/1]`). Permite ampliar la pizarra sin cambiar la matemática de coordenadas normalizadas ni el tamaño de los trazos.
- **Sí:** dejar `?preview=5&teclado=1` como está hoy y verificar ajustando el alto de ventana o en móvil/DevTools. Elegido por el usuario: evita añadir lógica artificial exclusiva de la vista previa.
- **No:** simular una altura fija de teclado en `?preview=5&teclado=1` sobre escritorio. Descartado por el usuario.
- **Sí:** usar `cqmin` para tipografía, espaciados y confeti en `TurnAnnouncement` (manteniendo `max-w-[84cqw]`). Evita que el anuncio se recorte en altura si la pizarra queda ancha y baja, manteniendo un tamaño prácticamente idéntico en `DrawerCanvasScreen`.

## Riesgos

| Riesgo | Mitigación |
| --- | --- |
| Que `ResizeObserver` mida el marco ancho en vez del lienzo y estire los trazos en horizontal | `containerRef` permanece en el contenedor interior con `aspect-[1.06/1]`; `<canvas>` nunca supera esa proporción. |
| Trazos dibujados hasta el borde izquierdo o derecho del lienzo del dibujante que acaban visualmente antes del borde de la pizarra ancha | Consecuencia directa de mantener papel blanco continuo sin deformar ni recortar el dibujo; compromiso estético aceptado. |
| Que `TurnAnnouncement` se desborde verticalmente si `reveal` ocurre en una pizarra ancha y baja (pantallas bajas o apaisadas) | Escalar la tarjeta y el confeti con `cqmin` en `TurnAnnouncement.tsx` y `src/index.css` garantiza que siempre quepan en la altura disponible. |

## Qué **no** entra en esta spec

- Cambios en la pantalla de quien dibuja (`DrawerCanvasScreen`).
- Cambios en la proporción 1,06:1 del lienzo o en el sistema de trazos.
- Cambios en la detección del teclado (`useKeyboardOpen`), en el chat o en la etiqueta `¡casi!` de SPEC 13.
- Altura de teclado simulada en `?preview=5&teclado=1`.
- Guías visuales en las franjas laterales o pizarra de borde a borde sin márgenes.
- Animaciones al cambiar el tamaño de la pizarra.

Cada uno de esos puntos, si entra en el proyecto, tendrá su propia spec.
