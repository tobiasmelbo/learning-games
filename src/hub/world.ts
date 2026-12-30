// World model and placement rules (DESIGN.md §10.1–10.2). Pure functions, unit-tested.
//
// A cell can hold, at the same time: one floor (thin, at the bottom), one
// volume piece (block, slope, prop, passage, vehicle, creature, character)
// standing on that floor, or one decor; and walls on its edges. A table
// (catalog `surface`) carries a prop or decor in the cell above it.
// Level 0 stands on the world's base plate. A raised floor (a conveyor,
// catalog `top`) shares its cell only with movers.

import type { Item } from "../catalog/schema";
import type { Piece, World } from "../storage/schema";
import {
  groundAllows,
  groundAt,
  inUnlocked,
  needsWater,
  withGround,
  type GroundCell,
  type GroundType,
} from "./ground";

/** A piece's name in the world (a live prop's key; a spring's in physics). */
export const pieceKey = (p: Pick<Piece, "item" | "x" | "y" | "z" | "rot" | "edge">): string =>
  `${p.item}@${p.x},${p.y},${p.z},${p.rot},${p.edge ?? ""}`;

export type Dir = "n" | "e" | "s" | "w";
export const DIRS: readonly Dir[] = ["n", "e", "s", "w"];
export type Rot = 0 | 1 | 2 | 3;

/** Turns a direction clockwise (seen from above) by rot quarter turns. North is -Z. */
export const turn = (d: Dir, rot: number): Dir => DIRS[(DIRS.indexOf(d) + rot) % 4]!;

/** Edge a wall sits on: rot 0 north, then clockwise. */
export const wallEdge = (rot: Rot): Dir => DIRS[rot]!;

export type Slot = "floor" | "volume" | "decor";
export const slotOf = (item: Item): Slot | "wall" =>
  item.shape === "floor"
    ? "floor"
    : item.shape === "decor"
      ? "decor"
      : item.shape === "wall"
        ? "wall"
        : "volume";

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
    for (let dy = 0; dy < h; dy++)
      for (let dz = 0; dz < d; dz++) out.push({ x: piece.x + dx, y: piece.y + dy, z: piece.z + dz });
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
        for (let dy = 0; dy < item.size[1]; dy++)
          this.edges.set(edgeKey(p.x, p.y + dy, p.z, p.edge ?? wallEdge(p.rot)), i);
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

  /**
   * Can something stand in cell (x,y,z)? On the base plate, on a floor in the
   * cell, or on top of a block below. With `item` given, a prop or decor can
   * also stand on a table below (catalog `surface`).
   */
  standable(x: number, y: number, z: number, item?: Item): boolean {
    if (y === 0) return groundAt(this.world, x, z) !== null;
    if (this.at(x, y, z).floor !== undefined) return true;
    const below = this.pieceAt(x, y - 1, z, "volume");
    if (!below) return false;
    return (
      below.item.shape === "block" || !!below.item.roof || (!!item && onTables(item) && !!below.item.surface)
    );
  }

  /** The table under the piece at `piece` (its bottom cell's), if it stands on one. */
  tableUnder(piece: Pick<Piece, "x" | "y" | "z">): { piece: Piece; item: Item } | null {
    if (piece.y === 0 || this.at(piece.x, piece.y, piece.z).floor !== undefined) return null;
    const below = this.pieceAt(piece.x, piece.y - 1, piece.z, "volume");
    return below?.item.surface ? below : null;
  }
}

/**
 * The level to build at, for a pointer hit at height `y` on piece `hit`
 * (an index into world.pieces; null for the ground) with a surface normal
 * pointing `normalY` up. Normally the level the hit point is in; on the top
 * of a block it's right above the block, even when its model is lower than
 * its cells (the rocket fins are 0.7 high).
 */
export function buildLevel(
  world: World,
  lookup: (id: string) => Item | undefined,
  y: number,
  hit: number | null,
  normalY: number,
): number {
  const under = hit !== null && normalY > 0.7 ? world.pieces[hit] : undefined;
  const item = under && lookup(under.item);
  // On a table's top too: the cell above it, where things stand on it.
  if (under && (item?.shape === "block" || item?.surface)) return under.y + footprint(item, under.rot)[1];
  return Math.max(0, Math.floor(y + 1e-6));
}

export type PlaceError =
  "unknown" | "bounds" | "occupied" | "edge" | "support" | "decor" | "ground" | "water" | "land";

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
  // A lily or a buoy floats on water, which is only at level 0.
  if (item.water && piece.y !== 0) return "land";
  // At level 0 every bottom cell needs ground of the right kind (§10.8).
  if (piece.y === 0)
    for (const c of cells)
      if (c.y === 0) {
        const err = groundAllows(item, groundUnder(index, c.x, c.z, slot));
        if (err) return err;
      }

  if (slot === "wall") {
    const edge = piece.edge ?? wallEdge(piece.rot);
    for (let dy = 0; dy < item.size[1]; dy++)
      if (index.edges.has(edgeKey(piece.x, piece.y + dy, piece.z, edge))) return "edge";
    return index.standable(piece.x, piece.y, piece.z) ? null : "support";
  }

  for (const c of cells) {
    const here = index.at(c.x, c.y, c.z);
    if (slot === "floor" && here.floor !== undefined) return "occupied";
    if (slot === "volume" && here.volume !== undefined) return "occupied";
    if (slot === "volume" && here.decor !== undefined) return "decor"; // TODO(design): [OPEN] or return the decor
    if (slot === "decor" && (here.decor !== undefined || here.volume !== undefined)) return "occupied";
    // A raised floor (a conveyor) carries movers; anything else in its cell would sink into it.
    if (slot === "floor" && item.top)
      for (const s of ["volume", "decor"] as const) {
        const other = index.pieceAt(c.x, c.y, c.z, s);
        if (other && !isMover(other.item)) return "occupied";
      }
    if (slot !== "floor" && !isMover(item) && index.pieceAt(c.x, c.y, c.z, "floor")?.item.top)
      return "occupied";
    // A level-0 floor turns water into land for what stands there: not under a boat or a swimmer.
    if (slot === "floor" && c.y === 0)
      for (const s of ["volume", "decor"] as const) {
        const other = index.pieceAt(c.x, 0, c.z, s);
        if (other && other.piece.y === 0 && needsWater(other.item)) return "occupied";
      }
  }
  // A floor needs the ground or a block under it; others can also stand on a floor.
  const bottom = cells.filter((c) => c.y === piece.y);
  const supported = bottom.some((c) =>
    slot === "floor"
      ? c.y === 0 || index.pieceAt(c.x, c.y - 1, c.z, "volume")?.item.shape === "block"
      : index.standable(c.x, c.y, c.z, item),
  );
  return supported ? null : "support";
}

/**
 * The ground a level-0 piece in `slot` stands on at (x, z): a floor in the
 * cell (a bridge, a dock) counts as land for whatever stands on it.
 */
function groundUnder(index: WorldIndex, x: number, z: number, slot: Slot | "wall"): GroundCell {
  const g = groundAt(index.world, x, z);
  if (g && slot !== "floor" && index.at(x, 0, z).floor !== undefined) return "grass";
  return g;
}

export type PaintError = "locked" | "used" | "water" | "land";

/**
 * Can cell (x, z) get ground `to` (null removes it)? Only inside the unlocked
 * square, never away from under a piece, and never water under something that
 * needs land (or land under a boat).
 */
export function canPaint(index: WorldIndex, x: number, z: number, to: GroundType | null, unlocked: number) {
  if (!inUnlocked(index.world, unlocked, x, z)) return "locked" satisfies PaintError;
  const after = new WorldIndex({ ...index.world, ground: withGround(index.world, x, z, to) }, index.lookup);
  for (const p of index.world.pieces) {
    if (p.y !== 0) continue;
    const item = index.lookup(p.item);
    if (!item) continue;
    const slot = slotOf(item);
    const covers =
      slot === "wall"
        ? p.x === x && p.z === z
        : cellsOf(p, item).some((c) => c.y === 0 && c.x === x && c.z === z);
    if (!covers) continue;
    const err = groundAllows(item, groundUnder(after, x, z, slot));
    if (err === "ground") return "used" satisfies PaintError;
    if (err) return err satisfies PaintError;
  }
  return null;
}

/** Can piece `i` be removed? Not if another piece would lose its support. */
export function canRemove(world: World, lookup: ItemLookup, i: number): boolean {
  const without = new WorldIndex(world, lookup, i);
  const removed = world.pieces[i];
  const removedItem = removed && lookup(removed.item);
  // Cells where a level-0 floor goes away: water there stops counting as land (§10.8).
  const lostFloor =
    removed && removedItem && removed.y === 0 && slotOf(removedItem) === "floor"
      ? new Set(cellsOf(removed, removedItem).map((c) => `${c.x},${c.z}`))
      : null;
  return world.pieces.every((p, j) => {
    if (j === i) return true;
    const item = lookup(p.item);
    if (!item) return true;
    const slot = slotOf(item);
    // A level-0 piece kept out of the water by that floor (a bridge) can't lose it.
    if (
      lostFloor &&
      p.y === 0 &&
      cellsOf(p, item).some(
        (c) =>
          c.y === 0 &&
          lostFloor.has(`${c.x},${c.z}`) &&
          groundAllows(item, groundUnder(without, c.x, c.z, slot)) !== null,
      )
    )
      return false;
    if (slot === "wall") return without.standable(p.x, p.y, p.z);
    const bottom = cellsOf(p, item).filter((c) => c.y === p.y);
    return bottom.some((c) =>
      slotOf(item) === "floor"
        ? c.y === 0 || without.pieceAt(c.x, c.y - 1, c.z, "volume")?.item.shape === "block"
        : without.standable(c.x, c.y, c.z, item),
    );
  });
}

/** Characters, creatures and vehicles: pieces that move about once placed. */
export const isMover = (item: Item) => ["creature", "character", "vehicle"].includes(item.shape);

/** What can stand on a table (catalog `surface`): props and decor, not movers, blocks or other shapes. */
export const onTables = (item: Item): boolean => item.shape === "prop" || item.shape === "decor";

/** World direction a conveyor carries things, or null if it isn't one. */
export function beltDir(item: Item, rot: number): Dir | null {
  return item.belt ? turn(item.belt, rot) : null;
}

/** World uphill direction of a slope piece, or null if it isn't walkable. */
export function slopeUphill(item: Item, rot: number): Dir | null {
  if (item.shape !== "slope" || !item.uphill) return null;
  return turn(item.uphill, rot);
}

/** Way through of a passage piece in the world: "ns", "ew" or "both". */
/** A road tile's open sides, turned with the piece; null when it isn't a road tile. */
export function roadExits(item: Item, rot: number): Dir[] | null {
  if (!item.exits) return null;
  return [...item.exits].map((d) => turn(d as Dir, rot));
}

export function passageThrough(item: Item, rot: number): "ns" | "ew" | "both" | null {
  if (item.shape !== "passage" || !item.through) return null;
  if (item.through === "both" || rot % 2 === 0) return item.through;
  return item.through === "ns" ? "ew" : "ns";
}
