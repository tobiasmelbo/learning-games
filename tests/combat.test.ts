import { describe, expect, it } from "vitest";
import { items } from "../src/catalog";
import {
  DAMAGE,
  MAX_HP,
  SIDES,
  attackOf,
  foes,
  hurt,
  pickTarget,
  reach,
  sideOf,
  styleOf,
  type Fighter,
} from "../src/hub/combat";

describe("combat rules", () => {
  it("puts real figures on the sides", () => {
    const ids = new Set(items.map((i) => i.id));
    for (const id of Object.keys(SIDES)) {
      expect(ids.has(id), id).toBe(true);
      expect(items.find((i) => i.id === id)!.category).toBe("character");
    }
    expect(sideOf("characters.knight")).toBe("light");
    expect(sideOf("spooky.zombie")).toBe("dark");
    expect(sideOf("characters.villager_a")).toBeNull();
    expect(sideOf("spooky.ghost")).toBeNull();
  });
  it("makes archers fragile and close fighters tough", () => {
    expect(MAX_HP[styleOf("characters.archer")]).toBeLessThan(MAX_HP[styleOf("characters.knight")]);
    expect(styleOf("characters.wizard_purple")).toBe("mage");
  });
  it("makes weapons matter", () => {
    expect(DAMAGE.sword).toBeGreaterThan(2 * DAMAGE.fist);
    expect(DAMAGE.spear).toBeGreaterThan(2 * DAMAGE.fist);
    expect(attackOf("melee", null)).toBe("fist");
    expect(attackOf("melee", "sword")).toBe("sword");
    expect(attackOf("archer", "sword")).toBe("arrow");
    expect(reach("melee", "spear").max).toBeGreaterThan(reach("melee", "sword").max);
  });
  it("knocks anyone out with a siege shot", () => {
    for (const hp of Object.values(MAX_HP)) expect(hurt(hp, "siege").down).toBe(true);
    expect(hurt(100, "fist")).toEqual({ hp: 93, down: false });
  });
  it("only fights the other side", () => {
    expect(foes("dark", "light")).toBe(true);
    expect(foes("dark", "dark")).toBe(false);
    expect(foes("dark", null)).toBe(false);
  });
  it("picks the nearest foe in sight, near home, and keeps it", () => {
    const me: Fighter = { id: "k", side: "light", x: 0, z: 0, out: false };
    const home = { x: 0, z: 0 };
    const others: Fighter[] = [
      { id: "friend", side: "light", x: 1, z: 0, out: false },
      { id: "far", side: "dark", x: 9, z: 0, out: false },
      { id: "z1", side: "dark", x: 3, z: 0, out: false },
      { id: "z2", side: "dark", x: 2.6, z: 0, out: false },
      { id: "down", side: "dark", x: 0.5, z: 0, out: true },
      { id: "villager", side: null, x: 0.3, z: 0, out: false },
    ];
    expect(pickTarget(me, home, others, null)?.id).toBe("z2");
    expect(pickTarget(me, home, others, "z1")?.id).toBe("z1");
    expect(pickTarget(me, { x: -20, z: 0 }, others, null)).toBeNull();
  });
});

describe("sight (DECISIONS.md 137)", () => {
  it("a foe it can't see is passed over for one it can", () => {
    const me = { id: "k", side: "light" as const, x: 5, z: 5, out: false };
    const near = { id: "z1", side: "dark" as const, x: 6, z: 5, out: false };
    const far = { id: "z2", side: "dark" as const, x: 9, z: 5, out: false };
    expect(pickTarget(me, { x: 5, z: 5 }, [near, far], null, (o) => o.id !== "z1")?.id).toBe("z2");
    expect(pickTarget(me, { x: 5, z: 5 }, [near, far], null, () => false)).toBeNull();
  });
});
