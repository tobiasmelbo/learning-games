// Where movers may go (DESIGN.md §10.2 terrain/slopes/passages, §10.5). Pure, tested.

import type { Item } from "../catalog/schema";
import { WorldIndex, edgeKey, passageThrough, slopeUphill, turn, inBounds, type Cell, type Dir } from "./world";

export type Movement = NonNullable<Item["movement"]>;
const STEP: Record<Dir, [number, number]> = { n: [0, -1], e: [1, 0], s: [0, 1], w: [-1, 0] };
const axis = (d: Dir) => (d === "n" || d === "s" ? "ns" : "ew");

/** Terrain of a cell for movers: its floor's or passage's terrain, else plain ground. */
export function terrainAt(index: WorldIndex, c: Cell): string {
  const vol = index.pieceAt(c.x, c.y, c.z, "volume");
  if (vol?.item.shape === "passage" && vol.item.terrain) return vol.item.terrain;
  const floor = index.pieceAt(c.x, c.y, c.z, "floor");
  if (floor?.item.terrain) return floor.item.terrain;
  return "ground";
}

const allowed: Record<Exclude<Movement, "fly">, (t: string) => boolean> = {
  walk: (t) => t !== "water" && t !== "river",
  hop: (t) => t !== "water" && t !== "river",
  drive: (t) => t === "road",
  sail: (t) => t === "water" || t === "river",
  swim: (t) => t === "water" || t === "river",
};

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
  return at.volume === undefined || ["creature", "character", "vehicle"].includes(index.lookup(index.world.pieces[at.volume]!.item)?.shape ?? "");
}

/** Breadth-first search: cells reachable within `radius` steps (for wandering). */
export function reachable(index: WorldIndex, start: Cell, movement: Exclude<Movement, "fly">, radius: number): Map<string, Cell[]> {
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
