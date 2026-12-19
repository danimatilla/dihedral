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
  console.error("Usage: node .opencode/skills/git-flow/scripts/start-release.mjs <version>");
  process.exit(1);
}

try {
  ensureGitRepo();
  const version = validateVersion(versionArg);
  const tag = ensureTagMissing(version);
  const base = "develop";
  const branch = `release/${version}`;

  ensureBranchExists(base);
  ensureBranchMissing(branch);
  ensureCleanWorktree();

  const current = currentBranch();
  printPlan([
    `current branch: ${current}`,
    `base branch: ${base}`,
    `new branch: ${branch}`,
    `target tag: ${tag} (must not exist)`,
    "action: switch to develop, fast-forward from origin if present, create release branch",
  ]);

  const ok = await confirm(`Create release branch '${branch}'?`);
  if (!ok) {
    console.log("Aborted.");
    process.exit(0);
  }

  runGit(["switch", base]);
  maybePull(base);
  runGit(["switch", "-c", branch]);
  console.log(`Release branch '${branch}' created.`);
} catch (error) {
  console.error(error.message);
  process.exit(1);
}
