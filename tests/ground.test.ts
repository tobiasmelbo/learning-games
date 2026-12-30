import { describe, expect, it } from "vitest";
import type { Item } from "../src/catalog/schema";
import {
  groundAt,
  inUnlocked,
  nextRing,
  progressOf,
  starterGround,
  unlockedArea,
  unlockedSize,
  withGround,
} from "../src/hub/ground";
import { terrainAt } from "../src/hub/movement";
import { Collision } from "../src/hub/physics";
import { WorldIndex, canPaint, canPlace } from "../src/hub/world";
import { parseSave } from "../src/storage/save";
import { newSave, newWorld, type Piece } from "../src/storage/schema";

const mk = (id: string, shape: Item["shape"], extra: Partial<Item> = {}): Item => ({
  id,
  family: "f",
  category: "block",
  shape,
  size: [1, 1, 1],
  rarity: "common",
  model: "m.glb",
  kit: "k",
  stack: [1, 1],
  ...extra,
});
const ITEMS = new Map<string, Item>([
  ["f.block", mk("f.block", "block")],
  ["f.bridge", mk("f.bridge", "floor")],
  ["f.boat", mk("f.boat", "vehicle", { category: "vehicle", movement: "sail" })],
]);
const lookup = (id: string) => ITEMS.get(id);
const P = (item: string, x: number, y: number, z: number): Piece => ({ item, x, y, z, rot: 0 });

/** A world with ground only where `paint` says. */
function world(paint: [number, number, Parameters<typeof withGround>[3]][], ...pieces: Piece[]) {
  let w = { ...newWorld("t"), ground: ".".repeat(32 * 32), pieces };
  for (const [x, z, g] of paint) w = { ...w, ground: withGround(w, x, z, g) };
  return w;
}

describe("ground grid", () => {
  it("reads and writes cells, nothing outside the world", () => {
    const w = world([[3, 4, "sand"]]);
    expect(groundAt(w, 3, 4)).toBe("sand");
    expect(groundAt(w, 4, 3)).toBe(null);
    expect(groundAt(w, -1, 0)).toBe(null);
    expect(groundAt(w, 32, 0)).toBe(null);
  });

  it("new worlds start with an 8×8 centred field and a pond", () => {
    const g = starterGround(32, 32);
    expect([...g].filter((c) => c !== ".").length).toBe(64);
    expect([...g].filter((c) => c === "w").length).toBe(5);
    const w = { size: { x: 32, z: 32 }, ground: g };
    expect(groundAt(w, 11, 11)).toBe(null);
    expect(groundAt(w, 12, 19)).toBe("grass");
    expect(groundAt(w, 19, 19)).toBe("grass");
    expect(groundAt(w, 20, 19)).toBe(null);
  });
});

describe("unlock rings", () => {
  it("grow from 8 to 32 with progress", () => {
    expect(unlockedSize(0)).toBe(8);
    expect(unlockedSize(4)).toBe(8);
    expect(unlockedSize(5)).toBe(12);
    expect(unlockedSize(15)).toBe(16);
    expect(unlockedSize(150)).toBe(32);
    expect(nextRing(10)).toEqual({ size: 16, at: 15 });
    expect(nextRing(500)).toBe(null);
  });
  it("are centred", () => {
    expect(unlockedArea({ size: { x: 32, z: 32 } }, 12)).toEqual({ min: 10, max: 22 });
    expect(inUnlocked({ size: { x: 32, z: 32 } }, 16, 8, 23)).toBe(true);
    expect(inUnlocked({ size: { x: 32, z: 32 } }, 16, 7, 23)).toBe(false);
  });
  it("progress counts cleared rounds and solved daily words", () => {
    const s = newSave();
    s.games.maths.stats.cleared = 4;
    s.games.typing.stats.cleared = 3;
    s.daily.stats.puzzlesSolved = 2;
    expect(progressOf(s)).toBe(9);
  });
});

describe("placing on ground", () => {
  it("needs ground at level 0, of the right kind", () => {
    const w = world([
      [1, 1, "grass"],
      [2, 1, "water"],
    ]);
    const idx = new WorldIndex(w, lookup);
    expect(canPlace(idx, P("f.block", 1, 0, 1))).toBe(null);
    expect(canPlace(idx, P("f.block", 3, 0, 1))).toBe("ground");
    expect(canPlace(idx, P("f.block", 2, 0, 1))).toBe("water");
    expect(canPlace(idx, P("f.bridge", 2, 0, 1))).toBe(null);
    expect(canPlace(idx, P("f.boat", 2, 0, 1))).toBe(null);
    expect(canPlace(idx, P("f.boat", 1, 0, 1))).toBe("land");
  });
  it("stacking on a block doesn't need ground", () => {
    const w = world([[1, 1, "grass"]], P("f.block", 1, 0, 1));
    expect(canPlace(new WorldIndex(w, lookup), P("f.block", 1, 1, 1))).toBe(null);
  });
});

describe("painting ground", () => {
  const field = (...pieces: Piece[]) =>
    world(
      [
        [12, 12, "grass"],
        [13, 12, "water"],
        [14, 12, "water"],
      ],
      ...pieces,
    );
  it("only inside the unlocked square", () => {
    const idx = new WorldIndex(field(), lookup);
    expect(canPaint(idx, 12, 13, "sand", 12)).toBe(null);
    expect(canPaint(idx, 5, 5, "sand", 12)).toBe("locked");
    expect(canPaint(idx, 5, 5, "sand", 32)).toBe(null);
  });
  it("never from under a piece, nor the wrong kind under it", () => {
    const idx = new WorldIndex(field(P("f.block", 12, 0, 12), P("f.boat", 13, 0, 12)), lookup);
    expect(canPaint(idx, 12, 12, null, 12)).toBe("used");
    expect(canPaint(idx, 12, 12, "sand", 12)).toBe(null);
    expect(canPaint(idx, 12, 12, "water", 12)).toBe("water");
    expect(canPaint(idx, 13, 12, "grass", 12)).toBe("land");
    expect(canPaint(idx, 14, 12, "grass", 12)).toBe(null);
  });
  it("a block on a bridge stands on land, even over water", () => {
    const w = field(P("f.bridge", 13, 0, 12), P("f.block", 13, 0, 12));
    expect(canPaint(new WorldIndex(w, lookup), 13, 12, "water", 12)).toBe(null);
    expect(canPlace(new WorldIndex(field(P("f.bridge", 14, 0, 12)), lookup), P("f.block", 14, 0, 12))).toBe(
      null,
    );
  });
});

describe("movers and ground", () => {
  it("water ground is water terrain; a bridge on it is not", () => {
    const w = world([[2, 1, "water"]]);
    expect(terrainAt(new WorldIndex(w, lookup), { x: 2, y: 0, z: 1 })).toBe("water");
    const b = world([[2, 1, "water"]], P("f.bridge", 2, 0, 1));
    expect(terrainAt(new WorldIndex(b, lookup), { x: 2, y: 0, z: 1 })).toBe("ground");
  });
  it("bodies stay over painted ground", () => {
    const col = new Collision(
      new WorldIndex(
        world([
          [5, 5, "grass"],
          [6, 5, "grass"],
        ]),
        lookup,
      ),
    );
    const body = (x: number, z: number) => ({ x, y: 0, z, r: 0.3, h: 1 });
    expect(col.inBounds(body(5.5, 5.5))).toBe(true);
    expect(col.inBounds(body(6, 5.5))).toBe(true);
    expect(col.inBounds(body(6.8, 5.5))).toBe(false);
    expect(col.inBounds(body(5.5, 5.8))).toBe(false);
  });
});

describe("save v2", () => {
  it("a v1 save starts fresh but keeps its settings", () => {
    const v1 = {
      schema: 1,
      settings: { locale: "nb", sound: false, music: false, reducedMotion: "on", shadows: false },
      worlds: [{ id: "x" }],
    };
    const { save, migrated } = parseSave(JSON.stringify(v1));
    expect(migrated).toBe(true);
    expect(save.settings).toMatchObject({
      locale: "nb",
      sound: false,
      reducedMotion: "on",
      shadows: false,
      timeOfDay: "auto",
    });
    expect(save.worlds).toHaveLength(1);
    expect(save.worlds[0]!.ground).toHaveLength(32 * 32);
  });
});
