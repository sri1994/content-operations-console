# CLAUDE.md — Content Operations Console (Angular OTT Admin)

## 1. Architecture
- Nx monorepo. Apps in `apps/`, libraries in `libs/`. Respect Nx module boundaries (`@nx/enforce-module-boundaries`).
- Angular standalone components only. No NgModules.
- State uses Signals (`signal`, `computed`, `effect`). Use RxJS only for async streams, and convert to signals at the boundary (`toSignal`).
- Every component sets `changeDetection: ChangeDetectionStrategy.OnPush`.
- Use `inject()`, the new control flow (`@if`, `@for`) and `input()`/`output()` signal APIs.
- TypeScript runs with `strict: true`. `any` is banned, and `unknown` plus narrowing is required instead. No non-null `!` assertions unless justified in a comment.

## 2. SOLID & Library Layout
- `libs/shared/domain`: domain interfaces, types and enums only. No Angular or framework imports.
- `libs/shared/ui`: pure, presentational components. They take inputs and emit outputs, and they never inject data services.
- `libs/shared/data-access`: services, state and the `AiOperationsPort` contract (in `libs/shared/domain`) and its `AI_OPERATIONS_PORT` injection token.
  - Features depend only on `AI_OPERATIONS_PORT` / `AiOperationsPort`.
  - Real LLM API adapters and deterministic local-heuristic adapters are both implementations of it, bound via DI providers.
  - Swapping a provider must never require changes in feature code.
- `libs/feature/*`: smart/container components that compose `ui` and `data-access`.
- Dependencies point inward (feature → data-access/ui → domain). Never the reverse.
- Do not create wrapper abstractions or extra layers just to split files. Add an abstraction only when it has a real second implementation or a clear boundary.

## 3. UX Theme — "Broadcast Slate"
- Modern OTT broadcast admin look, with dark and light themes driven by CSS custom properties (design tokens). No hard-coded colors in components.
- High-contrast slate surfaces, cyan primary accent, and WCAG AA contrast minimum.
- Semantic workflow badges, each mapped to a token and available as one shared `ui` badge component.
- Dense, scannable data layouts, with visible focus states and keyboard accessibility.

## 4. Workflow States & Roles
- Content states are exactly `DRAFT` → `IN_REVIEW` → `PUBLISHED`. Do not add states without approval.
- User roles are exactly `EDITOR`, `SENIOR_EDITOR` and `ADMIN`.
- Define the transitions and the role permissions for each (who may submit, review/approve, publish, or revert) once in `libs/shared/domain`. UI and services consume that definition and never re-implement it.
- Enforce permissions in the service layer. Hiding UI controls is not enough.

## 5. Security & BYOK
- Never hardcode or commit secrets or API keys. Keep them out of source, tests, fixtures and docs, and use environment config that is git-ignored.
- If browser BYOK keys are used, store them in `sessionStorage` only. Never use `localStorage`, cookies, logs or URLs.
- Never log or echo key values.

## 6. Token Efficiency & Approval Guardrail
- For every task, first output ONLY a brief bulleted plan: files to create/edit and key interfaces/signatures. Then ask **"Approve to proceed?"**.
- Write no code until the user approves.
- Never dump full unchanged files. Show only diffs or the changed parts.
- Keep responses concise. Do not restate the plan or the code after implementing.

## 7. Testing
- Jest only. Every service and component has a co-located `*.spec.ts`.
- Cover happy paths and edge cases: empty/null data, errors, boundary values, permission denials and signal/computed updates.
- Mock `AiOperationsPort` with a test double (or use `MockAiOperationsProvider`). Tests never call real LLM APIs.
- A task isn't done until its tests pass and lint is clean.

## 8. Naming & Commits
- Filenames use kebab-case (e.g. `content-list.component.ts`).
- Components, interfaces and enums use PascalCase.
- Component files follow Angular 22's default naming with no `.component` suffix: `name.ts`, `name.html`, `name.scss`, `name.spec.ts`.
- Specs are co-located as `*.spec.ts`.
- Use conventional commits: `feat:`, `fix:`, `test:`, `chore:`. Keep each commit small and focused.
