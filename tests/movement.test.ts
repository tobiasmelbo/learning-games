import { describe, expect, it } from "vitest";
import type { Item } from "../src/catalog/schema";
import { driveRoute, lanePoint, neighbours, pathTo, reachable, roadMarks, LANE } from "../src/hub/movement";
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
  ["f.straight", mk("f.straight", "floor", [1, 1, 1], { terrain: "road", exits: "ns" })],
  ["f.corner", mk("f.corner", "floor", [1, 1, 1], { terrain: "road", exits: "es" })],
  ["f.cross", mk("f.cross", "floor", [1, 1, 1], { terrain: "road", exits: "nesw" })],
  ["f.road", mk("f.road", "floor", [1, 1, 1], { terrain: "road" })],
  ["f.water", mk("f.water", "floor", [1, 1, 1], { terrain: "water" })],
  ["f.slope", mk("f.slope", "slope", [1, 1, 1], { uphill: "n" })],
  ["f.arch", mk("f.arch", "passage", [1, 2, 1], { through: "ns", clearance: 1 })],
  ["f.fence", mk("f.fence", "wall")],
  ["f.gate", mk("f.gate", "wall", [1, 1, 1], { clearance: 1 })],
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
const idx = (...pieces: Piece[]) => new WorldIndex({ ...newWorld("t"), pieces, ground: ALL_GRASS }, lookup);
const keys = (cells: { x: number; y: number; z: number }[]) =>
  cells.map((c) => `${c.x},${c.y},${c.z}`).sort();

describe("ground movement", () => {
  it("walkers go around blocks and stay off water", () => {
    const i = idx(P("f.block", 6, 0, 5), P("f.water", 5, 0, 4));
    expect(keys(neighbours(i, { x: 5, y: 0, z: 5 }, "walk"))).toEqual(["4,0,5", "5,0,6"]);
  });
  it("cars only drive on roads, boats only on water", () => {
    const i = idx(P("f.road", 0, 0, 0), P("f.road", 1, 0, 0), P("f.water", 0, 0, 1));
    expect(keys(neighbours(i, { x: 0, y: 0, z: 0 }, "drive"))).toEqual(["1,0,0"]);
    expect(neighbours(i, { x: 0, y: 0, z: 1 }, "sail")).toEqual([]);
  });
  it("slopes lead up one level, only along their direction", () => {
    // Slope at (5,0,5) rising north; block at (5,0,4) so its top is level 1.
    const i = idx(P("f.slope", 5, 0, 5), P("f.block", 5, 0, 4));
    expect(keys(neighbours(i, { x: 5, y: 0, z: 6 }, "walk"))).toContain("5,0,5");
    expect(keys(neighbours(i, { x: 4, y: 0, z: 5 }, "walk"))).not.toContain("5,0,5");
    expect(keys(neighbours(i, { x: 5, y: 0, z: 5 }, "walk"))).toEqual(["5,0,6", "5,1,4"]);
    expect(keys(neighbours(i, { x: 5, y: 1, z: 4 }, "walk"))).toContain("5,0,5");
  });
  it("passages let movers through along their axis only", () => {
    const i = idx(P("f.arch", 5, 0, 5));
    expect(keys(neighbours(i, { x: 5, y: 0, z: 6 }, "walk"))).toContain("5,0,5");
    expect(keys(neighbours(i, { x: 4, y: 0, z: 5 }, "walk"))).not.toContain("5,0,5");
  });
  it("walls block, gates don't", () => {
    const i = idx(P("f.fence", 5, 0, 5, 0, "n"), P("f.gate", 7, 0, 5, 0, "n"));
    expect(keys(neighbours(i, { x: 5, y: 0, z: 5 }, "walk"))).not.toContain("5,0,4");
    expect(keys(neighbours(i, { x: 7, y: 0, z: 5 }, "walk"))).toContain("7,0,4");
  });
  it("reachable respects the radius", () => {
    const r = reachable(idx(), { x: 10, y: 0, z: 10 }, "walk", 2);
    expect(r.size).toBe(13);
  });
  it("pathTo goes round a fence, through the gate in it (DECISIONS.md 137)", () => {
    // A fence along the north of row 5, x 3..7, with a gate at x 7.
    const i = idx(...[3, 4, 5, 6].map((x) => P("f.fence", x, 0, 5, 0, "n")), P("f.gate", 7, 0, 5, 0, "n"));
    const path = pathTo(i, { x: 5, y: 0, z: 5 }, "walk", 16, (c) => c.x === 5 && c.z === 3)!;
    expect(path.at(-1)).toEqual({ x: 5, y: 0, z: 3 });
    // Through the gate or round the west end; never straight north.
    expect(path.some((c) => c.z === 4 && (c.x === 7 || c.x === 2))).toBe(true);
    expect(path.length).toBe(6);
    expect(pathTo(i, { x: 5, y: 0, z: 5 }, "walk", 3, (c) => c.x === 5 && c.z === 3)).toBeNull();
    expect(pathTo(i, { x: 5, y: 0, z: 5 }, "walk", 3, (c) => c.x === 5 && c.z === 5)).toEqual([]);
  });
});

describe("roads have a direction (exits)", () => {
  it("cars leave and enter a tile only through its openings", () => {
    // Two parallel north-south roads side by side: no hopping across.
    const i = idx(P("f.straight", 0, 0, 0), P("f.straight", 1, 0, 0), P("f.straight", 0, 0, 1));
    expect(keys(neighbours(i, { x: 0, y: 0, z: 0 }, "drive"))).toEqual(["0,0,1"]);
    // Turned a quarter, a straight runs east-west.
    const j = idx(P("f.straight", 0, 0, 0, 1), P("f.straight", 1, 0, 0, 1), P("f.straight", 0, 0, 1, 1));
    expect(keys(neighbours(j, { x: 0, y: 0, z: 0 }, "drive"))).toEqual(["1,0,0"]);
  });

  it("follows the road round a corner, then turns around at the dead end", () => {
    // Up the straight (moving north), into a corner (opens south and east), then east.
    const i = idx(P("f.straight", 2, 0, 3), P("f.corner", 2, 0, 2), P("f.straight", 3, 0, 2, 1));
    const route = driveRoute(i, { x: 2, y: 0, z: 3 }, "n", 4, () => 0);
    expect(route.map((s) => `${s.cell.x},${s.cell.z} ${s.dir}>${s.next}`)).toEqual([
      "2,2 n>e",
      "3,2 e>w",
      "2,2 w>s",
      "2,3 s>s",
    ]);
  });

  it("at a crossing it never goes back, and mostly goes straight", () => {
    const i = idx(
      P("f.cross", 5, 0, 5),
      P("f.straight", 5, 0, 4),
      P("f.straight", 5, 0, 6),
      P("f.straight", 4, 0, 5, 1),
      P("f.straight", 6, 0, 5, 1),
    );
    const firsts = Array.from({ length: 50 }, (_, k) =>
      driveRoute(i, { x: 5, y: 0, z: 6 }, "n", 2, () => k / 50),
    );
    expect(firsts.every((r) => r[0]!.cell.x === 5 && r[0]!.cell.z === 5)).toBe(true);
    const ways = firsts.map((r) => r[0]!.next);
    expect(ways).not.toContain("s");
    expect(ways.filter((w) => w === "n").length).toBeGreaterThan(ways.filter((w) => w === "e").length);
  });

  it("keeps right, and cuts across where the lanes meet at a turn", () => {
    const c = { x: 3, y: 0, z: 3 };
    expect(lanePoint({ cell: c, dir: "n", next: "n" })).toEqual({ x: 3.5 + LANE, z: 3.5 });
    expect(lanePoint({ cell: c, dir: "s", next: "s" })).toEqual({ x: 3.5 - LANE, z: 3.5 });
    // Turning right from north to east: the inside corner.
    expect(lanePoint({ cell: c, dir: "n", next: "e" })).toEqual({ x: 3.5 + LANE, z: 3.5 + LANE });
    expect(lanePoint({ cell: c, dir: "n", next: "s" })).toEqual({ x: 3.5, z: 3.5 });
  });

  it("build-mode marks: which openings meet a road and which just end", () => {
    const at = (i: ReturnType<typeof idx>, x: number, z: number) =>
      Object.fromEntries(
        roadMarks(i)
          .find((m) => m.cell.x === x && m.cell.z === z)!
          .exits.map((e) => [e.d, e.linked]),
      );
    // Two straights in a row meet; their far ends are open.
    const row = idx(P("f.straight", 0, 0, 0), P("f.straight", 0, 0, 1));
    expect(at(row, 0, 0)).toEqual({ n: false, s: true });
    expect(at(row, 0, 1)).toEqual({ n: true, s: false });
    // A corner opening south and east below a straight: they don't meet.
    const bent = idx(P("f.straight", 0, 0, 0), P("f.corner", 0, 0, 1));
    expect(at(bent, 0, 0)).toEqual({ n: false, s: false });
    expect(at(bent, 0, 1)).toEqual({ e: false, s: false });
  });
});

describe("lilies and buoys (DECISIONS.md 83)", () => {
  const T = new Map<string, Item>([
    ...ITEMS,
    ["f.lily", mk("f.lily", "decor", [1, 1, 1], { water: true })],
    ["f.buoy", mk("f.buoy", "prop", [1, 1, 1], { water: true })],
  ]);
  const pond = (...pieces: Piece[]) =>
    new WorldIndex({ ...newWorld("t"), pieces, ground: "w".repeat(32 * 32) }, (id) => T.get(id));
  it("boats sail over lilies but go around buoys", () => {
    const i = pond(P("f.lily", 6, 0, 5), P("f.buoy", 4, 0, 5));
    const n = keys(neighbours(i, { x: 5, y: 0, z: 5 }, "sail"));
    expect(n).toContain("6,0,5");
    expect(n).not.toContain("4,0,5");
  });
});
