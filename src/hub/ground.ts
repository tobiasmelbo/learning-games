// Ground terrain (DESIGN.md §10.8): a free, paintable layer under everything,
// separate from loot. One character per cell of the 32×32 world:
// "." none, then the ground types below. Pure functions, unit-tested.

import type { Item } from "../catalog/schema";
import type { Save } from "../storage/schema";

/** The part of a world the ground needs. */
export interface GroundGrid {
  size: { x: number; z: number };
  ground: string;
}

export const GROUND_TYPES = ["grass", "sand", "water", "mars", "snow", "rock"] as const;
export type GroundType = (typeof GROUND_TYPES)[number];
export type GroundCell = GroundType | null;

const CHAR: Record<GroundType, string> = {
  grass: "g",
  sand: "s",
  water: "w",
  mars: "m",
  snow: "n",
  rock: "r",
};
const FROM_CHAR = Object.fromEntries(Object.entries(CHAR).map(([k, v]) => [v, k])) as Record<
  string,
  GroundType
>;
export const GROUND_PATTERN = /^[.gswmnr]*$/;

/** Ground of a cell; null outside the world or where there is none. */
export function groundAt(world: GroundGrid, x: number, z: number): GroundCell {
  const { x: w, z: d } = world.size;
  if (x < 0 || z < 0 || x >= w || z >= d) return null;
  return FROM_CHAR[world.ground[z * w + x] ?? "."] ?? null;
}

/** A new ground string with one cell changed. */
export function withGround(world: GroundGrid, x: number, z: number, type: GroundCell): string {
  const i = z * world.size.x + x;
  return world.ground.slice(0, i) + (type ? CHAR[type] : ".") + world.ground.slice(i + 1);
}

export const emptyGround = (w: number, d: number): string => ".".repeat(w * d);

// --- unlock rings ---

/** Side of the buildable square, by progress (rounds cleared + daily words solved). */
export const RINGS: readonly { size: number; at: number }[] = [
  { size: 8, at: 0 },
  { size: 12, at: 5 },
  { size: 16, at: 15 },
  { size: 20, at: 35 },
  { size: 24, at: 60 },
  { size: 28, at: 100 },
  { size: 32, at: 150 },
];

export function progressOf(save: Pick<Save, "games" | "daily">): number {
  const games = Object.values(save.games).reduce((n, g) => n + g.stats.cleared, 0);
  return games + save.daily.stats.puzzlesSolved;
}

export function unlockedSize(progress: number): number {
  let size = RINGS[0]!.size;
  for (const r of RINGS) if (progress >= r.at) size = r.size;
  return size;
}

/** The next ring, or null at full size. */
export function nextRing(progress: number): { size: number; at: number } | null {
  return RINGS.find((r) => r.at > progress) ?? null;
}

/** The unlocked square, centred in the world: cells [min, max). */
export function unlockedArea(
  world: { size: { x: number; z: number } },
  size: number,
): { min: number; max: number } {
  const min = Math.floor((world.size.x - size) / 2);
  return { min, max: min + size };
}

export function inUnlocked(
  world: { size: { x: number; z: number } },
  size: number,
  x: number,
  z: number,
): boolean {
  const { min, max } = unlockedArea(world, size);
  return x >= min && z >= min && x < max && z < max;
}

// --- what may stand where ---

/** Items that belong on water: boats and swimmers, floors (bridges, jetties), lilies and buoys. */
export const waterItem = (item: Item): boolean =>
  item.movement === "sail" || item.movement === "swim" || item.shape === "floor" || !!item.water;

/** Items that must be on water: boats, swimmers, and catalog `water` (a lily, a buoy). */
export const needsWater = (item: Item): boolean =>
  item.movement === "sail" || item.movement === "swim" || !!item.water;

export type GroundError = "ground" | "water" | "land";

/** Can `item` have a bottom cell on ground `g` at level 0? */
export function groundAllows(item: Item, g: GroundCell): GroundError | null {
  if (!g) return "ground";
  if (g === "water" && !waterItem(item)) return "water";
  if (g !== "water" && needsWater(item)) return "land";
  return null;
}

// --- starter world ---

/** A centred 8×8 grass field with a small pond and a sandy shore. */
export function starterGround(w: number, d: number): string {
  let g = { size: { x: w, z: d }, ground: emptyGround(w, d) };
  const { min, max } = unlockedArea({ size: { x: w, z: d } }, RINGS[0]!.size);
  for (let x = min; x < max; x++)
    for (let z = min; z < max; z++) g = { ...g, ground: withGround(g, x, z, "grass") };
  // Pond in the north-east corner: 3×2 water less one corner, in a beach
  // without its outer corners, so neither reads as a plain rectangle.
  const px = max - 4;
  const pz = min + 1;
  const set = (x: number, z: number, t: GroundType) => (g = { ...g, ground: withGround(g, x, z, t) });
  for (let x = px - 1; x <= px + 3; x++)
    for (let z = pz - 1; z <= pz + 2; z++) {
      const corner = (x === px - 1 || x === px + 3) && (z === pz - 1 || z === pz + 2);
      if (!corner) set(x, z, "sand");
    }
  for (let x = px; x < px + 3; x++)
    for (let z = pz; z < pz + 2; z++) if (x !== px + 2 || z !== pz + 1) set(x, z, "water");
  return g.ground;
}
