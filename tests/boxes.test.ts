import { describe, expect, it } from "vitest";
import { dropTables, items } from "../src/catalog";
import { applyRound } from "../src/games/shared/progress";
import { openBox } from "../src/loot/boxes";
import { mulberry32 } from "../src/loot/rng";
import { newSave, SaveSchema } from "../src/storage/schema";

const clear = (s: ReturnType<typeof newSave>, seed: number) =>
  applyRound(
    s,
    {
      game: "maths",
      difficulty: 1,
      tierId: "maths.d1",
      cleared: true,
      accuracy: 1,
      score: 0,
      durationMs: 20_000,
      flawless: false,
    },
    dropTables.maths!,
    items,
    mulberry32(seed),
    5,
  );

describe("box pile", () => {
  it("earned boxes are kept unopened: nothing reaches the inventory yet", () => {
    const s = newSave();
    const before = { ...s.inventory };
    const out = clear(s, 3); // first clear: the box and a bonus box
    expect(s.boxes).toHaveLength(2);
    expect(s.boxes.map((b) => b.id)).toEqual(out.drops.map((d) => d.id));
    expect(s.boxes[0]!.tierId).toBe("maths.d1");
    expect(s.boxes[1]!.bonus).toBe(true);
    expect(s.inventory).toEqual(before);
    expect(SaveSchema.safeParse(s).success).toBe(true);
  });

  it("opening moves the item to the inventory, once; the rest wait", () => {
    const s = newSave();
    clear(s, 3);
    const [a, b] = s.boxes;
    const had = s.inventory[a!.item] ?? 0;
    const opened = openBox(s, a!.id, "2027-01-01")!;
    expect(opened.item).toBe(a!.item);
    expect(s.inventory[a!.item]).toBe(had + a!.qty);
    expect(opened.isNew).toBe(had === 0 && !newSave().discovered[a!.item]);
    expect(s.discovered[a!.item]).toBeDefined();
    expect(s.boxes.map((x) => x.id)).toEqual([b!.id]);
    expect(openBox(s, a!.id)).toBeNull(); // no double opening
    expect(s.inventory[a!.item]).toBe(had + a!.qty);
  });

  it("a save from before the box pile loads with an empty pile", () => {
    const s = newSave() as Partial<ReturnType<typeof newSave>>;
    delete s.boxes;
    const parsed = SaveSchema.parse(JSON.parse(JSON.stringify(s)));
    expect(parsed.boxes).toEqual([]);
  });
});
