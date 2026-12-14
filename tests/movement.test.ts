import { describe, expect, it } from "vitest";
import type { Item } from "../src/catalog/schema";
import { neighbours, reachable } from "../src/hub/movement";
import { WorldIndex } from "../src/hub/world";
import { newWorld, type Piece } from "../src/storage/schema";

const mk = (id: string, shape: Item["shape"], size: Item["size"] = [1, 1, 1], extra: Partial<Item> = {}): Item => ({
  id, family: "f", category: "block", shape, size, rarity: "common", model: "m.glb", kit: "k", stack: [1, 1], ...extra,
});
const ITEMS = new Map<string, Item>([
  ["f.block", mk("f.block", "block")],
  ["f.road", mk("f.road", "floor", [1, 1, 1], { terrain: "road" })],
  ["f.water", mk("f.water", "floor", [1, 1, 1], { terrain: "water" })],
  ["f.slope", mk("f.slope", "slope", [1, 1, 1], { uphill: "n" })],
  ["f.arch", mk("f.arch", "passage", [1, 2, 1], { through: "ns", clearance: 1 })],
  ["f.fence", mk("f.fence", "wall")],
  ["f.gate", mk("f.gate", "wall", [1, 1, 1], { clearance: 1 })],
]);
const lookup = (id: string) => ITEMS.get(id);
const P = (item: string, x: number, y: number, z: number, rot: Piece["rot"] = 0, edge?: Piece["edge"]): Piece => ({ item, x, y, z, rot, ...(edge ? { edge } : {}) });
const idx = (...pieces: Piece[]) => new WorldIndex({ ...newWorld("t"), pieces }, lookup);
const keys = (cells: { x: number; y: number; z: number }[]) => cells.map((c) => `${c.x},${c.y},${c.z}`).sort();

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
});
