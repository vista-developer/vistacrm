---
description: Only plan a build-plan feature (no code) so you can check the contract before building
argument-hint: [feature number, e.g. 06]
---

Run the `feature-planner` agent for feature **$ARGUMENTS** from `context/build-plan.md`. When it finishes, give the developer the plan file path, a five-line summary of the contract, and the open questions. Do not start building.
