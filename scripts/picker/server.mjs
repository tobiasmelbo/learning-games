// Local asset picker: `npm run picker`
//
// Scans the raw Kenney downloads, serves a page to tag models, writes
// data/items.json and copies the chosen GLBs (plus the textures they load)
// into public/models/<kit>/.
//
// Raw folder: --raw <dir> or KENNEY_RAW, else ./kenney_raw, else ../kenney_raw.
// Port: --port <n> or PICKER_PORT, default 5174.
//
// Dev-only tool, no dependencies. Listens on 127.0.0.1 only.

import http from "node:http";
import fs from "node:fs";
import fsp from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { readTriangles, detectUphill, detectOpening, bounds } from "./geometry.mjs";
import { slimGlb } from "../slim-models.mjs";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, "..", "..");
const ITEMS_FILE = path.join(ROOT, "data", "items.json");
const KITS_FILE = path.join(ROOT, "data", "kits.json");
// Items tagged automatically (scripts/picker/autotag.mjs) that still need a look.
const REVIEW_FILE = path.join(ROOT, "data", "review.json");
const THREE_DIR = path.join(ROOT, "node_modules", "three");
// TODO(design): DESIGN.md §4 shows public/assets/models; using public/models as requested.
const MODELS_DIR = path.join(ROOT, "public", "models");
const MODEL_URL_PREFIX = "models";

function arg(name) {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : undefined;
}

function findRawDir() {
  const explicit = arg("raw") ?? process.env.KENNEY_RAW;
  const candidates = explicit
    ? [path.resolve(explicit)]
    : [path.join(ROOT, "kenney_raw"), path.join(ROOT, "..", "kenney_raw")];
  for (const c of candidates) if (fs.existsSync(c) && fs.statSync(c).isDirectory()) return c;
  console.error(`Could not find the Kenney raw folder. Tried:\n  ${candidates.join("\n  ")}`);
  console.error("Pass --raw <dir> or set KENNEY_RAW.");
  process.exit(1);
}

const RAW = findRawDir();
const PORT = Number(arg("port") ?? process.env.PICKER_PORT ?? 5174);

// "kenney_platformer-kit" -> "platformer", "kenney_cube-pets_1.0" -> "cube-pets"
function kitIdFromFolder(folder) {
  return folder
    .replace(/^kenney_/, "")
    .replace(/_\d+(\.\d+)*$/, "")
    .replace(/-(kit|pack)$/, "");
}

async function walk(dir, out = []) {
  for (const e of await fsp.readdir(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) await walk(p, out);
    else out.push(p);
  }
  return out;
}

const toPosix = (p) => p.split(path.sep).join("/");

/** Scans RAW once per request; ~2.5k models is fast enough. */
async function scan() {
  const kits = [];
  const assets = [];
  for (const e of await fsp.readdir(RAW, { withFileTypes: true })) {
    if (!e.isDirectory()) continue;
    const kitDir = path.join(RAW, e.name);
    const kit = kitIdFromFolder(e.name);
    const files = await walk(kitDir);
    const glbs = files.filter((f) => f.toLowerCase().endsWith(".glb"));
    const pngs = new Map(); // basename (lowercase, no ext) -> relative path
    for (const f of files) {
      if (!f.toLowerCase().endsWith(".png")) continue;
      const rel = toPosix(path.relative(kitDir, f));
      if (/(^|\/)textures\//i.test(rel)) continue;
      const base = path.basename(f, ".png").toLowerCase();
      // Previews/<name>.png or Isometric/<name>_NE.png (older kits)
      const iso = base.match(/^(.*)_(ne|nw|se|sw)$/);
      const key = iso ? iso[1] : base;
      // Previews/ (newer kits) > Isometric SE > other isometric > anything else (e.g. Side/)
      const prefer = /(^|\/)previews\//i.test(rel) ? 3 : iso ? (iso[2] === "se" ? 2 : 1) : 0;
      const prev = pngs.get(key);
      if (!prev || prev.prefer < prefer) pngs.set(key, { rel, prefer });
    }
    for (const g of glbs) {
      const name = path.basename(g, path.extname(g));
      const preview = pngs.get(name.toLowerCase());
      assets.push({
        key: `${kit}/${name}`,
        kit,
        name,
        glb: toPosix(path.relative(RAW, g)),
        preview: preview ? `${e.name}/${preview.rel}` : null,
      });
      assets.at(-1).model = modelPath(assets.at(-1));
    }
    kits.push({ id: kit, folder: e.name, count: glbs.length });
  }
  assets.sort((a, b) => a.key.localeCompare(b.key));
  return { raw: RAW, kits, assets };
}

const modelPath = (a) => `${MODEL_URL_PREFIX}/${a.kit}/${a.name}.glb`;

let lastScan = null;
const slopeCache = new Map();

const boundsCache = new Map();
const openingCache = new Map();

/** Way through a gate, arch or doorway, measured at the given kit scale. */
async function openingInfo(model, scale) {
  const key = `${model}|${scale}`;
  if (openingCache.has(key)) return openingCache.get(key);
  const glb = await rawGlbFor(model);
  if (!glb) return { error: `Unknown model ${model}` };
  const info = detectOpening(await readTriangles(glb), scale);
  openingCache.set(key, info);
  return info;
}

async function rawGlbFor(model) {
  lastScan ??= await scan();
  const asset = lastScan.assets.find((a) => a.model === model);
  return asset ? path.join(RAW, ...asset.glb.split("/")) : null;
}

/** Uphill detection for one catalog model path (models/<kit>/<name>.glb). */
async function slopeInfo(model) {
  if (slopeCache.has(model)) return slopeCache.get(model);
  const glb = await rawGlbFor(model);
  if (!glb) return { error: `Unknown model ${model}` };
  const info = detectUphill(await readTriangles(glb));
  slopeCache.set(model, info);
  return info;
}

/** Model-space bounds (before kit scale) of several models at once. */
async function modelBounds(models) {
  const out = {};
  for (const model of models) {
    if (!boundsCache.has(model)) {
      const glb = await rawGlbFor(model);
      boundsCache.set(model, glb ? bounds(await readTriangles(glb)) : null);
    }
    out[model] = boundsCache.get(model);
  }
  return out;
}

async function readReview() {
  try {
    return JSON.parse(await fsp.readFile(REVIEW_FILE, "utf8"));
  } catch (err) {
    if (err.code === "ENOENT") return { version: 1, items: [] };
    throw err;
  }
}

async function readKits() {
  try {
    return JSON.parse(await fsp.readFile(KITS_FILE, "utf8"));
  } catch (err) {
    if (err.code === "ENOENT") return { version: 1, kits: {} };
    throw err;
  }
}

/** Reads the JSON chunk of a GLB and returns its external buffer/image URIs. */
/**
 * Was this model made by one of our scripts (scripts/make_*.py) from the
 * kit's? Then it is kept: copying the kit's file over it would undo the
 * script's changes (the castle's, DECISIONS.md 124).
 */
async function madeHere(glbPath) {
  if (!fs.existsSync(glbPath)) return false;
  const fh = await fsp.open(glbPath, "r");
  try {
    const head = Buffer.alloc(20);
    await fh.read(head, 0, 20, 0);
    if (head.toString("ascii", 0, 4) !== "glTF") return false;
    const json = Buffer.alloc(head.readUInt32LE(12));
    await fh.read(json, 0, json.length, 20);
    return /^make_\w+\.py$/.test(JSON.parse(json.toString("utf8")).asset?.generator ?? "");
  } finally {
    await fh.close();
  }
}

async function externalUris(glbPath) {
  const fh = await fsp.open(glbPath, "r");
  try {
    const head = Buffer.alloc(20);
    await fh.read(head, 0, 20, 0);
    if (head.toString("ascii", 0, 4) !== "glTF") return [];
    const len = head.readUInt32LE(12);
    const json = Buffer.alloc(len);
    await fh.read(json, 0, len, 20);
    const gltf = JSON.parse(json.toString("utf8"));
    return [...(gltf.images ?? []), ...(gltf.buffers ?? [])]
      .map((x) => x.uri)
      .filter((u) => u && !u.startsWith("data:"));
  } finally {
    await fh.close();
  }
}

async function readItems() {
  try {
    return JSON.parse(await fsp.readFile(ITEMS_FILE, "utf8"));
  } catch (err) {
    if (err.code === "ENOENT") return { version: 1, items: [] };
    throw err;
  }
}

// DESIGN.md §10.5 and §10.2
const MOVEMENTS = ["walk", "hop", "fly", "drive", "sail", "swim"];
const TERRAINS = ["road", "path", "water", "river"];

function validate(items) {
  const errors = [];
  const ids = new Set();
  for (const it of items) {
    if (!/^[a-z0-9_]+\.[a-z0-9_]+$/.test(it.id ?? "")) errors.push(`Bad id: "${it.id}"`);
    if (ids.has(it.id)) errors.push(`Duplicate id: ${it.id}`);
    ids.add(it.id);
    for (const f of ["family", "category", "shape", "rarity", "model", "kit"])
      if (!it[f]) errors.push(`${it.id}: missing ${f}`);
    if (!Array.isArray(it.size) || it.size.length !== 3 || it.size.some((n) => !(n >= 1)))
      errors.push(`${it.id}: size must be [w, h, d] >= 1`);
    if (!Array.isArray(it.stack) || it.stack[0] > it.stack[1] || it.stack[0] < 1)
      errors.push(`${it.id}: stack must be [min, max] with 1 <= min <= max`);
    if (it.movement !== undefined && !MOVEMENTS.includes(it.movement))
      errors.push(`${it.id}: movement must be one of ${MOVEMENTS.join(", ")}`);
    if (it.terrain !== undefined && !TERRAINS.includes(it.terrain))
      errors.push(`${it.id}: terrain must be one of ${TERRAINS.join(", ")}`);
    if (it.uphill !== undefined && !["n", "e", "s", "w"].includes(it.uphill))
      errors.push(`${it.id}: uphill must be n, e, s or w`);
    if (it.uphill !== undefined && it.shape !== "slope") errors.push(`${it.id}: uphill is only for slopes`);
    if (it.shape === "passage") {
      if (!["ns", "ew", "both"].includes(it.through))
        errors.push(`${it.id}: a passage needs through: ns, ew or both`);
      if (!(Number.isInteger(it.clearance) && it.clearance >= 1))
        errors.push(`${it.id}: a passage needs clearance >= 1`);
    } else if (it.through !== undefined) errors.push(`${it.id}: through is only for passages`);
    if (it.clearance !== undefined) {
      if (!["passage", "wall"].includes(it.shape))
        errors.push(`${it.id}: clearance is only for passages and doorway walls`);
      else if (!Number.isInteger(it.clearance) || it.clearance < 1 || it.clearance > it.size?.[1])
        errors.push(`${it.id}: clearance must be a whole number from 1 to the footprint height`);
    }
  }
  return errors;
}

/** Writes items.json and syncs public/models with the items' models. */
async function save(body) {
  const items = (body.items ?? []).slice().sort((a, b) => a.id.localeCompare(b.id));
  const errors = validate(items);
  if (errors.length) return { ok: false, errors };

  // models/<kit>/<name>.glb -> raw GLB, via the scan
  const { assets } = await scan();
  const rawByModel = new Map(assets.map((a) => [modelPath(a), path.join(RAW, ...a.glb.split("/"))]));

  const copied = [];
  const wanted = new Set(); // absolute paths under MODELS_DIR we expect to exist
  const unmanagedKitDirs = new Set(); // kits with hand-added models: don't prune there
  for (const it of items) {
    const dest = path.join(ROOT, "public", ...it.model.split("/"));
    if (!dest.startsWith(MODELS_DIR + path.sep))
      return { ok: false, errors: [`${it.id}: model must be under ${MODEL_URL_PREFIX}/`] };
    wanted.add(dest);
    const src = rawByModel.get(it.model);
    if (!src) {
      // Not from kenney_raw (added by hand): leave its files alone.
      if (!fs.existsSync(dest))
        return { ok: false, errors: [`${it.id}: no raw model and no file at ${it.model}`] };
      unmanagedKitDirs.add(path.dirname(dest));
      continue;
    }
    // A model made from the kit's by our scripts keeps its file (its texture is still copied).
    const jobs = (await madeHere(dest)) ? [] : [[src, dest]];
    for (const uri of await externalUris(src)) {
      const s = path.resolve(path.dirname(src), decodeURIComponent(uri));
      const d = path.resolve(path.dirname(dest), decodeURIComponent(uri));
      if (s.startsWith(RAW + path.sep) && d.startsWith(MODELS_DIR + path.sep)) jobs.push([s, d]);
    }
    for (const [s, d] of jobs) {
      wanted.add(d);
      // Models go in slimmed: without the clips the game never plays (slim-models.mjs).
      const bytes = d.toLowerCase().endsWith(".glb") ? await fsp.readFile(s) : null;
      const slim = bytes && (slimGlb(bytes) ?? bytes);
      const size = slim ? slim.length : fs.statSync(s).size;
      const fresh = fs.existsSync(d) && fs.statSync(d).size === size;
      if (fresh) continue;
      await fsp.mkdir(path.dirname(d), { recursive: true });
      if (slim) await fsp.writeFile(d, slim);
      else await fsp.copyFile(s, d);
      copied.push(toPosix(path.relative(ROOT, d)));
    }
  }

  // Remove files no item needs any more (they are copies of kenney_raw, so
  // nothing is lost). Kits holding a hand-added model keep their extra files.
  const removed = [];
  if (fs.existsSync(MODELS_DIR)) {
    for (const f of await walk(MODELS_DIR)) {
      if (wanted.has(f)) continue;
      const kitDir = path.join(MODELS_DIR, path.relative(MODELS_DIR, f).split(path.sep)[0]);
      if ([...unmanagedKitDirs].some((d) => d.startsWith(kitDir))) continue;
      await fsp.rm(f);
      removed.push(toPosix(path.relative(ROOT, f)));
    }
    await removeEmptyDirs(MODELS_DIR);
  }

  const out = { ...(body.meta ?? {}), version: 1, items };
  await fsp.mkdir(path.dirname(ITEMS_FILE), { recursive: true });
  // Keep number arrays (size, stack) on one line, as in DESIGN.md §6.3.
  const json = JSON.stringify(out, null, 2).replace(
    /\[\s+(-?[\d.]+(?:,\s+-?[\d.]+)*)\s+\]/g,
    (_, nums) => `[${nums.split(/,\s+/).join(", ")}]`,
  );
  await fsp.writeFile(ITEMS_FILE, json + "\n");

  // data/kits.json: per-kit scale (DESIGN.md §6.2). Keeps other fields per kit.
  if (body.kits) {
    const file = await readKits();
    for (const [id, k] of Object.entries(body.kits)) {
      if (!(k.scale > 0)) continue;
      file.kits[id] = { ...(file.kits[id] ?? {}), scale: k.scale };
    }
    file.kits = Object.fromEntries(Object.entries(file.kits).sort(([a], [b]) => a.localeCompare(b)));
    await fsp.writeFile(KITS_FILE, JSON.stringify(file, null, 2) + "\n");
  }
  // data/review.json: ids still waiting for review (only ones still in the catalog).
  if (Array.isArray(body.review)) {
    const file = await readReview();
    const ids = new Set(items.map((i) => i.id));
    file.items = [...new Set(body.review)].filter((id) => ids.has(id)).sort();
    if (file.items.length) await fsp.writeFile(REVIEW_FILE, JSON.stringify(file, null, 2) + "\n");
    else await fsp.rm(REVIEW_FILE, { force: true });
  }
  return { ok: true, count: items.length, copied, removed };
}

async function removeEmptyDirs(dir) {
  for (const e of await fsp.readdir(dir, { withFileTypes: true }))
    if (e.isDirectory()) await removeEmptyDirs(path.join(dir, e.name));
  if (dir !== MODELS_DIR && (await fsp.readdir(dir)).length === 0) await fsp.rmdir(dir);
}

const TYPES = {
  ".html": "text/html; charset=utf-8",
  ".png": "image/png",
  ".glb": "model/gltf-binary",
  ".js": "text/javascript",
};

function send(res, status, body, type = "application/json") {
  res.writeHead(status, { "Content-Type": type, "Cache-Control": "no-store" });
  res.end(typeof body === "string" || Buffer.isBuffer(body) ? body : JSON.stringify(body));
}

async function readBody(req) {
  const chunks = [];
  for await (const c of req) chunks.push(c);
  return JSON.parse(Buffer.concat(chunks).toString("utf8"));
}

const server = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url, "http://localhost");
    if (req.method === "GET" && url.pathname === "/") {
      return send(res, 200, await fsp.readFile(path.join(HERE, "index.html")), TYPES[".html"]);
    }
    if (req.method === "GET" && url.pathname === "/preview.js") {
      return send(res, 200, await fsp.readFile(path.join(HERE, "preview.js")), TYPES[".js"]);
    }
    if (req.method === "GET" && url.pathname === "/api/assets")
      return send(res, 200, (lastScan = await scan()));
    if (req.method === "GET" && url.pathname === "/api/slope") {
      const info = await slopeInfo(url.searchParams.get("model") ?? "");
      return send(res, info.error ? 404 : 200, info);
    }
    if (req.method === "GET" && url.pathname === "/api/items") return send(res, 200, await readItems());
    if (req.method === "GET" && url.pathname === "/api/kits") return send(res, 200, await readKits());
    if (req.method === "GET" && url.pathname === "/api/review") return send(res, 200, await readReview());
    if (req.method === "GET" && url.pathname === "/api/opening") {
      const scale = Number(url.searchParams.get("scale") ?? 1);
      const info = await openingInfo(url.searchParams.get("model") ?? "", scale > 0 ? scale : 1);
      return send(res, info.error ? 404 : 200, info);
    }
    if (req.method === "GET" && url.pathname === "/api/bounds") {
      return send(res, 200, await modelBounds(url.searchParams.getAll("model")));
    }
    if (req.method === "GET" && url.pathname.startsWith("/vendor/three/")) {
      const p = path.resolve(THREE_DIR, decodeURIComponent(url.pathname.slice("/vendor/three/".length)));
      if (!p.startsWith(THREE_DIR + path.sep) || path.extname(p) !== ".js" || !fs.existsSync(p))
        return send(res, 404, "Not found (run npm install?)", "text/plain");
      res.writeHead(200, { "Content-Type": TYPES[".js"], "Cache-Control": "max-age=3600" });
      return fs.createReadStream(p).pipe(res);
    }
    if (req.method === "POST" && url.pathname === "/api/save") {
      // Same-origin check: the page is the only intended caller.
      if (req.headers.origin && req.headers.origin !== `http://${req.headers.host}`)
        return send(res, 403, { ok: false, errors: ["Forbidden origin"] });
      const result = await save(await readBody(req));
      if (result.ok)
        console.log(
          `Saved ${result.count} items; copied ${result.copied.length}, removed ${result.removed.length} files.`,
        );
      return send(res, result.ok ? 200 : 400, result);
    }
    if (req.method === "GET" && url.pathname.startsWith("/raw/")) {
      const p = path.resolve(RAW, decodeURIComponent(url.pathname.slice(5)));
      const type = TYPES[path.extname(p).toLowerCase()];
      if (!p.startsWith(RAW + path.sep) || !type || !fs.existsSync(p))
        return send(res, 404, "Not found", "text/plain");
      res.writeHead(200, { "Content-Type": type, "Cache-Control": "max-age=3600" });
      return fs.createReadStream(p).pipe(res);
    }
    send(res, 404, "Not found", "text/plain");
  } catch (err) {
    console.error(err);
    send(res, 500, { ok: false, errors: [String(err.message ?? err)] });
  }
});

server.listen(PORT, "127.0.0.1", () => {
  console.log(`Asset picker: http://localhost:${PORT}`);
  console.log(`  raw:   ${RAW}`);
  console.log(`  items: ${toPosix(path.relative(ROOT, ITEMS_FILE))}`);
  console.log(`  glbs:  ${toPosix(path.relative(ROOT, MODELS_DIR))}/<kit>/`);
});
