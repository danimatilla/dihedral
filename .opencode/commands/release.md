---
description: Start a git-flow release branch
---

Use the `git-flow` skill.

Start a release branch for version: $ARGUMENTS

Requirements:
- Read `docs/WORKFLOW.md`.
- Check `git status --short --branch` first.
- If version is missing, ask for a SemVer version.
- Show the exact command before running it and get explicit user confirmation before any git/remote operation with side effects.
- Run `node .opencode/skills/git-flow/scripts/start-release.mjs <version>`.
- Never commit, push, merge, tag, or delete branches without explicit user confirmation.
- Do not merge, tag, or back-merge unless the user explicitly confirms each step.
