import { describe, expect, it } from "vitest";
import type { Item } from "../src/catalog/schema";
import { Collision, freeAir, tryGround, type Body } from "../src/hub/physics";
import { WorldIndex } from "../src/hub/world";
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
  ["f.tower", mk("f.tower", "block", [1, 2, 1])],
  ["f.road", mk("f.road", "floor", [1, 1, 1], { terrain: "road" })],
  ["f.water", mk("f.water", "floor", [1, 1, 1], { terrain: "water" })],
  ["f.slope", mk("f.slope", "slope", [1, 1, 1], { uphill: "n" })],
  ["f.arch", mk("f.arch", "passage", [1, 2, 1], { through: "ns", clearance: 1 })],
  ["f.fence", mk("f.fence", "wall")],
  ["f.gate", mk("f.gate", "wall", [1, 1, 1], { clearance: 1 })],
  ["f.crate", mk("f.crate", "prop")],
  ["f.grave", mk("f.grave", "prop", [1, 1, 1], { standOn: false })],
  ["f.belt", mk("f.belt", "floor", [1, 1, 1], { top: 0.4, belt: "s" })],
]);
const lookup = (id: string) => ITEMS.get(id);
const P = (
  item: string,
  x: number,
  y: number,
  z: number,
  rot: Piece["rot"] = 0,
  edge?: Piece["edge"],
): Piece => ({ item, x, y, z, rot, ...(edge ? { edge } : {}) });
const col = (...pieces: Piece[]) =>
  new Collision(new WorldIndex({ ...newWorld("t"), pieces, ground: ALL_GRASS }, lookup));
const body = (x: number, y: number, z: number): Body => ({ x, y, z, r: 0.3, h: 0.8 });

describe("free movement physics", () => {
  it("positions are continuous: any point on open ground is fine", () => {
    const c = col();
    expect(tryGround(c, body(5.5, 0, 5.5), body(5.73, 0, 5.21), "walk", true)).toBe(true);
  });
  it("a block in the way can be jumped onto by walkers, not driven over", () => {
    const c = col(P("f.block", 6, 0, 5));
    expect(tryGround(c, body(5.5, 0, 5.5), body(5.8, 0, 5.5), "walk", true)).toEqual({ climb: 1 });
    expect(c.support(body(6.5, 1, 5.5))).toBe(1);
  });
  it("two blocks high is too high to jump", () => {
    const c = col(P("f.tower", 6, 0, 5));
    expect(tryGround(c, body(5.5, 0, 5.5), body(5.8, 0, 5.5), "walk", true)).toBe("no");
  });
  it("slopes are walked up smoothly from their low end", () => {
    const c = col(P("f.slope", 5, 0, 5));
    // Low end is the south side (z = 6): stepping in is fine, height grows toward the north.
    expect(tryGround(c, body(5.5, 0, 6.4), body(5.5, 0, 6.2), "walk", true)).toBe(true);
    expect(c.support(body(5.5, 0.5, 5.5))).toBeCloseTo(0.79, 5); // the highest corner point counts (corners are inset 0.01)
  });
  it("walls block, gates don't; passages only along their opening", () => {
    const c = col(P("f.fence", 5, 0, 5, 0, "n"), P("f.gate", 7, 0, 5, 0, "n"), P("f.arch", 9, 0, 5));
    expect(tryGround(c, body(5.5, 0, 5.4), body(5.5, 0, 5.2), "walk", true)).toBe("no");
    expect(tryGround(c, body(7.5, 0, 5.4), body(7.5, 0, 5.2), "walk", true)).toBe(true);
    expect(tryGround(c, body(9.5, 0, 6.4), body(9.5, 0, 6.0), "walk", true)).toBe(true);
    expect(tryGround(c, body(8.6, 0, 5.5), body(8.8, 0, 5.5), "walk", true)).toBe("no");
  });
  it("terrain: walkers keep out of water, cars stay on the road", () => {
    const c = col(P("f.water", 6, 0, 5), P("f.road", 3, 0, 3));
    expect(tryGround(c, body(5.5, 0, 5.5), body(6.1, 0, 5.5), "walk", true)).toBe("no");
    expect(tryGround(c, body(3.5, 0, 3.5), body(3.7, 0, 3.5), "drive", true)).toBe(true);
    expect(tryGround(c, body(3.5, 0, 3.5), body(4.1, 0, 3.5), "drive", true)).toBe("no");
  });
  it("world edges are walls, and flyers avoid blocks", () => {
    const c = col(P("f.block", 6, 2, 5));
    expect(tryGround(c, body(0.4, 0, 5), body(0.2, 0, 5), "walk", true)).toBe("no");
    expect(freeAir(c, body(6.5, 2.1, 5.5))).toBe(false);
    expect(freeAir(c, body(6.5, 3.1, 5.5))).toBe(true);
  });
});

describe("props nothing stands on (standOn false)", () => {
  it("a crate can be jumped onto, a gravestone can't", () => {
    const c = col(P("f.crate", 6, 0, 5), P("f.grave", 6, 0, 7));
    expect(tryGround(c, body(5.5, 0, 5.5), body(5.8, 0, 5.5), "walk", true)).toEqual({ climb: 1 });
    expect(tryGround(c, body(5.5, 0, 7.5), body(5.8, 0, 7.5), "walk", true)).toBe("no");
  });
  it("is no floor from above: from a block beside it, a walker can't step over it", () => {
    const c = col(P("f.block", 5, 0, 7), P("f.grave", 6, 0, 7));
    expect(c.support(body(6.5, 1.5, 7.5))).toBe(0);
    expect(tryGround(c, body(5.5, 1, 7.5), body(5.8, 1, 7.5), "walk", true)).toBe("no");
  });
  it("flyers keep a level clear above it", () => {
    const c = col(P("f.grave", 6, 0, 7));
    expect(freeAir(c, body(6.5, 1.3, 7.5))).toBe(false);
    expect(freeAir(c, body(6.5, 2.1, 7.5))).toBe(true);
  });
});

describe("conveyors", () => {
  it("are low solids: walkers step up onto the belt without jumping", () => {
    const c = col(P("f.belt", 6, 0, 5));
    expect(c.support(body(6.5, 0, 5.5))).toBeCloseTo(0.4);
    expect(tryGround(c, body(5.5, 0, 5.5), body(5.8, 0, 5.5), "walk", true)).toBe(true);
  });
  it("are stepped onto as a walker's nose reaches them, before its body box does", () => {
    const c = col(P("f.belt", 6, 0, 5), P("f.crate", 6, 0, 8));
    // Body box at 5.5..5.9 in x, the nose at 6.1: over the belt.
    expect(c.support(body(5.6, 0, 5.5))).toBe(0);
    expect(c.support(body(5.6, 0, 5.5), undefined, [[6.1, 5.5]])).toBeCloseTo(0.4);
    // Only raised floors: a nose over a crate doesn't lift anything.
    expect(c.support(body(5.6, 0, 8.5), undefined, [[6.1, 8.5]])).toBe(0);
  });
  it("tell which way they carry what stands on them, turned with the piece", () => {
    const c = col(P("f.belt", 6, 0, 5), P("f.belt", 8, 0, 5, 1));
    expect(c.belt(body(6.5, 0.4, 5.5))).toBe("s");
    expect(c.belt(body(8.5, 0.4, 5.5))).toBe("w");
    // Not when beside it, or in the air above it.
    expect(c.belt(body(7.5, 0, 5.5))).toBeNull();
    expect(c.belt(body(6.5, 1.2, 5.5))).toBeNull();
  });
});
