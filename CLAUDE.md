# CLAUDE.md

Vista Client Platform: a CRM, client lifecycle and billing-reminder platform for a finance, tax and accounting firm.
NestJS + Prisma + PostgreSQL in `server/`. Next.js App Router + RTK Query + shadcn/ui in `client/`.
**Account** = any outside company (prospect or client), never a user login. **Client** = an onboarded Account, shown under `/clients`; there is no Client table.
There are only two app folders: `server/` (backend) and `client/` (frontend). Never create `apps/`, `apps/api` or `apps/web`.

@AGENTS.md

## How work is split between agents

The main session is the **orchestrator**. It does not write feature code itself. It delegates to the subagents in `.claude/agents/`:

| Agent                | Writes to                                           | Job                                                        |
| -------------------- | --------------------------------------------------- | ---------------------------------------------------------- |
| `feature-planner`    | `context/plans/` only                               | Turns one build-plan feature into a contract               |
| `db-schema`          | `server/prisma/`                                    | Prisma models, migrations, seed                            |
| `backend-api`        | `server/src/`                                       | NestJS module, controller, service, DTOs, events           |
| `frontend-ui`        | `client/`                                           | RTK Query slice, pages, composed shadcn components         |
| `test-writer`        | `server/test/`, `server/src/**/*.spec.ts`, `client/**/*.test.tsx` | Guard, scope, flow and invariant tests       |
| `invariant-reviewer` | nothing (read-only)                                 | Checks the diff against the invariants, reports violations |
| `docs-keeper`        | `context/build-plan.md`, `progress-tracker.md`, `ui-registry.md` | Records what was built and verified    |

Run `/build-feature <NN>` to build one build-plan feature end to end. Run `/review-feature` to review the current diff on its own.

Rules for the orchestrator:

- One feature at a time. Never start feature N+1 until the developer has seen feature N.
- The plan file in `context/plans/` is the contract. Backend and frontend agents both build against it, which is what lets them run in parallel.
- If an agent reports a conflict between context docs, stop and ask the developer. Do not pick a side silently.
- A feature is `[x]` only after typecheck, lint, tests and the reviewer all pass. Otherwise it stays `[~]` with the gap written down.

## Known conflicts in the context docs (resolved here)

These are inconsistencies in `context/`. Until the docs are fixed, follow this table:

| Docs say                                             | Use                                                         |
| ---------------------------------------------------- | ----------------------------------------------------------- |
| NestJS module list in code-standards omits catalog, quotations, billing, etc. | The repo tree in `architecture.md` is complete |

## Commands

```bash
# server
cd server && npm run build && npm run lint && npm test
cd server && npx prisma migrate dev --name <descriptive_name>
cd server && npx prisma db seed

# client
cd client && npm run build && npm run lint
cd client && npx tsc --noEmit
```

Replace these with the real scripts once `package.json` files exist.
