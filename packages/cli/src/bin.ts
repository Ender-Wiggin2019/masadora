import { readFile } from "node:fs/promises";
import { homedir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { type MasadoraConfig, simulatePackOdds } from "@masadora/core";
import { copyDirectory, exportArtDerivatives, verifyArtDirectory } from "./art-tools.js";

const __dirname = dirname(fileURLToPath(import.meta.url));
const repoOrPkgRoot = resolve(__dirname, "..");

function printHelp(): void {
  console.log(`
Masadora CLI — AI-Native Collectible Card-Pack & Alt-Art Infrastructure

Usage:
  masadora init [dir] [--template standalone-browser|standalone-fullstack|embedded-nextjs]
  masadora art export <sourceDir> --out <outDir> [--thumb 480] [--display 896] [--force]
  masadora art verify <dir> [--min-width 200] [--alpha pack.webp]
  masadora odds sim <config.json> [--pack <packId>] [--trials 10000]
  masadora skills install [--target project|codex|claude|agents]
`);
}

function flagValue(args: string[], flag: string): string | undefined {
  const idx = args.indexOf(flag);
  return idx >= 0 ? args[idx + 1] : undefined;
}

async function resolveAssetFolder(kind: "skills" | "templates"): Promise<string> {
  // Check packaged path first, then monorepo root fallback
  const candidates = [join(repoOrPkgRoot, kind), resolve(repoOrPkgRoot, "..", "..", kind)];
  for (const candidate of candidates) {
    try {
      const { stat } = await import("node:fs/promises");
      if ((await stat(candidate)).isDirectory()) return candidate;
    } catch {
      /* continue */
    }
  }
  throw new Error(`Could not locate Masadora ${kind} directory.`);
}

async function main(): Promise<void> {
  const args = process.argv.slice(2);
  const [cmd, sub] = args;

  if (!cmd || cmd === "-h" || cmd === "--help") {
    printHelp();
    return;
  }

  if (cmd === "init") {
    const template = flagValue(args, "--template") ?? "standalone-browser";
    const targetDir = resolve(
      args[1] && !args[1].startsWith("--") ? args[1] : `masadora-${template}`,
    );
    const templatesRoot = await resolveAssetFolder("templates");
    const src = join(templatesRoot, template);
    await copyDirectory(src, targetDir);
    console.log(`✓ Scaffolded "${template}" template into ${targetDir}`);
    console.log("  Next steps: cd into directory, run pnpm install && pnpm dev");
    return;
  }

  if (cmd === "skills" && sub === "install") {
    const target = flagValue(args, "--target") ?? "project";
    const destMap: Record<string, string> = {
      project: resolve(process.cwd(), ".agents", "skills"),
      agents: join(homedir(), ".agents", "skills"),
      codex: join(homedir(), ".codex", "skills"),
      claude: join(homedir(), ".claude", "skills"),
    };
    const dest = destMap[target] ?? resolve(target);
    const skillsRoot = await resolveAssetFolder("skills");
    await copyDirectory(skillsRoot, dest);
    console.log(
      `✓ Installed Masadora Agent Skills (masadora-architect, masadora-art-studio) to ${dest}`,
    );
    return;
  }

  if (cmd === "art" && sub === "export") {
    const sourceDir = args[2];
    const outDir = flagValue(args, "--out");
    if (!sourceDir || !outDir) {
      throw new Error("Usage: masadora art export <sourceDir> --out <outDir>");
    }
    const result = await exportArtDerivatives({
      sourceDir,
      outDir,
      thumbWidth: Number(flagValue(args, "--thumb") ?? 480),
      displayWidth: Number(flagValue(args, "--display") ?? 896),
      force: args.includes("--force"),
    });
    console.log(JSON.stringify(result, null, 2));
    return;
  }

  if (cmd === "art" && sub === "verify") {
    const dir = args[2];
    if (!dir) throw new Error("Usage: masadora art verify <dir>");
    const alphaFile = flagValue(args, "--alpha");
    const report = await verifyArtDirectory(dir, {
      minWidth: Number(flagValue(args, "--min-width") ?? 200),
      requireAlphaFiles: alphaFile ? alphaFile.split(",") : [],
    });
    console.log(JSON.stringify(report, null, 2));
    if (!report.ok) process.exitCode = 1;
    return;
  }

  if (cmd === "odds" && sub === "sim") {
    const configPath = args[2];
    if (!configPath)
      throw new Error("Usage: masadora odds sim <config.json> [--pack id] [--trials 10000]");
    const raw = JSON.parse(await readFile(resolve(configPath), "utf8")) as MasadoraConfig;
    const packId = flagValue(args, "--pack") ?? raw.packs[0]?.id;
    const trials = Number(flagValue(args, "--trials") ?? 10_000);
    const pack = raw.packs.find((p) => p.id === packId);
    if (!pack) throw new Error(`Pack "${packId}" not found in config.`);
    const report = simulatePackOdds(raw.catalog, pack, trials);
    console.log(JSON.stringify({ packId: pack.id, ...report }, null, 2));
    return;
  }

  printHelp();
  process.exitCode = 1;
}

main().catch((err) => {
  console.error("masadora error:", err instanceof Error ? err.message : err);
  process.exit(1);
});
