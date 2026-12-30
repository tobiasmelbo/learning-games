// Free movement in the grid world, Minecraft style (DESIGN.md §10.5).
//
// Movers have float positions and a box (radius r around the feet point,
// height h). The world is read as solid volumes per cell column: blocks,
// props and the closed part of passages fill their cell, a slope fills the
// space under its ramp. Walls and the sides of passage openings are thin
// boxes on cell edges. Movers step up small heights by themselves, jump up
// one block, and fall under gravity. Raised floors (a conveyor's belt) are
// low solids; `belt` tells which way one carries what stands on it. Pure, tested.

import type { Movement } from "./movement";
import { terrainAt } from "./movement";
import { groundAt } from "./ground";
import {
  beltDir,
  footprint,
  passageThrough,
  pieceKey,
  slopeUphill,
  type Dir,
  type WorldIndex,
} from "./world";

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
  /** A raised floor (a conveyor): also stepped onto by a mover's nose (`support`'s `ahead`). */
  raised?: boolean;
  /** Its model is lower than its cells (catalog `top`): hopped onto, not stepped up like a stair. */
  low?: boolean;
  /** A spring (catalog `bounce`): its piece's key and how high it throws. */
  spring?: { key: string; up: number };
  /** Can't be jumped onto from beside it, only stepped onto (catalog `climb` false). */
  noClimb?: boolean;
  /** Only stood on from above: what's under it passes (a castle gate's walkway; tall figures go through). */
  deck?: boolean;
}

/** A low prop (a sofa, a bed) is hopped onto once it's this much above the feet: not walked up like a step. */
const LOW_STEP = 0.15;

/** The walking deck over a castle gate or bridge (`climb` false passages): this thick. */
const DECK = 0.05;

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
  /** The walls per cell they touch (for sight lines). */
  private wallCells = new Map<string, Box[]>();
  /** Conveyor belts per cell column: the height of the belt and the way it runs. */
  private belts = new Map<string, { y: number; dir: Dir }[]>();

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
      const w = this.walls.at(-1)!;
      for (let cx = Math.floor(w.x0); cx <= Math.floor(w.x1); cx++)
        for (let cz = Math.floor(w.z0); cz <= Math.floor(w.z1); cz++) {
          const k = `${cx},${cz}`;
          const list = this.wallCells.get(k);
          if (list) list.push(w);
          else this.wallCells.set(k, [w]);
        }
    };
    for (const p of world.pieces) {
      const item = lookup(p.item);
      if (!item) continue;
      const shape = item.shape;
      if (shape === "floor" && item.top) {
        const [w, , d] = footprint(item, p.rot);
        const top = p.y + item.top;
        const dir = beltDir(item, p.rot);
        for (let dx = 0; dx < w; dx++)
          for (let dz = 0; dz < d; dz++) {
            addSolid(p.x + dx, p.z + dz, { bottom: p.y, top: () => top, raised: true });
            if (dir) {
              const k = `${p.x + dx},${p.z + dz}`;
              this.belts.set(k, [...(this.belts.get(k) ?? []), { y: top, dir }]);
            }
          }
        continue;
      }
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
                ...(item.climb === false ? { noClimb: true } : {}),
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
                top: () =>
                  p.y + ((shape === "prop" || shape === "block") && item.top ? Math.min(item.top, h) : h),
                ...((shape === "prop" || shape === "block") && item.top ? { low: true } : {}),
                ...(item.bounce ? { spring: { key: pieceKey(p), up: item.bounce } } : {}),
                ...(item.standOn === false ? { noStand: true } : {}),
                ...(item.climb === false ? { noClimb: true } : {}),
              });
            // A castle gate or bridge in a wall: its top is walked over, along the wall.
            else if (item.climb === false)
              addSolid(cx, cz, { bottom: p.y + h - DECK, top: () => p.y + h, noClimb: true, deck: true });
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

  /**
   * Can a figure with eyes at `a` see `b` (DECISIONS.md 137)? A straight line,
   * looked along every 0.1 cell (walls are 0.12 thick, so none slips
   * through): blocked by walls, blocks and props it passes through at its
   * height there, not by figures, nor by what is under or over it.
   */
  sees(a: { x: number; y: number; z: number }, b: { x: number; y: number; z: number }): boolean {
    const n = Math.ceil(Math.hypot(b.x - a.x, b.z - a.z) / 0.1);
    for (let i = 1; i < n; i++) {
      const t = i / n;
      const x = a.x + (b.x - a.x) * t,
        y = a.y + (b.y - a.y) * t,
        z = a.z + (b.z - a.z) * t;
      for (const s of this.solidsAt(x, z)) if (s.bottom <= y && s.top(x, z) > y && !s.deck) return false;
      for (const w of this.wallCells.get(`${Math.floor(x)},${Math.floor(z)}`) ?? [])
        if (x >= w.x0 && x <= w.x1 && z >= w.z0 && z <= w.z1 && y >= w.y0 && y <= w.y1) return false;
    }
    return true;
  }

  /** The spring it stands on (its middle over one, at its top), if any. */
  spring(b: Body): { key: string; up: number } | null {
    for (const s of this.solidsAt(b.x, b.z))
      if (s.spring && Math.abs(s.top(b.x, b.z) - b.y) < 0.05) return s.spring;
    return null;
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

  /**
   * Highest surface at or below `maxY` under the body (the base plate is 0).
   * `ahead`: more points (a walking mover's nose, which can reach past its
   * body box) that count for raised floors only, so a long animal steps up
   * onto a conveyor when its head gets there, not once it is half inside.
   */
  support(b: Body, maxY = b.y + STEP, ahead: readonly [number, number][] = []): number {
    let best = 0;
    for (const [x, z] of this.points(b))
      for (const s of this.solidsAt(x, z)) {
        if (s.noStand) continue;
        const t = s.top(x, z);
        if (t <= maxY && t > best) best = t;
      }
    for (const [x, z] of ahead)
      for (const s of this.solidsAt(x, z)) {
        const t = s.top(x, z);
        if (s.raised && t <= maxY && t > best) best = t;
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
        if (s.deck && b.y < s.bottom - 1e-6) continue;
        if (s.noStand) {
          // Can't be climbed, nor walked over close above: go round it.
          if (t + PERCH > b.y + step + 1e-6 && s.bottom < b.y + b.h - 1e-6) return Infinity;
          continue;
        }
        const st = s.low ? Math.min(step, LOW_STEP) : step;
        const above = t > b.y + st + 1e-6 && s.bottom < b.y + b.h - 1e-6;
        // Too high to step onto, and not to be jumped onto: like a wall.
        if (above && s.noClimb) return Infinity;
        if (above && (worst === null || t > worst)) worst = t;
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

  /** The top of a conveyor's belt in cell (x, z) on level `y` (floor y … y + 1), or null. */
  beltIn(x: number, z: number, y: number): number | null {
    for (const s of this.belts.get(`${x},${z}`) ?? []) if (s.y >= y && s.y < y + 1) return s.y;
    return null;
  }

  /** The way the belt the body stands on carries it (its middle on a conveyor's top), or null. */
  belt(b: Body): Dir | null {
    for (const s of this.belts.get(`${Math.floor(b.x)},${Math.floor(b.z)}`) ?? [])
      if (Math.abs(b.y - s.y) < 0.02) return s.dir;
    return null;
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
