// Free movement in the grid world, Minecraft style (DESIGN.md §10.5).
//
// Movers have float positions and a box (radius r around the feet point,
// height h). The world is read as solid volumes per cell column: blocks,
// props and the closed part of passages fill their cell, a slope fills the
// space under its ramp. Walls and the sides of passage openings are thin
// boxes on cell edges. Movers step up small heights by themselves, jump up
// one block, and fall under gravity. Pure, tested.

import type { Movement } from "./movement";
import { terrainAt } from "./movement";
import { groundAt } from "./ground";
import { footprint, passageThrough, slopeUphill, type WorldIndex } from "./world";

export interface Body {
  x: number;
  y: number;
  z: number;
  /** Half width of the (square) footprint, at most 0.45. */
  r: number;
  h: number;
}

/** Highest rise a mover walks up without jumping (slopes, slabs). */
export const STEP = 0.55;
/** Highest rise a walker can jump onto. */
export const JUMP = 1.25;
export const GRAVITY = 20;

interface Solid {
  bottom: number;
  /** Top at a point inside the cell (slopes vary). */
  top: (x: number, z: number) => number;
  /** Not to be stood on (trees, lamps, gravestones: catalog standOn false). */
  noStand?: boolean;
}

/** Above a no-standing solid, this much more height is kept clear, so nothing perches or drops onto it. */
const PERCH = 1;
interface Box {
  x0: number;
  x1: number;
  y0: number;
  y1: number;
  z0: number;
  z1: number;
}

const WALL = 0.06; // half thickness of a wall

export class Collision {
  private columns = new Map<string, Solid[]>();
  private walls: Box[] = [];

  constructor(readonly index: WorldIndex) {
    const { world, lookup } = index;
    const addSolid = (x: number, z: number, s: Solid) => {
      const k = `${x},${z}`;
      const list = this.columns.get(k);
      if (list) list.push(s);
      else this.columns.set(k, [s]);
    };
    const addWall = (x: number, y: number, z: number, edge: "n" | "e" | "s" | "w", levels = 1) => {
      const y0 = y,
        y1 = y + levels;
      if (edge === "n") this.walls.push({ x0: x, x1: x + 1, y0, y1, z0: z - WALL, z1: z + WALL });
      if (edge === "s") this.walls.push({ x0: x, x1: x + 1, y0, y1, z0: z + 1 - WALL, z1: z + 1 + WALL });
      if (edge === "w") this.walls.push({ x0: x - WALL, x1: x + WALL, y0, y1, z0: z, z1: z + 1 });
      if (edge === "e") this.walls.push({ x0: x + 1 - WALL, x1: x + 1 + WALL, y0, y1, z0: z, z1: z + 1 });
    };
    for (const p of world.pieces) {
      const item = lookup(p.item);
      if (!item) continue;
      const shape = item.shape;
      if (shape === "wall") {
        const open = item.clearance ?? 0;
        if (item.size[1] > open)
          addWall(
            p.x,
            p.y + open,
            p.z,
            p.edge ?? (["n", "e", "s", "w"] as const)[p.rot]!,
            item.size[1] - open,
          );
        continue;
      }
      if (shape === "block" || shape === "prop" || shape === "passage" || shape === "slope") {
        const [w, h, d] = footprint(item, p.rot);
        const up = slopeUphill(item, p.rot);
        const through = passageThrough(item, p.rot);
        const open = shape === "passage" ? (item.clearance ?? 0) : 0;
        for (let dx = 0; dx < w; dx++)
          for (let dz = 0; dz < d; dz++) {
            const cx = p.x + dx,
              cz = p.z + dz;
            if (shape === "slope") {
              if (!up) {
                addSolid(cx, cz, { bottom: p.y, top: () => p.y + h });
                continue;
              }
              addSolid(cx, cz, {
                bottom: p.y,
                top: (x, z) => {
                  const fx = Math.min(1, Math.max(0, (x - p.x) / w));
                  const fz = Math.min(1, Math.max(0, (z - p.z) / d));
                  return p.y + h * (up === "n" ? 1 - fz : up === "s" ? fz : up === "e" ? fx : 1 - fx);
                },
              });
              continue;
            }
            if (open < h)
              addSolid(cx, cz, {
                bottom: p.y + open,
                top: () => p.y + h,
                ...(item.standOn === false ? { noStand: true } : {}),
              });
            if (open > 0 && through !== "both") {
              // Sides of the opening.
              if (through === "ns") {
                if (dx === 0) addWall(cx, p.y, cz, "w", open);
                if (dx === w - 1) addWall(cx, p.y, cz, "e", open);
              } else {
                if (dz === 0) addWall(cx, p.y, cz, "n", open);
                if (dz === d - 1) addWall(cx, p.y, cz, "s", open);
              }
            }
          }
      }
    }
  }

  /** Corner and centre points of the body's footprint (r ≤ 0.45, so they touch every cell it covers). */
  private points(b: Body): [number, number][] {
    const r = b.r - 0.01;
    return [
      [b.x, b.z],
      [b.x - r, b.z - r],
      [b.x + r, b.z - r],
      [b.x - r, b.z + r],
      [b.x + r, b.z + r],
    ];
  }

  private solidsAt(x: number, z: number): Solid[] {
    return this.columns.get(`${Math.floor(x)},${Math.floor(z)}`) ?? [];
  }

  /** Highest surface at or below `maxY` under the body (the base plate is 0). */
  support(b: Body, maxY = b.y + STEP): number {
    let best = 0;
    for (const [x, z] of this.points(b))
      for (const s of this.solidsAt(x, z)) {
        if (s.noStand) continue;
        const t = s.top(x, z);
        if (t <= maxY && t > best) best = t;
      }
    return best;
  }

  /**
   * Does something solid stick into the body above `y + step`? Returns the
   * highest such top (what it would need to climb), or null if clear.
   */
  obstacle(b: Body, step = STEP): number | null {
    let worst: number | null = null;
    for (const [x, z] of this.points(b))
      for (const s of this.solidsAt(x, z)) {
        const t = s.top(x, z);
        if (s.noStand) {
          // Can't be climbed, nor walked over close above: go round it.
          if (t + PERCH > b.y + step + 1e-6 && s.bottom < b.y + b.h - 1e-6) return Infinity;
          continue;
        }
        if (t > b.y + step + 1e-6 && s.bottom < b.y + b.h - 1e-6 && (worst === null || t > worst)) worst = t;
      }
    const y0 = b.y + Math.min(step, 0.05),
      y1 = b.y + b.h;
    for (const w of this.walls)
      if (
        b.x + b.r > w.x0 &&
        b.x - b.r < w.x1 &&
        b.z + b.r > w.z0 &&
        b.z - b.r < w.z1 &&
        y1 > w.y0 &&
        y0 < w.y1
      )
        return Infinity;
    return worst;
  }

  /** Inside the world, with ground under the whole body: the painted ground is the local boundary (§10.8). */
  inBounds(b: Body): boolean {
    const s = this.index.world.size;
    if (b.y < 0 || b.y + b.h > s.y + 1) return false;
    for (const [x, z] of [
      [b.x - b.r, b.z - b.r],
      [b.x + b.r, b.z - b.r],
      [b.x - b.r, b.z + b.r],
      [b.x + b.r, b.z + b.r],
    ] as const)
      if (groundAt(this.index.world, Math.floor(x), Math.floor(z)) === null) return false;
    return true;
  }

  /** Terrain under the body's centre for the given standing height. */
  terrain(b: Body, standY: number): string {
    return terrainAt(this.index, { x: Math.floor(b.x), y: Math.floor(standY + 1e-6), z: Math.floor(b.z) });
  }
}

const TERRAIN_OK: Record<Exclude<Movement, "fly">, (t: string) => boolean> = {
  walk: (t) => t !== "water" && t !== "river",
  hop: (t) => t !== "water" && t !== "river",
  drive: (t) => t === "road",
  sail: (t) => t === "water" || t === "river",
  swim: (t) => t === "water" || t === "river",
};
/** Deepest drop a mover walks off on purpose. */
const MAX_DROP: Record<Exclude<Movement, "fly">, number> = {
  walk: 2.2,
  hop: 2.2,
  drive: 0.6,
  sail: 0.6,
  swim: 0.6,
};

export type Blocked = { climb: number } | "no";

/**
 * Can a ground mover go to `to` from where it is now (`b`)? Ok, or blocked:
 * by something it could jump onto (`climb` is its top), or not at all.
 */
export function tryGround(
  col: Collision,
  b: Body,
  to: Body,
  movement: Exclude<Movement, "fly">,
  onGround: boolean,
): true | Blocked {
  if (!col.inBounds(to)) return "no";
  const top = col.obstacle(to);
  if (top !== null)
    return top - b.y <= JUMP && col.obstacle({ ...to, y: top }) === null ? { climb: top } : "no";
  const stand = col.support(to);
  if (onGround && b.y - stand > MAX_DROP[movement]) return "no";
  if (!TERRAIN_OK[movement](col.terrain(to, stand))) return "no";
  return true;
}

/** Can a flyer be at `to`? */
export function freeAir(col: Collision, to: Body): boolean {
  return col.inBounds(to) && col.obstacle(to, 0) === null;
}
