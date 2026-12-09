# Content Operations Console

An independent web admin for an OTT editorial team. It manages the content catalogue, enforces an editorial workflow with role-based access, and configures the OTT home screen. AI is built into the workflow: metadata enrichment and quality audits.

Built with Angular 22 (standalone, Signals, OnPush) in an Nx monorepo.

## Setup & local execution

Prerequisites: a current Node LTS and npm.

```bash
npm install
npx nx serve ops-console      # dev server, http://localhost:4200
npx nx test ops-console       # unit tests for one project
```

```bash
npx nx run-many -t test       # all Jest suites
npx nx test domain            # any project: `npx nx show projects`
npx nx run-many -t lint       # ESLint incl. module-boundary rules
npx nx build ops-console      # production build
```

**No secrets are needed to run the app.** The default AI mode is the deterministic Smart Mock. To use a live model, paste your own key in the UI (see [BYOK](#2-smart-mock-vs-byok)). Nothing goes in `.env` or source.

## Architecture overview

### Nx monorepo and boundaries

```
apps/ops-console            shell, routing, DI wiring (composition root)
libs/feature/*              smart/container pages: catalogue, workflow,
                            ai-studio, home-builder, dashboard
libs/shared/ui              pure presentational components (inputs/outputs only)
libs/shared/data-access     services, stores, AI providers
libs/shared/domain          interfaces, enums, pure rules (no Angular imports)
```

Dependencies point inward only: `feature → data-access / ui → domain`. `@nx/enforce-module-boundaries` fails lint on a violation. `ui` never injects data services. `domain` has no framework imports, so its rules are plain functions and easy to unit test.

### Signals state flow

Repositories and stores hold state in `signal`s. Views derive from `computed`s, and every component is `OnPush`. RxJS appears only at async edges and is converted at the boundary with `toSignal`. Persistence (catalogue, home layout, audit log) goes through the stores. Only the BYOK config lives in `sessionStorage`.

### Strategy-pattern AI provider

Features depend only on the `AiOperationsPort` contract (in `domain`) and its `AI_OPERATIONS_PORT` token.

| Implementation | Role |
| --- | --- |
| `MockAiOperationsProvider` | "Smart Mock": deterministic, local heuristics. Works offline, and tests use it too. |
| `ByokAiOperationsProvider` | Calls Gemini or OpenAI with the user's key. Validates replies with strict type guards and **falls back to Smart Mock** on timeout, error or malformed output. |

The provider is chosen by a DI provider reading `AiConfigStore`. Swapping it needs no change to feature code. Results carry a `source` so the UI shows whether a suggestion came from the live model or the mock.

### Workflow, RBAC and SOLID

- States are exactly `DRAFT → IN_REVIEW → PUBLISHED`. Roles are `EDITOR`, `SENIOR_EDITOR` and `ADMIN`.
- The transition matrix and permissions live **once** in `libs/shared/domain` (`workflow-permissions.ts`). UI and services consume it, and **permissions are enforced in the service layer**, so hiding a button is never the only guard. Denials carry an explicit reason.
- Publishing is gated by a readiness score (`< 60` blocks). An Admin may override, but only with a mandatory note, and every transition is written to the audit timeline.

| Principle | Where |
| --- | --- |
| Single responsibility | `domain` rules vs `data-access` state vs `ui` rendering |
| Open/closed | New AI backends implement the port, and features stay untouched |
| Liskov | Mock and BYOK providers are interchangeable behind `AiOperationsPort` |
| Interface segregation | Small, focused contracts (port, permission functions) |
| Dependency inversion | Features inject `AI_OPERATIONS_PORT`, never a concrete provider |

### UX rationale ("Broadcast Slate")

Dark and light themes come from CSS custom properties (design tokens), with no hard-coded colours in components. The surfaces are high-contrast slate with a cyan accent, targeting WCAG AA. Workflow states map to semantic badge tokens through one shared badge component. Layouts are dense and scannable, with visible focus rings and full keyboard access. `Ctrl+K` / `Cmd+K` opens a global command palette.

## Demo walkthrough

Start with `npx nx serve ops-console`. The dashboard at `/` gives a KPI overview. The sidebar links to Catalogue, Workflow, AI Studio and Home Builder.

### 1. RBAC roles
1. In the header, use the **Active role** selector.
2. As **EDITOR**, open a `DRAFT` item in the Catalogue. You can edit it and submit it for review. You cannot publish.
3. As **SENIOR_EDITOR**, open the **Workflow** queue. You can approve `IN_REVIEW → PUBLISHED` or revert to `DRAFT`. Items below the readiness threshold are blocked.
4. As **ADMIN**, publish a low-readiness item with the override and a mandatory note. Then check the audit trail in the item drawer.

### 2. Smart Mock vs BYOK
1. The header AI badge shows the current mode (default: Smart Mock).
2. Open it to reach the settings modal. Choose provider (Gemini or OpenAI), model and paste your key. The reveal toggle stays disabled until the field has content.
3. The key is stored in `sessionStorage` only and is gone when the tab closes. It is never logged or put in a URL.
4. Run any AI action. The result shows its source. If the live call fails or times out, it falls back to Smart Mock and says so.

### 3. AI metadata diff review
1. Open a catalogue item and use the AI metadata panel in the editor drawer (or deep-link from `/ai-studio?item=<id>&drawer=enhance`).
2. Generate suggestions and review them field by field: **Accept**, **Edit inline** or **Reject**.
3. Apply only the accepted fields. Rejected ones are left untouched.

### 4. Quality Readiness fixes
1. Go to **AI Studio** for the audit table (five-dimension scoring).
2. Open a row's **Quality report** drawer, which lists issues and Before → After recommended fixes.
3. Apply the fixes. The readiness score updates and the item's publish gate follows it.

### 5. Home Screen preview
1. Open **Home Builder**. Reorder rails by drag-and-drop or by keyboard.
2. Check the Smart TV, Desktop and Mobile previews, which scale with the panel.
3. Add a title to a rail (RBAC and status guards apply). Saving a live layout needs `SENIOR_EDITOR` or above and shows a publish warning to acknowledge.

## Testing and conventions

- Jest only, with co-located `*.spec.ts`. Tests use `MockAiOperationsProvider` or a test double and never call a real LLM API.
- Filenames are kebab-case, and component files follow `name.ts / .html / .scss / .spec.ts`.
- Conventional commits (`feat:`, `fix:`, `test:`, `chore:`). See `CLAUDE.md` for the full engineering rules and `AI_LOG.md` for how AI was used.
