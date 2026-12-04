#!/usr/bin/env node
import { readdir } from "node:fs/promises";
import { resolve } from "node:path";
import { publint } from "publint";
import { formatMessage } from "publint/utils";

const packagesDir = resolve(process.cwd(), "packages");
const dirs = await readdir(packagesDir, { withFileTypes: true });

let hasErrors = false;
for (const entry of dirs) {
  if (!entry.isDirectory()) continue;
  const pkgDir = resolve(packagesDir, entry.name);
  const { messages, pkg } = await publint({ pkgDir, strict: false });
  const errors = messages.filter((m) => m.type === "error");
  const warnings = messages.filter((m) => m.type === "warning");
  if (errors.length > 0) {
    hasErrors = true;
    console.error(`✗ publint errors in ${pkg.name}:`);
    for (const msg of errors) {
      console.error("  -", formatMessage(msg, pkg));
    }
  } else {
    console.log(
      `✓ publint OK: ${pkg.name}${warnings.length ? ` (${warnings.length} warnings)` : ""}`,
    );
    for (const msg of warnings) {
      console.warn("  !", formatMessage(msg, pkg));
    }
  }
}

if (hasErrors) {
  process.exit(1);
}
