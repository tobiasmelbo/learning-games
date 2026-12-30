import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { defineConfig, type Plugin } from "vitest/config";
import preact from "@preact/preset-vite";

const hashOf = (parts: (string | Uint8Array)[]) => {
  const h = crypto.createHash("sha256");
  for (const p of parts) h.update(p);
  return h.digest("hex").slice(0, 12);
};
const filesIn = (dir: string): string[] =>
  fs.existsSync(dir)
    ? fs
        .readdirSync(dir, { withFileTypes: true })
        .flatMap((e) => (e.isDirectory() ? filesIn(path.join(dir, e.name)) : [path.join(dir, e.name)]))
        .sort()
    : [];
/** A hash of every file under public/<dir>: their names and bytes. */
const publicHash = (dir: string) =>
  hashOf(filesIn(path.resolve("public", dir)).flatMap((f) => [f.replace(/\\/g, "/"), fs.readFileSync(f)]));

/**
 * The service worker (src/sw/worker.js, DESIGN.md §10.7), built with this
 * build's lists: the app's files to store on install, and hashes naming the
 * stores of models and item pictures.
 */
function serviceWorker(): Plugin {
  return {
    name: "learning-games-service-worker",
    apply: "build",
    enforce: "post",
    generateBundle(_, bundle) {
      const shell = Object.keys(bundle)
        .filter((f) => !f.endsWith(".map"))
        .concat(["favicon.svg"])
        .sort();
      const app = hashOf(
        shell.map((f) => {
          const out = bundle[f];
          return f + (out ? (out.type === "chunk" ? out.code : String(out.source)) : "");
        }),
      );
      const build = { app, models: publicHash("models"), thumbs: publicHash("thumbs"), shell };
      const source = fs
        .readFileSync(path.resolve("src/sw/worker.js"), "utf8")
        .replace("const BUILD = __BUILD__;", `const BUILD = ${JSON.stringify(build)};`);
      this.emitFile({ type: "asset", fileName: "sw.js", source });
    },
  };
}

// BASE: the path the site is served from. GitHub Pages serves a project site
// at /<repo>/, a custom domain at /. Set it in the deploy workflow.
export default defineConfig({
  base: process.env.BASE ?? "./",
  plugins: [preact(), serviceWorker()],
  build: { target: "es2022", chunkSizeWarningLimit: 900 },
  test: { environment: "node", include: ["tests/**/*.test.ts"] },
});
