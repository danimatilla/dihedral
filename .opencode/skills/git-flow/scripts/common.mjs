import { spawnSync } from "node:child_process";
import { createInterface } from "node:readline/promises";
import { stdin as input, stdout as output } from "node:process";

export const FEATURE_TYPES = new Set([
  "feat",
  "fix",
  "docs",
  "refactor",
  "test",
  "chore",
  "perf",
  "build",
  "ci",
]);

export function runGit(args, options = {}) {
  const result = spawnSync("git", args, {
    cwd: process.cwd(),
    encoding: "utf8",
    stdio: options.capture ? ["ignore", "pipe", "pipe"] : "inherit",
  });

  if (options.capture) {
    return {
      ok: result.status === 0,
      status: result.status ?? 1,
      stdout: (result.stdout ?? "").trim(),
      stderr: (result.stderr ?? "").trim(),
    };
  }

  if (result.status !== 0) {
    throw new Error(`git ${args.join(" ")} failed with exit code ${result.status ?? 1}`);
  }

  return { ok: true, status: 0, stdout: "", stderr: "" };
}

export function ensureGitRepo() {
  const inside = runGit(["rev-parse", "--is-inside-work-tree"], { capture: true });
  if (!inside.ok || inside.stdout !== "true") {
    throw new Error("Not inside a git repository.");
  }
}

export function currentBranch() {
  const branch = runGit(["branch", "--show-current"], { capture: true });
  if (!branch.ok || !branch.stdout) {
    throw new Error("Cannot determine current branch (detached HEAD?).");
  }
  return branch.stdout;
}

export function ensureCleanWorktree() {
  const status = runGit(["status", "--porcelain"], { capture: true });
  if (!status.ok) {
    throw new Error(status.stderr || "Could not read git status.");
  }
  if (status.stdout) {
    throw new Error("Working tree is not clean. Commit or stash changes first.");
  }
}

export function ensureBranchExists(branch) {
  const exists = runGit(["show-ref", "--verify", "--quiet", `refs/heads/${branch}`], { capture: true });
  if (!exists.ok) {
    throw new Error(`Required branch '${branch}' does not exist locally.`);
  }
}

export function ensureBranchMissing(branch) {
  const exists = runGit(["show-ref", "--verify", "--quiet", `refs/heads/${branch}`], { capture: true });
  if (exists.ok) {
    throw new Error(`Branch '${branch}' already exists locally.`);
  }
}

export function ensureTagMissing(version) {
  const tag = `v${version}`;
  const exists = runGit(["show-ref", "--verify", "--quiet", `refs/tags/${tag}`], { capture: true });
  if (exists.ok) {
    throw new Error(`Tag '${tag}' already exists.`);
  }
  return tag;
}

export function hasOrigin() {
  const remote = runGit(["remote", "get-url", "origin"], { capture: true });
  return remote.ok;
}

export function normalizeSlug(input) {
  return input
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "");
}

export function validateSlug(slug) {
  if (!slug || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug)) {
    throw new Error("Invalid slug. Use lowercase letters, numbers, and hyphens (example: point-tool).");
  }
  return slug;
}

export function validateFeatureType(type) {
  if (!FEATURE_TYPES.has(type)) {
    throw new Error(`Invalid type '${type}'. Allowed: ${[...FEATURE_TYPES].join(", ")}.`);
  }
  return type;
}

export function validateVersion(version) {
  if (!/^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-[0-9A-Za-z.-]+)?(?:\+[0-9A-Za-z.-]+)?$/.test(version)) {
    throw new Error("Invalid version. Use SemVer like 0.1.0 or 1.0.0-beta.1.");
  }
  return version;
}

export async function confirm(message) {
  if (!process.stdin.isTTY) {
    throw new Error("Confirmation required but no TTY is available. Re-run interactively.");
  }
  const rl = createInterface({ input, output });
  try {
    const answer = await rl.question(`${message} [y/N]: `);
    return answer.trim().toLowerCase() === "y";
  } finally {
    rl.close();
  }
}

export function printPlan(lines) {
  console.log("Plan:");
  for (const line of lines) {
    console.log(`- ${line}`);
  }
}

export function maybePull(baseBranch) {
  if (!hasOrigin()) {
    console.log(`No 'origin' remote found; skipping pull for ${baseBranch}.`);
    return;
  }
  runGit(["pull", "--ff-only", "origin", baseBranch]);
}
