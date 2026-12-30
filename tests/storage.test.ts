import { describe, expect, it } from "vitest";
import {
  KEY,
  loadNotice,
  loadSave,
  getSave,
  updateSave,
  flush,
  corruptData,
  type KeyValueStore,
} from "../src/storage/save";
import { migrate } from "../src/storage/migrations";
import { newSave, SaveSchema } from "../src/storage/schema";
import { exportJson, readExport } from "../src/storage/transfer";
import { applyRound } from "../src/games/shared/progress";
import { dropTables, items } from "../src/catalog";
import { mulberry32 } from "../src/loot/rng";

const memory = (init: Record<string, string> = {}): KeyValueStore & { data: Record<string, string> } => {
  const data = { ...init };
  return {
    data,
    getItem: (k) => data[k] ?? null,
    setItem: (k, v) => void (data[k] = v),
    removeItem: (k) => void delete data[k],
  };
};

describe("save", () => {
  it("a new save is valid", () => {
    expect(SaveSchema.safeParse(newSave()).success).toBe(true);
  });
  it("starts fresh, persists and reloads", () => {
    const m = memory();
    loadSave(m);
    expect(loadNotice()).toBe("new");
    updateSave((s) => void (s.inventory["basic.crate"] = 3));
    flush();
    loadSave(m);
    expect(loadNotice()).toBe("loaded");
    expect(getSave().inventory["basic.crate"]).toBe(3);
  });
  it("keeps corrupt data aside and starts fresh", () => {
    const m = memory({ [KEY]: "{not json" });
    loadSave(m);
    expect(loadNotice()).toBe("corrupt");
    expect(corruptData()).toBe("{not json");
  });
  it("migrations run in order and refuse newer saves", () => {
    const list = [
      { from: 0, to: 1, migrate: (o: Record<string, unknown>) => ({ ...o, schema: 1, added: true }) },
    ];
    expect(migrate({ schema: 0 }, 1, list)).toEqual({ schema: 1, added: true });
    expect(() => migrate({ schema: 2 }, 1, list)).toThrow();
  });
  it("export round-trips and rejects other files", () => {
    const s = newSave();
    const { save, summary } = readExport(exportJson(s));
    expect(save).toEqual(s);
    expect(summary.worlds).toBe(1);
    expect(() => readExport(JSON.stringify({ app: "other", save: {} }))).toThrow("notOurs");
    expect(() => readExport("nope")).toThrow("notJson");
  });
});

describe("round outcome", () => {
  it("first clear unlocks the next difficulty and gives a bonus box", () => {
    const s = newSave();
    const out = applyRound(
      s,
      {
        game: "maths",
        difficulty: 1,
        tierId: "maths.d1",
        cleared: true,
        accuracy: 1,
        score: 0,
        durationMs: 20_000,
        flawless: true,
      },
      dropTables.maths!,
      items,
      mulberry32(3),
      5,
    );
    expect(out.firstClear).toBe(true);
    expect(out.unlocked).toBe(2);
    expect(out.drops).toHaveLength(2);
    expect(out.drops[1]!.bonus).toBe(true);
    expect(s.games.maths.unlocked).toBe(2);
    expect(s.games.maths.best["1"]!.timeMs).toBe(20_000);
    const again = applyRound(
      s,
      {
        game: "maths",
        difficulty: 1,
        tierId: "maths.d1",
        cleared: true,
        accuracy: 1,
        score: 0,
        durationMs: 15_000,
        flawless: false,
      },
      dropTables.maths!,
      items,
      mulberry32(4),
      5,
    );
    expect(again.drops).toHaveLength(1);
    expect(again.personalBest).toBe(true);
    expect(s.history).toHaveLength(2);
  });
  it("a lost round gives nothing but counts as played", () => {
    const s = newSave();
    const out = applyRound(
      s,
      {
        game: "maths",
        difficulty: 1,
        tierId: "maths.d1",
        cleared: false,
        accuracy: 0.5,
        score: 0,
        durationMs: 45_000,
        flawless: false,
      },
      dropTables.maths!,
      items,
      mulberry32(3),
      5,
    );
    expect(out.drops).toHaveLength(0);
    expect(s.games.maths.stats.played).toBe(1);
    expect(s.games.maths.unlocked).toBe(1);
  });
});

describe("removed items (DECISIONS.md 83)", () => {
  it("become their replacements everywhere in a save", async () => {
    const { REPLACED } = await import("../src/storage/replaced");
    const { parseSave } = await import("../src/storage/save");
    const s = newSave();
    s.worlds[0]!.pieces.push({ item: "winter.bench", x: 1, y: 0, z: 1, rot: 0 });
    s.inventory["nature.fence_planks"] = 2;
    s.inventory["nature.fence"] = 3;
    s.discovered["city.banner_tower"] = "2026-12-01T00:00:00.000Z";
    const { save, migrated } = parseSave(JSON.stringify(s));
    expect(migrated).toBe(true);
    expect(save.worlds[0]!.pieces.at(-1)!.item).toBe("spooky.bench");
    expect(save.inventory["nature.fence"]).toBe(5);
    expect(save.inventory["nature.fence_planks"]).toBeUndefined();
    expect(save.discovered["fantasy.banner"]).toBeDefined();
    // Every replacement is in the catalog; no removed item is.
    for (const [from, to] of Object.entries(REPLACED)) {
      expect(
        items.some((i) => i.id === to),
        to,
      ).toBe(true);
      expect(
        items.some((i) => i.id === from),
        from,
      ).toBe(false);
    }
  });
  it("leaves a save without them as it is", async () => {
    const { parseSave } = await import("../src/storage/save");
    expect(parseSave(JSON.stringify(newSave())).migrated).toBe(false);
  });
});
