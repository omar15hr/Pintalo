---
name: spec-impl
description: Implements an approved spec step by step on a dedicated git branch, runs automated tests and build checks, verifies UI previews, and updates verified acceptance criteria.
argument-hint: <NN-spec-name>
---

# /spec-impl — Implementer of approved specs

Follow these **five phases in strict order**. Do not advance to the next phase if the previous one did not complete cleanly.

Always reply in the same language as the user / spec.

---

## Phase 1 — Gather context and identify the spec

1. Inspect repository status, current branch, `specs/` listing, and `specs/.spec-config.yml` using your normal file/shell tools (compatible with Windows PowerShell or POSIX shells).
2. Read `CLAUDE.md` (and `design/system.md` if the spec changes UI) to keep project invariants fresh.
3. Locate the requested spec in `specs/` (accept full name `29-slug`, number `29`, or slug `slug`).
   - If no spec argument was provided, list available specs and ask which one to implement, then stop.
   - If not found, show available specs and ask for correction, then stop.

---

## Phase 2 — Validate the spec's state

Read the located spec and check its header status line (`**Estado:**` / `**Status:**`).

**Absolute rule:** Proceed **only** if the state means **Approved** (`Aprobado`, `Approved`, `Aprovado`, `Approuvé`, `Genehmigt`, `Approvato`, or clear equivalent).

Any other state (`Borrador` / `Draft`, `En revisión` / `In review`, `Implementado` / `Implemented`, `Obsoleto` / `Obsolete`, or missing/unrecognized) **MUST STOP** immediately with:

```text
❌ No puedo implementar esta spec.

Estado actual: [ESTADO ENCONTRADO]
Solo trabajo con specs en estado "Aprobado" / "Approved".

Para continuar tienes dos opciones:
  1. Si la spec está lista, cambia su estado a "Aprobado" manualmente (ese cambio lo hace el humano, no el agente).
  2. Si aún necesita trabajo, usa /spec [nombre] para retomarla.
```

Do not offer to proceed anyway.

---

## Phase 3 — Branch setup and implementation overview

Read `specs/.spec-config.yml` (defaults if missing: `AutoCreateBranch: true`, `AutoCommitSteps: true`, `PauseMode: milestones`):

1. **Check working tree:** If `git status --short` is not empty, show pending changes and ask whether to stop so the user can commit/stash first (recommended) or continue carrying them to the new branch. Never commit or stash pending work on the user's behalf unless asked.
2. **Branch name:** `spec-NN-slug` (e.g. `specs/30-refactor.md` → `spec-30-refactor`).
   - If `AutoCreateBranch: true`:
     - If branch does not exist: `git checkout -b spec-NN-slug`.
     - If branch already exists: switch to it (`git checkout spec-NN-slug`), inspect `git log --oneline`, report completed steps (`spec-NN-step-MM`), and wait for confirmation on where to resume.
   - If `AutoCreateBranch: false`: ask `[y/N]` before creating/switching branches; if declined, confirm working on the current branch before continuing.
3. **Show concise summary:**
   - Active branch, spec path, and verified state.
   - Objective, scope (In / Out), implementation plan, and acceptance criteria.
   - Active config (`AutoCommitSteps` and `PauseMode`).
4. Ask for explicit confirmation (`¿Empezamos con la implementación?`) before editing any file.

---

## Phase 4 — Implement cleanly with continuous quality gates

Follow these engineering rules throughout implementation:

- **Respect the contract, keep the code clean:** Implement the exact behavior, scope, and public contracts agreed in the spec. Do **not** add out-of-scope features. Internally, keep files modular and readable—extract pure helpers, sub-hooks, or sub-components instead of bloating large files (`GameFlow.tsx`, `useRoom.ts`, etc.). If something in the spec looks suboptimal at contract level, flag it and ask before changing the contract.
- **Test-driven quality gate:** Whenever you add or modify pure logic (`src/lib/`, `src/hooks/room/`, `src/features/game/`, etc.), write or update Vitest unit tests (`*.test.ts`). Before pausing or committing, run `pnpm test` and `pnpm build` to verify zero test or type regressions.
- **Ambiguities:** If you hit an unresolved ambiguity in the spec, stop, present 2–3 concrete options with a recommendation, and wait for the user's choice. Do not improvise.
- **Out-of-scope requests mid-implementation:** Remind the user it is outside this spec's scope and suggest capturing it for a future spec instead of mixing it into this branch.

### Rhythm (`PauseMode`) and Commits (`AutoCommitSteps`)

- **`PauseMode: milestones` (default):** Group small mechanical steps (e.g., constants + types + pure helpers + unit tests) into coherent checkpoints, and pause for diff review at meaningful milestones (e.g., domain logic + tests, network/state wiring, UI screens) rather than interrupting on every trivial 10-line step.
- **`PauseMode: each-step`:** Pause after every single numbered step of the plan.
- **`AutoCommitSteps: true`:** Before pausing at a finished step/milestone:
  - Stage only files touched in that step (`git add -- <files>`, never `git add -A` or `git add .`).
  - Commit with `spec-NN-step-MM` (or `spec-NN-step-MM-PP` when grouped) and report the short hash so the user can inspect cleanly with `git show HEAD`.
  - If the user requests adjustments during review, amend only that step's commit (`git commit --amend --no-edit`). Never bypass hooks (`--no-verify`) and never push.
- **`AutoCommitSteps: false`:** Never commit automatically; summarize touched files and diff for review.

---

## Phase 5 — Verification & Closing

After implementing the final step, **do not finish without verifying**:

1. **Automated checks:** Run `pnpm test` and `pnpm build` and confirm everything passes with zero errors or warnings introduced.
2. **Visual / UI verification (when the spec touches UI):**
   - Check affected `?preview=` routes in the browser at mobile widths (`360 px` and `390 px`) when browser tools are available, confirming layout, interactions, and zero console errors.
3. **Update acceptance criteria honestly:**
   - Review the spec's `## Criterios de aceptación` checklist one by one.
   - Mark `- [x]` **ONLY** on criteria you actually verified via tests, build, code inspection, or browser preview.
   - Leave live multi-device / Supabase Realtime checks that require human testing as `- [ ]` and list them clearly in your closing summary.
4. **Keep `CLAUDE.md` lean:**
   - Update `CLAUDE.md` **only** if folder layout, commands, wire protocol, or core architectural invariants changed—do not append verbose prose summarizing every small feature detail.
5. **Final message:**
   - Report test & build results, verified criteria (`[x]`), and any remaining manual checks (`[ ]`).
   - Remind the user: once manual checks pass, update the spec's state to `Implementado` (or `Implemented`) and merge (e.g. squash-merge) the `spec-NN-slug` branch.
   - **Never change the spec's state to `Implementado` automatically** unless the user explicitly asks you to.
