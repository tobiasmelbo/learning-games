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
  ["f.wall", mk("f.wall", "block", [1, 1, 1], { climb: false })],
  ["f.sofa", mk("f.sofa", "prop", [1, 1, 1], { top: 0.46 })],
  ["f.castle_gate", mk("f.castle_gate", "passage", [1, 1, 1], { through: "ns", clearance: 1, climb: false })],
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

describe("castle walls (climb false)", () => {
  it("can't be jumped onto from the ground, unlike a block", () => {
    const c = col(P("f.wall", 6, 0, 5));
    expect(tryGround(c, body(5.5, 0, 5.5), body(5.8, 0, 5.5), "walk", true)).toBe("no");
  });
  it("are walked along once up there", () => {
    const c = col(P("f.wall", 6, 0, 5), P("f.wall", 6, 0, 6));
    expect(tryGround(c, body(6.5, 1, 5.5), body(6.5, 1, 6.2), "walk", true)).toBe(true);
  });
  it("are reached by a slope up to them", () => {
    const c = col(P("f.slope", 6, 0, 6), P("f.wall", 6, 0, 5));
    expect(tryGround(c, body(6.5, 0.95, 6.1), body(6.5, 0.95, 5.85), "walk", true)).toBe(true);
  });
  it("a gate is walked through below and over on top", () => {
    const c = col(P("f.wall", 6, 0, 4), P("f.castle_gate", 6, 0, 5), P("f.wall", 6, 0, 6));
    expect(tryGround(c, body(6.5, 0, 6.6 - 1), body(6.5, 0, 5.4), "walk", true)).toBe(true);
    expect(c.support(body(6.5, 1, 5.5))).toBe(1);
    expect(tryGround(c, body(6.5, 1, 4.5), body(6.5, 1, 5.2), "walk", true)).toBe(true);
  });
});

describe("low props (catalog top, DECISIONS.md 91)", () => {
  it("are stood on at their model's height, not their cell's", () => {
    const c = col(P("f.sofa", 6, 0, 5));
    expect(c.support(body(6.5, 0.5, 5.5))).toBeCloseTo(0.46, 5);
  });
  it("are hopped onto, not walked up like a step", () => {
    const c = col(P("f.sofa", 6, 0, 5));
    expect(tryGround(c, body(5.5, 0, 5.5), body(5.8, 0, 5.5), "walk", true)).toEqual({ climb: 0.46 });
  });
  it("leave the space above them free", () => {
    const c = col(P("f.sofa", 6, 0, 5));
    expect(tryGround(c, body(6.5, 0.46, 5.2), body(6.5, 0.46, 5.8), "walk", true)).toBe(true);
  });
});

describe("sight lines (DECISIONS.md 137)", () => {
  const eye = (x: number, z: number) => ({ x, y: 0.64, z });
  it("open ground: seen", () => {
    expect(col().sees(eye(2.5, 5.5), eye(8.5, 5.5))).toBe(true);
  });
  it("a block or a wall between: not seen; a gate's opening: seen", () => {
    expect(col(P("f.tower", 5, 0, 5)).sees(eye(2.5, 5.5), eye(8.5, 5.5))).toBe(false);
    expect(col(P("f.fence", 5, 0, 5, 0, "e")).sees(eye(2.5, 5.5), eye(8.5, 5.5))).toBe(false);
    expect(col(P("f.gate", 5, 0, 5, 0, "e")).sees(eye(2.5, 5.5), eye(8.5, 5.5))).toBe(true);
  });
  it("a low prop is looked over; a wall seen past at an angle doesn't block", () => {
    expect(col(P("f.sofa", 5, 0, 5)).sees(eye(2.5, 5.5), eye(8.5, 5.5))).toBe(true);
    expect(col(P("f.tower", 5, 0, 8)).sees(eye(2.5, 5.5), eye(8.5, 5.5))).toBe(true);
  });
  it("from on top of a wall, over a low one", () => {
    expect(col(P("f.block", 5, 0, 5)).sees({ x: 2.5, y: 1.64, z: 5.5 }, { x: 8.5, y: 1.64, z: 5.5 })).toBe(
      true,
    );
  });
});

describe("castle stairs (climb false slope, DECISIONS.md 137)", () => {
  it("walked up from the low end, not jumped onto from the side", () => {
    // Uphill north: the low end is the south side (z = 6).
    ITEMS.set("f.stairs", mk("f.stairs", "slope", [1, 1, 1], { uphill: "n", climb: false }));
    const c = col(P("f.stairs", 5, 0, 5));
    expect(tryGround(c, body(5.5, 0, 6.4), body(5.5, 0, 6.2), "walk", true)).toBe(true);
    // From the west side, beside its high end: a wall.
    expect(tryGround(c, body(4.6, 0, 5.3), body(4.75, 0, 5.3), "walk", true)).toBe("no");
    // An ordinary slope there is jumped onto.
    expect(
      tryGround(col(P("f.slope", 5, 0, 5)), body(4.6, 0, 5.3), body(4.75, 0, 5.3), "walk", true),
    ).not.toBe("no");
  });
});
