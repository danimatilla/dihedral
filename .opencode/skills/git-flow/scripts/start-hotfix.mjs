#!/usr/bin/env node
import {
  confirm,
  currentBranch,
  ensureBranchExists,
  ensureBranchMissing,
  ensureCleanWorktree,
  ensureGitRepo,
  ensureTagMissing,
  maybePull,
  printPlan,
  runGit,
  validateVersion,
} from "./common.mjs";

const [versionArg] = process.argv.slice(2);
if (!versionArg) {
  console.error("Usage: node .opencode/skills/git-flow/scripts/start-hotfix.mjs <version>");
  process.exit(1);
}

try {
  ensureGitRepo();
  const version = validateVersion(versionArg);
  const tag = ensureTagMissing(version);
  const base = "main";
  const branch = `hotfix/${version}`;

  ensureBranchExists(base);
  ensureBranchMissing(branch);
  ensureCleanWorktree();

  const current = currentBranch();
  printPlan([
    `current branch: ${current}`,
    `base branch: ${base}`,
    `new branch: ${branch}`,
    `target tag: ${tag} (must not exist)`,
    "action: switch to main, fast-forward from origin if present, create hotfix branch",
  ]);

  const ok = await confirm(`Create hotfix branch '${branch}'?`);
  if (!ok) {
    console.log("Aborted.");
    process.exit(0);
  }

  runGit(["switch", base]);
  maybePull(base);
  runGit(["switch", "-c", branch]);
  console.log(`Hotfix branch '${branch}' created.`);
} catch (error) {
  console.error(error.message);
  process.exit(1);
}
