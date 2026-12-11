---
description: Build one build-plan feature end to end with the agent team (plan → schema → backend ∥ frontend → tests → review → docs)
argument-hint: [feature number, e.g. 02; blank = next unchecked]
---

Build feature **$ARGUMENTS** from `context/build-plan.md`. If no number was given, take the first feature that is not `[x]`. You are the orchestrator: delegate the work to subagents and do not write feature code yourself.

Use the task list to track each step below.

1. **Plan.** Run the `feature-planner` agent for this feature and wait for it. Read the plan file it wrote. If it lists open questions, or the feature hits a row marked "Ask the developer" in the Known conflicts table of `CLAUDE.md`, stop here and ask the developer. Do not continue on a guess.

2. **Schema.** If the plan's "Prisma changes" section is not "None", run `db-schema` and wait for it to finish. Backend work depends on the generated Prisma Client.

3. **Build in parallel.** Start `backend-api` and `frontend-ui` together, in the same message, each with the plan file path. Skip whichever one the plan says is not needed (e.g. feature 01 has no UI; feature 05 has no API). Wait for **both** to finish before going on.

4. **Verify the build yourself.** Run typecheck, lint and build in `server/` and `client/`. If something fails, send the failure back to the agent that owns that folder. Allow at most two fix rounds, then stop and report.

5. **Tests.** Run `test-writer` with the plan file path. If tests fail because of the app code, send the failures to `backend-api` or `frontend-ui`, then re-run the tests. Allow at most two rounds.

6. **Review.** Run `invariant-reviewer`. Send every `blocker` to the owning agent to fix, then run the reviewer again. `should-fix` items get fixed if they are small; otherwise they are listed for the developer.

7. **Record.** Run `docs-keeper` with: the feature number, plan path, files changed, exact validation results, reviewer findings, and new UI patterns. Mark `[x]` only if steps 4 to 6 all passed.

8. **Hand over.** Stop. Tell the developer in a few lines: what they can now open and test (URL or command, and the manual test from the build plan), what was verified, what was not, and any `should-fix` items left. Do not start the next feature.
