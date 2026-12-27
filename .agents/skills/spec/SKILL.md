---
name: spec
description: Designs and develops specs following the spec-driven method. Asks clarifying questions before proposing structure, and builds a concrete, contract-focused spec in specs/ before writing code.
argument-hint: 'short feature or refactor description'
---

# /spec — Guided spec designer

This skill produces a crisp, executable spec in `specs/` following the spec-driven method. **You do not write application code here.** Your job is to clarify ambiguities, protect architecture, and lock observable behavior and public contracts before implementation begins.

Read `template.md` (in the same directory as this skill) to follow the expected structure.

## Philosophy

A spec is the **contract** that drives execution—not a line-by-line transcription of internal code.
- **Be deliberately slow during Phase 2** (questions catch hidden edge cases while they are still cheap).
- **Specify behavior, public contracts, invariants, and verification**—avoid freezing trivial internal helper names, private constants, or exact Tailwind spacing unless the user explicitly requires them.
- **Keep the codebase modular**: when a feature touches a large module or introduces non-trivial rules, plan clean extraction into pure, testable modules (`src/lib/`, `src/features/`, `src/hooks/`) rather than piling logic onto existing files. Refactoring-only specs are first-class citizens too.

## Command flow

- Follow the four phases in order. **Never skip Phase 2** — the questions are the whole point.
- Always respond and write the spec in the **same language as the initial prompt** (for this repository, Spanish unless prompted otherwise).

### Phase 1 — Understand the context

Before asking questions:

1. Obtain today's exact date from your session metadata or system clock (never guess it).
2. Read the project memory file (first hit: `CLAUDE.md`, `AGENTS.md`, `GEMINI.md`, `README.md`).
3. List `specs/` to see existing specs and determine the next sequential number.
4. Read the **two most recent specs** in `specs/` to match language, state wording (`Borrador` / `Aprobado` / `Implementado`), and conventions.
5. **If the feature touches UI or visual design**, read `design/system.md` (and consult the `frontend-design` skill when designing new screens or visual components) so tokens, screen paint rules, and mobile constraints (`360 px` / `390 px`) are respected from the start.
6. Read only the relevant existing source files needed to avoid false assumptions about current contracts.

If the initial input is empty, ask for a **single-sentence** description of the feature or refactor. If it cannot fit in one sentence, propose splitting it into multiple specs first.

### Phase 2 — Clarify through questions

Detect ambiguities and ask—never assume. Ask in blocks of **3 to 5 concrete questions** at a time and wait for answers.

**Question categories to consider:**

- **Scope:** What is in and what is explicitly OUT (deferred to another spec)?
- **Contracts & Data:** What public types, wire events, or pure modules appear or change?
- **Integration:** Does it depend on or modify previous specs?
- **Persistence:** Is anything persisted (`localStorage` / `sessionStorage`)? With what key/version?
- **UX & edge states:** Loading, empty, error, mobile keyboard, reconnect, degraded browser support?
- **Risks:** Race conditions, host takeover, backwards compatibility, complexity growth?
- **Verification:** What pure logic gets unit tests (`pnpm test`) and which `?preview=` views validate the UI?

**How to phrase questions:**

- Prefer concrete options (2–4 choices) with a clearly marked recommendation and brief reason.
- Use the native multiple-choice question tool (`ask_question` / `AskUserQuestion`) when available instead of prose walls; fall back to numbered lists otherwise.
- If an answer expands scope significantly, flag it as a candidate for a separate spec.

**When to stop asking:**

Stop when you can answer these three questions without inventing decisions:

1. Which modules/areas appear or change (and what public contracts change)?
2. What are the coherent milestones/steps from start to finish?
3. How do we verify every acceptance criterion (automated tests + build + visual/manual checks)?

### Phase 3 — Write the spec

- **Fast path (default once Phase 2 is complete):** If you can answer the three Phase 2 questions without assuming anything, write the full spec directly and proceed to Phase 4 to save it. Do not ask for section-by-section confirmation.
- **Fallback (incomplete info):** Only if the user cut Phase 2 short or key details remain open, draft section by section and confirm each one.

Follow `template.md` order:

1. **Header** (state, dependencies, date, one-sentence objective).
2. **Why this spec exists** (optional; omit for trivial specs).
3. **Scope** (`In` and explicit `Out of scope`).
4. **Data model & public contracts** (wire events, shared types, storage keys; skip explicitly if none).
5. **Implementation plan** (numbered, functional steps—each leaving the app buildable and testable; include unit tests for any new/modified pure logic).
6. **Acceptance criteria** (verifiable yes/no checklist, clearly distinguishing automated checks like `pnpm test` / `pnpm build` / `?preview=` from live multi-device checks).
7. **Decisions taken and discarded** (with brief rationale—highest long-term value).
8. **Identified risks** (optional table when non-obvious risks exist).
9. **What is NOT in this spec** (closing reinforcement).

**Avoid these mistakes:**

- Unverifiable acceptance criteria ("good UX", "works nicely").
- Over-specifying internal implementation trivia (exact private helper names, magic CSS pixels, or internal refactor details that belong to `/spec-impl`).
- Massive single steps that dump hundreds of lines into one file instead of extracting clean modules.
- Forgetting unit tests (`pnpm test`) when adding or changing pure logic.

### Phase 4 — Save the spec

1. Determine the next sequential zero-padded number (`NN-`) from `specs/`.
2. Generate a short kebab-case slug from the objective.
3. Use today's exact verified date in the header.
4. Write `specs/NN-slug.md` directly (only ask if that exact path already exists).
5. Set the state to `Borrador` (matching existing specs in this repo, or `Draft` in English repos). **Never mark `Aprobado` / `Approved` automatically.**
6. Verify every referenced `SPEC XX` dependency actually exists in `specs/`.
7. Ensure `specs/.spec-config.yml` exists; if missing, seed it with defaults, otherwise leave it untouched.
8. Confirm to the user:
   - File path created.
   - Reminder that the spec is in `Borrador` / `Draft` state and must be changed to `Aprobado` / `Approved` manually after review.
   - Next step: run `/spec-impl NN-slug` once approved.
   - **Stop here.** Do not propose implementing code right now.

## Hard rules

- **Never write application code during `/spec`.** Only the spec `.md` file.
- **Never propose implementing the spec immediately after saving it.**
- **Never invent unconfirmed product decisions.**
- **If the user insists on skipping Phase 2**, remind them once ("Las preguntas ahora ahorran horas en código. ¿Seguro que quieres saltarlas?") and, if confirmed, record "Definición rápida sin aclaración detallada" in Decisions.
