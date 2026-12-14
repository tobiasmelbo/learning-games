import { describe, expect, it } from "vitest";
import type { Item } from "../src/catalog/schema";
import { WorldIndex, canPlace, canRemove, cellsOf, footprint, passageThrough, slopeUphill, turn } from "../src/hub/world";
import { newWorld, type Piece } from "../src/storage/schema";

const mk = (id: string, shape: Item["shape"], size: Item["size"] = [1, 1, 1], extra: Partial<Item> = {}): Item => ({
  id, family: "f", category: "block", shape, size, rarity: "common", model: "m.glb", kit: "k", stack: [1, 1], ...extra,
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
]);
const lookup = (id: string) => ITEMS.get(id);
const P = (item: string, x: number, y: number, z: number, rot: Piece["rot"] = 0): Piece => ({ item, x, y, z, rot });
const world = (...pieces: Piece[]) => ({ ...newWorld("t"), pieces });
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
