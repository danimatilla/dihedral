---
description: Start a git-flow feature branch
---

Use the `git-flow` skill.

Start a feature branch for: $ARGUMENTS

Requirements:
- Read `docs/WORKFLOW.md`.
- Check `git status --short --branch` first.
- If arguments are missing, ask for `<type> <slug>`.
- Run `node .opencode/skills/git-flow/scripts/start-branch.mjs <type> <slug>`.
- Never commit directly to `main` or `develop`.
