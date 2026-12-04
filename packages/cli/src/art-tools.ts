import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import { cp, mkdir, readFile, readdir, rename, stat } from "node:fs/promises";
import { basename, extname, join, resolve } from "node:path";
import { promisify } from "node:util";

const runExec = promisify(execFile);

export interface WebpInfo {
  readonly width: number;
  readonly height: number;
  readonly hasAlpha: boolean;
}

/**
 * Pure-JS RIFF/WebP header parser (supports VP8, VP8L, and VP8X with alpha bit).
 */
export function parseWebpHeader(data: Buffer): WebpInfo | null {
  if (data.length < 30) return null;
  if (data.toString("ascii", 0, 4) !== "RIFF" || data.toString("ascii", 8, 12) !== "WEBP") {
    return null;
  }
  const chunk = data.toString("ascii", 12, 16);
  if (chunk === "VP8 ") {
    return {
      width: data.readUInt16LE(26) & 0x3fff,
      height: data.readUInt16LE(28) & 0x3fff,
      hasAlpha: false,
    };
  }
  if (chunk === "VP8X") {
    const flags = data.readUInt8(20);
    return {
      width: data.readUIntLE(24, 3) + 1,
      height: data.readUIntLE(27, 3) + 1,
      hasAlpha: Boolean(flags & 0x10),
    };
  }
  if (chunk === "VP8L") {
    const bits = data.readUInt32LE(21);
    return {
      width: (bits & 0x3fff) + 1,
      height: ((bits >>> 14) & 0x3fff) + 1,
      hasAlpha: Boolean((bits >>> 28) & 1),
    };
  }
  return null;
}

export interface ExportArtOptions {
  sourceDir: string;
  outDir: string;
  thumbWidth?: number;
  displayWidth?: number;
  force?: boolean;
  concurrency?: number;
}

export async function exportArtDerivatives(options: ExportArtOptions): Promise<{
  exportedThumbs: number;
  exportedDisplays: number;
  totalProcessed: number;
}> {
  const thumbWidth = options.thumbWidth ?? 480;
  const displayWidth = options.displayWidth ?? 896;
  const force = options.force ?? false;
  const concurrency = Math.max(1, options.concurrency ?? 6);

  const srcDir = resolve(options.sourceDir);
  const outRoot = resolve(options.outDir);
  const thumbsDir = join(outRoot, "thumbs");
  const displayDir = join(outRoot, "display");

  await mkdir(thumbsDir, { recursive: true });
  await mkdir(displayDir, { recursive: true });

  const entries = (await readdir(srcDir)).filter((name) => {
    const ext = extname(name).toLowerCase();
    return ext === ".webp" || ext === ".png" || ext === ".jpg" || ext === ".jpeg";
  });

  const queue = [...entries];
  let exportedThumbs = 0;
  let exportedDisplays = 0;

  async function worker(): Promise<void> {
    while (queue.length > 0) {
      const name = queue.pop();
      if (!name) return;
      const src = join(srcDir, name);
      const outName = `${basename(name, extname(name))}.webp`;
      const thumbPath = join(thumbsDir, outName);
      const displayPath = join(displayDir, outName);
      const srcStat = await stat(src);

      const thumbStat = await stat(thumbPath).catch(() => null);
      if (force || !thumbStat || thumbStat.mtimeMs < srcStat.mtimeMs) {
        const tmp = `${thumbPath}.tmp`;
        await runExec("cwebp", [
          "-quiet",
          "-q",
          "86",
          "-m",
          "6",
          "-sharp_yuv",
          "-resize",
          String(thumbWidth),
          "0",
          src,
          "-o",
          tmp,
        ]);
        await rename(tmp, thumbPath);
        exportedThumbs += 1;
      }

      const displayStat = await stat(displayPath).catch(() => null);
      if (force || !displayStat || displayStat.mtimeMs < srcStat.mtimeMs) {
        const tmp = `${displayPath}.tmp`;
        await runExec("cwebp", [
          "-quiet",
          "-q",
          "88",
          "-m",
          "6",
          "-sharp_yuv",
          "-resize",
          String(displayWidth),
          "0",
          src,
          "-o",
          tmp,
        ]);
        await rename(tmp, displayPath);
        exportedDisplays += 1;
      }
    }
  }

  await Promise.all(Array.from({ length: concurrency }, () => worker()));
  return { exportedThumbs, exportedDisplays, totalProcessed: entries.length };
}

export interface VerifyArtReport {
  readonly ok: boolean;
  readonly filesChecked: number;
  readonly totalBytes: number;
  readonly duplicates: ReadonlyArray<{ readonly file: string; readonly duplicateOf: string }>;
  readonly problems: readonly string[];
}

export async function verifyArtDirectory(
  dir: string,
  options: { minWidth?: number; requireAlphaFiles?: readonly string[] } = {},
): Promise<VerifyArtReport> {
  const root = resolve(dir);
  const files = (await readdir(root)).filter((f) => f.endsWith(".webp"));
  const minWidth = options.minWidth ?? 200;
  const alphaSet = new Set(options.requireAlphaFiles ?? []);
  const problems: string[] = [];
  const duplicates: Array<{ file: string; duplicateOf: string }> = [];
  const hashes = new Map<string, string>();
  let totalBytes = 0;

  for (const file of files) {
    const full = join(root, file);
    const data = await readFile(full);
    totalBytes += data.byteLength;
    const header = parseWebpHeader(data);
    if (!header) {
      problems.push(`${file}: invalid WebP header`);
      continue;
    }
    if (header.width < minWidth) {
      problems.push(`${file}: width ${header.width}px < minWidth ${minWidth}px`);
    }
    if (alphaSet.has(file) && !header.hasAlpha) {
      problems.push(`${file}: expected transparent alpha channel`);
    }
    const digest = createHash("sha256").update(data).digest("hex");
    const prev = hashes.get(digest);
    if (prev) {
      duplicates.push({ file, duplicateOf: prev });
      problems.push(`${file}: exact duplicate of ${prev}`);
    } else {
      hashes.set(digest, file);
    }
  }

  return {
    ok: problems.length === 0,
    filesChecked: files.length,
    totalBytes,
    duplicates,
    problems,
  };
}

export async function copyDirectory(src: string, dest: string): Promise<void> {
  await mkdir(dest, { recursive: true });
  await cp(src, dest, { recursive: true, force: true });
}
