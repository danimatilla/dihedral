---
name: git-flow
description: Use for git branch, commit, PR, release, hotfix, or merge workflow tasks in this repo. Enforces Dihedral's git-flow rules from docs/WORKFLOW.md.
metadata:
  opencode/autoinvoke: "true"
---

# Git Flow

## Source of truth

- Read `docs/WORKFLOW.md` before acting.
- If a request conflicts with `docs/WORKFLOW.md`, follow the doc and explain the conflict.

## Workflow

1. Check state: `git status --short --branch`, current branch, and whether `origin` exists.
2. Identify the task type: feature, release, hotfix, PR, back-merge, or tag.
3. Use a script for deterministic branch/version operations.
4. Before any git/remote operation with side effects, show the exact command and wait for explicit user confirmation.
5. Never commit, push, create PRs, merge, tag, or delete branches without explicit user confirmation.
6. Report the exact commands run and the next safe step.

## Branch rules

- `main`: releases only.
- `develop`: default integration branch.
- `feature/<slug>` from `develop` -> PR to `develop` (squash).
- `release/<version>` from `develop` -> PR to `main` (merge commit) + back-merge to `develop`.
- `hotfix/<version>` from `main` -> PR to `main` (merge commit) + back-merge to `develop`.
- Allowed feature types: `feat`, `fix`, `docs`, `refactor`, `test`, `chore`, `perf`, `build`, `ci`.

## Guardrails

- Never commit, push, merge, tag, or delete branches without explicit user confirmation.
- Never commit directly to `main` or `develop`.
- Never force push.
- Never rebase `main`, `develop`, or `release/*`.
- Require a clean working tree before creating/switching workflow branches.
- Require CI green before merge when CI exists; if CI is not configured yet, say so explicitly.
- Use Conventional Commits in English.
- For releases/hotfixes, require SemVer and a non-existing tag.

## Scripts

- `node .opencode/skills/git-flow/scripts/start-branch.mjs <type> <slug>`: create `type/slug` from `develop`.
- `node .opencode/skills/git-flow/scripts/start-release.mjs <version>`: create `release/<version>` from `develop`.
- `node .opencode/skills/git-flow/scripts/start-hotfix.mjs <version>`: create `hotfix/<version>` from `main`.
- `node .opencode/skills/git-flow/scripts/validate-version.mjs <version>`: validate SemVer and tag availability.

Scripts print planned git commands and only mutate after explicit confirmation.
