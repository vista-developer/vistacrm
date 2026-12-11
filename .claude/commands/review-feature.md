---
description: Review the current uncommitted changes against the project invariants (read-only)
argument-hint: [optional plan file, e.g. context/plans/02-auth.md]
---

Run the `invariant-reviewer` agent on the current `git diff` and untracked files. Plan file, if given: $ARGUMENTS. If none was given, use the newest file in `context/plans/`.

Show the developer the findings, most severe first. Do not fix anything unless the developer asks.
