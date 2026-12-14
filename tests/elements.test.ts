import { describe, expect, it } from "vitest";
import en from "../content/en/elements.json";
import nb from "../content/nb/elements.json";
import { ELEMENTS, ROUND_SIZE, matches, nextBox, pickRound, pool } from "../src/games/elements/logic";
import { position } from "../src/games/elements/MasteryTable";
import { mulberry32 } from "../src/loot/rng";

describe("element content", () => {
  it("has all 118 elements, each named in English and Norwegian", () => {
    expect(ELEMENTS).toHaveLength(118);
    for (const e of ELEMENTS) {
      expect((en as Record<string, { name: string }>)[e.symbol]?.name).toBeTruthy();
      expect((nb as Record<string, { name: string } | string>)[e.symbol]).toBeTruthy();
    }
  });
  it("pools grow with difficulty and D5 is everything", () => {
    const sizes = [1, 2, 3, 4, 5].map((d) => pool(d).length);
    expect(sizes).toEqual([...sizes].sort((a, b) => a - b));
    expect(sizes[0]).toBeGreaterThanOrEqual(ROUND_SIZE);
    expect(sizes[4]).toBe(118);
  });
  it("every element has a unique place in the periodic table", () => {
    const seen = new Set(ELEMENTS.map((e) => position(e.number).join(",")));
    expect(seen.size).toBe(118);
    expect(position(26)).toEqual([4, 8]); // Fe
    expect(position(79)).toEqual([6, 11]); // Au
    expect(position(118)).toEqual([7, 18]); // Og
  });
});

describe("element answers", () => {
  it("match case-insensitively with variants, but no typos", () => {
    const al = { name: "Aluminium", variants: ["Aluminum"] };
    expect(matches("  aluminium ", al)).toBe(true);
    expect(matches("ALUMINUM", al)).toBe(true);
    expect(matches("aluminim", al)).toBe(false);
  });
  it("Leitner: right moves up to 5, wrong back to 1", () => {
    expect(nextBox(undefined, true)).toBe(2);
    expect(nextBox(5, true)).toBe(5);
    expect(nextBox(4, false)).toBe(1);
  });
  it("rounds have 12 distinct symbols from the pool, weak ones first", () => {
    const leitner = Object.fromEntries(pool(2).map((e) => [e.symbol, 5]));
    leitner.Fe = 1;
    leitner.Au = 1;
    for (let s = 0; s < 20; s++) {
      const r = pickRound(2, mulberry32(s), leitner);
      expect(new Set(r.map((e) => e.symbol)).size).toBe(ROUND_SIZE);
      expect(r.every((e) => e.level <= 2)).toBe(true);
      expect(r.map((e) => e.symbol)).toEqual(expect.arrayContaining(["Fe", "Au"]));
    }
  });
});
