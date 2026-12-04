#!/usr/bin/env node
import { execSync } from "node:child_process";

const REGISTRY = "https://registry.npmjs.org/";
const dryRun = process.argv.includes("--dry-run");
const skipVerify = process.argv.includes("--skip-verify");

function run(cmd, opts = {}) {
  console.log(`\n$ ${cmd}`);
  execSync(cmd, { stdio: "inherit", ...opts });
}

if (!skipVerify) {
  run("pnpm lint");
  run("pnpm verify");
}

if (!dryRun) {
  try {
    const whoami = execSync(`npm whoami --registry=${REGISTRY}`, { encoding: "utf8" }).trim();
    console.log(`\n✓ Authenticated to ${REGISTRY} as: ${whoami}`);
  } catch {
    console.error(`\n✗ Not authenticated to ${REGISTRY}.`);
    console.error("  Run: npm login --registry=https://registry.npmjs.org/");
    console.error("  Then ensure the '@masadora' npm organization exists under your account.");
    process.exit(1);
  }
}

const publishArgs = [
  "pnpm",
  "-r",
  "--filter",
  "!masadora-playground",
  "publish",
  "--access",
  "public",
  `--registry=${REGISTRY}`,
  "--no-git-checks",
];

if (dryRun) {
  publishArgs.push("--dry-run");
}

run(publishArgs.join(" "));
console.log(
  dryRun
    ? "\n✓ Dry-run succeeded for all 7 publishable Masadora packages."
    : "\n✓ Published all 7 Masadora packages to https://registry.npmjs.org/!",
);
