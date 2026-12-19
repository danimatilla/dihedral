---
description: Start a git-flow feature branch
---

Use the `git-flow` skill.

Start a feature branch for: $ARGUMENTS

Requirements:
- Read `docs/WORKFLOW.md`.
- Check `git status --short --branch` first.
- If arguments are missing, ask for `<type> <slug>`.
- Show the exact command before running it and get explicit user confirmation before any git/remote operation with side effects.
- Run `node .opencode/skills/git-flow/scripts/start-branch.mjs <type> <slug>`.
- Never commit, push, merge, tag, or delete branches without explicit user confirmation.
- Never commit directly to `main` or `develop`.
