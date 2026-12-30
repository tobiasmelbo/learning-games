import { describe, expect, it } from "vitest";
import type { DropTable, Item } from "../src/catalog/schema";
import { items as catalogItems, dropTables, families } from "../src/catalog";
import { itemOdds, poolOf, rarityOdds } from "../src/loot/odds";
import { nextPityCount, rollDrop } from "../src/loot/roll";
import { mulberry32 } from "../src/loot/rng";
import { sourcesOf } from "../src/loot/sources";

const item = (id: string, rarity: Item["rarity"], family = "f"): Item => ({
  id,
  family,
  category: "block",
  shape: "block",
  size: [1, 1, 1],
  rarity,
  model: "m.glb",
  kit: "k",
  stack: [1, 3],
});
const ITEMS = [
  item("f.a", "common"),
  item("f.b", "common"),
  item("f.c", "uncommon"),
  item("f.d", "rare"),
  item("g.x", "epic", "g"),
];
const TABLE: DropTable = {
  game: "t",
  families: ["f"],
  include: [],
  pity: { rarity: "rare", after: 3 },
  tiers: [
    { id: "t.1", weights: { common: 100 } },
    { id: "t.2", weights: { common: 60, uncommon: 30, rare: 10 } },
    { id: "t.3", weights: { common: 50, epic: 50 } },
  ],
};

describe("odds", () => {
  it("pool is families plus include", () => {
    expect(poolOf(TABLE, ITEMS).map((i) => i.id)).toEqual(["f.a", "f.b", "f.c", "f.d"]);
    expect(poolOf({ ...TABLE, include: ["g.x"] }, ITEMS)).toHaveLength(5);
  });
  it("skips rarities with an empty pool", () => {
    expect(rarityOdds(TABLE, "t.3", poolOf(TABLE, ITEMS))).toEqual({ common: 1 });
  });
  it("bonuses multiply everything above common", () => {
    const o = rarityOdds(TABLE, "t.2", poolOf(TABLE, ITEMS), { personalBest: true, flawless: true });
    const m = 1.875;
    const total = 60 + 30 * m + 10 * m;
    expect(o.rare).toBeCloseTo((10 * m) / total);
  });
  it("pity rolls only at or above the pity rarity, on the after-th clear", () => {
    const pool = poolOf(TABLE, ITEMS);
    expect(rarityOdds(TABLE, "t.2", pool, { pityCount: 1 }).common).toBeGreaterThan(0);
    expect(rarityOdds(TABLE, "t.2", pool, { pityCount: 2 })).toEqual({ rare: 1 });
    // tier 1 can't roll rare: no pity there
    expect(rarityOdds(TABLE, "t.1", pool, { pityCount: 99 })).toEqual({ common: 1 });
  });
  it("item odds sum to 1 and split evenly within a rarity", () => {
    const odds = itemOdds(TABLE, "t.2", ITEMS);
    expect([...odds.values()].reduce((a, b) => a + b, 0)).toBeCloseTo(1);
    expect(odds.get("f.a")).toBeCloseTo(0.3);
  });
});

describe("roll", () => {
  it("observed rates match displayed odds over 100k rolls", () => {
    const rng = mulberry32(42);
    const counts = new Map<string, number>();
    const N = 100_000;
    for (let i = 0; i < N; i++) {
      const d = rollDrop(TABLE, "t.2", ITEMS, rng)!;
      counts.set(d.item, (counts.get(d.item) ?? 0) + 1);
      expect(d.qty).toBeGreaterThanOrEqual(1);
      expect(d.qty).toBeLessThanOrEqual(3);
    }
    for (const [id, p] of itemOdds(TABLE, "t.2", ITEMS))
      expect(Math.abs((counts.get(id) ?? 0) / N - p)).toBeLessThan(0.01);
  });
  it("pity counter resets on a rare or better and counts up otherwise", () => {
    expect(nextPityCount(TABLE, 4, { item: "f.d", qty: 1, rarity: "rare", pity: false })).toBe(0);
    expect(nextPityCount(TABLE, 4, { item: "f.a", qty: 1, rarity: "common", pity: false })).toBe(5);
  });
  it("guaranteed drop is marked as pity", () => {
    const d = rollDrop(TABLE, "t.2", ITEMS, mulberry32(1), { pityCount: 2 })!;
    expect(d.rarity).toBe("rare");
    expect(d.pity).toBe(true);
  });
});

describe("catalog data", () => {
  it("every family is reachable from a drop table", () => {
    for (const f of families)
      expect(
        Object.values(dropTables).some((t) => t.families.includes(f)),
        f,
      ).toBe(true);
  });
  // Slow (every item against every table): 5 s wasn't enough on a slow machine.
  it("every item can drop somewhere", { timeout: 20_000 }, () => {
    for (const i of catalogItems)
      expect(sourcesOf(i.id, dropTables, catalogItems).length, i.id).toBeGreaterThan(0);
  });
  it("every tier has something to drop", () => {
    for (const t of Object.values(dropTables))
      for (const tier of t.tiers) expect(itemOdds(t, tier.id, catalogItems).size, tier.id).toBeGreaterThan(0);
  });
});
