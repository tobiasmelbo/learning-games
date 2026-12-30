// Ground terrain mesh (DESIGN.md §10.8), built from world.ground:
// - a top surface, 4×4 quads per cell, colours blended softly across types,
//   outer corners of the ground rounded, water cells dipping into a basin;
// - side walls (soil over stone, tapering in) wherever ground ends: the
//   floating-island look follows whatever shape the player paints;
// - a water surface with a small shader: waves, shallow/deep colour, foam;
// - a faint build grid, and the buildable area while painting ground.
// Generated from the grid alone (no textures), rebuilt when ground changes.

import * as THREE from "three";
import { groundAt, unlockedArea, type GroundGrid, type GroundType } from "./ground";

// Vertex positions across a cell: packed near the edges, so colour borders
// between ground types stay crisp while banks and corners stay smooth.
const T = [0, 0.08, 0.3, 0.5, 0.7, 0.92, 1];
const R = T.length - 1; // quads per cell side
const DEPTH = 0.42; // deepest water bed
export const WATER_Y = -0.12; // water surface

/**
 * The water's swell at (x, z) at `seconds` (the shader's uTime), above
 * WATER_Y, away from the shore (where it calms to nothing). The water's
 * vertex shader moves the surface by this, and lily pads ride it (props.ts).
 */
export const SWELL = { kx: 2.3, wx: 1.4, kz: 1.9, wz: 1.1, a: 0.01 } as const;
export const waterSwell = (x: number, z: number, s: number): number =>
  (Math.sin(x * SWELL.kx + s * SWELL.wx) + Math.sin(z * SWELL.kz - s * SWELL.wz)) * SWELL.a;
/** The swell's slope there: how much it rises per cell along x and along z. */
export const waterSlope = (x: number, z: number, s: number): [number, number] => [
  Math.cos(x * SWELL.kx + s * SWELL.wx) * SWELL.kx * SWELL.a,
  Math.cos(z * SWELL.kz - s * SWELL.wz) * SWELL.kz * SWELL.a,
];
const ROUND = 0.4; // outer corner radius
const SOIL = 0.6; // soil band under the surface
const STONE = 1.5; // bottom of the stone band
const TAPER = 0.25; // how far the stone tucks in

const TOP: Record<GroundType, number> = {
  grass: 0x6cb948,
  sand: 0xe6d29b,
  water: 0xcdb57e, // shore colour for land next to water
  mars: 0xc96a3f,
  snow: 0xf2f6fa,
  rock: 0x8e9298,
};
const SOIL_COLOUR: Record<GroundType, number> = {
  grass: 0x9a6b45,
  sand: 0xb48a5a,
  water: 0x9a6b45,
  mars: 0x8e3f25,
  snow: 0x8f6a4c,
  rock: 0x6f737a,
};
const STONE_COLOUR = 0x7d8189;
const VARY: Record<GroundType, number> = {
  grass: 0.2,
  sand: 0.1,
  water: 0.08,
  mars: 0.16,
  snow: 0.05,
  rock: 0.18,
};
const BED_DEEP = 0x5f8a78;

const col = (hex: number) => new THREE.Color().setHex(hex);
const TOP_C = Object.fromEntries(Object.entries(TOP).map(([k, v]) => [k, col(v)])) as Record<
  GroundType,
  THREE.Color
>;

/** Smooth value noise in [0, 1), for gentle colour variation. */
function noise(x: number, z: number): number {
  const h = (i: number, j: number) => {
    const s = Math.sin(i * 127.1 + j * 311.7) * 43758.5453;
    return s - Math.floor(s);
  };
  const ix = Math.floor(x),
    iz = Math.floor(z);
  const fx = x - ix,
    fz = z - iz;
  const ux = fx * fx * (3 - 2 * fx),
    uz = fz * fz * (3 - 2 * fz);
  const a = h(ix, iz),
    b = h(ix + 1, iz),
    c = h(ix, iz + 1),
    d = h(ix + 1, iz + 1);
  return a + (b - a) * ux + (c - a) * uz + (a - b - c + d) * ux * uz;
}

const smooth = (e0: number, e1: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - e0) / (e1 - e0)));
  return t * t * (3 - 2 * t);
};

export class Terrain {
  readonly group = new THREE.Group();
  private top: THREE.Mesh;
  private sides: THREE.Mesh;
  private water: THREE.Mesh;
  private grid: THREE.LineSegments;
  private area: THREE.LineSegments;
  private cursor: THREE.LineLoop;
  /** Shade over the world outside the buildable square, while painting. */
  private shade: THREE.Mesh;
  readonly waterMaterial: THREE.ShaderMaterial;
  private key = "";

  constructor() {
    // Pushed back a little in depth: flat floor tiles at level 0 (roads,
    // paths, a few with no thickness at all) must win over the ground they lie on.
    const lambert = new THREE.MeshLambertMaterial({
      vertexColors: true,
      polygonOffset: true,
      polygonOffsetFactor: 1,
      polygonOffsetUnits: 2,
    });
    this.top = new THREE.Mesh(new THREE.BufferGeometry(), lambert);
    this.top.receiveShadow = true;
    this.sides = new THREE.Mesh(new THREE.BufferGeometry(), lambert);
    this.sides.receiveShadow = true;
    this.waterMaterial = waterMaterial();
    this.water = new THREE.Mesh(new THREE.BufferGeometry(), this.waterMaterial);
    this.water.renderOrder = 1;
    this.grid = new THREE.LineSegments(
      new THREE.BufferGeometry(),
      new THREE.LineBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.13, depthWrite: false }),
    );
    this.grid.visible = false;
    this.area = new THREE.LineSegments(
      new THREE.BufferGeometry(),
      new THREE.LineBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.55, depthWrite: false }),
    );
    this.area.visible = false;
    const sq = new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(0.04, 0, 0.04),
      new THREE.Vector3(0.96, 0, 0.04),
      new THREE.Vector3(0.96, 0, 0.96),
      new THREE.Vector3(0.04, 0, 0.96),
    ]);
    this.cursor = new THREE.LineLoop(
      sq,
      new THREE.LineBasicMaterial({ color: 0xffffff, transparent: true, depthTest: false }),
    );
    this.cursor.renderOrder = 3;
    this.cursor.visible = false;
    this.shade = new THREE.Mesh(
      new THREE.BufferGeometry(),
      new THREE.MeshBasicMaterial({ color: 0x1c263a, transparent: true, opacity: 0.28, depthWrite: false }),
    );
    this.shade.renderOrder = 2;
    this.shade.visible = false;
    this.group.add(this.top, this.sides, this.water, this.grid, this.area, this.cursor, this.shade);
  }

  get hasWater(): boolean {
    return this.water.geometry.getAttribute("position")?.count > 0;
  }

  /** Rebuilds if the ground (or buildable area) changed. */
  update(world: GroundGrid, unlocked: number) {
    const key = `${world.size.x}x${world.size.z}:${unlocked}:${world.ground}`;
    if (key === this.key) return;
    this.key = key;
    const b = new Builder(world);
    b.build();
    swap(this.top, b.top);
    swap(this.sides, b.sides);
    swap(this.water, b.water);
    swap(this.grid, b.gridLines());
    swap(this.area, b.areaLines(unlocked));
    swap(this.shade, b.outside(unlocked));
  }

  /** Build grid over the ground; buildable area while painting ground. */
  setOverlay(grid: boolean, area: boolean) {
    this.grid.visible = grid;
    this.area.visible = area;
    this.shade.visible = area;
  }

  setCursor(cell: { x: number; z: number } | null, ok: boolean) {
    this.cursor.visible = !!cell;
    if (!cell) return;
    this.cursor.position.set(cell.x, 0.03, cell.z);
    (this.cursor.material as THREE.LineBasicMaterial).color.setHex(ok ? 0xffffff : 0xff5a4e);
  }

  tick(seconds: number) {
    this.waterMaterial.uniforms.uTime!.value = seconds;
  }
}

function swap(obj: THREE.Mesh | THREE.LineSegments, geo: THREE.BufferGeometry) {
  obj.geometry.dispose();
  obj.geometry = geo;
}

interface Arrays {
  pos: number[];
  col: number[];
  nor: number[];
  idx: number[];
  extra?: number[];
}
const arrays = (extra = false): Arrays => ({
  pos: [],
  col: [],
  nor: [],
  idx: [],
  ...(extra ? { extra: [] } : {}),
});

function geometry(a: Arrays, extraName?: string): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(a.pos, 3));
  if (a.col.length) g.setAttribute("color", new THREE.Float32BufferAttribute(a.col, 3));
  if (a.nor.length) g.setAttribute("normal", new THREE.Float32BufferAttribute(a.nor, 3));
  if (a.extra && extraName) g.setAttribute(extraName, new THREE.Float32BufferAttribute(a.extra, 1));
  g.setIndex(a.idx);
  g.computeBoundingSphere();
  return g;
}

class Builder {
  top!: THREE.BufferGeometry;
  sides!: THREE.BufferGeometry;
  water!: THREE.BufferGeometry;

  constructor(private w: GroundGrid) {}

  private g = (x: number, z: number) => groundAt(this.w, x, z);

  /** Distance from a point in water cell (cx,cz) to the nearest non-water cell, capped at 1. */
  private shore(px: number, pz: number, cx: number, cz: number): number {
    if (this.g(cx, cz) !== "water") return 0;
    let best = 1;
    for (let dx = -1; dx <= 1; dx++)
      for (let dz = -1; dz <= 1; dz++) {
        if (!dx && !dz) continue;
        if (this.g(cx + dx, cz + dz) === "water") continue;
        const qx = Math.max(cx + dx, Math.min(px, cx + dx + 1));
        const qz = Math.max(cz + dz, Math.min(pz, cz + dz + 1));
        best = Math.min(best, Math.hypot(px - qx, pz - qz));
      }
    return best;
  }

  private height(px: number, pz: number, cx: number, cz: number): number {
    if (this.g(cx, cz) !== "water") return 0;
    return -DEPTH * smooth(0, 0.6, this.shore(px, pz, cx, cz));
  }

  /** Pulls a cell-local point onto the rounded outline at the cell's outer corners. */
  private rounded(cx: number, cz: number, fx: number, fz: number): [number, number] {
    return this.roundedWithNormal(cx, cz, fx, fz).p;
  }

  /**
   * As `rounded`, and when the point lies on a rounded corner, the curve's
   * outward direction there (walls shade and tuck in along it, so the two
   * walls sharing a corner meet without a seam).
   */
  private roundedWithNormal(
    cx: number,
    cz: number,
    fx: number,
    fz: number,
  ): { p: [number, number]; n: [number, number] | null } {
    let normal: [number, number] | null = null;
    for (const sx of [0, 1])
      for (const sz of [0, 1]) {
        const nx = this.g(cx + (sx ? 1 : -1), cz);
        const nz = this.g(cx, cz + (sz ? 1 : -1));
        if (nx || nz) continue;
        const ax = sx ? 1 - fx : fx;
        const az = sz ? 1 - fz : fz;
        if (ax >= ROUND || az >= ROUND) continue;
        const vx = ax - ROUND,
          vz = az - ROUND;
        const len = Math.hypot(vx, vz);
        if (len <= ROUND) continue;
        const nax = ROUND + (vx * ROUND) / len;
        const naz = ROUND + (vz * ROUND) / len;
        fx = sx ? 1 - nax : nax;
        fz = sz ? 1 - naz : naz;
        // Outward from the corner's circle centre (local axes flip with the corner).
        normal = [((sx ? -1 : 1) * vx) / len, ((sz ? -1 : 1) * vz) / len];
      }
    return { p: [fx, fz], n: normal };
  }

  /** Colour of the top surface at a point, blending neighbouring ground types. */
  private colour(px: number, pz: number, cx: number, cz: number, out: THREE.Color) {
    const own = this.g(cx, cz)!;
    if (own === "water") {
      const d = smooth(0, 0.7, this.shore(px, pz, cx, cz));
      out.copy(TOP_C.water).lerp(col(BED_DEEP), d);
    } else {
      out.setRGB(0, 0, 0);
      let n = 0;
      const tmp = new THREE.Color();
      // Samples close to the point: a vertex on a border is half each type.
      for (const [ox, oz] of [
        [-0.02, -0.02],
        [0.02, -0.02],
        [-0.02, 0.02],
        [0.02, 0.02],
      ] as const) {
        const sx = Math.floor(px + ox),
          sz = Math.floor(pz + oz);
        const t = this.g(sx, sz) ?? own;
        tmp.copy(TOP_C[t]);
        out.add(tmp);
        n++;
      }
      out.multiplyScalar(1 / n);
    }
    // Patchy variation (stronger on grass and rock), and a faint checker so cells read without lines.
    const amp = VARY[own];
    const v = 1 - amp / 2 + noise(px * 0.45, pz * 0.45) * amp + (noise(px * 2.7, pz * 2.7) - 0.5) * amp * 0.5;
    const checker = own !== "water" && (cx + cz) % 2 === 0 ? 0.955 : 1;
    out.multiplyScalar(v * checker);
    // A little yellow in the brighter grass patches
    if (own === "grass") out.r += (noise(px * 0.3 + 5, pz * 0.3) - 0.5) * 0.06;
  }

  build() {
    const top = arrays();
    const water = arrays(true);
    const walls: { cx: number; cz: number; edge: "n" | "e" | "s" | "w" }[] = [];
    const c = new THREE.Color();
    const { x: W, z: D } = this.w.size;
    for (let cz = 0; cz < D; cz++)
      for (let cx = 0; cx < W; cx++) {
        const t = this.g(cx, cz);
        if (!t) continue;
        // Top surface
        const base = top.pos.length / 3;
        for (let j = 0; j <= R; j++)
          for (let i = 0; i <= R; i++) {
            const [fx, fz] = this.rounded(cx, cz, T[i]!, T[j]!);
            const px = cx + fx,
              pz = cz + fz;
            const h = this.height(px, pz, cx, cz);
            top.pos.push(px, h, pz);
            const e = 0.05;
            const nx = this.height(px - e, pz, cx, cz) - this.height(px + e, pz, cx, cz);
            const nz = this.height(px, pz - e, cx, cz) - this.height(px, pz + e, cx, cz);
            const n = new THREE.Vector3(nx, 2 * e, nz).normalize();
            top.nor.push(n.x, n.y, n.z);
            this.colour(px, pz, cx, cz, c);
            top.col.push(c.r, c.g, c.b);
          }
        quads(top.idx, base);
        // Water surface over water cells
        if (t === "water") {
          const wb = water.pos.length / 3;
          for (let j = 0; j <= R; j++)
            for (let i = 0; i <= R; i++) {
              const [fx, fz] = this.rounded(cx, cz, T[i]!, T[j]!);
              const px = cx + fx,
                pz = cz + fz;
              water.pos.push(px, WATER_Y, pz);
              water.extra!.push(this.shore(px, pz, cx, cz));
            }
          quads(water.idx, wb);
        }
        // Walls where the ground ends
        if (!this.g(cx, cz - 1)) walls.push({ cx, cz, edge: "n" });
        if (!this.g(cx + 1, cz)) walls.push({ cx, cz, edge: "e" });
        if (!this.g(cx, cz + 1)) walls.push({ cx, cz, edge: "s" });
        if (!this.g(cx - 1, cz)) walls.push({ cx, cz, edge: "w" });
      }
    this.top = geometry(top);
    this.water = geometry(water, "aShore");
    this.sides = this.buildWalls(walls);
  }

  /**
   * Points along a cell edge (after rounding), going round the cell clockwise
   * seen from above, each with the curve's outward direction where it's on a
   * rounded corner.
   */
  private edgePoints(
    cx: number,
    cz: number,
    edge: "n" | "e" | "s" | "w",
  ): { x: number; z: number; n: [number, number] | null }[] {
    const out: { x: number; z: number; n: [number, number] | null }[] = [];
    for (let k = 0; k <= R; k++) {
      const s = T[k]!;
      const [fx, fz] = edge === "n" ? [s, 0] : edge === "e" ? [1, s] : edge === "s" ? [1 - s, 1] : [0, 1 - s];
      const { p, n } = this.roundedWithNormal(cx, cz, fx, fz);
      out.push({ x: cx + p[0], z: cz + p[1], n });
    }
    return out;
  }

  private buildWalls(walls: { cx: number; cz: number; edge: "n" | "e" | "s" | "w" }[]): THREE.BufferGeometry {
    const NORMAL = { n: [0, -1], e: [1, 0], s: [0, 1], w: [-1, 0] } as const;
    const key = (x: number, z: number) => `${x.toFixed(3)},${z.toFixed(3)}`;
    // Outward direction per outline point: the sum of the normals of the walls meeting there.
    const out = new Map<string, [number, number]>();
    for (const w of walls)
      for (const { x, z } of this.edgePoints(w.cx, w.cz, w.edge)) {
        const k = key(x, z);
        const o = out.get(k) ?? [0, 0];
        const n = NORMAL[w.edge];
        out.set(k, [o[0] + n[0], o[1] + n[1]]);
      }
    const a = arrays();
    const soil = new THREE.Color(),
      stone = col(STONE_COLOUR);
    for (const w of walls) {
      const t = this.g(w.cx, w.cz)!;
      soil.setHex(SOIL_COLOUR[t]);
      const pts = this.edgePoints(w.cx, w.cz, w.edge);
      const n = NORMAL[w.edge];
      // Four rings: top edge and soil line (soil), then soil line and tucked-in bottom (stone),
      // so the two bands meet in a crisp line.
      const base = a.pos.length / 3;
      for (const { x, z, n: curve } of pts) {
        // On a rounded corner: straight in along the curve, shaded by it.
        // Elsewhere a mitred inset: at sharp corners move further, so the
        // tapered stone stays inside both walls.
        let sx: number, sz: number, mitre: number;
        if (curve) {
          [sx, sz] = curve;
          mitre = TAPER;
        } else {
          const o = out.get(key(x, z)) ?? [n[0], n[1]];
          const len = Math.hypot(o[0], o[1]) || 1;
          sx = o[0] / len;
          sz = o[1] / len;
          mitre = TAPER / Math.max(0.5, sx * n[0] + sz * n[1]);
        }
        const ix = -sx * mitre,
          iz = -sz * mitre;
        const [nx, nz] = curve ?? [n[0], n[1]];
        const h = this.height(x, z, w.cx, w.cz);
        const dark = 0.92 + noise(x * 2, z * 2) * 0.12;
        a.pos.push(x, h, z, x, -SOIL, z, x, -SOIL, z, x + ix, -STONE, z + iz);
        a.nor.push(nx, 0, nz, nx, 0, nz, nx, 0.15, nz, nx, 0.15, nz);
        a.col.push(soil.r * dark, soil.g * dark, soil.b * dark);
        a.col.push(soil.r * 0.82 * dark, soil.g * 0.82 * dark, soil.b * 0.82 * dark);
        a.col.push(stone.r * dark, stone.g * dark, stone.b * dark);
        a.col.push(stone.r * 0.78, stone.g * 0.78, stone.b * 0.78);
      }
      for (let k = 0; k < R; k++) {
        const p = base + k * 4,
          q = base + (k + 1) * 4;
        // Faces point outward: the edge runs clockwise seen from above.
        a.idx.push(p, q, p + 1, q, q + 1, p + 1);
        a.idx.push(p + 2, q + 2, p + 3, q + 2, q + 3, p + 3);
      }
    }
    return geometry(a);
  }

  gridLines(): THREE.BufferGeometry {
    const pos: number[] = [];
    const { x: W, z: D } = this.w.size;
    const land = (x: number, z: number) => {
      const t = this.g(x, z);
      return !!t && t !== "water";
    };
    for (let z = 0; z <= D; z++)
      for (let x = 0; x < W; x++) if (land(x, z) || land(x, z - 1)) pos.push(x, 0.006, z, x + 1, 0.006, z);
    for (let x = 0; x <= W; x++)
      for (let z = 0; z < D; z++) if (land(x, z) || land(x - 1, z)) pos.push(x, 0.006, z, x, 0.006, z + 1);
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    return g;
  }

  /** A frame of quads over the world outside the buildable square (slightly above ground and water). */
  outside(unlocked: number): THREE.BufferGeometry {
    const { min, max } = unlockedArea(this.w, unlocked);
    const { x: W, z: D } = this.w.size;
    const pos: number[] = [];
    const idx: number[] = [];
    const y = 0.03;
    const quad = (x0: number, z0: number, x1: number, z1: number) => {
      if (x1 <= x0 || z1 <= z0) return;
      const b = pos.length / 3;
      pos.push(x0, y, z0, x1, y, z0, x1, y, z1, x0, y, z1);
      idx.push(b, b + 2, b + 1, b, b + 3, b + 2);
    };
    const pad = 0.6; // covers the rounded rim and the top of the walls
    quad(-pad, -pad, W + pad, min);
    quad(-pad, max, W + pad, D + pad);
    quad(-pad, min, min, max);
    quad(max, min, W + pad, max);
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    g.setIndex(idx);
    return g;
  }

  /** Outline of the buildable square and the empty cells inside it. */
  areaLines(unlocked: number): THREE.BufferGeometry {
    const { min, max } = unlockedArea(this.w, unlocked);
    const pos: number[] = [];
    const y = 0.02;
    for (let z = min; z < max; z++)
      for (let x = min; x < max; x++) {
        if (this.g(x, z)) continue;
        // a small cross in each empty cell, so the buildable area reads as a grid of slots
        const m = 0.18;
        pos.push(
          x + 0.5 - m,
          y,
          z + 0.5,
          x + 0.5 + m,
          y,
          z + 0.5,
          x + 0.5,
          y,
          z + 0.5 - m,
          x + 0.5,
          y,
          z + 0.5 + m,
        );
      }
    for (const [x0, z0, x1, z1] of [
      [min, min, max, min],
      [max, min, max, max],
      [max, max, min, max],
      [min, max, min, min],
    ])
      pos.push(x0!, y, z0!, x1!, y, z1!);
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    return g;
  }
}

/** Index buffer for an (R+1)×(R+1) vertex grid starting at `base`. */
function quads(idx: number[], base: number) {
  for (let j = 0; j < R; j++)
    for (let i = 0; i < R; i++) {
      const a = base + j * (R + 1) + i;
      const b = a + 1,
        c = a + R + 1,
        d = c + 1;
      idx.push(a, c, b, b, c, d);
    }
}

/**
 * Stylised water: waves give the surface normals, the sky reflects more at
 * grazing angles, the sun (or moon) leaves crisp glints, light patterns ripple
 * over the shallows, and foam breaks along the shore with a ring that rolls
 * out and fades. `uSun`, `uSunColor`, `uSky*` and `uLight` follow the time of
 * day (scene.ts).
 */
function waterMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    fog: true,
    uniforms: {
      ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog),
      uTime: { value: 0 },
      uDeep: { value: col(0x1f6fb2) },
      uShallow: { value: col(0x44c9cf) },
      uSky: { value: col(0xbfe3f5) },
      uSkyTop: { value: col(0x8ccbf0) },
      uSun: { value: new THREE.Vector3(0.4, 0.8, 0.4).normalize() },
      uSunColor: { value: new THREE.Color(1, 1, 1) },
      uLight: { value: 1 },
    },
    vertexShader: /* glsl */ `
      attribute float aShore;
      uniform float uTime;
      varying float vShore;
      varying vec3 vWorld;
      #include <fog_pars_vertex>
      void main() {
        vShore = aShore;
        vec3 p = position;
        p.y += (sin(p.x * ${SWELL.kx} + uTime * ${SWELL.wx}) + sin(p.z * ${SWELL.kz} - uTime * ${SWELL.wz})) * ${SWELL.a} * smoothstep(0.0, 0.3, aShore);
        vec4 world = modelMatrix * vec4(p, 1.0);
        vWorld = world.xyz;
        vec4 mvPosition = viewMatrix * world;
        gl_Position = projectionMatrix * mvPosition;
        #include <fog_vertex>
      }`,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform vec3 uDeep;
      uniform vec3 uShallow;
      uniform vec3 uSky;
      uniform vec3 uSkyTop;
      uniform vec3 uSun;
      uniform vec3 uSunColor;
      uniform float uLight;
      varying float vShore;
      varying vec3 vWorld;
      #include <fog_pars_fragment>

      float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      float noise(vec2 p) {
        vec2 i = floor(p), f = fract(p);
        vec2 u = f * f * (3.0 - 2.0 * f);
        return mix(mix(hash(i), hash(i + vec2(1, 0)), u.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), u.x), u.y);
      }
      // One travelling wave's slope (d height / d xz).
      vec2 wave(vec2 p, vec2 k, float a, float w) {
        return a * cos(dot(p, k) + uTime * w) * k;
      }

      void main() {
        vec2 p = vWorld.xz;
        // The bed rises above the surface near the shore: the visible
        // waterline is at about SHORE cells from the edge.
        const float SHORE = 0.21;
        float depth = smoothstep(SHORE, 0.95, vShore);
        float calm = smoothstep(SHORE, 0.5, vShore); // flatter right at the shore

        vec2 g = wave(p, vec2(1.7, 0.6), 0.030, 1.4)
               + wave(p, vec2(-0.9, 1.9), 0.024, 1.1)
               + wave(p, vec2(3.7, -2.9), 0.012, 2.3)
               + wave(p, vec2(-4.6, -3.3), 0.009, 2.9)
               + (vec2(noise(p * 3.0 + uTime * 0.6), noise(p * 3.0 - uTime * 0.5 + 7.0)) - 0.5) * 0.12;
        vec3 n = normalize(vec3(-g.x * calm, 1.0, -g.y * calm));
        vec3 v = normalize(cameraPosition - vWorld);

        // Body colour: turquoise shallows to deep blue, a little darker in the troughs.
        vec3 c = mix(uShallow, uDeep, depth);
        c *= 0.92 + 0.16 * n.y * n.y;

        // Light patterns rippling over the shallows.
        float cau = noise(p * 4.0 + vec2(uTime * 0.5, -uTime * 0.4)) + noise(p * 4.0 - vec2(uTime * 0.45, uTime * 0.3) + 3.1);
        cau = smoothstep(1.15, 1.5, cau) * (1.0 - depth * 0.7);
        c += vec3(0.18, 0.22, 0.2) * cau;

        // Sky reflection, stronger at grazing angles.
        vec3 r = reflect(-v, n);
        vec3 sky = mix(uSky, uSkyTop, clamp(r.y, 0.0, 1.0));
        float fres = 0.08 + 0.92 * pow(1.0 - max(dot(n, v), 0.0), 4.0);
        c = mix(c, sky, clamp(fres, 0.0, 0.65));

        // Sun (or moon) glints: crisp, a toon sparkle rather than a smear.
        // The sun is mostly behind the default camera, so a glitter light
        // facing the viewer adds twinkles that the eye reads as sunlight.
        vec3 h = normalize(uSun + v);
        float spec = pow(max(dot(n, h), 0.0), 220.0);
        vec3 glitter = normalize(vec3(-v.x, 0.35, -v.z));
        float tw = pow(max(dot(n, normalize(glitter + v)), 0.0), 900.0);
        tw *= smoothstep(0.8, 0.9, noise(p * 22.0 + vec2(uTime * 1.7, -uTime * 1.3)));
        c += uSunColor * (smoothstep(0.25, 0.6, spec) * 0.9 + smoothstep(0.2, 0.6, tw) * 0.55);

        // Foam: a broken line on the shore, and a ring that rolls out and fades.
        float brk = noise(p * 6.0 + uTime * 0.3);
        float line = 1.0 - smoothstep(SHORE + 0.03, SHORE + 0.09, vShore + (brk - 0.5) * 0.06);
        float t = fract(uTime * 0.22);
        float ring = (1.0 - smoothstep(0.0, 0.03, abs(vShore - (SHORE + 0.08 + t * 0.32)))) * (1.0 - t) * step(0.45, brk);
        float foam = clamp(line + ring * 0.7, 0.0, 1.0);
        c = mix(c, vec3(0.96, 0.99, 1.0), foam * 0.9);

        c *= uLight * uLight; // linear space: square for a perceptual dim
        float alpha = mix(0.62, 0.9, depth) + fres * 0.1 + foam * 0.2;
        gl_FragColor = vec4(c, clamp(alpha, 0.0, 1.0));
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        #include <fog_fragment>
      }`,
  });
}
