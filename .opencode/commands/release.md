---
description: Start a git-flow release branch
---

Use the `git-flow` skill.

Start a release branch for version: $ARGUMENTS

Requirements:
- Read `docs/WORKFLOW.md`.
- Check `git status --short --branch` first.
- If version is missing, ask for a SemVer version.
- Run `node .opencode/skills/git-flow/scripts/start-release.mjs <version>`.
- Do not merge, tag, or back-merge unless the user explicitly confirms each step.
