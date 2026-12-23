import { describe, expect, it } from "vitest";
import { KINDS, type MathTask } from "../src/games/maths/generators";
import { hintFor, stepsFor } from "../src/games/maths/tips";
import { mulberry32 } from "../src/loot/rng";

/** Plain arithmetic in the game's signs, or null when a step isn't that (−(30 − 12) is). */
function value(expr: string): number | null {
  const js = expr
    .replace(/×/g, "*")
    .replace(/÷/g, "/")
    .replace(/−/g, "-")
    .replace(/(\d)([⁰¹²³⁴⁵⁶⁷⁸⁹]+)/g, (_, b: string, e: string) => {
      const n = [...e].map((c) => "⁰¹²³⁴⁵⁶⁷⁸⁹".indexOf(c)).join("");
      return `${b}**${n}`;
    });
  if (!/^[\d\s+\-*/().]+$/.test(js)) return null;
  return Function(`"use strict"; return (${js});`)() as number;
}

const tasks: MathTask[] = [];
for (const [d, kinds] of Object.entries(KINDS)) {
  const rng = mulberry32(Number(d) * 7919);
  for (const [gen] of kinds) for (let n = 0; n < 300; n++) tasks.push(gen(rng));
}

describe("maths steps (DESIGN.md §8.2)", () => {
  it("every step equals the answer, and the chain ends in it", () => {
    const wrong: string[] = [];
    for (const task of tasks) {
      const s = stepsFor(task);
      if (!s) continue;
      expect(s.chain.at(-1)).toBe(String(task.answer).replace("-", "−"));
      for (const step of s.chain) {
        const v = value(step);
        if (v !== null && v !== task.answer) wrong.push(`${JSON.stringify(task.text)}: ${step} = ${v}`);
      }
      if (s.check) {
        const [l, r] = s.check.split(" = ");
        if (value(l!) !== value(r!)) wrong.push(`check ${s.check}`);
      }
    }
    expect(wrong.slice(0, 5)).toEqual([]);
  });

  it("steps use whole numbers only", () => {
    const decimals = tasks.flatMap((t) => stepsFor(t)?.chain ?? []).filter((s) => /\d\.\d/.test(s));
    expect(decimals).toEqual([]);
  });

  it("the hint never gives the answer away", () => {
    for (const task of tasks) {
      const h = hintFor(task);
      if (!h) continue;
      expect(h).not.toBe(String(task.answer).replace("-", "−"));
      expect(h.includes(" = ") ? h.split(" = ")[1] : "").not.toBe(String(task.answer));
    }
  });

  it("worked examples", () => {
    const t = (op: MathTask["calc"]["op"], a: number, b: number, answer: number): MathTask => ({
      text: "",
      answer,
      tag: "",
      calc: { op, a, b },
    });
    expect(stepsFor(t("×", 9, 7, 63))?.chain).toEqual(["10 × 7 − 7", "70 − 7", "63"]);
    expect(stepsFor(t("×", 7, 6, 42))?.chain).toEqual(["5 × 6 + 2 × 6", "30 + 12", "42"]);
    expect(stepsFor(t("+", 38, 7, 45))?.chain).toEqual(["38 + 2 + 5", "40 + 5", "45"]);
    expect(stepsFor(t("−", 83, 47, 36))?.chain).toEqual(["83 − 40 − 7", "43 − 7", "36"]);
    expect(stepsFor(t("÷", 56, 7, 8))).toEqual({ chain: ["8"], check: "8 × 7 = 56", ask: "? × 7 = 56" });
    expect(stepsFor(t("%", 75, 80, 60))?.chain).toEqual(["80 ÷ 4 × 3", "20 × 3", "60"]);
    expect(stepsFor(t("−", 12, 30, -18))?.chain).toEqual(["−(30 − 12)", "−18"]);
    expect(stepsFor(t("+", 3, 4, 7))).toBeNull();
    expect(hintFor(t("×", 9, 7, 63))).toBe("10 × 7 − 7");
  });
});
