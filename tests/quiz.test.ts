import { describe, expect, it } from "vitest";
import { mulberry32 } from "../src/loot/rng";
import { asNumber, isRight, sameAnswer, type QuizSpec } from "../src/games/shared/quiz";
import { BINARY, bin, powers } from "../src/games/binary/logic";
import { ASTRONOMY, FACTS } from "../src/games/astronomy/logic";
import { CHARTS, picture, type Cons } from "../src/games/astronomy/sky";
import { ADVMATH, exact, frac, rad } from "../src/games/advmath/logic";
import { UNITS, UNITS_GAME, fmt } from "../src/games/units/logic";
import en from "../src/i18n/locales/en.json";
import nb from "../src/i18n/locales/nb.json";

/** Every level makes `count` questions, each answerable by its own answer or choice. */
export function checkSpec(spec: QuizSpec, seeds = 30) {
  for (let d = 1; d <= 5; d++)
    for (let seed = 1; seed <= seeds; seed++) {
      const qs = spec.make(d, mulberry32(seed * 131 + d));
      expect(qs).toHaveLength(spec.count);
      expect(spec.timeMs(d)).toBeGreaterThan(30_000);
      const prompts = new Set(qs.map((q) => q.prompt + "|" + (q.big ?? "") + "|" + q.show));
      expect(prompts.size, `d${d} seed ${seed}: repeats`).toBeGreaterThanOrEqual(spec.count - 1);
      for (const q of qs) {
        expect(q.prompt).not.toMatch(/^games\.|\{/);
        expect(q.how ?? "").not.toMatch(/\{[a-z]+\}/);
        if (q.choices) {
          expect(q.correct).toBeGreaterThanOrEqual(0);
          expect(q.choices[q.correct!]).toBe(q.show);
          expect(new Set(q.choices).size, `${q.prompt}: same choice twice`).toBe(q.choices.length);
          expect(q.choices.length, `${q.prompt} ${q.big ?? ""}`).toBe(4);
        } else {
          expect(q.answers?.length).toBeGreaterThan(0);
          for (const a of q.answers!) expect(isRight(a, q)).toBe(true);
        }
      }
    }
}

describe("quiz answers", () => {
  it("reads numbers and fractions", () => {
    expect(asNumber("0,5")).toBe(0.5);
    expect(asNumber("1/2")).toBe(0.5);
    expect(asNumber("−3")).toBe(-3);
    expect(asNumber("1e3")).toBe(1000);
    expect(asNumber("abc")).toBeNull();
    expect(asNumber("1/0")).toBeNull();
  });
  it("compares loosely", () => {
    expect(sameAnswer(" 0101 ", "101")).toBe(true);
    expect(sameAnswer("1010 1111", "10101111")).toBe(true);
    expect(sameAnswer("0.50", "1/2")).toBe(true);
    expect(sameAnswer("af", "AF")).toBe(true);
    expect(sameAnswer("1", "10")).toBe(false);
    expect(sameAnswer("", "0")).toBe(false);
  });
});

describe("binary game", () => {
  it("splits into powers of two", () => {
    expect(powers(13)).toEqual([8, 4, 1]);
    expect(bin(13)).toBe("1101");
  });
  it("makes good rounds", () => checkSpec(BINARY));
  it("converts right", () => {
    for (let s = 1; s <= 20; s++)
      for (const q of BINARY.make(3, mulberry32(s))) {
        if (q.tag === "toBin") expect(parseInt(q.answers![0]!, 2)).toBe(Number(q.big));
        if (q.tag === "toDec") expect(parseInt(q.big!.replace(/[ ₂]/g, ""), 2)).toBe(Number(q.answers![0]));
      }
  });
});

describe("astronomy game", () => {
  it("makes good rounds", () => checkSpec(ASTRONOMY));
  it("has every fact's texts in both languages", () => {
    for (const loc of [en, nb]) {
      const facts = (
        loc.games as unknown as Record<
          string,
          { facts: Record<string, { q?: string; a?: string; w: string }> }
        >
      ).astronomy!.facts;
      for (const [id, f] of Object.entries(FACTS)) {
        expect(facts[id]?.q, id).toBeTruthy();
        if (!f.planet && !f.cons && f.num === undefined) {
          expect(facts[id]?.a, id).toBeTruthy();
          expect(facts[id]?.w.split("|").length, id).toBe(3);
        }
      }
    }
  });
  it("draws every constellation inside its box", () => {
    for (const c of Object.keys(CHARTS) as Cons[]) {
      const p = picture(c);
      for (const s of p.stars) {
        expect(s.x, c).toBeGreaterThanOrEqual(0.05);
        expect(s.x, c).toBeLessThanOrEqual(0.95);
        expect(s.y, c).toBeGreaterThanOrEqual(0.04);
        expect(s.y, c).toBeLessThanOrEqual(0.71);
      }
      for (const [a, b] of p.lines) expect(p.stars[a] && p.stars[b], c).toBeTruthy();
    }
  });
});

describe("logs and trig game", () => {
  it("makes good rounds", () => checkSpec(ADVMATH));
  it("knows the exact values", () => {
    const value = (v: string) => {
      const neg = v.startsWith("−") ? -1 : 1;
      const m = v.replace("−", "");
      const n = m.replace(/√(\d)/g, (_, d) => String(Math.sqrt(Number(d))));
      const [a, b] = n.split("/");
      return neg * (Number(a) / (b ? Number(b) : 1));
    };
    for (let deg = 0; deg < 360; deg += 15) {
      if (deg % 30 && deg % 45) continue;
      const r = (deg * Math.PI) / 180;
      expect(value(exact("sin", deg)), `sin ${deg}`).toBeCloseTo(Math.sin(r), 9);
      expect(value(exact("cos", deg)), `cos ${deg}`).toBeCloseTo(Math.cos(r), 9);
      if (deg % 180 === 90) expect(exact("tan", deg)).toBe("undefined");
      else expect(value(exact("tan", deg)), `tan ${deg}`).toBeCloseTo(Math.tan(r), 9);
    }
  });
  it("writes radians and fractions", () => {
    expect(rad(30)).toBe("π/6");
    expect(rad(120)).toBe("2π/3");
    expect(rad(180)).toBe("π");
    expect(rad(-45)).toBe("−π/4");
    expect(rad(270)).toBe("3π/2");
    expect(frac(6, 4)).toBe("3/2");
    expect(frac(-2, 1)).toBe("−2");
    expect(frac(1, -3)).toBe("−1/3");
  });
});

describe("units game", () => {
  it("makes good rounds", () => checkSpec(UNITS_GAME));
  it("converts right", () => {
    for (let seed = 1; seed <= 40; seed++)
      for (let d = 1; d <= 5; d++)
        for (const q of UNITS_GAME.make(d, mulberry32(seed * 17 + d))) {
          if (!q.answers) continue;
          // "2.5 km = ? m": the answer times the target unit is the amount.
          const m = /^(.+) (\S+) = \? (\S+)$/.exec(q.big!)!;
          const dim = Object.values(UNITS).find((u) => m[2]! in u && m[3]! in u)!;
          const from = Number(m[1]!.replace(/ /g, "")) * dim[m[2]!]!;
          const to = Number(q.answers[0]) * dim[m[3]!]!;
          expect(to / from, q.big).toBeCloseTo(1, 9);
        }
  });
  it("writes numbers readably", () => {
    expect(fmt(1500)).toBe("1500");
    expect(fmt(25000)).toBe("25 000");
    expect(fmt(0.1 * 3)).toBe("0.3");
    expect(fmt(0.000005)).toBe("0.000005");
  });
});
