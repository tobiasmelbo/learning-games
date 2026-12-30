// Geometry helpers for the picker: GLB triangles, bounds, slope direction
// (detectUphill) and openings through gates and arches (detectOpening).
//
// Slopes: finds which way a slope model rises, from its triangles.
//
// World directions (DESIGN.md §10.2): +Y is up, north is -Z, east is +X,
// south is +Z, west is -X. The model is measured as authored, i.e. at rot 0.
//
// Method: rasterise the model's top surface onto a small grid seen from
// above (highest triangle over each grid point), then compare the average
// height along each of the four edges. A clear difference between two
// opposite edges gives the uphill direction; similar differences on both
// axes mean a diagonal (corner) piece, which is left undecided.

import fsp from "node:fs/promises";
import path from "node:path";

const GRID = 12;

/** Parses a .glb and returns its triangles in model space: Float32Array of 9 floats each. */
export async function readTriangles(glbPath) {
  const buf = await fsp.readFile(glbPath);
  if (buf.toString("ascii", 0, 4) !== "glTF") throw new Error("Not a GLB file");
  const jsonLen = buf.readUInt32LE(12);
  const gltf = JSON.parse(buf.toString("utf8", 20, 20 + jsonLen));
  let bin = null;
  const binHead = 20 + jsonLen;
  if (binHead + 8 <= buf.length && buf.readUInt32LE(binHead + 4) === 0x004e4942) {
    bin = buf.subarray(binHead + 8, binHead + 8 + buf.readUInt32LE(binHead));
  }
  const buffers = await Promise.all(
    (gltf.buffers ?? []).map(async (b, i) => {
      if (!b.uri) return i === 0 ? bin : null;
      if (b.uri.startsWith("data:")) return Buffer.from(b.uri.split(",")[1], "base64");
      return fsp.readFile(path.join(path.dirname(glbPath), decodeURIComponent(b.uri)));
    }),
  );

  const view = (accIndex) => {
    const acc = gltf.accessors[accIndex];
    const bv = gltf.bufferViews[acc.bufferView];
    const data = buffers[bv.buffer];
    const comps = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 }[acc.type];
    const size = { 5120: 1, 5121: 1, 5122: 2, 5123: 2, 5125: 4, 5126: 4 }[acc.componentType];
    const stride = bv.byteStride ?? comps * size;
    const base = (bv.byteOffset ?? 0) + (acc.byteOffset ?? 0);
    const read = {
      5121: (o) => data.readUInt8(o),
      5123: (o) => data.readUInt16LE(o),
      5125: (o) => data.readUInt32LE(o),
      5126: (o) => data.readFloatLE(o),
    }[acc.componentType];
    if (!read) throw new Error(`Unsupported component type ${acc.componentType}`);
    return { count: acc.count, get: (i, c = 0) => read(base + i * stride + c * size) };
  };

  const tris = [];
  const visit = (nodeIndex, parent) => {
    const node = gltf.nodes[nodeIndex];
    const m = mul(parent, localMatrix(node));
    if (node.mesh !== undefined) {
      for (const prim of gltf.meshes[node.mesh].primitives) {
        if ((prim.mode ?? 4) !== 4 || prim.attributes.POSITION === undefined) continue;
        const pos = view(prim.attributes.POSITION);
        const idx = prim.indices !== undefined ? view(prim.indices) : null;
        const n = idx ? idx.count : pos.count;
        for (let i = 0; i + 2 < n; i += 3) {
          for (let k = 0; k < 3; k++) {
            const v = idx ? idx.get(i + k) : i + k;
            tris.push(...apply(m, pos.get(v, 0), pos.get(v, 1), pos.get(v, 2)));
          }
        }
      }
    }
    for (const c of node.children ?? []) visit(c, m);
  };
  const scene = gltf.scenes?.[gltf.scene ?? 0];
  for (const n of scene?.nodes ?? []) visit(n, IDENTITY);
  return Float32Array.from(tris);
}

/** Axis-aligned bounds of a triangle list: { min: [x,y,z], max: [x,y,z] }. */
export function bounds(tris) {
  const min = [Infinity, Infinity, Infinity];
  const max = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < tris.length; i += 3)
    for (let k = 0; k < 3; k++) {
      if (tris[i + k] < min[k]) min[k] = tris[i + k];
      if (tris[i + k] > max[k]) max[k] = tris[i + k];
    }
  return { min, max };
}

const IDENTITY = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];

function localMatrix(node) {
  if (node.matrix) return node.matrix;
  const [x, y, z, w] = node.rotation ?? [0, 0, 0, 1];
  const [sx, sy, sz] = node.scale ?? [1, 1, 1];
  const [tx, ty, tz] = node.translation ?? [0, 0, 0];
  return [
    (1 - 2 * (y * y + z * z)) * sx,
    2 * (x * y + z * w) * sx,
    2 * (x * z - y * w) * sx,
    0,
    2 * (x * y - z * w) * sy,
    (1 - 2 * (x * x + z * z)) * sy,
    2 * (y * z + x * w) * sy,
    0,
    2 * (x * z + y * w) * sz,
    2 * (y * z - x * w) * sz,
    (1 - 2 * (x * x + y * y)) * sz,
    0,
    tx,
    ty,
    tz,
    1,
  ];
}

function mul(a, b) {
  // column-major 4x4: a * b
  const r = new Array(16);
  for (let c = 0; c < 4; c++)
    for (let row = 0; row < 4; row++)
      r[c * 4 + row] =
        a[row] * b[c * 4] +
        a[4 + row] * b[c * 4 + 1] +
        a[8 + row] * b[c * 4 + 2] +
        a[12 + row] * b[c * 4 + 3];
  return r;
}

const apply = (m, x, y, z) => [
  m[0] * x + m[4] * y + m[8] * z + m[12],
  m[1] * x + m[5] * y + m[9] * z + m[13],
  m[2] * x + m[6] * y + m[10] * z + m[14],
];

/**
 * @returns {{ uphill: "n"|"e"|"s"|"w"|null, reason: string, confidence: number,
 *             edges: Record<"n"|"e"|"s"|"w", number>, grid: number[][] }}
 * grid[row][col]: height 0..1 of the top surface; row 0 is the north edge, col 0 the west edge.
 */
export function detectUphill(tris) {
  let [minX, minY, minZ, maxX, maxY, maxZ] = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity];
  for (let i = 0; i < tris.length; i += 3) {
    minX = Math.min(minX, tris[i]);
    maxX = Math.max(maxX, tris[i]);
    minY = Math.min(minY, tris[i + 1]);
    maxY = Math.max(maxY, tris[i + 1]);
    minZ = Math.min(minZ, tris[i + 2]);
    maxZ = Math.max(maxZ, tris[i + 2]);
  }
  const h = maxY - minY || 1;
  // Sample points inset slightly from the edges so walls of the model don't count.
  const at = (lo, hi, i) => lo + (hi - lo) * (0.04 + (0.92 * (i + 0.5)) / GRID);
  const grid = [];
  for (let r = 0; r < GRID; r++) {
    const z = at(minZ, maxZ, r);
    const row = [];
    for (let c = 0; c < GRID; c++) row.push((topAt(tris, at(minX, maxX, c), z) - minY) / h);
    grid.push(row);
  }
  const clamp = (v) => Math.round(Math.max(0, v) * 100) / 100;
  for (const row of grid) row.forEach((v, i) => (row[i] = clamp(v)));

  const mean = (xs) => xs.reduce((a, b) => a + b, 0) / xs.length;
  const band = 2; // outer rows/cols per edge
  const edges = {
    n: mean(grid.slice(0, band).flat()),
    s: mean(grid.slice(GRID - band).flat()),
    w: mean(grid.flatMap((row) => row.slice(0, band))),
    e: mean(grid.flatMap((row) => row.slice(GRID - band))),
  };
  const ns = edges.n - edges.s;
  const ew = edges.e - edges.w;
  const [main, other] = Math.abs(ns) >= Math.abs(ew) ? [ns, ew] : [ew, ns];
  const confidence = Math.round(Math.abs(main) * 100) / 100;
  let uphill = null;
  let reason;
  if (Math.abs(main) < 0.3) reason = "no clear slope";
  else if (Math.abs(other) > 0.5 * Math.abs(main)) reason = "rises diagonally (corner piece)";
  else {
    uphill = main === ns ? (ns > 0 ? "n" : "s") : ew > 0 ? "e" : "w";
    reason = "detected";
  }
  for (const k in edges) edges[k] = clamp(edges[k]);
  return { uphill, reason, confidence, edges, grid };
}

/** Highest point of any triangle above (x, z), or -Infinity. */
function topAt(t, x, z) {
  let best = -Infinity;
  for (let i = 0; i < t.length; i += 9) {
    const [ax, ay, az, bx, by, bz, cx, cy, cz] = [
      t[i],
      t[i + 1],
      t[i + 2],
      t[i + 3],
      t[i + 4],
      t[i + 5],
      t[i + 6],
      t[i + 7],
      t[i + 8],
    ];
    const d = (bz - cz) * (ax - cx) + (cx - bx) * (az - cz);
    if (Math.abs(d) < 1e-12) continue; // vertical triangle seen from above
    const u = ((bz - cz) * (x - cx) + (cx - bx) * (z - cz)) / d;
    const v = ((cz - az) * (x - cx) + (ax - cx) * (z - cz)) / d;
    const w = 1 - u - v;
    if (u < -1e-6 || v < -1e-6 || w < -1e-6) continue;
    const y = u * ay + v * by + w * cy;
    if (y > best) best = y;
  }
  return best;
}

// ---- openings (gates, arches, tunnels, doorways) ----

/** Does the segment from p along axis `ax` (0 = x, 2 = z) over length len hit a triangle? */
function rayHits(t, px, py, pz, ax, len) {
  const dx = ax === 0 ? len : 0,
    dz = ax === 2 ? len : 0;
  for (let i = 0; i < t.length; i += 9) {
    const e1x = t[i + 3] - t[i],
      e1y = t[i + 4] - t[i + 1],
      e1z = t[i + 5] - t[i + 2];
    const e2x = t[i + 6] - t[i],
      e2y = t[i + 7] - t[i + 1],
      e2z = t[i + 8] - t[i + 2];
    // p = d × e2 (d = (dx, 0, dz))
    const qx = -dz * e2y,
      qy = dz * e2x - dx * e2z,
      qz = dx * e2y;
    const det = e1x * qx + e1y * qy + e1z * qz;
    if (Math.abs(det) < 1e-12) continue;
    const inv = 1 / det;
    const sx = px - t[i],
      sy = py - t[i + 1],
      sz = pz - t[i + 2];
    const u = (sx * qx + sy * qy + sz * qz) * inv;
    if (u < 0 || u > 1) continue;
    const rx = sy * e1z - sz * e1y,
      ry = sz * e1x - sx * e1z,
      rz = sx * e1y - sy * e1x;
    const v = (dx * rx + dz * rz) * inv;
    if (v < 0 || u + v > 1) continue;
    const s = (e2x * rx + e2y * ry + e2z * rz) * inv;
    if (s >= 0 && s <= 1) return true;
  }
  return false;
}

/**
 * Looks for a way through the bottom of a model, along north–south (rays
 * along Z) and east–west (rays along X). `scale` converts model units to
 * cells (the kit scale). A way through must be at least 0.2 cells wide.
 * Testing starts 0.15 cells up, so floor plates and low thresholds
 * (which a walker steps over) don't close an opening.
 *
 * @returns {{ through: "ns"|"ew"|"both"|null, clearance: number,
 *             ns: { openHeight: number, clearance: number }, ew: { openHeight: number, clearance: number } }}
 * openHeight is in cells from the floor; clearance is whole levels (an
 * opening at least 0.6 cells tall counts as 1 level: Kenney doors are about
 * 0.65 tall, the mini characters 0.67).
 */
export function detectOpening(tris, scale = 1) {
  const { min, max } = bounds(tris);
  const height = (max[1] - min[1]) * scale;
  const STEP = 0.05,
    COLS = 17,
    MIN_WIDTH = 0.2,
    THRESHOLD = 0.15,
    MIN_OPEN = 0.6;
  const measure = (ax) => {
    const lat = ax === 2 ? 0 : 2; // the axis across the opening
    const span = max[lat] - min[lat];
    const spacing = (span * 0.8 * scale) / (COLS - 1); // cells between columns
    const open = [];
    for (let c = 0; c < COLS; c++) {
      const l = min[lat] + span * (0.1 + (0.8 * c) / (COLS - 1));
      let h = THRESHOLD;
      for (; h < height; h += STEP) {
        const y = min[1] + h / scale;
        const p = ax === 2 ? [l, y, min[2] - 1e-3] : [min[0] - 1e-3, y, l];
        if (rayHits(tris, p[0], p[1], p[2], ax, max[ax] - min[ax] + 2e-3)) break;
      }
      open.push(h >= height ? height : h <= THRESHOLD ? 0 : h - STEP);
    }
    // widest run: the opening must be MIN_WIDTH cells wide at that height
    const k = Math.min(COLS, Math.max(2, Math.ceil(MIN_WIDTH / Math.max(spacing, 1e-6)) + 1));
    let best = 0;
    for (let c = 0; c + k <= COLS; c++) best = Math.max(best, Math.min(...open.slice(c, c + k)));
    const openHeight = Math.round(best * 100) / 100;
    return {
      openHeight,
      clearance: openHeight >= MIN_OPEN ? Math.max(1, Math.floor(openHeight + 1 - MIN_OPEN)) : 0,
    };
  };
  const ns = measure(2),
    ew = measure(0);
  const through = ns.clearance && ew.clearance ? "both" : ns.clearance ? "ns" : ew.clearance ? "ew" : null;
  const clearance =
    through === "both" ? Math.min(ns.clearance, ew.clearance) : (through === "ns" ? ns : ew).clearance;
  return { through, clearance: through ? clearance : 0, ns, ew };
}
