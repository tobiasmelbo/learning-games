// Where movers may go (DESIGN.md §10.2 terrain/slopes/passages, §10.5). Pure, tested.

import type { Item } from "../catalog/schema";
import { groundAt } from "./ground";
import {
  WorldIndex,
  edgeKey,
  footprint,
  passageThrough,
  roadExits,
  slopeUphill,
  turn,
  inBounds,
  type Cell,
  type Dir,
} from "./world";

export type Movement = NonNullable<Item["movement"]>;
export const STEP: Record<Dir, [number, number]> = { n: [0, -1], e: [1, 0], s: [0, 1], w: [-1, 0] };
const axis = (d: Dir) => (d === "n" || d === "s" ? "ns" : "ew");

/** Terrain of a cell for movers: its floor's or passage's terrain, else plain ground. */
export function terrainAt(index: WorldIndex, c: Cell): string {
  const vol = index.pieceAt(c.x, c.y, c.z, "volume");
  if (vol?.item.shape === "passage" && vol.item.terrain) return vol.item.terrain;
  const floor = index.pieceAt(c.x, c.y, c.z, "floor");
  if (floor) return floor.item.terrain ?? "ground";
  // Level 0 with nothing on it: the painted ground (§10.8).
  if (c.y === 0 && groundAt(index.world, c.x, c.z) === "water") return "water";
  return "ground";
}

const allowed: Record<Exclude<Movement, "fly">, (t: string) => boolean> = {
  walk: (t) => t !== "water" && t !== "river",
  hop: (t) => t !== "water" && t !== "river",
  drive: (t) => t === "road",
  sail: (t) => t === "water" || t === "river",
  swim: (t) => t === "water" || t === "river",
};

/** The road tile in a cell, if any (a floor with `exits`). */
function roadIn(index: WorldIndex, c: Cell) {
  const floor = index.pieceAt(c.x, c.y, c.z, "floor");
  return floor?.item.exits ? floor : null;
}

/** Does cell c's road open towards d? Cells without a road tile don't restrict. */
export function roadOpen(index: WorldIndex, c: Cell, d: Dir): boolean {
  const road = roadIn(index, c);
  return !road || roadExits(road.item, road.piece.rot)!.includes(d);
}

/** Is the edge between c and its neighbour in direction d blocked by a wall without a doorway? */
function wallBlocks(index: WorldIndex, c: Cell, d: Dir): boolean {
  const i = index.edges.get(edgeKey(c.x, c.y, c.z, d));
  if (i === undefined) return false;
  const item = index.lookup(index.world.pieces[i]!.item);
  return !item?.clearance;
}

/** Can a ground mover occupy cell c, arriving while moving in direction d? */
function enterable(index: WorldIndex, c: Cell, d: Dir, movement: Exclude<Movement, "fly">): boolean {
  if (!inBounds(index.world, c)) return false;
  if (c.y === 0 && groundAt(index.world, c.x, c.z) === null) return false;
  const vol = index.pieceAt(c.x, c.y, c.z, "volume");
  if (vol) {
    const shape = vol.item.shape;
    if (shape === "passage") {
      const through = passageThrough(vol.item, vol.piece.rot);
      if (!(through === "both" || through === axis(d))) return false;
      if (c.y - vol.piece.y >= (vol.item.clearance ?? 0)) return false;
    } else if (shape === "slope") {
      const up = slopeUphill(vol.item, vol.piece.rot);
      if (!up || axis(up) !== axis(d)) return false;
    } else if (!["creature", "character", "vehicle"].includes(shape)) return false;
  }
  if (!vol || vol.item.shape !== "slope") if (!index.standable(c.x, c.y, c.z)) return false;
  return allowed[movement](terrainAt(index, c));
}

/**
 * Cells a ground mover can step to from `c`. Slopes connect levels: from a
 * slope cell moving uphill you reach the next cell one level up; moving
 * downhill into a slope you go one level down.
 */
export function neighbours(index: WorldIndex, c: Cell, movement: Exclude<Movement, "fly">): Cell[] {
  const out: Cell[] = [];
  const here = index.pieceAt(c.x, c.y, c.z, "volume");
  const hereUp = here?.item.shape === "slope" ? slopeUphill(here.item, here.piece.rot) : null;
  for (const d of ["n", "e", "s", "w"] as Dir[]) {
    if (hereUp && axis(d) !== axis(hereUp)) continue; // can't leave a slope sideways
    if (wallBlocks(index, c, d)) continue;
    const [dx, dz] = STEP[d];
    const flat = { x: c.x + dx, y: c.y, z: c.z + dz };
    // Vehicles follow the road: out through an opening, in through one facing back.
    if (movement === "drive" && (!roadOpen(index, c, d) || !roadOpen(index, flat, turn(d, 2)))) continue;
    // Leaving a slope at its high end: one level up.
    if (hereUp === d) {
      const upCell = { ...flat, y: c.y + 1 };
      if (enterable(index, upCell, d, movement)) out.push(upCell);
      continue;
    }
    if (enterable(index, flat, d, movement)) {
      const vol = index.pieceAt(flat.x, flat.y, flat.z, "volume");
      const up = vol?.item.shape === "slope" ? slopeUphill(vol.item, vol.piece.rot) : null;
      // Enter a slope only at its low end (moving uphill) — the high end is a level up.
      if (!up || up === d) out.push(flat);
      continue;
    }
    // Going down: a slope one level below whose high end faces us.
    if (c.y > 0) {
      const down = { ...flat, y: c.y - 1 };
      const vol = index.pieceAt(down.x, down.y, down.z, "volume");
      const up = vol?.item.shape === "slope" ? slopeUphill(vol.item, vol.piece.rot) : null;
      if (up && up === turn(d, 2) && allowed[movement](terrainAt(index, down))) out.push(down);
    }
  }
  return out;
}

/** Free air cell for flyers. */
export function airFree(index: WorldIndex, c: Cell): boolean {
  if (!inBounds(index.world, c)) return false;
  const at = index.at(c.x, c.y, c.z);
  return (
    at.volume === undefined ||
    ["creature", "character", "vehicle"].includes(
      index.lookup(index.world.pieces[at.volume]!.item)?.shape ?? "",
    )
  );
}

/** Breadth-first search: cells reachable within `radius` steps (for wandering). */
export function reachable(
  index: WorldIndex,
  start: Cell,
  movement: Exclude<Movement, "fly">,
  radius: number,
): Map<string, Cell[]> {
  const k = (c: Cell) => `${c.x},${c.y},${c.z}`;
  const paths = new Map<string, Cell[]>([[k(start), []]]);
  let frontier = [start];
  for (let r = 0; r < radius && frontier.length; r++) {
    const next: Cell[] = [];
    for (const c of frontier)
      for (const n of neighbours(index, c, movement)) {
        if (paths.has(k(n))) continue;
        paths.set(k(n), [...paths.get(k(c))!, n]);
        next.push(n);
      }
    frontier = next;
  }
  return paths;
}

/**
 * The way to the nearest cell `good` accepts, within `radius` steps
 * (breadth first, DECISIONS.md 137): the cells after `start`, or null if none
 * is in reach. A fighter's way to a foe, round walls and through gates.
 */
export function pathTo(
  index: WorldIndex,
  start: Cell,
  movement: Exclude<Movement, "fly">,
  radius: number,
  good: (c: Cell) => boolean,
): Cell[] | null {
  if (good(start)) return [];
  const k = (c: Cell) => `${c.x},${c.y},${c.z}`;
  const from = new Map<string, Cell | null>([[k(start), null]]);
  let frontier = [start];
  for (let r = 0; r < radius && frontier.length; r++) {
    const next: Cell[] = [];
    for (const c of frontier)
      for (const n of neighbours(index, c, movement)) {
        if (from.has(k(n))) continue;
        from.set(k(n), c);
        if (good(n)) {
          const path = [n];
          for (let p = from.get(k(n)); p && p !== start; p = from.get(k(p))) path.unshift(p);
          return path;
        }
        next.push(n);
      }
    frontier = next;
  }
  return null;
}

/** One cell of a vehicle's route: entered moving `dir`, left moving `next`. */
export interface RouteStep {
  cell: Cell;
  dir: Dir;
  next: Dir;
}

/** The direction from cell a to its neighbour b. */
const dirTo = (a: Cell, b: Cell): Dir => (b.x > a.x ? "e" : b.x < a.x ? "w" : b.z > a.z ? "s" : "n");

/**
 * A vehicle's way along the road (§10.5): from `start`, moving `heading`, up
 * to `n` cells. At a junction it picks a way, going straight more often than
 * turning, and never back the way it came; at a dead end it turns around.
 */
export function driveRoute(
  index: WorldIndex,
  start: Cell,
  heading: Dir,
  n: number,
  rand: () => number = Math.random,
): RouteStep[] {
  const steps: RouteStep[] = [];
  let c = start;
  let d = heading;
  for (let i = 0; i < n; i++) {
    const out = neighbours(index, c, "drive").map((cell) => ({ cell, d: dirTo(c, cell) }));
    const ahead = out.filter((o) => o.d !== turn(d, 2));
    let pick = ahead.length ? null : out.find((o) => o.d === turn(d, 2));
    if (ahead.length) {
      const weight = (o: { d: Dir }) => (o.d === d ? 3 : 1);
      let r = rand() * ahead.reduce((sum, o) => sum + weight(o), 0);
      pick = ahead.find((o) => (r -= weight(o)) < 0) ?? ahead.at(-1)!;
    }
    if (!pick) break;
    const last = steps.at(-1);
    if (last) last.next = pick.d;
    steps.push({ cell: pick.cell, dir: pick.d, next: pick.d });
    c = pick.cell;
    d = pick.d;
  }
  return steps;
}

/** How far right of the middle vehicles keep, in cells. */
export const LANE = 0.2;

/**
 * Where a vehicle aims in a route cell: in the right-hand lane, and at a turn
 * where the lane it's in meets the lane it turns into.
 */
export function lanePoint(step: RouteStep): { x: number; z: number } {
  const [rx, rz] = STEP[turn(step.dir, 1)];
  let x = step.cell.x + 0.5 + rx * LANE;
  let z = step.cell.z + 0.5 + rz * LANE;
  if (step.next === turn(step.dir, 2)) return { x: step.cell.x + 0.5, z: step.cell.z + 0.5 };
  if (step.next !== step.dir) {
    const [nx, nz] = STEP[turn(step.next, 1)];
    x += nx * LANE;
    z += nz * LANE;
  }
  return { x, z };
}

/** A road cell's openings for build mode: each, and whether the next cell's road meets it. */
export function roadMarks(index: WorldIndex): { cell: Cell; exits: { d: Dir; linked: boolean }[] }[] {
  const out: { cell: Cell; exits: { d: Dir; linked: boolean }[] }[] = [];
  index.world.pieces.forEach((p) => {
    const item = index.lookup(p.item);
    const exits = item && roadExits(item, p.rot);
    if (!item || !exits) return;
    const [fw, , fd] = footprint(item, p.rot);
    for (let x = p.x; x < p.x + fw; x++)
      for (let z = p.z; z < p.z + fd; z++) {
        const cell = { x, y: p.y, z };
        out.push({
          cell,
          exits: exits.map((e) => {
            const [dx, dz] = STEP[e];
            const next = { x: x + dx, y: p.y, z: z + dz };
            const road = roadIn(index, next);
            return { d: e, linked: !!road && roadExits(road.item, road.piece.rot)!.includes(turn(e, 2)) };
          }),
        });
      }
  });
  return out;
}
