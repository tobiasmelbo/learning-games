// Slims the game's models: `npm run slim-models` (DESIGN.md §10.7).
//
// Two things the game never uses, and the data only they used:
// - Animation clips: figures from the Kenney character kits carry 35; the
//   game plays at most 6 (src/hub/animated.ts). The others are most of the
//   file: their keyframes and, more, the JSON describing them. Only models
//   with a figure or pet rig lose clips (a chest keeps its open and close).
// - Tangents (16 bytes a vertex): only a normal map uses them, and no model
//   has one. A third of the car kit's vertex data.
// Everything kept is copied byte for byte.
//
// Runs in place on public/models and is safe to run again. The picker slims
// what it copies from kenney_raw. To get a dropped clip back: add it to KEEP
// (and USED_CLIPS in animated.ts), copy the raw model again and slim.

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

/** Clips the game can play (src/hub/animated.ts USED_CLIPS; a test keeps them equal). */
export const KEEP = [
  "idle",
  "walk",
  "sprint",
  "jump",
  "fall",
  "emote-yes",
  "run",
  "eat",
  "dance",
  "sit",
  "gesture-positive",
  // Figures' doings (DECISIONS.md 97–): carrying, picking up, hammering,
  // steering, crouching.
  "holding-right",
  "pick-up",
  "interact-right",
  "attack-melee-right",
  "drive",
  "crouch",
];
const FIGURE = ["idle", "walk", "sprint", "jump", "fall"];
const PET = ["idle", "walk", "run"];

const JSON_CHUNK = 0x4e4f534a;
const BIN_CHUNK = 0x004e4942;

/** The JSON and binary chunks of a GLB. */
export function readGlb(buf) {
  if (buf.readUInt32LE(0) !== 0x46546c67) throw new Error("not a GLB");
  let at = 12,
    json = null,
    bin = Buffer.alloc(0);
  while (at < buf.length) {
    const len = buf.readUInt32LE(at),
      type = buf.readUInt32LE(at + 4);
    const data = buf.subarray(at + 8, at + 8 + len);
    if (type === JSON_CHUNK) json = JSON.parse(data.toString("utf8"));
    else if (type === BIN_CHUNK) bin = data;
    at += 8 + len;
  }
  return { json, bin };
}

function writeGlb(json, bin) {
  const pad = (b, fill) => Buffer.concat([b, Buffer.alloc((4 - (b.length % 4)) % 4, fill)]);
  const j = pad(Buffer.from(JSON.stringify(json), "utf8"), 0x20);
  const b = pad(bin, 0);
  const head = Buffer.alloc(12);
  head.writeUInt32LE(0x46546c67, 0);
  head.writeUInt32LE(2, 4);
  head.writeUInt32LE(12 + 8 + j.length + (b.length ? 8 + b.length : 0), 8);
  const chunk = (type, data) => {
    const h = Buffer.alloc(8);
    h.writeUInt32LE(data.length, 0);
    h.writeUInt32LE(type, 4);
    return [h, data];
  };
  return Buffer.concat([head, ...chunk(JSON_CHUNK, j), ...(b.length ? chunk(BIN_CHUNK, b) : [])]);
}

/** A figure or pet rig: the clip sets animated.ts recognises. */
export function isRig(names) {
  const has = new Set(names);
  return FIGURE.every((n) => has.has(n)) || PET.every((n) => has.has(n));
}

/** The GLB without clips and tangents the game doesn't use, or null when there's nothing to drop. */
export function slimGlb(buf) {
  const { json, bin } = readGlb(buf);
  if ((json.buffers ?? []).length !== 1 || json.buffers[0].uri) return null; // only plain GLBs
  const anims = json.animations ?? [];
  const kept = isRig(anims.map((a) => a.name)) ? anims.filter((a) => KEEP.includes(a.name)) : anims;
  const prims = (json.meshes ?? []).flatMap((m) => m.primitives);
  const normalMaps = (json.materials ?? []).some((m) => m.normalTexture);
  const tangents =
    !normalMaps &&
    prims.some((p) => "TANGENT" in p.attributes || (p.targets ?? []).some((t) => "TANGENT" in t));
  if (kept.length === anims.length && !tangents) return null;
  if (tangents)
    for (const p of prims) {
      delete p.attributes.TANGENT;
      for (const t of p.targets ?? []) delete t.TANGENT;
    }

  // Accessors still used, in their old order.
  const acc = json.accessors ?? [];
  const used = new Set();
  for (const m of json.meshes ?? [])
    for (const p of m.primitives) {
      for (const i of Object.values(p.attributes)) used.add(i);
      if (p.indices !== undefined) used.add(p.indices);
      for (const t of p.targets ?? []) for (const i of Object.values(t)) used.add(i);
    }
  for (const s of json.skins ?? []) if (s.inverseBindMatrices !== undefined) used.add(s.inverseBindMatrices);
  for (const a of kept)
    for (const s of a.samplers) {
      used.add(s.input);
      used.add(s.output);
    }
  const accMap = new Map();
  const newAcc = [];
  acc.forEach((a, i) => {
    if (!used.has(i)) return;
    accMap.set(i, newAcc.length);
    newAcc.push(a);
  });

  // Buffer views still used, repacked in their old order, 4-byte aligned.
  const views = json.bufferViews ?? [];
  const usedViews = new Set();
  for (const a of newAcc) {
    if (a.bufferView !== undefined) usedViews.add(a.bufferView);
    if (a.sparse) {
      usedViews.add(a.sparse.indices.bufferView);
      usedViews.add(a.sparse.values.bufferView);
    }
  }
  for (const im of json.images ?? []) if (im.bufferView !== undefined) usedViews.add(im.bufferView);
  const viewMap = new Map();
  const newViews = [];
  const parts = [];
  let offset = 0;
  views.forEach((v, i) => {
    if (!usedViews.has(i)) return;
    const pad = (4 - (offset % 4)) % 4;
    if (pad) parts.push(Buffer.alloc(pad));
    offset += pad;
    const start = v.byteOffset ?? 0;
    parts.push(bin.subarray(start, start + v.byteLength));
    viewMap.set(i, newViews.length);
    newViews.push({ ...v, byteOffset: offset });
    offset += v.byteLength;
  });

  const A = (i) => accMap.get(i);
  for (const a of newAcc) {
    if (a.bufferView !== undefined) a.bufferView = viewMap.get(a.bufferView);
    if (a.sparse) {
      a.sparse.indices.bufferView = viewMap.get(a.sparse.indices.bufferView);
      a.sparse.values.bufferView = viewMap.get(a.sparse.values.bufferView);
    }
  }
  for (const im of json.images ?? [])
    if (im.bufferView !== undefined) im.bufferView = viewMap.get(im.bufferView);
  for (const m of json.meshes ?? [])
    for (const p of m.primitives) {
      for (const k of Object.keys(p.attributes)) p.attributes[k] = A(p.attributes[k]);
      if (p.indices !== undefined) p.indices = A(p.indices);
      for (const t of p.targets ?? []) for (const k of Object.keys(t)) t[k] = A(t[k]);
    }
  for (const s of json.skins ?? [])
    if (s.inverseBindMatrices !== undefined) s.inverseBindMatrices = A(s.inverseBindMatrices);
  for (const a of kept)
    for (const s of a.samplers) {
      s.input = A(s.input);
      s.output = A(s.output);
    }
  json.accessors = newAcc;
  json.bufferViews = newViews;
  json.animations = kept;
  const out = Buffer.concat(parts);
  json.buffers[0].byteLength = out.length;
  return writeGlb(json, out);
}

function walk(dir) {
  return fs
    .readdirSync(dir, { withFileTypes: true })
    .flatMap((e) => (e.isDirectory() ? walk(path.join(dir, e.name)) : [path.join(dir, e.name)]));
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "public/models");
  let before = 0,
    after = 0,
    n = 0;
  for (const f of walk(root).filter((f) => f.endsWith(".glb"))) {
    const buf = fs.readFileSync(f);
    const slim = slimGlb(buf);
    if (!slim) continue;
    fs.writeFileSync(f, slim);
    before += buf.length;
    after += slim.length;
    n++;
  }
  const mb = (b) => (b / 1048576).toFixed(1);
  console.log(n ? `${n} models slimmed: ${mb(before)} MB -> ${mb(after)} MB` : "nothing to slim");
}
