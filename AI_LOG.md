# AI Log

## Tools and methodology

**Tool:** Claude Code (CLI), working inside the repository with `CLAUDE.md` loaded as standing instructions.

**Workflow: plan before code.** `CLAUDE.md` §6 sets the guardrail for every task:

1. The AI first outputs *only* a brief bulleted plan (files to create or edit, key interfaces and signatures) and asks "Approve to proceed?".
2. No code is written until the human approves. Scope changes are caught at the plan stage, not in a diff.
3. Output is diffs or changed parts only, so no full-file dumps.
4. Work lands as small, focused conventional commits (`feat:`, `fix:`, `test:`, `chore:`).
5. A task is done only when its co-located Jest specs pass and lint is clean. Tests use `MockAiOperationsProvider` or a test double and never call a real LLM.

Architecture, security and UX rules (Nx boundaries, Signals/OnPush, domain-owned RBAC, `sessionStorage`-only BYOK, token-driven theme) are enforced through `CLAUDE.md` and lint rather than re-explained per prompt.

## Key prompts by phase

| Phase | Prompt focus | Outcome |
| --- | --- | --- |
| 00 | Workspace setup, Nx scaffolding, strict TypeScript and ESLint module boundaries, `CLAUDE.md` guardrails | Nx workspace, shell, domain contracts |
| 01 | Core domain models (`MediaItem`, `WorkflowState`, `UserRole`, `HomeSection`), pure RBAC and workflow rules, seeded repository | `CatalogueRepositoryService`, curated seed catalogue |
| 02 | Broadcast Slate dark/light tokens, accessible shared UI kit (badges, score ring, slide drawer, confirm dialog, toasts), app shell | `libs/shared/ui`, `ShellHeader` and sidebar |
| 03 | Content Catalogue: filterable table and poster grid, `MediaEditorDrawer`, CSV/JSON bulk import | `libs/feature/catalogue` |
| 04 | Editorial workflow and RBAC gate: `DRAFT → IN_REVIEW → PUBLISHED`, `< 60` readiness threshold, Admin override with mandatory note, persistent audit timeline | `libs/feature/workflow` |
| 05 | AI operations architecture: `AiOperationsPort` strategy, `AI_OPERATIONS_PORT` token, deterministic `MockAiOperationsProvider`, `AiConfigStore`, header mode badge and settings modal | Provider-agnostic AI layer |
| 06 | Live BYOK provider for Gemini and OpenAI, strict response type-guard validation, automatic fallback to Smart Mock on timeout or error | `ByokAiOperationsProvider` |
| 07 | AI metadata enrichment studio: field-by-field diff review in `MediaEditorDrawer` (Accept, Inline Edit, Reject, selective apply) | AI metadata panel |
| 08 | AI quality audit scanner: `quality-rubric.ts` 5-dimension scoring, `/ai-studio` audit table, `QualityReportDrawer` with Before → After fixes, unified `readinessScoreOf()` | `libs/feature/ai-studio` |
| 09 | Home Screen layout builder: CDK drag-drop plus keyboard reordering, `ResizeObserver` scaled previews for Smart TV, Desktop and Mobile, publish-warning acknowledgment, inline SVG seed artwork | `libs/feature/home-builder` |
| 10 | Cross-feature navigation and executive dashboard: row deep-links to `/ai-studio?item=<id>&drawer=quality\|enhance`, `addTitleToRail` with RBAC and status guards, KPI strip at `''`, `Ctrl+K` / `Cmd+K` command palette | `libs/feature/dashboard`, command palette |
| 11 | Final `README.md` runbook and architecture docs, this log, full workspace verification | Documentation and verification |

## Incomplete or suboptimal AI output caught in review

Each item was found by the human reviewer and not by the AI's own checks, then fixed and pinned with a unit test so it cannot regress.

### 1. Readiness score diverged across seeds, repo, form and import
- **Problem:** Readiness was hardcoded in some places and computed in others. An Admin override transition made the seeded `DRAFT` item *Tales of Tomorrow* jump from a hardcoded `45` to its true computed `75`.
- **Fix:** Unified on `readinessScoreOf()` in `libs/shared/domain`. `CatalogueRepositoryService.update()` now always recomputes the score, and seeds, the editor form and bulk import use the same function.
- **Validation:** Domain specs cover `readinessScoreOf()` boundaries. Repository specs assert that `update()` recomputes the score and that the seed values match the computed values.

### 2. Home Builder preview artwork returned 404s
- **Problem:** Found by browser inspection of `/home-builder`. Seed items pointed at non-existent static `/assets/...jpg` paths, so previews showed broken images.
- **Fix:** Replaced the paths with deterministic inline SVG `data:image/svg+xml` URIs (`artDataUri`). `UiHomePreviewComponent` gained an `(error)` fallback tile, and the `localStorage` keys were bumped `v1 → v2` so stale persisted data is discarded.
- **Validation:** Specs cover that seed art is a data URI, that the fallback tile renders on image error, and that the old key version is ignored. (Commit `682a28e`.)

### 3. BYOK timeout, model congestion and empty-key reveal toggle
- **Problem:** Live Gemini testing hit `503` responses and the 30s timeout, and the "reveal key" eye was active on an empty input.
- **Fix:** Raised the timeout and updated the default Gemini model. Fallback to Smart Mock was hardened, with inline source indicators so the user can see which provider answered. The reveal toggle is disabled when the field is empty. (Commits `0e68cd1`, `f21715c`.)
- **Validation:** Provider specs simulate timeout and error responses and assert the fallback and the reported source. `AiConfigStore` specs assert that the key lives in `sessionStorage` only. A UI spec asserts the toggle is disabled for an empty value.

### 4. Header search was a non-interactive placeholder
- **Problem:** The shell header showed a search box that did nothing.
- **Fix:** Added `UiCommandPaletteModalComponent` (`Ctrl+K` / `Cmd+K`) backed by pure domain ranking in `command-search.ts`. The catalogue opens the editor from `?item=<id>` and clears the param when the drawer closes. (Commits `8cde4e1`, `6ed90ae`, `8384b94`, `fb5459b`.)
- **Validation:** Domain specs cover ranking, empty queries and no-match cases. UI specs cover keyboard open/close and selection. Catalogue specs cover param open and cleanup.

### 5. Accessibility and service-layer error clarity
- **Problem:** Code review and lint surfaced four issues:
  - RBAC errors had no reason, so the UI could not explain a denial.
  - Workflow action buttons shared class names, so selectors collided.
  - Clicking a row action also triggered the row's edit action.
  - Some click handlers were on non-focusable elements.
- **Fix:** Permission errors now carry an explicit denial reason (`320121f`). Workflow bar buttons use distinct class names (`50ebeca`). Row-action clicks no longer propagate to the row (`0cdc955`). Handlers were moved to focusable controls.
- **Validation:** Service specs assert the denial reason for each denied transition. Component specs assert that the distinct selectors resolve to the right button, that a row-action click does not open the editor, and that the controls are keyboard-focusable.

## Takeaways

- The plan-first gate caught scope and design problems cheaply, but the AI's *runtime* gaps (404s, congestion, divergent data) surfaced only by running the app. Browser inspection and live-provider testing remain necessary.
- When the AI duplicated a rule (readiness, permissions), the fix was always to move it into `libs/shared/domain` and have everything else consume it.
- Every correction ships with a regression test in the same commit series, so the log is backed by the test suite.
