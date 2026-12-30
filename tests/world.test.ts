import { describe, expect, it } from "vitest";
import type { Item } from "../src/catalog/schema";
import {
  WorldIndex,
  beltDir,
  buildLevel,
  canPlace,
  canRemove,
  cellsOf,
  footprint,
  passageThrough,
  slopeUphill,
  turn,
} from "../src/hub/world";
import { newWorld, type Piece } from "../src/storage/schema";

// Ground everywhere, so these tests are about pieces only (ground has its own tests).
const ALL_GRASS = "g".repeat(32 * 32);
const mk = (
  id: string,
  shape: Item["shape"],
  size: Item["size"] = [1, 1, 1],
  extra: Partial<Item> = {},
): Item => ({
  id,
  family: "f",
  category: "block",
  shape,
  size,
  rarity: "common",
  model: "m.glb",
  kit: "k",
  stack: [1, 1],
  ...extra,
});
const ITEMS = new Map<string, Item>([
  ["f.block", mk("f.block", "block")],
  ["f.big", mk("f.big", "block", [2, 1, 3])],
  ["f.floor", mk("f.floor", "floor")],
  ["f.tree", mk("f.tree", "prop", [1, 2, 1])],
  ["f.flower", mk("f.flower", "decor")],
  ["f.fence", mk("f.fence", "wall")],
  ["f.slope", mk("f.slope", "slope", [1, 1, 1], { uphill: "n" })],
  ["f.arch", mk("f.arch", "passage", [1, 2, 1], { through: "ns", clearance: 1 })],
  ["f.belt", mk("f.belt", "floor", [1, 1, 1], { top: 0.4, belt: "s" })],
  ["f.kid", mk("f.kid", "character", [1, 1, 1], { movement: "walk" })],
]);
const lookup = (id: string) => ITEMS.get(id);
const P = (item: string, x: number, y: number, z: number, rot: Piece["rot"] = 0): Piece => ({
  item,
  x,
  y,
  z,
  rot,
});
const world = (...pieces: Piece[]) => ({ ...newWorld("t"), pieces, ground: ALL_GRASS });
const check = (w: ReturnType<typeof world>, p: Piece) => canPlace(new WorldIndex(w, lookup), p);

describe("footprint and rotation", () => {
  it("swaps width and depth on odd turns", () => {
    expect(footprint(ITEMS.get("f.big")!, 0)).toEqual([2, 1, 3]);
    expect(footprint(ITEMS.get("f.big")!, 1)).toEqual([3, 1, 2]);
    expect(cellsOf(P("f.big", 0, 0, 0, 1), ITEMS.get("f.big")!)).toHaveLength(6);
  });
  it("turns directions clockwise from north", () => {
    expect(turn("n", 1)).toBe("e");
    expect(turn("w", 1)).toBe("n");
    expect(slopeUphill(ITEMS.get("f.slope")!, 2)).toBe("s");
    expect(passageThrough(ITEMS.get("f.arch")!, 1)).toBe("ew");
  });
});

describe("placing", () => {
  it("allows placing on the base plate and stacking on blocks", () => {
    const w = world(P("f.block", 3, 0, 3));
    expect(check(w, P("f.block", 3, 1, 3))).toBeNull();
    expect(check(w, P("f.block", 4, 1, 3))).toBe("support");
  });
  it("refuses overlap and out of bounds", () => {
    const w = world(P("f.big", 0, 0, 0));
    expect(check(w, P("f.block", 1, 0, 2))).toBe("occupied");
    expect(check(w, P("f.block", 31, 0, 31))).toBeNull();
    expect(check(w, P("f.big", 31, 0, 0))).toBe("bounds");
  });
  it("can't stand on props, slopes or passages", () => {
    const w = world(P("f.tree", 0, 0, 0), P("f.slope", 2, 0, 0), P("f.arch", 4, 0, 0));
    expect(check(w, P("f.block", 0, 2, 0))).toBe("support");
    expect(check(w, P("f.block", 2, 1, 0))).toBe("support");
    expect(check(w, P("f.block", 4, 2, 0))).toBe("support");
  });
  it("a floor and a piece share a cell; things stand on a raised floor", () => {
    const w = world(P("f.block", 0, 0, 0), P("f.floor", 0, 1, 0));
    expect(check(w, P("f.tree", 0, 1, 0))).toBeNull();
    expect(check(w, P("f.floor", 0, 1, 0))).toBe("occupied");
    expect(check(w, P("f.floor", 5, 3, 5))).toBe("support");
  });
  it("decor blocks volume pieces but nothing else", () => {
    const w = world(P("f.flower", 1, 0, 1));
    expect(check(w, P("f.block", 1, 0, 1))).toBe("decor");
    expect(check(w, P("f.flower", 1, 0, 1))).toBe("occupied");
    expect(check(w, P("f.fence", 1, 0, 1))).toBeNull();
  });
  it("walls share an edge between neighbours", () => {
    const w = world(P("f.fence", 1, 0, 1, 1)); // east edge of (1,1)
    expect(check(w, P("f.fence", 2, 0, 1, 3))).toBe("edge"); // west edge of (2,1)
    expect(check(w, P("f.fence", 1, 0, 1, 0))).toBeNull();
  });
});

describe("removing", () => {
  it("is blocked while the piece supports another", () => {
    const w = world(P("f.block", 0, 0, 0), P("f.block", 0, 1, 0), P("f.block", 5, 0, 5));
    expect(canRemove(w, lookup, 0)).toBe(false);
    expect(canRemove(w, lookup, 1)).toBe(true);
    expect(canRemove(w, lookup, 2)).toBe(true);
  });
  it("a wide piece stays if one cell is still supported", () => {
    const w = world(P("f.block", 0, 0, 0), P("f.block", 1, 0, 0), P("f.big", 0, 1, 0));
    expect(canRemove(w, lookup, 0)).toBe(true);
  });
});

describe("floors over water", () => {
  const items = new Map<string, Item>([
    ...ITEMS,
    ["f.boat", mk("f.boat", "vehicle", [1, 1, 1], { movement: "sail" })],
  ]);
  const look = (id: string) => items.get(id);
  // Cell (0, 0) is water, the rest grass.
  const wet = (...pieces: Piece[]) => ({ ...world(...pieces), ground: "w" + ALL_GRASS.slice(1) });

  it("keeps a bridge that something stands on in the water", () => {
    const w = wet(P("f.floor", 0, 0, 0), P("f.block", 0, 0, 0));
    expect(canRemove(w, look, 0)).toBe(false);
    expect(canRemove(w, look, 1)).toBe(true);
  });

  it("doesn't lay a floor over a boat", () => {
    const w = wet(P("f.boat", 0, 0, 0));
    expect(canPlace(new WorldIndex(w, look), P("f.floor", 0, 0, 0))).toBe("occupied");
  });
});

describe("build level under the pointer", () => {
  it("on a block's top: right above it, even where its model is lower than the cell", () => {
    const w = world(P("f.block", 3, 0, 3), P("f.block", 3, 1, 3));
    // A hit on the top of the upper block's model at 1.7 (a 0.7-high part).
    expect(buildLevel(w, lookup, 1.72, 1, 1)).toBe(2);
    expect(check(w, P("f.block", 3, buildLevel(w, lookup, 1.72, 1, 1), 3))).toBeNull();
  });
  it("elsewhere: the level the hit point is in", () => {
    const w = world(P("f.block", 3, 0, 3), P("f.tree", 5, 0, 5));
    expect(buildLevel(w, lookup, 0.5, 0, 0)).toBe(0); // the block's side
    expect(buildLevel(w, lookup, 0.02, null, 1)).toBe(0); // the ground
    expect(buildLevel(w, lookup, 1.3, 1, 1)).toBe(1); // a prop isn't built on
  });
});

describe("conveyors (raised floors with a belt)", () => {
  it("carry the way the belt runs, turned with the piece", () => {
    const belt = ITEMS.get("f.belt")!;
    expect(beltDir(belt, 0)).toBe("s");
    expect(beltDir(belt, 1)).toBe("w");
    expect(beltDir(ITEMS.get("f.floor")!, 0)).toBeNull();
  });
  it("share their cell with movers only: anything else would sink into the belt", () => {
    const w = world(P("f.belt", 3, 0, 3));
    expect(check(w, P("f.kid", 3, 0, 3))).toBeNull();
    expect(check(w, P("f.tree", 3, 0, 3))).toBe("occupied");
    expect(check(w, P("f.flower", 3, 0, 3))).toBe("occupied");
    expect(check(world(P("f.tree", 3, 0, 3)), P("f.belt", 3, 0, 3))).toBe("occupied");
    expect(check(world(P("f.kid", 3, 0, 3)), P("f.belt", 3, 0, 3))).toBeNull();
    // A plain floor still takes a tree.
    expect(check(world(P("f.floor", 3, 0, 3)), P("f.tree", 3, 0, 3))).toBeNull();
  });
});

describe("tables and water (DECISIONS.md 83)", () => {
  const T = new Map<string, Item>([
    ...ITEMS,
    ["f.table", mk("f.table", "prop", [1, 1, 1], { surface: true })],
    ["f.crate", mk("f.crate", "prop")],
    ["f.lamp", mk("f.lamp", "prop")],
    ["f.lily", mk("f.lily", "decor", [1, 1, 1], { water: true })],
    ["f.buoy", mk("f.buoy", "prop", [1, 1, 1], { water: true })],
  ]);
  const look = (id: string) => T.get(id);
  const at = (w: ReturnType<typeof world>, p: Piece) => canPlace(new WorldIndex(w, look), p);

  it("puts props and decor on a table, not movers, blocks or walls", () => {
    const w = world(P("f.table", 3, 0, 3));
    expect(at(w, P("f.lamp", 3, 1, 3))).toBeNull();
    expect(at(w, P("f.flower", 3, 1, 3))).toBeNull();
    expect(at(w, P("f.kid", 3, 1, 3))).toBe("support");
    expect(at(w, P("f.block", 3, 1, 3))).toBe("support");
    expect(at(w, P("f.fence", 3, 1, 3))).toBe("support");
  });
  it("puts nothing on a prop that isn't a table", () => {
    expect(at(world(P("f.crate", 3, 0, 3)), P("f.lamp", 3, 1, 3))).toBe("support");
  });
  it("keeps a table with something on it", () => {
    const w = world(P("f.table", 3, 0, 3), P("f.lamp", 3, 1, 3));
    expect(canRemove(w, look, 0)).toBe(false);
    expect(canRemove(w, look, 1)).toBe(true);
  });
  it("finds the table under a piece", () => {
    const w = world(P("f.table", 3, 0, 3), P("f.lamp", 3, 1, 3));
    expect(new WorldIndex(w, look).tableUnder(P("f.lamp", 3, 1, 3))?.item.id).toBe("f.table");
    expect(new WorldIndex(w, look).tableUnder(P("f.lamp", 4, 1, 3))).toBeNull();
  });
  it("builds on a table's top: the cell above it", () => {
    const w = world(P("f.table", 3, 0, 3));
    expect(buildLevel(w, look, 0.4, 0, 1)).toBe(1);
  });
  it("puts lilies and buoys only on water, at level 0", () => {
    const pond = { ...world(), ground: "w".repeat(32 * 32) };
    expect(at(pond, P("f.lily", 3, 0, 3))).toBeNull();
    expect(at(pond, P("f.buoy", 3, 0, 3))).toBeNull();
    expect(at(world(), P("f.lily", 3, 0, 3))).toBe("land");
    expect(at(world(), P("f.buoy", 3, 0, 3))).toBe("land");
    expect(at(world(P("f.block", 3, 0, 3)), P("f.lily", 3, 1, 3))).toBe("land");
  });
});

describe("flat roofs (DECISIONS.md 91)", () => {
  const T = new Map<string, Item>([
    ...ITEMS,
    ["f.hangar", mk("f.hangar", "prop", [2, 1, 2], { roof: true })],
  ]);
  const look = (id: string) => T.get(id);
  it("take anything on top, on every cell, as a block does", () => {
    const w = world(P("f.hangar", 3, 0, 3));
    for (const [x, z] of [
      [3, 3],
      [4, 4],
    ])
      expect(canPlace(new WorldIndex(w, look), P("f.block", x!, 1, z!))).toBeNull();
    expect(canPlace(new WorldIndex(w, look), P("f.kid", 4, 1, 3))).toBeNull();
  });
  it("aren't taken away from under what stands on them", () => {
    const w = world(P("f.hangar", 3, 0, 3), P("f.block", 4, 1, 4));
    expect(canRemove(w, look, 0)).toBe(false);
  });
});
