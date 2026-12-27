# Template for a useful spec

This file is the reference the `/spec` skill consults when generating specs. **It is not text to be copied verbatim** — it defines the shape and quality bar every spec should respect.

---

## Header

```markdown
# SPEC NN — Short, descriptive title

> **Estado:** Borrador
> **Depende de:** SPEC 01, SPEC 02
> **Fecha:** YYYY-MM-DD
> **Objetivo:** A single sentence. If you need two sentences, split the feature.
```

**Valid states:** `Borrador` / `Draft`, `En revisión` / `In review`, `Aprobado` / `Approved`, `Implementado` / `Implemented`, `Obsoleto` / `Obsolete`. Stay consistent with existing specs in the repo (`Borrador` / `Aprobado` / `Implementado` in Pintalo).

---

## Section 1 — Por qué existe esta spec (optional)

Brief explanation of the **why** for non-obvious decisions, architectural refactors, or changes that modify previous specs. Omit for simple specs.

---

## Section 2 — Alcance

Both sub-blocks are mandatory:

```markdown
## Alcance

**Dentro:**

- Observable behavior, user-facing changes, and public module/wire contracts.
- Unit tests (`pnpm test`) covering new/modified pure domain logic.

**Fuera de alcance (para futuras specs):**

- Deferred features or ideas mentioned during Phase 2 that will not be built now.
```

---

## Section 3 — Modelo de datos y contratos

Concrete shared types, wire events (`RoomBroadcastEvent` / `GameBroadcastEvent`), or persistence keys that appear or change. Keep it to **public contracts** — do not pre-write private helper implementations.

If no data structures or contracts change, state it explicitly: *"Esta funcionalidad no introduce nuevas estructuras de datos ni eventos de red."*

---

## Section 4 — Plan de implementación

Numbered steps. Each step must leave the project **buildable and green** (`pnpm test` + `pnpm build`).

```markdown
## Plan de implementación

1. Add/update pure domain logic in `src/lib/...` + unit tests (`src/lib/__tests__/...`).
2. Update types/hooks (`src/types/room.ts`, `src/hooks/...`).
3. Update/add screens or components (`src/screens/...`, `src/components/...`, `design/system.md` tokens).
4. Wire `?preview=` support if UI changed, and update `CLAUDE.md` only if architecture/invariants changed.
```

**Rules:**
- Group cohesive changes; split steps that would touch too many unrelated areas or bloat one file.
- Prefer extracting pure helpers and sub-hooks over growing orchestrators (`GameFlow.tsx`, `useRoom.ts`).
- Do not make the final step "test everything" — verification lives in Acceptance Criteria and Phase 5 of `/spec-impl`.

---

## Section 5 — Criterios de aceptación

Verifiable yes/no checklist. Separate or tag automated/browser-verifiable checks clearly so `/spec-impl` can mark `[x]` on what it genuinely verifies and list any live multi-device checks for the user.

```markdown
## Criterios de aceptación

- [ ] `pnpm test` y `pnpm build` terminan sin errores.
- [ ] Unit tests cubren los casos límite de <regla de dominio>.
- [ ] En `?preview=5` (360 px y 390 px), <comportamiento observable> sin errores de consola.
- [ ] (Manual multijugador) Al desconectarse un jugador, <comportamiento en sala real>.
```

---

## Section 6 — Decisiones

The highest long-term value section. Capture **what was chosen AND what was discarded**, each with a short reason:

```markdown
## Decisiones

- **Sí:** <decisión tomada>. Razón breve.
- **No:** <alternativa descartada>. Razón breve.
```

---

## Section 7 — Riesgos (optional)

Simple table for non-obvious risks and concrete mitigations. Omit for trivial specs.

---

## Final section — Qué **no** entra en esta spec

Deliberate closing reinforcement of the out-of-scope boundaries.

---

## Global rules

- **One idea per sentence.** Keep specs scannable and crisp—not bloated essays.
- **Contracts over internals.** Specify *what* must happen, public types, and invariants; leave internal helper structure and exact private refactoring to `/spec-impl`.
- **No TODOs.** Decide it now or record it as an open decision.
- **No long executable code blocks.** Short type/contract snippets only.
