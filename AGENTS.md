# AGENTS.md

Read these files in `context/` before every session, in this order:

1. `project-overview.md` — what is being built and for whom
2. `architecture.md` — stack, repo layout, data flows, auth, invariants
3. `code-standards.md` — mandatory implementation rules and approved dependencies
4. `db-schema.md` — model boundaries and scoping rules
5. `ui-tokens.md`, `ui-rules.md`, `ui-registry.md` — UI system and reusable patterns
6. `library-docs.md` — verified notes on installed libraries
7. `build-plan.md` — the next feature to build
8. `progress-tracker.md` — what is done and what is verified

Rules:
- Build one feature at a time, backend module + RTK Query slice + UI together, and verify it before moving on.
- Never loosen a permission or scope check to make a feature easier.
- Do not install a dependency that is not listed in `code-standards.md`; update the list first.
- After finishing a feature, update `build-plan.md`, `progress-tracker.md`, and `ui-registry.md` (if a new pattern was added).

UI rule: use shadcn/ui only. Install missing components with the shadcn CLI; never modify `components/ui/*` or the theme unless the developer explicitly asks.
