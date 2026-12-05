// Bundles the playground into ./dist and optionally serves it (`--serve`).
import { copyFile, mkdir } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import * as esbuild from "esbuild";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const serve = process.argv.includes("--serve");
const outdir = resolve(root, "dist");

await mkdir(outdir, { recursive: true });
await copyFile(resolve(root, "index.html"), resolve(outdir, "index.html"));

const options = {
  entryPoints: [resolve(root, "src/main.tsx")],
  bundle: true,
  format: "esm",
  outdir,
  sourcemap: true,
  target: "es2022",
  jsx: "automatic",
  loader: { ".css": "css" },
  define: { "process.env.NODE_ENV": serve ? '"development"' : '"production"' },
  minify: !serve,
  logLevel: "info",
};

if (serve) {
  const ctx = await esbuild.context(options);
  await ctx.watch();
  const port = Number(process.env.PORT ?? 5177);
  const { host } = await ctx.serve({ servedir: outdir, port });
  console.log(`Masadora playground → http://${host === "0.0.0.0" ? "localhost" : host}:${port}`);
} else {
  await esbuild.build(options);
}
