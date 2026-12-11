# Claude Code agent team: setup in VS Code

## 1. Copy the files into your repo root

```
/                         ← your repo root (where AGENTS.md is)
├── CLAUDE.md             ← new
├── .claude/
│   ├── settings.json     ← new (permissions)
│   ├── agents/           ← 7 subagents
│   └── commands/         ← /build-feature, /plan-feature, /review-feature
└── context/
    └── plans/README.md   ← new folder for feature plans
```

The zip also includes your `AGENTS.md` and `context/*.md`, updated so every path uses `server/` and `client/`. Let them replace your copies. `CLAUDE.md` imports `AGENTS.md`.

The repo must be a git repo (`git init` if not): the reviewer and test agents read `git diff`.

## 2. VS Code

1. Install the **Claude Code** extension from the VS Code Marketplace and sign in.
2. Open the **repo root** folder (File → Open Folder). Agents and permissions load from `.claude/` relative to it.
3. Open the Claude Code panel and type `/agents`. You should see the seven project agents listed. If not, reload the window.

## 3. Daily use

| You type                         | What happens                                                         |
| -------------------------------- | -------------------------------------------------------------------- |
| `/plan-feature 01`               | Planner writes `context/plans/01-database-schema.md`. Check it.     |
| `/build-feature 01`              | Full pipeline for feature 01, then stops for you to test             |
| `/build-feature`                 | Same, for the next unchecked feature                                 |
| `/review-feature`                | Read-only review of the current diff                                 |
| `@agent-backend-api fix X`       | Talk to one agent directly                                           |

Pipeline per feature:

```
feature-planner ──▶ db-schema ──▶ ┬─ backend-api ─┐ ──▶ test-writer ──▶ invariant-reviewer ──▶ docs-keeper
                  (if schema)     └─ frontend-ui ─┘                      (fix loop ≤ 2)
                                     in parallel
```

Recommended rhythm: `/plan-feature NN` → read and edit the plan → `/build-feature NN` → test it yourself → commit → next.

## 4. Things to adjust

- **Models.** Planner and reviewer use `opus`, builders `sonnet`, docs-keeper `haiku`. Change the `model:` line in any agent file (`opus`, `sonnet`, `haiku`, `inherit`).
- **Commands.** `CLAUDE.md` assumes npm scripts `build`, `lint`, `test`. Update the Commands block once your `package.json` files exist. If you use pnpm, change `settings.json` too.
- **Protected UI primitives.** `settings.json` denies editing `client/components/ui/**`. The shadcn CLI still works because it runs through Bash. Remove that line if you ever want Claude to edit a primitive.
- **Open decisions** in `context/progress-tracker.md` (currency, VAT rules, storage, etc.) are still undecided. The planner will stop and ask when a feature depends on one.
