import { describe, expect, it } from "vitest";
import en from "../content/en/elements.json";
import nb from "../content/nb/elements.json";
import { ELEMENTS, follows } from "../src/games/elements/logic";
import { toPractise } from "../src/games/maths/tips";
import { TAG_LEVEL, weakSpots } from "../src/games/maths/WeakSpots";
import { fingerFor, missedKeys } from "../src/games/typing/fingers";

// What to practise after a round, and the tips with it (DESIGN.md §8.7).

type Names = Record<string, { name: string }>;
const odd = (names: Names) =>
  ELEMENTS.filter((e) => names[e.symbol] && !follows(e.symbol, names[e.symbol]!.name)).map((e) => e.symbol);

describe("element symbol origins", () => {
  it("knows when a symbol follows its name", () => {
    expect(follows("Mg", "magnesium")).toBe(true);
    expect(follows("Cl", "klor")).toBe(false);
    expect(follows("Cl", "chlorine")).toBe(true);
    expect(follows("Fe", "jern")).toBe(false);
    expect(follows("Zn", "zinc")).toBe(true);
    expect(follows("Uue", "ununennium")).toBe(true);
  });

  it("has an origin for every symbol that doesn't follow its English or Norwegian name", () => {
    const need = new Set([...odd(en as unknown as Names), ...odd(nb as unknown as Names)]);
    const missing = [...need].filter((s) => !ELEMENTS.find((e) => e.symbol === s)!.origin);
    expect(missing).toEqual([]);
  });

  it("has no origin that neither language needs", () => {
    const need = new Set([...odd(en as unknown as Names), ...odd(nb as unknown as Names)]);
    expect(ELEMENTS.filter((e) => e.origin && !need.has(e.symbol)).map((e) => e.symbol)).toEqual([]);
  });
});

describe("maths: what to practise", () => {
  const a = (wrong: number, ms: number) => ({ wrong, ms });
  it("takes misses first, most first", () => {
    expect(toPractise([a(0, 2000), a(1, 3000), a(3, 2000), a(0, 2500)], null)).toEqual([2, 1]);
  });
  it("adds the task the time ran out on", () => {
    expect(toPractise([a(1, 3000), a(0, 2000), a(0, 0)], 2)).toEqual([0, 2]);
  });
  it("adds one clearly slow task when there is room", () => {
    expect(toPractise([a(0, 2000), a(0, 2100), a(0, 9000), a(0, 1900), a(0, 7000)], null)).toEqual([2]);
    // Not slow enough: under 5 s.
    expect(toPractise([a(0, 1000), a(0, 1100), a(0, 4000)], null)).toEqual([]);
  });
  it("gives at most three", () => {
    expect(toPractise([a(1, 1), a(2, 1), a(3, 1), a(4, 1), a(5, 1)], null)).toEqual([4, 3, 2]);
  });
});

describe("typing: missed keys", () => {
  it("has a finger for every letter key on both keyboards", () => {
    for (const k of "qwertyuiopåasdfghjkløæzxcvbnm") expect(fingerFor(k), k).not.toBeNull();
    expect(fingerFor("F")).toBe("li");
    expect(fingerFor("j")).toBe("ri");
    expect(fingerFor("ø")).toBe("rp");
    expect(fingerFor("é")).toBeNull();
  });
  it("lists the letters missed twice or more, most first", () => {
    const k = { a: { wrong: 1 }, s: { wrong: 4 }, e: { wrong: 2 }, r: { wrong: 2 }, t: { wrong: 3 } };
    expect(missedKeys(k)).toEqual([
      { key: "s", wrong: 4 },
      { key: "t", wrong: 3 },
      { key: "e", wrong: 2 },
    ]);
  });
});

describe("maths: weak spots", () => {
  it("names every skill tag in both languages", async () => {
    const en = (await import("../src/i18n/locales/en.json")).default.games.maths.tags as Record<
      string,
      unknown
    >;
    const nb = (await import("../src/i18n/locales/nb.json")).default.games.maths.tags as Record<
      string,
      unknown
    >;
    const get = (tree: Record<string, unknown>, key: string) =>
      key.split(".").reduce<unknown>((n, p) => (n as Record<string, unknown> | undefined)?.[p], tree);
    for (const tag of Object.keys(TAG_LEVEL)) {
      expect(typeof get(en, tag), tag).toBe("string");
      expect(typeof get(nb, tag), tag).toBe("string");
    }
    expect(Object.keys(TAG_LEVEL)).toHaveLength(20);
  });
  it("lists the weakest three, from the threshold up", () => {
    const s = (seen: number, wrong: number, avgMs: number) => ({ seen, wrong, avgMs });
    const weak = weakSpots({
      "mul.tables": s(20, 6, 4000),
      "add.20": s(20, 0, 2000),
      neg: s(10, 5, 6000),
      pct: s(2, 2, 9000), // too few to tell
      "sq.12": s(10, 2, 5000),
      "div.12": s(10, 1, 6000),
    }).map((w) => w.tag);
    expect(weak).toEqual(["neg", "mul.tables", "sq.12"]);
  });
});
