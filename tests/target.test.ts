import { describe, expect, it } from "vitest";
import { mulberry32 } from "../src/loot/rng";
import * as P from "../src/games/target/poly";
import { evalNumbers, evalPoly, canAppend, closeParen, type Token } from "../src/games/target/expr";
import { numberDomain, polyDomain, solveAll } from "../src/games/target/solver";
import { generatePuzzle, generateRound, ROUND } from "../src/games/target/generators";

const T = (i: number): Token => ({ t: "tile", i });
const O = (op: "+" | "−" | "×" | "÷"): Token => ({ t: "op", op });

describe("polynomials", () => {
  it("multiplies, adds and formats", () => {
    expect(P.mul(P.X, [1, 1])).toEqual([0, 1, 1]);
    expect(P.format([1, -3, 2])).toBe("2x² − 3x + 1");
    expect(P.format([0, 1, 1])).toBe("x² + x");
    expect(P.format([0, 0, 0, -1])).toBe("−x³");
    expect(P.sub([1, 1], [1, 1])).toEqual([]);
    expect(P.divConst([2, 4], [2])).toEqual([1, 2]);
    expect(P.divConst([1, 4], [2])).toBeNull();
  });
});

describe("player expressions", () => {
  const tiles = [7, 3, 5, 2];
  it("respects precedence and brackets", () => {
    expect(evalNumbers([T(0), O("+"), T(1), O("×"), T(2)], tiles)).toBe(22);
    expect(evalNumbers([{ t: "(" }, T(0), O("+"), T(1), { t: ")" }, O("×"), T(2)], tiles)).toBe(50);
  });
  it("rejects non-whole and non-positive steps", () => {
    expect(evalNumbers([T(0), O("÷"), T(3)], tiles)).toBe("divide");
    expect(evalNumbers([T(1), O("−"), T(0)], tiles)).toBe("notPositive");
    expect(evalNumbers([T(0), O("+")], tiles)).toBe("incomplete");
  });
  it("checks polynomials by expanding", () => {
    expect(evalPoly([T(0), O("×"), { t: "(" }, T(0), O("+"), T(1), { t: ")" }], [P.X, [1]])).toEqual([
      0, 1, 1,
    ]);
  });
  it("keeps input well-formed", () => {
    expect(canAppend([], O("+"), new Set())).toBe(false);
    expect(canAppend([T(0)], T(1), new Set([0]))).toBe(false);
    expect(canAppend([T(0), O("+")], T(0), new Set([0]))).toBe(false);
    expect(canAppend([{ t: "(" }, T(0)], { t: ")" }, new Set([0]))).toBe(true);
  });
});

describe("solver", () => {
  it("finds the classic answers with the fewest tiles", () => {
    const r = solveAll([25, 50, 75, 100, 3, 6], ["25", "50", "75", "100", "3", "6"], numberDomain);
    expect(r.get("952")).toBeTruthy();
    expect(r.get("150")?.best.tiles).toBe(2);
    const s = r.get("952")!.best.expr.replace(/−/g, "-").replace(/×/g, "*").replace(/÷/g, "/");
    expect(Function(`return ${s}`)()).toBe(952);
  });
  it("solves polynomial targets", () => {
    const r = solveAll([P.X, [1, 1], [2]], ["x", "x + 1", "2"], polyDomain);
    expect(r.get(P.key([0, 1, 1]))?.best.tiles).toBe(2);
  });
});

describe("generated rounds", () => {
  it("every target is solvable within the rules for each difficulty", () => {
    for (const d of [1, 2, 3, 4]) {
      const round = generateRound(d, mulberry32(d * 7));
      expect(round).toHaveLength(ROUND[d]!.targets);
      for (const p of round) {
        expect(p.solution.tiles).toBeGreaterThanOrEqual(2);
        if (d < 4) expect((p.tiles as number[]).includes(p.target as number)).toBe(false);
      }
    }
  });
  it("is fast enough for D3", () => {
    const t0 = performance.now();
    for (let s = 0; s < 5; s++) generatePuzzle(3, mulberry32(s));
    expect((performance.now() - t0) / 5).toBeLessThan(500);
  });
});

describe(") wraps what's there", () => {
  const tile = (i: number): Token => ({ t: "tile", i });
  const plus: Token = { t: "op", op: "+" };
  const show = (tks: Token[] | null) =>
    tks?.map((tk) => (tk.t === "tile" ? String(tk.i) : tk.t === "op" ? tk.op : tk.t)).join("") ?? null;

  it("with no open bracket, wraps the whole expression: 3 + 3 → (3 + 3), then ÷ 2 works", () => {
    const wrapped = closeParen([tile(0), plus, tile(1)])!;
    expect(show(wrapped)).toBe("(0+1)");
    const div: Token = { t: "op", op: "÷" };
    expect(canAppend(wrapped, div, new Set([0, 1]))).toBe(true);
    expect(evalNumbers([...wrapped, div, tile(2)], [3, 3, 2])).toBe(3);
  });

  it("closes an open bracket as before", () => {
    expect(show(closeParen([tile(0), plus, { t: "(" }, tile(1), plus, tile(2)]))).toBe("0+(1+2)");
  });

  it("does nothing on a single value, after an operator, or when already wrapped whole", () => {
    expect(closeParen([tile(0)])).toBeNull();
    expect(closeParen([tile(0), plus])).toBeNull();
    expect(closeParen([{ t: "(" }, tile(0), plus, tile(1), { t: ")" }])).toBeNull();
    // (3 + 3) + 2 is not wrapped whole: wrap again.
    expect(show(closeParen([{ t: "(" }, tile(0), plus, tile(1), { t: ")" }, plus, tile(2)]))).toBe(
      "((0+1)+2)",
    );
  });
});
