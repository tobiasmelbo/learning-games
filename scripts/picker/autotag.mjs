// Applies a picks file (scripts/picker/picks/*.mjs) to the catalog:
//   node scripts/picker/autotag.mjs scripts/picker/picks/2026-12-23.mjs [--dry]
//
// For each pick it measures the raw model with the picker's own geometry code
// (footprint from bounds × kit scale, slope direction, openings), builds the
// item, and saves everything through the picker server's /api/save, which
// validates, copies the GLBs and textures and writes data/items.json and
// data/kits.json. It then adds English and Norwegian names, new families and
// their drop-table entries, and lists the new items in data/review.json so
// they can be checked and approved in the picker. --dry prints and stops.

import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { bounds, detectOpening, detectUphill, readTriangles } from "./geometry.mjs";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, "..", "..");
const RAW = [path.join(ROOT, "kenney_raw"), path.join(ROOT, "..", "kenney_raw")].find((d) =>
  fs.existsSync(d),
);
const dry = process.argv.includes("--dry");
const picksFile = process.argv.slice(2).find((a) => !a.startsWith("--"));
if (!picksFile || !RAW) {
  console.error("usage: node scripts/picker/autotag.mjs <picks.mjs> [--dry]  (needs kenney_raw)");
  process.exit(1);
}
const {
  PICKS,
  KIT_SCALES = {},
  NEW_FAMILIES = {},
} = await import(pathToFileURL(path.resolve(picksFile)).href);

const readJson = (f) => JSON.parse(fs.readFileSync(path.join(ROOT, f), "utf8"));
const writeJson = (f, data) => fs.writeFileSync(path.join(ROOT, f), JSON.stringify(data, null, 2) + "\n");

// kit id -> folder, as the picker names them
const kitId = (folder) =>
  folder
    .replace(/^kenney_/, "")
    .replace(/_\d+(\.\d+)*$/, "")
    .replace(/-(kit|pack)$/, "");
const walk = (d) =>
  fs
    .readdirSync(d, { withFileTypes: true })
    .flatMap((e) => (e.isDirectory() ? walk(path.join(d, e.name)) : [path.join(d, e.name)]));
const glbs = new Map();
for (const folder of fs.readdirSync(RAW))
  for (const f of walk(path.join(RAW, folder)))
    if (f.toLowerCase().endsWith(".glb")) glbs.set(`${kitId(folder)}/${path.basename(f, ".glb")}`, f);

const kitsFile = readJson("data/kits.json");
const scaleOf = (kit) => KIT_SCALES[kit] ?? kitsFile.kits[kit]?.scale ?? 1;
const fit = (v) => Math.max(1, Math.ceil(v - 0.2)); // same tolerance as the picker's "fit"
const MOVERS = ["character", "creature", "vehicle"];

function stackFor(shape, rarity) {
  if (MOVERS.includes(shape)) return [1, 1];
  const bulk = shape === "block" || shape === "floor";
  if (rarity === "common") return bulk ? [3, 6] : [1, 3];
  if (rarity === "uncommon") return bulk ? [2, 4] : [1, 2];
  return [1, 1];
}

/** Footprint and shape details measured from the model. */
async function measure(key, kit, shape, extra = {}) {
  const tris = await readTriangles(glbs.get(key));
  const b = bounds(tris);
  const s = scaleOf(kit);
  const dims = [0, 1, 2].map((k) => (b.max[k] - b.min[k]) * s);
  const [w, h, d] = dims.map(fit);
  const out = { dims };
  if (shape === "wall") out.size = [1, h, 1];
  else if (shape === "floor") out.size = [w, 1, d];
  else if (shape === "decor" || shape === "character" || shape === "creature") out.size = [1, 1, 1];
  else out.size = [w, h, d];
  if (shape === "slope") {
    const up = detectUphill(tris);
    if (up.uphill) out.uphill = up.uphill;
    else out.fallback = `no clear uphill (${up.reason})`;
  }
  if (shape === "passage") {
    const o = detectOpening(tris, s);
    if (o.through) Object.assign(out, { through: o.through, clearance: o.clearance });
    else out.fallback = "no opening found";
  }
  if (shape === "wall" && extra.doorway) {
    const o = detectOpening(tris, s);
    if (o.ns.clearance) out.clearance = Math.min(o.ns.clearance, h);
    else out.fallback = "no doorway opening found";
  }
  return out;
}

const catalog = readJson("data/items.json");
const existing = new Map(catalog.items.map((i) => [i.id, i]));
const added = [];
const report = [];
for (const [key, id, category, shapeIn, rarity, en, nb, extra = {}] of PICKS) {
  if (!glbs.has(key)) throw new Error(`no raw model ${key}`);
  if (existing.has(id)) {
    report.push(`skip ${id}: already in the catalog`);
    continue;
  }
  const kit = key.split("/")[0];
  const m = await measure(key, kit, shapeIn, extra);
  // A slope or passage the geometry doesn't confirm becomes a plain prop.
  const shape = m.fallback && shapeIn !== "wall" ? "prop" : shapeIn;
  const item = {
    id,
    family: id.split(".")[0],
    category,
    shape,
    size: extra.size ?? m.size, // a pick may fix the size (walls squeezed to one level with "fill")
    rarity,
    model: `models/${key}.glb`,
    kit,
    stack: stackFor(shape, rarity),
    ...(extra.movement ? { movement: extra.movement } : {}),
    ...(extra.terrain ? { terrain: extra.terrain } : {}),
    // Catalog flags a pick can set by hand (DECISIONS.md 40, 62, 63).
    ...(extra.standOn === false ? { standOn: false } : {}),
    ...(extra.forward ? { forward: extra.forward } : {}),
    ...(extra.fill ? { fill: true } : {}),
    ...(shape === "slope" && m.uphill ? { uphill: m.uphill } : {}),
    ...(shape === "passage" ? { through: m.through, clearance: m.clearance } : {}),
    ...(shape === "wall" && m.clearance ? { clearance: m.clearance } : {}),
  };
  added.push({ item, en, nb });
  report.push(
    `${id.padEnd(28)} ${shape.padEnd(9)} ${item.size.join("x").padEnd(6)} ${m.dims.map((v) => v.toFixed(2)).join("x")}${m.uphill ? " up " + m.uphill : ""}${m.through ? ` through ${m.through}/${m.clearance}` : ""}${m.fallback ? "  ! " + m.fallback : ""}`,
  );
}

// Kits whose scale changes: recompute the footprint of their existing items.
for (const [kit, scale] of Object.entries(KIT_SCALES)) {
  if ((kitsFile.kits[kit]?.scale ?? 1) === scale) continue;
  for (const it of catalog.items.filter((i) => i.kit === kit)) {
    const key = it.model.replace(/^models\//, "").replace(/\.glb$/, "");
    if (!glbs.has(key)) continue;
    const m = await measure(key, kit, it.shape);
    if (m.size.join() !== it.size.join())
      report.push(`resize ${it.id}: ${it.size.join("x")} -> ${m.size.join("x")} (kit ${kit} scale ${scale})`);
    it.size = m.size;
  }
}

console.log(report.join("\n"));
console.log(`\n${added.length} new items`);
if (dry) process.exit(0);

// Save through the picker (validation + copying models).
const PORT = 5177;
const server = spawn(
  process.execPath,
  [path.join(HERE, "server.mjs"), "--port", String(PORT), "--raw", RAW],
  { stdio: "ignore" },
);
try {
  for (let i = 0; i < 50; i++) {
    try {
      await fetch(`http://localhost:${PORT}/api/kits`);
      break;
    } catch {
      await new Promise((r) => setTimeout(r, 200));
    }
  }
  const kits = Object.fromEntries(Object.entries(KIT_SCALES).map(([k, scale]) => [k, { scale }]));
  const res = await fetch(`http://localhost:${PORT}/api/save`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ items: [...catalog.items, ...added.map((a) => a.item)], kits }),
  }).then((r) => r.json());
  if (!res.ok) throw new Error(res.errors.join("\n"));
  console.log(`saved ${res.count} items; copied ${res.copied.length} files`);
} finally {
  server.kill();
}

// Names (en + nb), nested as items.<family>.<name>.name
for (const [loc, pick] of [
  ["en", (a) => a.en],
  ["nb", (a) => a.nb],
]) {
  const file = `src/i18n/locales/${loc}.json`;
  const tree = readJson(file);
  for (const a of added) {
    const [fam, name] = a.item.id.split(".");
    tree.items[fam] ??= {};
    tree.items[fam][name] = { name: pick(a) };
  }
  for (const [fam, f] of Object.entries(NEW_FAMILIES)) tree.families[fam] = f[loc];
  writeJson(file, tree);
}

// New families and the drop tables that feed them.
const fams = readJson("data/families.json");
for (const [fam, f] of Object.entries(NEW_FAMILIES)) {
  if (!fams.families.includes(fam)) fams.families.push(fam);
  for (const t of f.tables) {
    const file = `data/drop-tables/${t}.json`;
    const table = readJson(file);
    if (!table.families.includes(fam)) table.families.push(fam);
    writeJson(file, table);
  }
}
writeJson("data/families.json", fams);

// Review list for the picker.
const reviewFile = "data/review.json";
const review = fs.existsSync(path.join(ROOT, reviewFile))
  ? readJson(reviewFile)
  : { version: 1, note: "", items: [] };
review.note =
  "Items tagged automatically; check them in the picker (npm run picker, filter 'Needs review') and approve.";
review.items = [...new Set([...review.items, ...added.map((a) => a.item.id)])].sort();
writeJson(reviewFile, review);
console.log(`review list: ${review.items.length} items`);
