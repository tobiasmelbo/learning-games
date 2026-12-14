// World model and placement rules (DESIGN.md §10.1–10.2). Pure functions, unit-tested.
//
// A cell can hold, at the same time: one floor (thin, at the bottom), one
// volume piece (block, slope, prop, passage, vehicle, creature, character)
// standing on that floor, or one decor; and walls on its edges.
// Level 0 stands on the world's base plate.

import type { Item } from "../catalog/schema";
import type { Piece, World } from "../storage/schema";

export type Dir = "n" | "e" | "s" | "w";
export const DIRS: readonly Dir[] = ["n", "e", "s", "w"];
export type Rot = 0 | 1 | 2 | 3;

/** Turns a direction clockwise (seen from above) by rot quarter turns. North is -Z. */
export const turn = (d: Dir, rot: number): Dir => DIRS[(DIRS.indexOf(d) + rot) % 4]!;

/** Edge a wall sits on: rot 0 north, then clockwise. */
export const wallEdge = (rot: Rot): Dir => DIRS[rot]!;

export type Slot = "floor" | "volume" | "decor";
export const slotOf = (item: Item): Slot | "wall" =>
  item.shape === "floor" ? "floor" : item.shape === "decor" ? "decor" : item.shape === "wall" ? "wall" : "volume";

/** Footprint at a rotation: [w, h, d] with w/d swapped on odd turns. */
export function footprint(item: Item, rot: number): [number, number, number] {
  const [w, h, d] = item.size;
  if (item.shape === "floor") return rot % 2 ? [d, 1, w] : [w, 1, d];
  if (item.shape === "wall") return [1, h, 1];
  return rot % 2 ? [d, h, w] : [w, h, d];
}

export interface Cell {
  x: number;
  y: number;
  z: number;
}

export function cellsOf(piece: Pick<Piece, "x" | "y" | "z" | "rot">, item: Item): Cell[] {
  const [w, h, d] = footprint(item, piece.rot);
  const out: Cell[] = [];
  for (let dx = 0; dx < w; dx++)
    for (let dy = 0; dy < h; dy++) for (let dz = 0; dz < d; dz++) out.push({ x: piece.x + dx, y: piece.y + dy, z: piece.z + dz });
  return out;
}

const key = (x: number, y: number, z: number) => `${x},${y},${z}`;

/** Edges are stored once: east of (x,z) is west of (x+1,z), south of (x,z) is north of (x,z+1). */
export function edgeKey(x: number, y: number, z: number, edge: Dir): string {
  if (edge === "e") return `${x + 1},${y},${z},w`;
  if (edge === "s") return `${x},${y},${z + 1},n`;
  return `${x},${y},${z},${edge}`;
}

export type ItemLookup = (id: string) => Item | undefined;

/** Occupancy index of a world: which piece (by index in world.pieces) is where. */
export class WorldIndex {
  readonly cells = new Map<string, Partial<Record<Slot, number>>>();
  readonly edges = new Map<string, number>();

  constructor(
    readonly world: World,
    readonly lookup: ItemLookup,
    skip = -1,
  ) {
    world.pieces.forEach((p, i) => {
      if (i === skip) return;
      const item = lookup(p.item);
      if (!item) return;
      const slot = slotOf(item);
      if (slot === "wall") {
        for (let dy = 0; dy < item.size[1]; dy++) this.edges.set(edgeKey(p.x, p.y + dy, p.z, p.edge ?? wallEdge(p.rot)), i);
        return;
      }
      for (const c of cellsOf(p, item)) {
        const k = key(c.x, c.y, c.z);
        this.cells.set(k, { ...this.cells.get(k), [slot]: i });
      }
    });
  }

  at(x: number, y: number, z: number): Partial<Record<Slot, number>> {
    return this.cells.get(key(x, y, z)) ?? {};
  }

  pieceAt(x: number, y: number, z: number, slot: Slot): { piece: Piece; item: Item; index: number } | null {
    const i = this.at(x, y, z)[slot];
    if (i === undefined) return null;
    const piece = this.world.pieces[i]!;
    const item = this.lookup(piece.item)!;
    return { piece, item, index: i };
  }

  /** Can something stand in cell (x,y,z)? On the base plate, on a floor in the cell, or on top of a block below. */
  standable(x: number, y: number, z: number): boolean {
    if (y === 0) return true;
    if (this.at(x, y, z).floor !== undefined) return true;
    const below = this.pieceAt(x, y - 1, z, "volume");
    return !!below && below.item.shape === "block";
  }
}

export type PlaceError = "unknown" | "bounds" | "occupied" | "edge" | "support" | "decor";

export function inBounds(world: World, c: Cell): boolean {
  return c.x >= 0 && c.z >= 0 && c.y >= 0 && c.x < world.size.x && c.z < world.size.z && c.y < world.size.y;
}

/** Can `piece` be added to the world? */
export function canPlace(index: WorldIndex, piece: Piece): PlaceError | null {
  const item = index.lookup(piece.item);
  if (!item) return "unknown";
  const slot = slotOf(item);
  const cells = cellsOf(piece, item);
  if (!cells.every((c) => inBounds(index.world, c))) return "bounds";

  if (slot === "wall") {
    const edge = piece.edge ?? wallEdge(piece.rot);
    for (let dy = 0; dy < item.size[1]; dy++) if (index.edges.has(edgeKey(piece.x, piece.y + dy, piece.z, edge))) return "edge";
    return index.standable(piece.x, piece.y, piece.z) ? null : "support";
  }

  for (const c of cells) {
    const here = index.at(c.x, c.y, c.z);
    if (slot === "floor" && here.floor !== undefined) return "occupied";
    if (slot === "volume" && here.volume !== undefined) return "occupied";
    if (slot === "volume" && here.decor !== undefined) return "decor"; // TODO(design): [OPEN] or return the decor
    if (slot === "decor" && (here.decor !== undefined || here.volume !== undefined)) return "occupied";
  }
  // A floor needs the ground or a block under it; others can also stand on a floor.
  const bottom = cells.filter((c) => c.y === piece.y);
  const supported = bottom.some((c) =>
    slot === "floor"
      ? c.y === 0 || index.pieceAt(c.x, c.y - 1, c.z, "volume")?.item.shape === "block"
      : index.standable(c.x, c.y, c.z),
  );
  return supported ? null : "support";
}

/** Can piece `i` be removed? Not if another piece would lose its support. */
export function canRemove(world: World, lookup: ItemLookup, i: number): boolean {
  const without = new WorldIndex(world, lookup, i);
  return world.pieces.every((p, j) => {
    if (j === i) return true;
    const item = lookup(p.item);
    if (!item) return true;
    if (slotOf(item) === "wall") return without.standable(p.x, p.y, p.z);
    const bottom = cellsOf(p, item).filter((c) => c.y === p.y);
    return bottom.some((c) =>
      slotOf(item) === "floor"
        ? c.y === 0 || without.pieceAt(c.x, c.y - 1, c.z, "volume")?.item.shape === "block"
        : without.standable(c.x, c.y, c.z),
    );
  });
}

/** World uphill direction of a slope piece, or null if it isn't walkable. */
export function slopeUphill(item: Item, rot: number): Dir | null {
  if (item.shape !== "slope" || !item.uphill) return null;
  return turn(item.uphill, rot);
}

/** Way through of a passage piece in the world: "ns", "ew" or "both". */
export function passageThrough(item: Item, rot: number): "ns" | "ew" | "both" | null {
  if (item.shape !== "passage" || !item.through) return null;
  if (item.through === "both" || rot % 2 === 0) return item.through;
  return item.through === "ns" ? "ew" : "ns";
}
