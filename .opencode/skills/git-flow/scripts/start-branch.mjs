#!/usr/bin/env node
import {
  confirm,
  currentBranch,
  ensureBranchExists,
  ensureBranchMissing,
  ensureCleanWorktree,
  ensureGitRepo,
  maybePull,
  normalizeSlug,
  printPlan,
  runGit,
  validateFeatureType,
  validateSlug,
} from "./common.mjs";

const [typeArg, ...slugParts] = process.argv.slice(2);
if (!typeArg || slugParts.length === 0) {
  console.error("Usage: node .opencode/skills/git-flow/scripts/start-branch.mjs <type> <slug>");
  process.exit(1);
}

try {
  ensureGitRepo();
  const type = validateFeatureType(typeArg);
  const slug = validateSlug(normalizeSlug(slugParts.join("-")));
  const branch = `${type}/${slug}`;
  const base = "develop";

  ensureBranchExists(base);
  ensureBranchMissing(branch);
  ensureCleanWorktree();

  const current = currentBranch();
  printPlan([
    `current branch: ${current}`,
    `base branch: ${base}`,
    `new branch: ${branch}`,
    "action: switch to develop, fast-forward from origin if present, create branch",
  ]);

  const ok = await confirm(`Create branch '${branch}' from '${base}'?`);
  if (!ok) {
    console.log("Aborted.");
    process.exit(0);
  }

  runGit(["switch", base]);
  maybePull(base);
  runGit(["switch", "-c", branch]);
  console.log(`Branch '${branch}' created.`);
} catch (error) {
  console.error(error.message);
  process.exit(1);
}
