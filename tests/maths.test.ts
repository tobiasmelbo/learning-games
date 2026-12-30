import { describe, expect, it } from "vitest";
import { KINDS, ROUND_TASKS, checkAnswer, generateRound } from "../src/games/maths/generators";
import { mulberry32 } from "../src/loot/rng";

describe("maths generators", () => {
  for (const d of Object.keys(KINDS).map(Number))
    it(`D${d}: integer answers, 10 distinct tasks, sensible ranges`, () => {
      const rng = mulberry32(d * 101);
      for (let r = 0; r < 200; r++) {
        const tasks = generateRound(d, rng);
        expect(tasks).toHaveLength(ROUND_TASKS);
        expect(new Set(tasks.map((t) => JSON.stringify(t.text))).size).toBe(ROUND_TASKS);
        for (const t of tasks) {
          expect(Number.isInteger(t.answer)).toBe(true);
          if (d < 4) expect(t.answer).toBeGreaterThanOrEqual(0);
          if (d === 1 && t.calc.op !== "×") expect(t.answer).toBeLessThanOrEqual(20);
          if (d === 1 && t.calc.op === "×")
            expect([2, 5, 10].some((f) => f === t.calc.a || f === t.calc.b)).toBe(true);
        }
      }
    });

  it("biases toward the weakest tags", () => {
    const mastery = { "mul.tables": { seen: 20, wrong: 10, avgMs: 6000 } };
    let mul = 0;
    for (let s = 0; s < 100; s++)
      mul += generateRound(2, mulberry32(s), mastery).filter((t) => t.tag === "mul.tables").length;
    let base = 0;
    for (let s = 0; s < 100; s++)
      base += generateRound(2, mulberry32(s)).filter((t) => t.tag === "mul.tables").length;
    expect(mul).toBeGreaterThan(base);
  });

  it("checks typed answers", () => {
    expect(checkAnswer("56", 56)).toBe("correct");
    expect(checkAnswer("5", 56)).toBe("typing");
    expect(checkAnswer("57", 56)).toBe("wrong");
    expect(checkAnswer("-", -5)).toBe("typing");
    expect(checkAnswer("5", -5)).toBe("wrong");
    expect(checkAnswer("-5", -5)).toBe("correct");
  });
});

describe("maths levels (DECISIONS.md 118)", () => {
  const ops = (d: number) => {
    const rng = mulberry32(d);
    const all = Array.from({ length: 200 }, () => generateRound(d, rng)).flat();
    return all;
  };
  it("level 1 has easy multiplication, level 2 squares and the harder facts, level 3 roots", () => {
    expect(ops(1).some((t) => t.calc.op === "×")).toBe(true);
    const two = ops(2);
    expect(two.some((t) => t.calc.op === "²")).toBe(true);
    expect(two.some((t) => t.text === "7 × 8" || t.text === "8 × 7")).toBe(true);
    expect(ops(3).some((t) => t.calc.op === "√")).toBe(true);
  });
  it("level 3's hard facts are 6–9 × 6–9 (no squares), 11 or 12", () => {
    for (const t of ops(3).filter((t) => t.tag === "mul.hard")) {
      const [a, b] = [t.calc.a, t.calc.b];
      expect(
        a === 11 || a === 12 || b === 11 || b === 12 || (a !== b && a >= 6 && b >= 6 && a <= 9 && b <= 9),
      ).toBe(true);
    }
  });
});
