// Ready-made item pictures: `npm run thumbs [-- --all]` (DESIGN.md §9.2).
//
// Draws every item's thumbnail in headless Chrome with the game's own code
// (src/hub/thumbnails.ts renderThumbnail) and saves it as public/thumbs/<id>.webp.
// data/thumbs.json lists each picture with a hash of what it was drawn from:
// the item's catalog entry (less fields that don't change the look), its
// kit's entry, the model and its textures, and the drawing code (models.ts,
// thumbnails.ts).
// The game shows a picture only while its hash is current and draws the item
// itself otherwise (a test fails on stale pictures). Without --all only new
// and stale pictures are drawn.

import { spawn } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const OUT = path.join(ROOT, "public/thumbs");
const MANIFEST = path.join(ROOT, "data/thumbs.json");
const PORT = 5199;
const BASE = `http://localhost:${PORT}/`;

/** Catalog fields that don't change an item's picture: changing them keeps it. */
const NOT_DRAWN = [
  "rarity",
  "family",
  "retired",
  "movement",
  "terrain",
  "standOn",
  "stack",
  "top",
  "belt",
  "exits",
];
/** The code that draws a picture. */
const CODE = ["src/hub/models.ts", "src/hub/thumbnails.ts"];

const text = (f) => fs.readFileSync(path.join(ROOT, f), "utf8").replace(/\r\n/g, "\n");

/** Images a GLB loads from files beside it (the kit's colour map). */
function textures(model) {
  const buf = fs.readFileSync(model);
  const json = JSON.parse(buf.subarray(20, 20 + buf.readUInt32LE(12)).toString("utf8"));
  return (json.images ?? [])
    .filter((i) => i.uri && !i.uri.startsWith("data:"))
    .map((i) => path.resolve(path.dirname(model), decodeURIComponent(i.uri)));
}

/** Hashes for every item in the catalog: id -> 10 hex characters. */
export function thumbHashes(root = ROOT) {
  const { items } = JSON.parse(fs.readFileSync(path.join(root, "data/items.json"), "utf8"));
  const kits = JSON.parse(fs.readFileSync(path.join(root, "data/kits.json"), "utf8"));
  const code = crypto.createHash("sha256");
  for (const f of CODE) code.update(text(f));
  const codeHash = code.digest("hex");
  const out = {};
  for (const item of items) {
    const h = crypto.createHash("sha256").update(codeHash);
    const drawn = Object.fromEntries(Object.entries(item).filter(([k]) => !NOT_DRAWN.includes(k)));
    h.update(JSON.stringify(drawn));
    h.update(JSON.stringify(kits.kits[item.kit] ?? null));
    const model = path.join(root, "public", ...item.model.split("/"));
    h.update(fs.readFileSync(model));
    for (const t of textures(model)) if (fs.existsSync(t)) h.update(fs.readFileSync(t));
    out[item.id] = h.digest("hex").slice(0, 10);
  }
  return out;
}

async function waitForServer(url, ms = 30000) {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    try {
      if ((await fetch(url)).ok) return;
    } catch {
      /* not up yet */
    }
    await new Promise((r) => setTimeout(r, 300));
  }
  throw new Error("dev server did not start");
}

async function main() {
  const all = process.argv.includes("--all");
  const hashes = thumbHashes();
  const old = fs.existsSync(MANIFEST) ? JSON.parse(fs.readFileSync(MANIFEST, "utf8")).items : {};
  const todo = Object.keys(hashes).filter(
    (id) => all || old[id] !== hashes[id] || !fs.existsSync(path.join(OUT, `${id}.webp`)),
  );
  fs.mkdirSync(OUT, { recursive: true });
  const kept = Object.fromEntries(
    Object.keys(hashes)
      .filter((id) => !todo.includes(id))
      .map((id) => [id, old[id]]),
  );
  if (todo.length) {
    const { chromium } = await import("playwright");
    const server = spawn(
      process.execPath,
      [
        path.join(ROOT, "node_modules/vite/bin/vite.js"),
        "--port",
        String(PORT),
        "--strictPort",
        "--bypass-lock",
      ],
      { cwd: ROOT, stdio: "ignore" },
    );
    try {
      await waitForServer(BASE);
      const browser = await chromium.launch({
        channel: "chrome",
        args: ["--enable-unsafe-swiftshader", "--use-angle=swiftshader"],
      });
      const page = await browser.newPage();
      // The about page: nothing else draws while the pictures do.
      await page.goto(BASE + "?dev#/about");
      await page.waitForTimeout(1500);
      for (let i = 0; i < todo.length; i += 16) {
        const ids = todo.slice(i, i + 16);
        const pics = await page.evaluate(async (ids) => {
          const { itemById } = await import("/src/catalog/index.ts");
          const { renderThumbnail } = await import("/src/hub/thumbnails.ts");
          const out = [];
          for (const id of ids) {
            const item = itemById.get(id);
            out.push(await renderThumbnail(item, "image/webp", 0.9));
          }
          return out;
        }, ids);
        ids.forEach((id, k) => {
          const data = pics[k];
          if (!data.startsWith("data:image/webp;base64,")) throw new Error(`${id}: no WebP from the browser`);
          fs.writeFileSync(path.join(OUT, `${id}.webp`), Buffer.from(data.split(",")[1], "base64"));
          kept[id] = hashes[id];
        });
        process.stdout.write(`\r${Math.min(i + 16, todo.length)}/${todo.length}`);
      }
      process.stdout.write("\n");
      await browser.close();
    } finally {
      server.kill();
    }
  }
  // Pictures of items no longer in the catalog go.
  for (const f of fs.readdirSync(OUT))
    if (f.endsWith(".webp") && !(f.slice(0, -5) in hashes)) fs.rmSync(path.join(OUT, f));
  const items = Object.fromEntries(
    Object.keys(kept)
      .sort()
      .map((id) => [id, kept[id]]),
  );
  fs.writeFileSync(MANIFEST, JSON.stringify({ items }, null, 2) + "\n");
  const bytes = fs.readdirSync(OUT).reduce((n, f) => n + fs.statSync(path.join(OUT, f)).size, 0);
  console.log(
    `${todo.length} drawn, ${Object.keys(items).length} pictures, ${(bytes / 1048576).toFixed(1)} MB in public/thumbs`,
  );
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) await main();
