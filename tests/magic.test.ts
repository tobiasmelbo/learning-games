import { describe, expect, it } from "vitest";
import { mulberry32 } from "../src/loot/rng";
import { countSolutions, generatePuzzle, isMagic, LEVELS, lineState, lines } from "../src/games/magic/logic";

describe("magic squares", () => {
  it("has 2n + 2 lines", () => {
    expect(lines(3)).toHaveLength(8);
    expect(lines(4)).toHaveLength(10);
    expect(lines(3).at(-1)).toEqual([2, 4, 6]);
  });

  it("makes puzzles with one solution at every level", () => {
    for (let d = 1; d <= 5; d++) {
      const counts: number[] = [];
      for (let seed = 1; seed <= 12; seed++) {
        const t0 = performance.now();
        const p = generatePuzzle(d, mulberry32(seed * 97 + d));
        expect(performance.now() - t0).toBeLessThan(1500);
        expect(isMagic(p.n, p.solution, p.sum)).toBe(true);
        expect([...p.solution].sort((a, b) => a - b)).toEqual(p.numbers);
        p.given.forEach((v, i) => v !== null && expect(v).toBe(p.solution[i]));
        expect(countSolutions(p.n, p.given, p.numbers, p.sum)).toBe(1);
        counts.push(p.given.filter((v) => v === null).length);
      }
      // As many cells to fill as the level asks, nearly always.
      const want = LEVELS[d]!.empty;
      expect(counts.filter((c) => c === want).length).toBeGreaterThanOrEqual(10);
    }
  });

  it("varies: twenty 4×4 puzzles are all different", () => {
    const seen = new Set(
      Array.from({ length: 20 }, (_, s) => generatePuzzle(4, mulberry32(s + 1)).given.join()),
    );
    expect(seen.size).toBe(20);
  });

  it("says how a line is going", () => {
    const sum = 15;
    expect(lineState([2, 7, 6], [0, 1, 2], sum)).toBe("ok");
    expect(lineState([2, 7, 5], [0, 1, 2], sum)).toBe("bad");
    expect(lineState([2, null, 6], [0, 1, 2], sum)).toBe("open");
    expect(lineState([9, null, 8], [0, 1, 2], sum)).toBe("bad");
  });
});
