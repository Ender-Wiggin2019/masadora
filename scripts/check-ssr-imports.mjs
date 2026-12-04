#!/usr/bin/env node
import { resolve } from "node:path";
/**
 * Verifies every publishable package can be imported safely in a pure Node.js
 * SSR environment (no window, document, indexedDB, or AudioContext).
 */
import { pathToFileURL } from "node:url";

const packages = [
  "packages/core/dist/index.js",
  "packages/engine/dist/index.js",
  "packages/react/dist/index.js",
  "packages/storage/dist/index.js",
  "packages/server/dist/index.js",
  "packages/server-adapters/dist/index.js",
];

let failed = false;
for (const rel of packages) {
  const full = resolve(process.cwd(), rel);
  try {
    const mod = await import(pathToFileURL(full).href);
    const exportCount = Object.keys(mod).length;
    if (exportCount === 0) {
      throw new Error("Module exported 0 symbols");
    }
    console.log(`✓ SSR import OK: ${rel} (${exportCount} exports)`);
  } catch (error) {
    failed = true;
    console.error(`✗ SSR import FAILED: ${rel}`, error);
  }
}

if (failed) {
  process.exit(1);
}
