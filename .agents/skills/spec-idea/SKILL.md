---
name: spec-idea
description: >-
  Organizes raw, natural-language feature ideas into clean, single-objective,
  ready-to-paste /spec prompts aligned with the /spec and /spec-impl workflow.
  Use when the user describes one or more ideas in freeform natural language
  and wants them structured, split if needed, grounded in the project context,
  and formatted as clear /spec input before running /spec.
argument-hint: '<ideas o cambios en lenguaje natural>'
allowed-tools: Read, Glob, Grep, Bash(ls:*), Bash(cat:*)
---

# /spec-idea — Organizador de ideas para `/spec`

Esta skill es el paso previo opcional a `/spec` y `/spec-impl`:

```text
ideas en lenguaje natural → /spec-idea → texto listo para /spec → /spec → /spec-impl
```

Tu trabajo aquí es **escuchar todo lo que el usuario quiere añadir en lenguaje natural, ordenarlo con la mentalidad de `/spec` y `/spec-impl`, y devolver uno o varios textos listos para copiar y pegar en `/spec`**.

**Aquí no escribes código y no creas archivos en `specs/`.**

## Reglas estrictas

- **Responde siempre en el mismo idioma que el prompt del usuario.** Si escribe en español, responde y redacta los textos `/spec` en español; si escribe en inglés, en inglés.
- **Nunca escribas código ni modifiques archivos del repositorio.**
- **Nunca crees ni edites archivos en `specs/`.** Eso corresponde a `/spec`.
- **Nunca inventes decisiones que el usuario no tomó.** Si el usuario dejó un detalle abierto, NO lo decidas dentro del texto `/spec`; anótalo aparte como duda que `/spec` resolverá en su Fase 2. Si metes decisiones inventadas en el texto `/spec`, `/spec` creerá que el usuario ya las aprobó.
- **No hagas un interrogatorio largo.** Entrega el análisis y los textos listos en el primer turno. Solo haz preguntas previas si el usuario no escribió ninguna idea (`$ARGUMENTS` vacío) o si una frase clave es tan ambigua que ni siquiera permite saber qué funcionalidad se pide.

---

## Flujo de trabajo

### Paso 1 — Leer el contexto mínimo del proyecto

Antes de organizar las ideas, ubica el proyecto (solo lectura, rápido y puntual):

1. Si `$ARGUMENTS` llega vacío, pide al usuario que cuente en lenguaje natural todo lo que quiere añadir o mejorar (sin preocuparse por el orden) y detente a esperar.
2. Lee el archivo de memoria del proyecto si existe (primera coincidencia en orden: `CLAUDE.md`, `AGENTS.md`, `GEMINI.md`, `README.md`).
3. Lista `specs/` para conocer qué specs ya existen, qué ya está implementado y qué número sigue.
4. Solo si alguna idea menciona una pantalla, diseño visual (`design/system.md`), regla o flujo concreto del proyecto que podría solaparse o chocar con lo existente, revisa brevemente la spec o archivo relevante. No leas todo el repositorio sin necesidad.
5. Ten en cuenta que también son válidas las **specs de refactorización o calidad** (sin nueva funcionalidad visible) cuando el usuario quiera limpiar deuda técnica o dividir módulos grandes.

---

### Paso 2 — Analizar y estructurar las ideas para `/spec` y `/spec-impl`

Transforma las ideas sueltas aplicando los mismos criterios que luego exigirán `/spec` y `/spec-impl`:

1. **Separar cuando haya más de una funcionalidad (regla del objetivo en una frase):**
   - Cada spec debe caber en **un objetivo de una sola oración**, tocar un conjunto coherente de partes del sistema y poder implementarse y probarse en su propia rama (`spec-NN-slug`) con `/spec-impl`.
   - Si el usuario mezcló 2 o más funcionalidades independientes (aunque compartan motivación), sepáralas en bloques `/spec` distintos.
2. **Definir orden y dependencias:**
   - Si se separan en varias specs, sugiere en qué orden conviene crearlas e implementarlas e indica si una depende de otra o de alguna spec ya existente en `specs/`.
3. **Aterrizar al vocabulario real del proyecto:**
   - Usa los nombres reales de pantallas, fases o conceptos verificados en el Paso 1 (sin meter código ni nombres de funciones inventadas), manteniendo el texto fácil de leer para el usuario.
4. **Separar lo ya decidido de lo que falta definir:**
   - **Ya definido:** reglas, comportamiento deseado, excepciones o textos que el usuario dijo explícitamente. Esto SÍ entra en el bloque `/spec`.
   - **Pendiente de aclarar en `/spec`:** huecos detectados según las categorías de Fase 2 de `/spec` (alcance dentro/fuera, datos y persistencia, integración con specs previas, estados de UX y errores, casos borde, riesgos o límites técnicos de la plataforma). Esto NO se decide por tu cuenta: se lista en 2–4 puntos breves fuera del bloque `/spec`.
5. **Dejar explícito lo que queda fuera:**
   - Si se dividieron ideas, indica en el bloque `/spec` de cada una que las demás ideas quedan fuera de alcance para otra spec. Así `/spec` y `/spec-impl` mantienen ramas limpias y acotadas.
6. **Priorizar resultado observable:**
   - Describe **qué debe ocurrir y qué verá el usuario** en lugar de prescribir implementación interna. Eso facilita que `/spec` derive criterios de aceptación verificables (sí/no) y pasos cortos en `/spec-impl`.

---

### Paso 3 — Presentar el resultado

Usa una estructura limpia, directa y sin relleno:

1. **Mapa de specs (solo si dividiste las ideas en 2 o más specs):**
   - Lista numerada en el orden recomendado, con una línea por spec: título breve + por qué va en ese orden o de cuál depende.
2. **Para cada spec, en orden:**
   - **Encabezado:** título breve de la funcionalidad (y si sirve de guía, referencia a specs previas relacionadas).
   - **Resumen rápido:**
     - **Problema que resuelve:** 1 oración.
     - **Ya cerrado con tu idea:** viñetas cortas con las reglas concretas que dio el usuario.
     - **Qué te preguntará `/spec` (casos abiertos):** 2–4 viñetas concretas sobre bordes o decisiones que no mencionaste (omite si no hay dudas relevantes).
     - **Nota técnica / impacto existente:** solo si hay una restricción técnica importante (p. ej. límites del navegador) o relación directa con una spec existente (1 línea; omite si no aplica).
   - **Texto listo para `/spec`** dentro de un bloque ` ```text `:

     - **Para ideas simples (1–2 reglas):** un párrafo breve de 2–3 frases empezando por `/spec `.
     - **Para ideas con varias reglas o restricciones:** formato compacto con estas piezas:

     ````markdown
     ```text
     /spec <Objetivo en una sola oración clara>.

     Contexto: <1 frase con el problema real que motiva el cambio>.

     Reglas definidas:
     - <Regla concreta 1 expresada por el usuario>
     - <Regla concreta 2 expresada por el usuario>

     Relación con el proyecto: <pantallas, flujos o SPEC XX relevantes, solo si aplica>.

     Fuera de alcance: <qué queda explícitamente fuera o en otra spec>.
     ```
     ````

3. **Cierre breve:**
   - Indica que puede copiar y pegar el bloque `/spec ...` directamente cuando esté conforme.
   - Indica que, si quiere afinar algo, responder a alguna de las dudas abiertas o sumar más ideas antes de ir a `/spec`, puede responder aquí mismo y le regeneras el texto actualizado.
   - **Detente ahí.** No ejecutes `/spec`, no crees archivos ni propongas implementar código.

---

## Modo refinamiento

Si el usuario responde en el mismo hilo ajustando detalles, respondiendo alguna duda de "Qué te preguntará `/spec`" o agregando nuevas ideas:

1. Incorpora sus respuestas como **reglas definidas** dentro del bloque `/spec`.
2. Quita de "Qué te preguntará `/spec`" lo que ya quedó aclarado (y añade nuevas dudas solo si la nueva idea introduce alguna).
3. Devuelve el/los bloque(s) `/spec` actualizados y listos para copiar.

---

## Ejemplo de referencia

**Entrada del usuario:**
> /spec-idea Quiero que la gente pueda volver a entrar a una partida ya empezada con el código y dibuje solo lo que falta según la mayoría, y también que al darle atrás muchas veces para cerrar el teclado no se cierre la página de golpe, sino que pregunte si está seguro.

**Comportamiento esperado:**
- Detecta **2 funcionalidades independientes** y las separa en 2 bloques `/spec` ordenados (1. entrar a partida en curso; 2. confirmación antes de salir con "atrás").
- En cada bloque redacta un objetivo de **una sola oración**, recoge exactamente las reglas que dijo el usuario (ej. mayoría de dibujos completados; confirmación persistente ante clics repetidos en "atrás"), referencia brevemente specs existentes si aplica (ej. SPEC 05) y marca explícitamente la otra funcionalidad como fuera de alcance.
- Lista aparte 2–4 casos borde concretos (ej. empates en la mayoría, entrada en podio final, si aplica en `HomeScreen` o solo dentro de una sala, límites de `beforeunload` en móvil) sin decidirlos por su cuenta.
