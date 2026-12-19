#!/usr/bin/env node
import { ensureGitRepo, ensureTagMissing, validateVersion } from "./common.mjs";

const [versionArg] = process.argv.slice(2);
if (!versionArg) {
  console.error("Usage: node .opencode/skills/git-flow/scripts/validate-version.mjs <version>");
  process.exit(1);
}

try {
  ensureGitRepo();
  const version = validateVersion(versionArg);
  const tag = ensureTagMissing(version);
  console.log(`Version '${version}' is valid. Tag '${tag}' is available.`);
} catch (error) {
  console.error(error.message);
  process.exit(1);
}
